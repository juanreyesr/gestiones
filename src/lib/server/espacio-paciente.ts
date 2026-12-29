import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { armarEspacio, type CitaEspacio, type FilaAsignacion, type FilaCompromiso, type FilaEvaluacion, type FilaRegistro } from "@/lib/espacio/vista";
import { fechaISO } from "@/lib/espacio/registros";
import { leerMetas } from "./metas-paciente";
import { leerCitaPublica, tokenCita } from "./cita-publica";
import { COOKIE_ESPACIO, sesionEspacioValida } from "./espacio-sesion";
import { esUuid, faltaRegistros, registrosActivos, type FilaEspacio } from "./registros-paciente";
import { getSupabaseAdmin } from "./supabase-admin";

type Acceso =
  | { estado: "invalido" | "cerrado" | "no_disponible"; admin?: undefined; espacio?: undefined }
  | { estado: "codigo" | "ok"; admin: SupabaseClient; espacio: FilaEspacio };

/** Busca el espacio del enlace y comprueba la cookie. «codigo»: existe, pero falta escribir el código. */
export async function accesoEspacio(token: string): Promise<Acceso> {
  if (!esUuid(token)) return { estado: "invalido" };
  const admin = getSupabaseAdmin();
  if (!admin) return { estado: "no_disponible" };
  const { data, error } = await admin
    .from("gestionesjj_paciente_espacios")
    .select("id,paciente_id,created_by,codigo,activo")
    .eq("token", token)
    .maybeSingle();
  // Sin la migración 086 la tabla no existe.
  if (error) return { estado: "no_disponible" };
  const espacio = data as FilaEspacio | null;
  if (!espacio) return { estado: "invalido" };
  if (!espacio.activo) return { estado: "cerrado" };
  const cookie = (await cookies()).get(COOKIE_ESPACIO)?.value;
  return { estado: sesionEspacioValida(cookie, espacio) ? "ok" : "codigo", admin, espacio };
}

/** La próxima cita, también si asiste como pareja a la de otra persona (sin enlace a la cita ajena). */
async function proximaCita(admin: SupabaseClient, pacienteId: string): Promise<CitaEspacio | null> {
  const ahora = new Date().toISOString();
  const consulta = (columna: "paciente_id" | "pareja_paciente_id") =>
    admin
      .from("gestionesjj_citas")
      .select("id,inicio")
      .eq(columna, pacienteId)
      .in("estado", ["pendiente", "confirmada"])
      .gt("fin", ahora)
      .order("inicio", { ascending: true })
      .limit(1);
  const [propia, pareja] = await Promise.all([consulta("paciente_id"), consulta("pareja_paciente_id")]);
  // Solo afirmar que no hay cita después de dos lecturas completas y exitosas.
  const filasValidas = (data: unknown): data is { id: string; inicio: string }[] =>
    Array.isArray(data) && data.length <= 1 && data.every((c) => c && typeof c.id === "string" && c.id && typeof c.inicio === "string" && Number.isFinite(Date.parse(c.inicio)));
  if (propia.error || pareja.error || !filasValidas(propia.data) || !filasValidas(pareja.data)) throw new Error("citas");
  const candidatas = [
    ...propia.data.map((c) => ({ ...c, esPropia: true })),
    ...pareja.data.map((c) => ({ ...c, esPropia: false })),
  ].sort((a, b) => Date.parse(a.inicio) - Date.parse(b.inicio));
  const elegida = candidatas[0];
  if (!elegida) return null;
  // En una cita ajena la hora se muestra en la zona de quien abre su espacio, no en la del titular.
  let lector: Parameters<typeof leerCitaPublica>[2];
  if (!elegida.esPropia) {
    const { data, error } = await admin.from("gestionesjj_pacientes").select("pais,zona_horaria,telefono").eq("id", pacienteId).maybeSingle();
    if (error || !data) throw new Error("zona");
    lector = data as NonNullable<typeof lector>;
  }
  // Verificar de nuevo la pertenencia y el estado al leer el detalle: una cita
  // reasignada, cancelada o movida mientras se consultaba exige recargar.
  const cita = await leerCitaPublica(admin, elegida.id, lector, {
    columna: elegida.esPropia ? "paciente_id" : "pareja_paciente_id", pacienteId,
  });
  if (!cita || cita.id !== elegida.id || Date.parse(cita.inicio) !== Date.parse(elegida.inicio)
    || !["pendiente", "confirmada"].includes(cita.estado) || !Number.isFinite(Date.parse(cita.fin)) || Date.parse(cita.fin) <= Date.now()) {
    throw new Error("citas");
  }
  const token = elegida.esPropia ? tokenCita(elegida.id) : null;
  return {
    fecha: cita.fecha,
    hora: `${cita.hora}${cita.aclaracion}`,
    modalidad: cita.modalidad,
    direccion: cita.direccion,
    mapsUrl: cita.mapsUrl,
    enlace: token ? `/cita/${token}` : null,
  };
}

async function leerRegistros(admin: SupabaseClient, espacio: FilaEspacio) {
  const { activos, error } = await registrosActivos(admin, espacio.id);
  if (error) return faltaRegistros(error) ? { activos: [], filas: [] } : null;
  if (!activos.length) return { activos, filas: [] };
  const { data, error: e } = await admin
    .from("gestionesjj_paciente_registros")
    .select("id,tipo,fecha,datos")
    .eq("paciente_id", espacio.paciente_id)
    .gte("fecha", fechaISO(new Date(Date.now() - 14 * 86_400_000)))
    .order("created_at", { ascending: false })
    .limit(80);
  return e ? null : { activos, filas: (data ?? []) as FilaRegistro[] };
}

/** null si el espacio no se pudo leer; si solo falla la agenda, conserva los registros y señala la cita como no disponible. */
export async function leerEspacio(admin: SupabaseClient, espacio: FilaEspacio) {
  const pacienteId = espacio.paciente_id;
  const [paciente, compromisos, evaluaciones, asignaciones, cita, registros, metas] = await Promise.all([
    admin.from("gestionesjj_pacientes").select("nombre,es_menor").eq("id", pacienteId).maybeSingle(),
    admin
      .from("gestionesjj_compromisos")
      .select("id,descripcion,cumplido,no_aplica_at,compartido_at,paciente_hecho_at")
      .eq("paciente_id", pacienteId)
      .eq("cumplido", false)
      .not("compartido_at", "is", null)
      .order("created_at", { ascending: false }),
    admin
      .from("gestionesjj_evaluaciones")
      .select("token,instrumento,estado,etiqueta,borrador")
      .eq("paciente_id", pacienteId)
      .eq("estado", "abierta")
      .order("created_at", { ascending: false }),
    admin
      .from("gestionesjj_paciente_asignaciones")
      .select("id,tipo,titulo,indicaciones,contenido,url,documento_id,visto_at,completado_at")
      .eq("paciente_id", pacienteId)
      .order("created_at", { ascending: false }),
    proximaCita(admin, pacienteId).catch(() => undefined),
    leerRegistros(admin, espacio),
    leerMetas(admin, pacienteId),
  ]);
  const fila = paciente.data as { nombre: string; es_menor: boolean | null } | null;
  if (!fila || compromisos.error || evaluaciones.error || asignaciones.error || !registros || !metas) return null;
  return armarEspacio({
    nombre: fila.nombre,
    esMenor: fila.es_menor === true,
    cita: cita ?? null,
    citaNoDisponible: cita === undefined,
    compromisos: (compromisos.data ?? []) as FilaCompromiso[],
    evaluaciones: (evaluaciones.data ?? []) as FilaEvaluacion[],
    asignaciones: (asignaciones.data ?? []) as FilaAsignacion[],
    ...metas,
    registrosActivos: registros.activos,
    registros: registros.filas,
  });
}
