import { after, NextResponse } from "next/server";
import { motivoConAvisoZona } from "@/lib/clinica/costo-consulta";
import { rateLimit, rateLimitResponse } from "@/lib/server/rate-limit";
import { getStoredTokens, isGoogleConfigured, queryFreeBusy } from "@/lib/server/google-calendar";
import { avisarSolicitudCita } from "@/lib/server/telegram-avisos";
import { getSupabaseClient } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Terapia de pareja: juntos (nombre y teléfono) o independiente (además, su propio formulario y horario). */
type ParejaEnviada = {
  modo?: string;
  nombre?: string;
  telefono?: string | null;
  email?: string | null;
  motivo?: string | null;
  inicio?: string;
  consentimiento?: boolean;
  yaEsPaciente?: boolean;
  primeraSesion?: boolean;
  darSeguimiento?: boolean;
  modalidad?: string | null;
  necesitaUbicacion?: boolean;
};

const texto = (valor: unknown) => (typeof valor === "string" ? valor : null);

export async function POST(request: Request) {
  if (!rateLimit(request, { key: "booking-solicitar", limit: 5, windowMs: 60_000 })) {
    return rateLimitResponse();
  }

  const body = (await request.json().catch(() => null)) as {
    nombre?: string;
    telefono?: string;
    email?: string | null;
    motivo?: string | null;
    inicio?: string;
    consentimiento?: boolean;
    yaEsPaciente?: boolean;
    primeraSesion?: boolean;
    darSeguimiento?: boolean;
    modalidad?: string | null;
    necesitaUbicacion?: boolean;
    zonaHoraria?: string | null;
    avisoZona?: string | null;
    pareja?: ParejaEnviada | null;
    empresa?: string; // honeypot: las personas nunca lo llenan
  } | null;

  if (!body || typeof body.nombre !== "string" || typeof body.telefono !== "string" || typeof body.inicio !== "string") {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 422 });
  }

  // Bot detectado: responder como exito sin guardar nada.
  if (body.empresa && body.empresa.trim() !== "") {
    return NextResponse.json({ ok: true });
  }

  const inicioDate = new Date(body.inicio);
  if (Number.isNaN(inicioDate.getTime())) {
    return NextResponse.json({ error: "Horario inválido." }, { status: 422 });
  }

  const pareja = body.pareja && typeof body.pareja === "object" ? body.pareja : null;
  const inicioPareja = pareja?.modo === "independiente" ? new Date(texto(pareja.inicio) ?? "") : null;
  if (inicioPareja && Number.isNaN(inicioPareja.getTime())) {
    return NextResponse.json({ error: "Elige el horario de tu pareja." }, { status: 422 });
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ error: "El agendamiento no está disponible." }, { status: 503 });
  }

  // La lista de horarios ya resta lo ocupado en Google Calendar, pero pudo
  // quedar vieja (la pagina se abrio antes de que se agendara algo afuera).
  // Se vuelve a verificar aqui, justo antes de guardar la solicitud.
  if (await ocupadoEnGoogle(supabase, inicioDate)) {
    return NextResponse.json({ error: "Ese horario ya no está disponible. Por favor elija otro." }, { status: 409 });
  }
  if (inicioPareja && (await ocupadoEnGoogle(supabase, inicioPareja))) {
    return NextResponse.json({ error: "Cita de su pareja: Ese horario ya no está disponible. Por favor elija otro." }, { status: 409 });
  }

  const parametros = {
    p_nombre: body.nombre,
    p_telefono: body.telefono,
    p_email: body.email ?? null,
    p_motivo: motivoConAvisoZona(body.motivo ?? null, body.avisoZona),
    p_inicio: inicioDate.toISOString(),
    p_consentimiento: body.consentimiento ?? false,
    p_ya_es_paciente: body.yaEsPaciente ?? false,
    p_primera_sesion: body.primeraSesion ?? false,
    p_dar_seguimiento: body.darSeguimiento ?? false,
    p_modalidad: body.modalidad === "presencial" || body.modalidad === "virtual" ? body.modalidad : null,
    p_necesita_ubicacion: body.modalidad === "presencial" && body.necesitaUbicacion === true,
  };
  // Zona horaria que eligió el paciente (se valida; si no sirve, no se envía).
  const zona = zonaValida(body.zonaHoraria);

  if (pareja) {
    const presencial = pareja.modalidad === "presencial";
    const { data, error } = await supabase.rpc("gestionesjj_public_solicitar_cita_pareja", {
      p_solicitante: {
        nombre: parametros.p_nombre,
        telefono: parametros.p_telefono,
        email: texto(parametros.p_email),
        motivo: parametros.p_motivo,
        inicio: parametros.p_inicio,
        consentimiento: parametros.p_consentimiento === true,
        ya_es_paciente: parametros.p_ya_es_paciente === true,
        primera_sesion: parametros.p_primera_sesion === true,
        dar_seguimiento: parametros.p_dar_seguimiento === true,
        modalidad: parametros.p_modalidad,
        necesita_ubicacion: parametros.p_necesita_ubicacion,
        zona_horaria: zona,
      },
      p_modo: texto(pareja.modo),
      p_pareja: {
        nombre: texto(pareja.nombre),
        telefono: texto(pareja.telefono),
        email: texto(pareja.email),
        motivo: texto(pareja.motivo),
        inicio: inicioPareja?.toISOString() ?? null,
        consentimiento: pareja.consentimiento === true,
        ya_es_paciente: pareja.yaEsPaciente === true,
        primera_sesion: pareja.primeraSesion === true,
        dar_seguimiento: pareja.darSeguimiento === true,
        modalidad: presencial || pareja.modalidad === "virtual" ? pareja.modalidad : null,
        necesita_ubicacion: presencial && pareja.necesitaUbicacion === true,
      },
    });
    if (error) {
      const falta = error.code === "PGRST202";
      return NextResponse.json(
        { error: falta ? "La cita de pareja no está disponible por ahora. Desmarca la opción para agendar una cita individual." : error.message },
        { status: 422 },
      );
    }
    const ids = data as { solicitud_id: string; pareja_solicitud_id: string | null };
    after(async () => {
      await avisarSolicitudCita(ids.solicitud_id).catch(() => undefined);
      if (ids.pareja_solicitud_id) await avisarSolicitudCita(ids.pareja_solicitud_id).catch(() => undefined);
    });
    return NextResponse.json({ ok: true, solicitudId: ids.solicitud_id });
  }

  let { data, error } = await supabase.rpc(
    "gestionesjj_public_solicitar_cita",
    zona ? { ...parametros, p_zona_horaria: zona } : parametros,
  );
  // Sin la migración 082 la RPC aún no tiene p_zona_horaria: se pide sin ella.
  if (error && zona && error.code === "PGRST202") {
    ({ data, error } = await supabase.rpc("gestionesjj_public_solicitar_cita", parametros));
  }

  if (error) {
    // Los mensajes de la RPC ya vienen en espanol y son seguros de mostrar.
    return NextResponse.json({ error: error.message }, { status: 422 });
  }

  after(() => avisarSolicitudCita(data as string).catch(() => undefined));

  return NextResponse.json({ ok: true, solicitudId: data as string });
}

/** true si el horario choca con un evento ocupado de Google Calendar. */
async function ocupadoEnGoogle(supabase: NonNullable<ReturnType<typeof getSupabaseClient>>, inicio: Date) {
  if (!isGoogleConfigured()) return false;
  const tokens = await getStoredTokens();
  if (!tokens || tokens.estado !== "conectado") return false;

  // El fin del bloque sale de los propios horarios publicos de ese dia
  // (duracion configurada); si no se encuentra, la RPC rechazara igual.
  const dia = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Guatemala" }).format(inicio);
  const { data } = await supabase.rpc("gestionesjj_public_slots", { p_desde: dia, p_hasta: dia });
  const slot = ((data ?? []) as { inicio: string; fin: string }[]).find(
    (s) => new Date(s.inicio).getTime() === inicio.getTime(),
  );
  if (!slot) return false;

  const { busy, error } = await queryFreeBusy(inicio.toISOString(), new Date(slot.fin).toISOString());
  if (error) return false; // si Google falla no se bloquea el agendamiento
  const fin = new Date(slot.fin).getTime();
  return busy.some((b) => new Date(b.inicio).getTime() < fin && inicio.getTime() < new Date(b.fin).getTime());
}

/** Zona IANA válida (p. ej. "America/Chicago") o null. */
function zonaValida(zona: unknown) {
  if (typeof zona !== "string" || zona.length > 64 || !/^[A-Za-z_]+(\/[A-Za-z_+-]+)+$/.test(zona)) return null;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zona });
    return zona;
  } catch {
    return null;
  }
}
