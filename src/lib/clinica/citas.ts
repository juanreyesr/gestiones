import { getSupabaseClient } from "@/lib/supabase";
import { avisarCitaCancelada, avisarCitaNueva } from "./aviso-cita-nueva";
import type { CitaEstado, CitaModalidad, CitaRow, GcalSyncStatus, Moneda, ParejaCita } from "./types";

type RawCita = {
  id: string;
  paciente_id: string | null;
  contacto_nombre: string | null;
  contacto_telefono: string | null;
  contacto_email: string | null;
  inicio: string;
  fin: string;
  estado: CitaEstado;
  origen: "interna" | "publica";
  modalidad: CitaModalidad | null;
  motivo: string | null;
  notas: string | null;
  motivo_estado: string | null;
  gcal_event_id: string | null;
  gcal_sync_status: GcalSyncStatus | null;
  pagada: boolean | null;
  pagada_at: string | null;
  monto: number | string | null;
  moneda: Moneda | null;
  monto_pagado?: number | string | null;
  gestionesjj_pacientes?: { nombre: string } | null;
};

const CITA_COLUMNS =
  "id,paciente_id,contacto_nombre,contacto_telefono,contacto_email,inicio,fin,estado,origen,modalidad,motivo,notas,motivo_estado,gcal_event_id,gcal_sync_status,pagada,pagada_at,monto,moneda,monto_pagado,gestionesjj_pacientes(nombre)";

function mapCita(row: RawCita): CitaRow {
  return {
    id: row.id,
    pacienteId: row.paciente_id,
    pacienteNombre: row.gestionesjj_pacientes?.nombre ?? null,
    contactoNombre: row.contacto_nombre,
    contactoTelefono: row.contacto_telefono,
    contactoEmail: row.contacto_email,
    inicio: row.inicio,
    fin: row.fin,
    estado: row.estado,
    origen: row.origen,
    modalidad: row.modalidad,
    motivo: row.motivo,
    notas: row.notas,
    motivoEstado: row.motivo_estado,
    gcalEventId: row.gcal_event_id,
    gcalSyncStatus: row.gcal_sync_status,
    pagada: row.pagada ?? false,
    pagadaAt: row.pagada_at,
    monto: row.monto === null || row.monto === undefined ? null : Number(row.monto),
    moneda: row.moneda,
    montoPagado: row.monto_pagado === null || row.monto_pagado === undefined ? null : Number(row.monto_pagado),
  };
}

type Cliente = NonNullable<ReturnType<typeof getSupabaseClient>>;

// Sin la migración 084 no se repite la consulta en cada carga.
let sinColumnasPareja = false;
const faltaColumna = (error: { code?: string }) => error.code === "42703" || error.code === "PGRST204";

/** Agrega la pareja a las citas que son de pareja (consulta aparte, ver pareja.ts). */
async function conPareja(supabase: Cliente, citas: CitaRow[]): Promise<CitaRow[]> {
  if (!citas.length || sinColumnasPareja) return citas;
  const inicios = citas.map((c) => c.inicio).sort((a, b) => Date.parse(a) - Date.parse(b));
  const { data, error } = await supabase
    .from("gestionesjj_citas")
    .select("id,pareja_nombre,pareja_paciente_id")
    .not("pareja_nombre", "is", null)
    .gte("inicio", inicios[0])
    .lte("inicio", inicios[inicios.length - 1]);
  if (error) {
    sinColumnasPareja = faltaColumna(error);
    return citas;
  }
  const filas = (Array.isArray(data) ? data : []) as { id: string; pareja_nombre: string; pareja_paciente_id: string | null }[];
  const parejas = new Map(filas.map((f) => [f.id, { nombre: f.pareja_nombre, pacienteId: f.pareja_paciente_id }]));
  return parejas.size ? citas.map((c) => (parejas.has(c.id) ? { ...c, pareja: parejas.get(c.id) } : c)) : citas;
}

/** Próxima cita (activa; desde hoy, o desde el momento indicado) a la que el paciente asiste como pareja de otro. */
export async function fetchProximaCitaComoPareja(pacienteId: string, desde?: Date) {
  const supabase = getSupabaseClient();
  if (!supabase || sinColumnasPareja) return null;
  const inicioDia = new Date();
  inicioDia.setHours(0, 0, 0, 0);
  const { data, error } = await supabase
    .from("gestionesjj_citas")
    .select(CITA_COLUMNS)
    .eq("pareja_paciente_id", pacienteId)
    .in("estado", ["pendiente", "confirmada"])
    .gte("inicio", (desde ?? inicioDia).toISOString())
    .order("inicio")
    .limit(1);
  if (error || !Array.isArray(data) || !data[0]) return null;
  return mapCita(data[0] as unknown as RawCita);
}

function formatCitaError(error: { code?: string; message: string }) {
  if (error.code === "23P01") {
    return "Ese horario se traslapa con otra cita activa. Elige otro horario.";
  }
  return error.message;
}

export async function fetchCitas(desdeIso: string, hastaIso: string) {
  const supabase = getSupabaseClient();
  if (!supabase) return { data: [] as CitaRow[], error: "Faltan las variables de Supabase." };

  const { data, error } = await supabase
    .from("gestionesjj_citas")
    .select(CITA_COLUMNS)
    .gte("inicio", desdeIso)
    .lt("inicio", hastaIso)
    .order("inicio");

  if (error) return { data: [] as CitaRow[], error: error.message };
  return { data: await conPareja(supabase, ((data ?? []) as unknown as RawCita[]).map(mapCita)), error: null };
}

/**
 * Cita activa (pendiente/confirmada) mas cercana del paciente: incluye la de hoy
 * aunque ya haya empezado, para poder abrir su sesion durante la consulta.
 */
export async function fetchProximaCitaDePaciente(pacienteId: string) {
  const supabase = getSupabaseClient();
  if (!supabase) return { data: null as CitaRow | null, error: "Faltan las variables de Supabase." };

  const inicioDia = new Date();
  inicioDia.setHours(0, 0, 0, 0);

  const { data, error } = await supabase
    .from("gestionesjj_citas")
    .select(CITA_COLUMNS)
    .eq("paciente_id", pacienteId)
    .in("estado", ["pendiente", "confirmada"])
    .gte("inicio", inicioDia.toISOString())
    .order("inicio")
    .limit(1)
    .maybeSingle();

  if (error) return { data: null as CitaRow | null, error: error.message };
  return { data: data ? (await conPareja(supabase, [mapCita(data as unknown as RawCita)]))[0] : null, error: null };
}

export type CitaPayload = {
  paciente_id: string | null;
  contacto_nombre: string | null;
  contacto_telefono: string | null;
  contacto_email: string | null;
  inicio: string;
  fin: string;
  estado: CitaEstado;
  modalidad: CitaModalidad;
  motivo: string | null;
  notas: string | null;
};

/** `pareja`: cita de pareja (juntos); se cobra solo a `payload.paciente_id`. */
export async function crearCita(payload: CitaPayload, pareja?: ParejaCita | null) {
  const fila: CitaPayload & { pareja_nombre?: string; pareja_paciente_id?: string | null } = pareja
    ? { ...payload, pareja_nombre: pareja.nombre, pareja_paciente_id: pareja.pacienteId }
    : payload;
  const supabase = getSupabaseClient();
  if (!supabase) return { id: null as string | null, error: "Faltan las variables de Supabase." };

  const { data, error } = await supabase.from("gestionesjj_citas")
    .insert(fila)
    .select("id")
    .single();
  if (!error) void avisarCitaNueva(data?.id as string | undefined);
  return { id: (data?.id as string | undefined) ?? null, error: error ? formatCitaError(error) : null };
}

export async function actualizarCita(id: string, payload: Partial<CitaPayload>) {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Faltan las variables de Supabase." };

  const { error } = await supabase.from("gestionesjj_citas").update(payload).eq("id", id);
  return { error: error ? formatCitaError(error) : null };
}

export async function cambiarEstadoCita(id: string, estado: CitaEstado, motivoEstado?: string | null) {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Faltan las variables de Supabase." };

  const payload: { estado: CitaEstado; motivo_estado?: string | null } = { estado };
  if (estado === "cancelada" || estado === "no_asistio") {
    payload.motivo_estado = motivoEstado?.trim() || null;
  }

  const { error } = await supabase.from("gestionesjj_citas").update(payload).eq("id", id);
  if (!error && estado === "cancelada") avisarCitaCancelada(id);
  return { error: error ? formatCitaError(error) : null };
}

export async function eliminarCita(id: string) {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Faltan las variables de Supabase." };
  const { error } = await supabase.from("gestionesjj_citas").delete().eq("id", id);
  return { error: error?.message ?? null };
}

/** Citas por id (por ejemplo, las ligadas a las sesiones del historial de un paciente). */
export async function fetchCitasPorIds(ids: string[]) {
  const supabase = getSupabaseClient();
  if (!supabase || ids.length === 0) return { data: [] as CitaRow[], error: null as string | null };
  const { data, error } = await supabase.from("gestionesjj_citas").select(CITA_COLUMNS).in("id", ids);
  if (error) return { data: [] as CitaRow[], error: error.message };
  return { data: await conPareja(supabase, ((data ?? []) as unknown as RawCita[]).map(mapCita)), error: null };
}

/** Citas atendidas (completadas) que aun no se marcan como pagadas; de un paciente o de todos. */
export async function fetchCitasSinPagar(pacienteId?: string) {
  const supabase = getSupabaseClient();
  if (!supabase) return { data: [] as CitaRow[], error: "Faltan las variables de Supabase." };

  let query = supabase
    .from("gestionesjj_citas")
    .select(CITA_COLUMNS)
    .eq("estado", "completada")
    .eq("pagada", false)
    .order("inicio");
  if (pacienteId) query = query.eq("paciente_id", pacienteId);

  const { data, error } = await query;
  if (error) return { data: [] as CitaRow[], error: error.message };
  return { data: ((data ?? []) as unknown as RawCita[]).map(mapCita), error: null };
}

/**
 * Marca o desmarca una cita como pagada. Sin `montoRecibido`, pagó lo que le
 * tocaba (incluido el saldo de sesiones anteriores). Con `montoRecibido`, la
 * diferencia queda como abono a favor o pendiente para la siguiente sesión.
 */
export async function marcarCitaPagada(id: string, pagada: boolean, montoRecibido: number | null = null) {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Faltan las variables de Supabase." };

  const { error } = await supabase.rpc("gestionesjj_registrar_pago", {
    p_cita_id: id,
    p_pagada: pagada,
    p_monto_recibido: pagada ? montoRecibido : null,
  });
  return { error: error?.message ?? null };
}

/**
 * Lo que se le cobra al paciente en esta cita: monto (de la cita o, si aún no
 * tiene, la tarifa del paciente) y saldo de sesiones anteriores.
 * saldo > 0: abonado a favor; saldo < 0: pendiente. aPagar = monto − saldo.
 */
export async function fetchCobroCita(cita: Pick<CitaRow, "id" | "pacienteId" | "monto" | "moneda">) {
  const supabase = getSupabaseClient();
  if (!supabase || !cita.pacienteId) return null;
  let monto = cita.monto;
  let moneda: Moneda = cita.moneda ?? "GTQ";
  if (monto === null) {
    const { data } = await supabase
      .from("gestionesjj_pacientes")
      .select("tarifa,tarifa_moneda")
      .eq("id", cita.pacienteId)
      .single();
    const p = data as { tarifa: number | string | null; tarifa_moneda: Moneda | null } | null;
    if (p?.tarifa !== null && p?.tarifa !== undefined) {
      monto = Number(p.tarifa);
      moneda = p.tarifa_moneda ?? "GTQ";
    }
  }
  const { data: saldo, error } = await supabase.rpc("gestionesjj_saldo_paciente", {
    p_paciente_id: cita.pacienteId,
    p_moneda: moneda,
    p_excluir_cita: cita.id,
  });
  if (error) return null;
  const s = Number(saldo ?? 0);
  return { monto, moneda, saldo: s, aPagar: monto === null ? null : Math.max(monto - s, 0) };
}

/** Citas que ya terminaron pero siguen pendientes/confirmadas: falta marcar si se atendieron. */
export async function fetchCitasSinCerrar() {
  const supabase = getSupabaseClient();
  if (!supabase) return { data: [] as CitaRow[], error: "Faltan las variables de Supabase." };

  const { data, error } = await supabase
    .from("gestionesjj_citas")
    .select(CITA_COLUMNS)
    .in("estado", ["pendiente", "confirmada"])
    .lt("fin", new Date().toISOString())
    .order("inicio");

  if (error) return { data: [] as CitaRow[], error: error.message };
  return { data: await conPareja(supabase, ((data ?? []) as unknown as RawCita[]).map(mapCita)), error: null };
}

/** Cambia el monto de una cita puntual (descuento, sesion mas larga, etc.). */
export async function actualizarMontoCita(id: string, monto: number | null, moneda: Moneda) {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Faltan las variables de Supabase." };
  const { error } = await supabase
    .from("gestionesjj_citas")
    .update({ monto, moneda: monto === null ? null : moneda })
    .eq("id", id);
  return { error: error?.message ?? null };
}

/** Citas marcadas como pagadas desde el inicio del mes en curso (lo cobrado del mes). */
export async function fetchCobradasDelMes() {
  const supabase = getSupabaseClient();
  if (!supabase) return { data: [] as CitaRow[], error: "Faltan las variables de Supabase." };

  const inicioMes = new Date();
  inicioMes.setDate(1);
  inicioMes.setHours(0, 0, 0, 0);

  const { data, error } = await supabase
    .from("gestionesjj_citas")
    .select(CITA_COLUMNS)
    .eq("pagada", true)
    .gte("pagada_at", inicioMes.toISOString())
    .order("pagada_at");

  if (error) return { data: [] as CitaRow[], error: error.message };
  return { data: ((data ?? []) as unknown as RawCita[]).map(mapCita), error: null };
}

/** Todas las citas de un paciente, de la más reciente a la más antigua (bitácora de citas). */
export async function fetchCitasDePaciente(pacienteId: string, limite = 60) {
  const supabase = getSupabaseClient();
  if (!supabase) return { data: [] as CitaRow[], error: "Faltan las variables de Supabase." };
  const { data, error } = await supabase
    .from("gestionesjj_citas")
    .select(CITA_COLUMNS)
    .eq("paciente_id", pacienteId)
    .order("inicio", { ascending: false })
    .limit(limite);
  if (error) return { data: [] as CitaRow[], error: error.message };
  return { data: ((data ?? []) as unknown as RawCita[]).map(mapCita), error: null };
}

/** Próximas citas activas (pendientes o confirmadas) a partir de una fecha, en orden. */
export async function fetchProximasCitas(desdeIso: string, limite = 5) {
  const supabase = getSupabaseClient();
  if (!supabase) return { data: [] as CitaRow[], error: "Faltan las variables de Supabase." };
  const { data, error } = await supabase
    .from("gestionesjj_citas")
    .select(CITA_COLUMNS)
    .gte("inicio", desdeIso)
    .in("estado", ["pendiente", "confirmada"])
    .order("inicio")
    .limit(limite);
  if (error) return { data: [] as CitaRow[], error: error.message };
  return { data: await conPareja(supabase, ((data ?? []) as unknown as RawCita[]).map(mapCita)), error: null };
}

/**
 * Inicio de la próxima cita activa de cada paciente, desde hoy. `data` es null
 * si no se pudo leer: así nadie aparece «sin próxima cita» por un error.
 */
export async function fetchProximaCitaPorPaciente() {
  const supabase = getSupabaseClient();
  if (!supabase) return { data: null as Record<string, string> | null, error: "Faltan las variables de Supabase." };
  const inicioDia = new Date();
  inicioDia.setHours(0, 0, 0, 0);
  const { data, error } = await supabase
    .from("gestionesjj_citas")
    .select("paciente_id,inicio")
    .in("estado", ["pendiente", "confirmada"])
    .not("paciente_id", "is", null)
    .gte("inicio", inicioDia.toISOString())
    .order("inicio")
    .limit(1000);
  if (error) return { data: null as Record<string, string> | null, error: error.message };
  const proximas: Record<string, string> = {};
  for (const fila of (data ?? []) as { paciente_id: string; inicio: string }[]) {
    proximas[fila.paciente_id] ??= fila.inicio;
  }
  // También cuenta la cita a la que asiste como pareja.
  if (!sinColumnasPareja) {
    const comoPareja = await supabase
      .from("gestionesjj_citas")
      .select("pareja_paciente_id,inicio")
      .in("estado", ["pendiente", "confirmada"])
      .not("pareja_paciente_id", "is", null)
      .gte("inicio", inicioDia.toISOString())
      .order("inicio")
      .limit(1000);
    if (comoPareja.error) sinColumnasPareja = faltaColumna(comoPareja.error);
    for (const fila of (Array.isArray(comoPareja.data) ? comoPareja.data : []) as { pareja_paciente_id: string; inicio: string }[]) {
      const actual = proximas[fila.pareja_paciente_id];
      if (!actual || Date.parse(fila.inicio) < Date.parse(actual)) proximas[fila.pareja_paciente_id] = fila.inicio;
    }
  }
  return { data: proximas as Record<string, string> | null, error: null as string | null };
}
