import { getSupabaseClient } from "@/lib/supabase";
import type { CompromisoRow, CompromisoTipo, PropuestaClinica, ResumenOrigen, SesionModalidad, SesionRow } from "./types";

export type RawCompromiso = {
  id: string;
  sesion_id: string;
  paciente_id: string;
  tipo: CompromisoTipo;
  descripcion: string;
  cumplido: boolean;
  cumplido_en_sesion_id: string | null;
  /** Ausente mientras no se aplique la migración 083. */
  no_aplica_at?: string | null;
  /** Ausentes mientras no se aplique la migración 086. */
  compartido_at?: string | null;
  paciente_hecho_at?: string | null;
  created_at: string;
  orden: number;
};

type RawSesion = {
  id: string;
  paciente_id: string;
  cita_id: string | null;
  estado: "en_curso" | "finalizada";
  modalidad: SesionModalidad | null;
  tema: string | null;
  notas: string | null;
  resumen: string | null;
  seguimiento: string | null;
  resumen_origen: ResumenOrigen | null;
  iniciada_at: string;
  finalizada_at: string | null;
  propuestas_ia?: PropuestaClinica[] | null;
  gestionesjj_compromisos?: RawCompromiso[];
};

const SESION_COLUMNS =
  "id,paciente_id,cita_id,estado,modalidad,tema,notas,resumen,seguimiento,resumen_origen,iniciada_at,finalizada_at,propuestas_ia";

/** La columna de «ya no aplica» llega con la migración 083. */
export const faltaColumnaNoAplica = (error: { code?: string; message: string }) =>
  error.code === "42703" || error.code === "PGRST204" || /no_aplica_at/.test(error.message);

export function mapCompromiso(row: RawCompromiso): CompromisoRow {
  return {
    id: row.id,
    sesionId: row.sesion_id,
    pacienteId: row.paciente_id,
    tipo: row.tipo,
    descripcion: row.descripcion,
    cumplido: row.cumplido,
    cumplidoEnSesionId: row.cumplido_en_sesion_id,
    noAplicaAt: row.no_aplica_at ?? null,
    compartidoAt: row.compartido_at ?? null,
    pacienteHechoAt: row.paciente_hecho_at ?? null,
    creadoAt: row.created_at,
    orden: row.orden,
  };
}

function mapSesion(row: RawSesion): SesionRow {
  const compromisos = (row.gestionesjj_compromisos ?? [])
    .map(mapCompromiso)
    .sort((a, b) => a.orden - b.orden);
  return {
    id: row.id,
    pacienteId: row.paciente_id,
    citaId: row.cita_id,
    estado: row.estado,
    modalidad: row.modalidad,
    tema: row.tema,
    notas: row.notas,
    resumen: row.resumen,
    seguimiento: row.seguimiento,
    resumenOrigen: row.resumen_origen,
    propuestasIa: Array.isArray(row.propuestas_ia) ? row.propuestas_ia : [],
    iniciadaAt: row.iniciada_at,
    finalizadaAt: row.finalizada_at,
    compromisos,
  };
}

export async function fetchSesionesDePaciente(pacienteId: string) {
  const supabase = getSupabaseClient();
  if (!supabase) return { data: [] as SesionRow[], error: "Faltan las variables de Supabase." };

  const { data, error } = await supabase
    .from("gestionesjj_sesiones")
    .select(`${SESION_COLUMNS},gestionesjj_compromisos!gestionesjj_compromisos_sesion_id_fkey(*)`)
    .eq("paciente_id", pacienteId)
    .order("iniciada_at", { ascending: false });

  if (error) return { data: [] as SesionRow[], error: error.message };
  return { data: ((data ?? []) as unknown as RawSesion[]).map(mapSesion), error: null };
}

/** Busca una sesión abierta exacta: no sustituye la sesión ni la cita solicitada por otra. */
export async function fetchSesionAbiertaExacta(pacienteId: string, filtro: { id: string } | { citaId: string }) {
  const supabase = getSupabaseClient();
  if (!supabase) return { data: null as SesionRow | null, error: "Faltan las variables de Supabase." };

  const query = supabase.from("gestionesjj_sesiones").select(SESION_COLUMNS)
    .eq("paciente_id", pacienteId).eq("estado", "en_curso");
  const { data, error } = await ("id" in filtro ? query.eq("id", filtro.id) : query.eq("cita_id", filtro.citaId))
    .order("iniciada_at", { ascending: false }).limit(1);
  if (error || !Array.isArray(data)) return { data: null as SesionRow | null, error: error?.message ?? "No se pudo verificar la sesión." };
  return { data: data[0] ? mapSesion(data[0] as unknown as RawSesion) : null, error: null };
}

/** Sesión abierta del paciente: la indicada en `preferidaId` si sigue abierta; si no, la más reciente. */
export async function fetchSesionEnCurso(pacienteId: string, preferidaId?: string | null) {
  const supabase = getSupabaseClient();
  if (!supabase) return { data: null as SesionRow | null, error: "Faltan las variables de Supabase." };

  if (preferidaId) {
    const preferida = await fetchSesionAbiertaExacta(pacienteId, { id: preferidaId });
    if (preferida.error || preferida.data) return preferida;
  }

  const { data, error } = await supabase
    .from("gestionesjj_sesiones")
    .select(SESION_COLUMNS)
    .eq("paciente_id", pacienteId)
    .eq("estado", "en_curso")
    .order("iniciada_at", { ascending: false })
    .limit(1);

  if (error || !Array.isArray(data)) return { data: null as SesionRow | null, error: error?.message ?? "No se pudo verificar la sesión." };
  return { data: data[0] ? mapSesion(data[0] as unknown as RawSesion) : null, error: null };
}

export type SesionAbierta = { id: string; pacienteId: string; pacienteNombre: string; iniciadaAt: string };

/** Sesiones que se iniciaron y no se han finalizado, de todos los pacientes. */
export async function fetchSesionesAbiertas() {
  const supabase = getSupabaseClient();
  if (!supabase) return { data: [] as SesionAbierta[], error: "Faltan las variables de Supabase." };
  const { data, error } = await supabase
    .from("gestionesjj_sesiones")
    .select("id,paciente_id,iniciada_at,gestionesjj_pacientes(nombre)")
    .eq("estado", "en_curso")
    .order("iniciada_at", { ascending: false })
    .limit(50);
  if (error) return { data: [] as SesionAbierta[], error: error.message };
  type Fila = { id: string; paciente_id: string; iniciada_at: string; gestionesjj_pacientes: { nombre: string } | null };
  return {
    data: ((data ?? []) as unknown as Fila[]).map((fila) => ({
      id: fila.id,
      pacienteId: fila.paciente_id,
      pacienteNombre: fila.gestionesjj_pacientes?.nombre ?? "Sin nombre",
      iniciadaAt: fila.iniciada_at,
    })),
    error: null as string | null,
  };
}

/** `fechaIso`: fecha de la sesión si se registra después (cita de un día anterior); por defecto, ahora. */
export async function iniciarSesion(pacienteId: string, citaId?: string | null, fechaIso?: string | null) {
  const supabase = getSupabaseClient();
  if (!supabase) return { id: null as string | null, error: "Faltan las variables de Supabase." };

  if (citaId) {
    const existente = await fetchSesionAbiertaExacta(pacienteId, { citaId });
    if (existente.error) return { id: null, error: existente.error };
    if (existente.data) return { id: existente.data.id, error: null };
  }

  const { data, error } = await supabase
    .from("gestionesjj_sesiones")
    .insert({ paciente_id: pacienteId, cita_id: citaId ?? null, ...(fechaIso ? { iniciada_at: fechaIso } : {}) })
    .select("id")
    .single();

  return { id: (data?.id as string | undefined) ?? null, error: error?.message ?? null };
}

export async function setModalidadSesion(sesionId: string, modalidad: SesionModalidad, tema?: string | null) {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Faltan las variables de Supabase." };

  const { error } = await supabase
    .from("gestionesjj_sesiones")
    .update({ modalidad, tema: modalidad === "tema_nuevo" ? (tema ?? null) : null })
    .eq("id", sesionId);

  return { error: error?.message ?? null };
}

export async function guardarNotasSesion(sesionId: string, notas: string) {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Faltan las variables de Supabase." };
  const { error } = await supabase.from("gestionesjj_sesiones").update({ notas }).eq("id", sesionId);
  return { error: error?.message ?? null };
}

export type FinalizarSesionInput = {
  sesionId: string;
  pacienteId: string;
  citaId: string | null;
  resumen: string;
  seguimiento: string | null;
  resumenOrigen: ResumenOrigen;
  notas: string;
  compromisos: string[];
  tareas: string[];
  compromisosCumplidosIds: string[];
  seguimientoIds: string[];
  /** Pendientes que no se seguirán trabajando: quedan como «ya no aplica». */
  noAplicaIds: string[];
  /** Propuestas de la IA que se guardan en el historial de la sesion. */
  propuestasIa: PropuestaClinica[];
  /** Sesión de pareja: copiar el resumen y los acuerdos nuevos al expediente de la otra persona. */
  copiarAPareja: boolean;
};

/** `parejaCopiada`: null si no se pidió; false si la sesión se guardó pero la copia falló. */
export async function finalizarSesion(input: FinalizarSesionInput): Promise<{ error: string | null; parejaCopiada: boolean | null }> {
  const { error } = await guardarCierre(input);
  if (error || !input.copiarAPareja) return { error, parejaCopiada: null };
  // La sesión ya quedó guardada: si la copia falla se avisa, pero no se repite el cierre.
  const supabase = getSupabaseClient();
  const copia = await supabase?.rpc("gestionesjj_copiar_sesion_pareja", {
    p_sesion_id: input.sesionId,
    p_compromisos: input.compromisos,
    p_tareas: input.tareas,
  });
  return { error: null, parejaCopiada: Boolean(copia && !copia.error) };
}

async function guardarCierre(input: FinalizarSesionInput) {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Faltan las variables de Supabase." };

  const { error: sesionError } = await supabase
    .from("gestionesjj_sesiones")
    .update({
      estado: "finalizada",
      finalizada_at: new Date().toISOString(),
      resumen: input.resumen,
      seguimiento: input.seguimiento,
      resumen_origen: input.resumenOrigen,
      propuestas_ia: input.propuestasIa,
      notas: input.notas,
    })
    .eq("id", input.sesionId);

  if (sesionError) return { error: sesionError.message };

  if (input.compromisosCumplidosIds.length > 0) {
    const { error } = await supabase
      .from("gestionesjj_compromisos")
      .update({ cumplido: true, cumplido_en_sesion_id: input.sesionId })
      .in("id", input.compromisosCumplidosIds);
    if (error) return { error: error.message };
  }

  // Trasladar a esta sesión los compromisos/tareas previos que se decidió seguir
  // (permanecen sin cumplir, pero ahora "cuelgan" de la sesión actual).
  if (input.seguimientoIds.length > 0) {
    const { error } = await supabase
      .from("gestionesjj_compromisos")
      .update({ sesion_id: input.sesionId })
      .in("id", input.seguimientoIds);
    if (error) return { error: error.message };
  }

  if (input.noAplicaIds.length > 0) {
    const { error } = await supabase
      .from("gestionesjj_compromisos")
      .update({ no_aplica_at: new Date().toISOString() })
      .in("id", input.noAplicaIds);
    // Sin la migración 083 siguen pendientes, como antes: no debe impedir cerrar la sesión.
    if (error && !faltaColumnaNoAplica(error)) return { error: error.message };
  }

  if (input.citaId) {
    const { error } = await supabase
      .from("gestionesjj_citas")
      .update({ estado: "completada" })
      .eq("id", input.citaId)
      .in("estado", ["pendiente", "confirmada"]);
    if (error) return { error: error.message };
  }

  // Al final a propósito: es el único paso que se duplicaría si algo falla y se
  // vuelve a tocar «Guardar y finalizar»; los anteriores se pueden repetir.
  const nuevos = [
    ...input.compromisos.map((descripcion, index) => ({
      sesion_id: input.sesionId,
      paciente_id: input.pacienteId,
      tipo: "compromiso" as const,
      descripcion,
      orden: index,
    })),
    ...input.tareas.map((descripcion, index) => ({
      sesion_id: input.sesionId,
      paciente_id: input.pacienteId,
      tipo: "tarea" as const,
      descripcion,
      orden: index,
    })),
  ].filter((item) => item.descripcion.trim().length > 0);

  if (nuevos.length > 0) {
    const { error } = await supabase.from("gestionesjj_compromisos").insert(nuevos);
    if (error) return { error: error.message };
  }

  return { error: null };
}

export async function descartarSesion(sesionId: string) {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Faltan las variables de Supabase." };
  const { error } = await supabase.from("gestionesjj_sesiones").delete().eq("id", sesionId).eq("estado", "en_curso");
  return { error: error?.message ?? null };
}

export async function eliminarSesion(sesionId: string) {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Faltan las variables de Supabase." };
  const { error } = await supabase.from("gestionesjj_sesiones").delete().eq("id", sesionId);
  return { error: error?.message ?? null };
}

export type ItemSesion = { id?: string; descripcion: string };

export type SesionEditableInput = {
  fechaIso: string;
  modalidad: SesionModalidad | null;
  tema: string | null;
  notas: string | null;
  resumen: string | null;
  seguimiento: string | null;
  compromisos: ItemSesion[];
  tareas: ItemSesion[];
};

type SupabaseCliente = NonNullable<ReturnType<typeof getSupabaseClient>>;

/**
 * Sincroniza los compromisos/tareas de una sesión con la lista editada:
 * inserta los nuevos, actualiza los existentes y borra los quitados,
 * preservando el estado "cumplido" de los que permanecen.
 */
async function syncCompromisos(
  supabase: SupabaseCliente,
  sesionId: string,
  pacienteId: string,
  compromisos: ItemSesion[],
  tareas: ItemSesion[]
): Promise<string | null> {
  const deseados = [
    ...compromisos.map((item, index) => ({ ...item, tipo: "compromiso" as const, orden: index })),
    ...tareas.map((item, index) => ({ ...item, tipo: "tarea" as const, orden: index })),
  ].filter((item) => item.descripcion.trim().length > 0);

  const { data: existentes, error: existErr } = await supabase
    .from("gestionesjj_compromisos")
    .select("id")
    .eq("sesion_id", sesionId);
  if (existErr) return existErr.message;

  const existentesIds = new Set(((existentes ?? []) as { id: string }[]).map((row) => row.id));
  const conservadosIds = new Set(deseados.filter((item) => item.id).map((item) => item.id as string));

  const aBorrar = [...existentesIds].filter((id) => !conservadosIds.has(id));
  if (aBorrar.length > 0) {
    const { error } = await supabase.from("gestionesjj_compromisos").delete().in("id", aBorrar);
    if (error) return error.message;
  }

  for (const item of deseados.filter((d) => d.id)) {
    const { error } = await supabase
      .from("gestionesjj_compromisos")
      .update({ descripcion: item.descripcion.trim(), tipo: item.tipo, orden: item.orden })
      .eq("id", item.id as string);
    if (error) return error.message;
  }

  const nuevos = deseados
    .filter((d) => !d.id)
    .map((item) => ({
      sesion_id: sesionId,
      paciente_id: pacienteId,
      tipo: item.tipo,
      descripcion: item.descripcion.trim(),
      orden: item.orden,
    }));
  if (nuevos.length > 0) {
    const { error } = await supabase.from("gestionesjj_compromisos").insert(nuevos);
    if (error) return error.message;
  }

  return null;
}

/** Crea una sesión pasada ya finalizada, con la fecha que indique el terapeuta. */
export async function crearSesionManual(pacienteId: string, input: SesionEditableInput) {
  const supabase = getSupabaseClient();
  if (!supabase) return { id: null as string | null, error: "Faltan las variables de Supabase." };

  const { data, error } = await supabase
    .from("gestionesjj_sesiones")
    .insert({
      paciente_id: pacienteId,
      estado: "finalizada",
      modalidad: input.modalidad,
      tema: input.modalidad === "tema_nuevo" ? input.tema : input.tema || null,
      notas: input.notas,
      resumen: input.resumen,
      seguimiento: input.seguimiento,
      resumen_origen: "manual",
      iniciada_at: input.fechaIso,
      finalizada_at: input.fechaIso,
    })
    .select("id")
    .single();

  if (error || !data) return { id: null as string | null, error: error?.message ?? "No se pudo crear la sesión." };

  const syncErr = await syncCompromisos(supabase, data.id as string, pacienteId, input.compromisos, input.tareas);
  return { id: data.id as string, error: syncErr };
}

/** Edita una sesión existente (fecha, contenido y compromisos/tareas). */
export async function editarSesion(sesionId: string, pacienteId: string, input: SesionEditableInput) {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Faltan las variables de Supabase." };

  const { error } = await supabase
    .from("gestionesjj_sesiones")
    .update({
      modalidad: input.modalidad,
      tema: input.modalidad === "tema_nuevo" ? input.tema : input.tema || null,
      notas: input.notas,
      resumen: input.resumen,
      seguimiento: input.seguimiento,
      iniciada_at: input.fechaIso,
      finalizada_at: input.fechaIso,
    })
    .eq("id", sesionId);

  if (error) return { error: error.message };

  const syncErr = await syncCompromisos(supabase, sesionId, pacienteId, input.compromisos, input.tareas);
  return { error: syncErr };
}

/** Asocia una sesion en curso a su cita, para marcarla como atendida al finalizar. */
export async function vincularCitaASesion(sesionId: string, citaId: string) {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Faltan las variables de Supabase." };
  const { error } = await supabase.from("gestionesjj_sesiones").update({ cita_id: citaId }).eq("id", sesionId);
  return { error: error?.message ?? null };
}

/** Guarda las propuestas de la IA de una sesion (p. ej. al marcarlas aplicadas en el plan de tratamiento). */
export async function actualizarPropuestasSesion(sesionId: string, propuestas: PropuestaClinica[]) {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Faltan las variables de Supabase." };
  const { error } = await supabase.from("gestionesjj_sesiones").update({ propuestas_ia: propuestas }).eq("id", sesionId);
  return { error: error?.message ?? null };
}

/**
 * Agrega una tarea (tipo «tarea», al final de la lista) a la sesión en curso del
 * paciente o, si no hay, a la última. Sin sesiones no hace nada (agregada: false).
 * Pensado para acciones secundarias (p. ej. asignar una ficha): quien llama no debe
 * bloquear su flujo si esto falla.
 */
export async function agregarTareaASesionReciente(pacienteId: string, descripcion: string) {
  const supabase = getSupabaseClient();
  if (!supabase) return { agregada: false, sesionId: null as string | null, error: "Faltan las variables de Supabase." };
  const texto = descripcion.trim();
  if (!texto) return { agregada: false, sesionId: null as string | null, error: null };

  const { data: sesiones, error: errSesion } = await supabase
    .from("gestionesjj_sesiones")
    .select("id,estado,iniciada_at")
    .eq("paciente_id", pacienteId)
    .order("iniciada_at", { ascending: false })
    .limit(10);
  if (errSesion) return { agregada: false, sesionId: null as string | null, error: errSesion.message };
  const lista = (sesiones ?? []) as { id: string; estado: string }[];
  // Primero la última sesión ya cerrada: si la tarea se agregara a una sesión en
  // curso abierta en el editor, al guardarla el editor la borraría (sincroniza su lista).
  const sesion = lista.find((x) => x.estado !== "en_curso") ?? lista[0];
  if (!sesion) return { agregada: false, sesionId: null as string | null, error: null };

  const { data: ultimas, error: errOrden } = await supabase
    .from("gestionesjj_compromisos")
    .select("orden")
    .eq("sesion_id", sesion.id)
    .eq("tipo", "tarea")
    .order("orden", { ascending: false })
    .limit(1);
  if (errOrden) return { agregada: false, sesionId: sesion.id, error: errOrden.message };
  const orden = ((ultimas ?? [])[0] as { orden: number } | undefined)?.orden;

  const { error } = await supabase
    .from("gestionesjj_compromisos")
    .insert({ sesion_id: sesion.id, paciente_id: pacienteId, tipo: "tarea", descripcion: texto, orden: (orden ?? -1) + 1 });
  return { agregada: !error, sesionId: sesion.id, error: error?.message ?? null };
}
