import { eliminarArchivosDePaciente } from "./documentos";
import { getSupabaseClient } from "@/lib/supabase";
import { leerParejaVinculada } from "./pareja";
import type { Responsable } from "./consentimiento";
import type { HijoInfo, Moneda, PacienteEstado, PacientePayload, PacienteRow } from "./types";

type RawPaciente = {
  id: string;
  nombre: string;
  telefono: string;
  email: string | null;
  pais: string | null;
  zona_horaria: string | null;
  fecha_nacimiento: string | null;
  genero: string | null;
  ocupacion: string | null;
  escolaridad: string | null;
  estado_civil: string | null;
  direccion: string | null;
  emergencia_nombre: string | null;
  emergencia_telefono: string | null;
  emergencia_relacion: string | null;
  motivo_consulta: string | null;
  antecedentes_medicos: string | null;
  antecedentes_psicologicos: string | null;
  antecedentes_familiares: string | null;
  medicacion_actual: string | null;
  referido_por: string | null;
  notas_generales: string | null;
  tiene_hijos: boolean | null;
  hijos: HijoInfo[] | null;
  vive_solo: boolean | null;
  convive_con: string[] | null;
  convive_otros: string | null;
  horario_trabajo: string | null;
  estado: PacienteEstado;
  created_at: string;
  datos_token: string | null;
  datos_completados_at: string | null;
  consentimiento_aceptado_at: string | null;
  whatsapp_recordatorios: boolean | null;
  tarifa: number | string | null;
  tarifa_moneda: Moneda | null;
  es_menor: boolean | null;
  responsables: Responsable[] | null;
  identificacion: string | null;
};

const PACIENTE_COLUMNS =
  "id,nombre,telefono,email,pais,zona_horaria,fecha_nacimiento,genero,ocupacion,escolaridad,estado_civil,direccion,emergencia_nombre,emergencia_telefono,emergencia_relacion,motivo_consulta,antecedentes_medicos,antecedentes_psicologicos,antecedentes_familiares,medicacion_actual,referido_por,notas_generales,tiene_hijos,hijos,vive_solo,convive_con,convive_otros,horario_trabajo,estado,created_at,datos_token,datos_completados_at,consentimiento_aceptado_at,whatsapp_recordatorios,tarifa,tarifa_moneda,es_menor,responsables,identificacion";

function mapPaciente(row: RawPaciente): PacienteRow {
  return {
    id: row.id,
    nombre: row.nombre,
    telefono: row.telefono,
    email: row.email,
    pais: row.pais,
    zonaHoraria: row.zona_horaria,
    fechaNacimiento: row.fecha_nacimiento,
    genero: row.genero,
    ocupacion: row.ocupacion,
    escolaridad: row.escolaridad,
    estadoCivil: row.estado_civil,
    direccion: row.direccion,
    emergenciaNombre: row.emergencia_nombre,
    emergenciaTelefono: row.emergencia_telefono,
    emergenciaRelacion: row.emergencia_relacion,
    motivoConsulta: row.motivo_consulta,
    antecedentesMedicos: row.antecedentes_medicos,
    antecedentesPsicologicos: row.antecedentes_psicologicos,
    antecedentesFamiliares: row.antecedentes_familiares,
    medicacionActual: row.medicacion_actual,
    referidoPor: row.referido_por,
    notasGenerales: row.notas_generales,
    tieneHijos: row.tiene_hijos,
    hijos: Array.isArray(row.hijos) ? row.hijos : [],
    viveSolo: row.vive_solo,
    conviveCon: Array.isArray(row.convive_con) ? row.convive_con : [],
    conviveOtros: row.convive_otros,
    horarioTrabajo: row.horario_trabajo,
    estado: row.estado,
    createdAt: row.created_at,
    datosToken: row.datos_token,
    datosCompletadosAt: row.datos_completados_at,
    consentimientoAceptadoAt: row.consentimiento_aceptado_at,
    whatsappRecordatorios: row.whatsapp_recordatorios ?? true,
    tarifa: row.tarifa === null || row.tarifa === undefined ? null : Number(row.tarifa),
    tarifaMoneda: row.tarifa_moneda ?? "GTQ",
    esMenor: row.es_menor ?? false,
    responsables: Array.isArray(row.responsables) ? row.responsables : [],
    identificacion: row.identificacion ?? null,
  };
}

export async function fetchPacientes(busqueda?: string) {
  const supabase = getSupabaseClient();
  if (!supabase) return { data: [] as PacienteRow[], error: "Faltan las variables de Supabase." };

  let query = supabase.from("gestionesjj_pacientes").select(PACIENTE_COLUMNS).order("nombre");
  const term = busqueda?.trim();
  if (term) {
    query = query.or(`nombre.ilike.%${term}%,telefono.ilike.%${term}%`);
  }

  const { data, error } = await query;
  if (error) return { data: [] as PacienteRow[], error: error.message };
  return { data: ((data ?? []) as unknown as RawPaciente[]).map(mapPaciente), error: null };
}

export async function fetchPaciente(id: string) {
  const supabase = getSupabaseClient();
  if (!supabase) return { data: null as PacienteRow | null, error: "Faltan las variables de Supabase." };

  const { data, error } = await supabase.from("gestionesjj_pacientes").select(PACIENTE_COLUMNS).eq("id", id).single();
  if (error) return { data: null as PacienteRow | null, error: error.message };
  // «¿Qué le gustaría trabajar?» (migración 066): consulta aparte para no romper el expediente si falta la columna.
  const extra = await supabase.from("gestionesjj_pacientes").select("motivo_paciente").eq("id", id).maybeSingle();
  const motivoPaciente = extra.error ? null : ((extra.data as { motivo_paciente?: string | null } | null)?.motivo_paciente ?? null);
  return { data: { ...mapPaciente(data as unknown as RawPaciente), motivoPaciente }, error: null };
}

export async function upsertPaciente(id: string | null, payload: PacientePayload) {
  const supabase = getSupabaseClient();
  if (!supabase) return { id: null as string | null, error: "Faltan las variables de Supabase." };

  if (id) {
    const { error } = await supabase.from("gestionesjj_pacientes").update(payload).eq("id", id);
    return { id, error: error?.message ?? null };
  }

  const { data, error } = await supabase.from("gestionesjj_pacientes").insert(payload).select("id").single();
  return { id: (data?.id as string | undefined) ?? null, error: error?.message ?? null };
}

export async function setEstadoPaciente(id: string, estado: PacienteEstado) {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Faltan las variables de Supabase." };
  const { error } = await supabase.from("gestionesjj_pacientes").update({ estado }).eq("id", id);
  return { error: error?.message ?? null };
}

export async function deletePaciente(id: string) {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Faltan las variables de Supabase." };
  // Los archivos del expediente (Storage) no se borran en cascada: se quitan antes.
  await eliminarArchivosDePaciente(id);
  const { error } = await supabase.from("gestionesjj_pacientes").delete().eq("id", id);
  return { error: error?.message ?? null };
}

/** Garantiza un token para el enlace de datos generales y lo devuelve. */
export async function ensureDatosToken(id: string, tokenActual: string | null) {
  if (tokenActual) return { token: tokenActual, error: null };
  const supabase = getSupabaseClient();
  if (!supabase) return { token: null as string | null, error: "Faltan las variables de Supabase." };

  const nuevo = crypto.randomUUID();
  const { error } = await supabase.from("gestionesjj_pacientes").update({ datos_token: nuevo }).eq("id", id);
  return { token: error ? null : nuevo, error: error?.message ?? null };
}

/** Reabre el enlace de datos generales para que el paciente lo vuelva a llenar. */
export async function reactivarDatos(id: string) {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Faltan las variables de Supabase." };
  const { error } = await supabase
    .from("gestionesjj_pacientes")
    .update({ datos_completados_at: null })
    .eq("id", id);
  return { error: error?.message ?? null };
}

/**
 * Define (o cambia) la tarifa por sesion del paciente. Las citas ya atendidas o
 * pagadas que aun no tienen monto toman esta tarifa; las que ya tienen monto no
 * cambian (asi el historial de cobros se conserva).
 */
export async function actualizarTarifa(pacienteId: string, tarifa: number | null, moneda: Moneda) {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Faltan las variables de Supabase." };

  const { error } = await supabase
    .from("gestionesjj_pacientes")
    .update({ tarifa, tarifa_moneda: moneda })
    .eq("id", pacienteId);
  if (error) return { error: error.message };

  if (tarifa !== null) {
    const { error: citasError } = await supabase
      .from("gestionesjj_citas")
      .update({ monto: tarifa, moneda })
      .eq("paciente_id", pacienteId)
      .is("monto", null)
      .or("estado.eq.completada,pagada.eq.true");
    if (citasError) return { error: citasError.message };
  }
  return { error: null };
}

/** Cambia solo el motivo de consulta (p. ej. con la versión escrita en la ficha 1.1). */
export async function actualizarMotivoConsulta(pacienteId: string, motivo: string) {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Faltan las variables de Supabase." };
  const limpio = motivo.trim().slice(0, 3000);
  if (!limpio) return { error: "El motivo está vacío." };
  const { error } = await supabase.from("gestionesjj_pacientes").update({ motivo_consulta: limpio }).eq("id", pacienteId);
  return { error: error?.message ?? null };
}

/** Marca (o desmarca) que el paciente es menor de edad. */
export async function marcarMenor(id: string, esMenor: boolean) {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Faltan las variables de Supabase." };
  const { error } = await supabase.from("gestionesjj_pacientes").update({ es_menor: esMenor }).eq("id", id);
  return { error: error?.message ?? null };
}

export type ConsentimientoRow = {
  id: string;
  version: string;
  esMenor: boolean;
  texto: string;
  firmantes: Responsable[];
  asentimientoMenor: boolean | null;
  declaraTutela: boolean | null;
  aceptadoAt: string;
};

/** Historial de consentimientos aceptados por el paciente (o sus padres), del mas reciente al mas antiguo. */
export async function fetchConsentimientos(pacienteId: string) {
  const supabase = getSupabaseClient();
  if (!supabase) return { data: [] as ConsentimientoRow[], error: "Faltan las variables de Supabase." };
  const { data, error } = await supabase
    .from("gestionesjj_consentimientos")
    .select("id,version,es_menor,texto,firmantes,asentimiento_menor,declara_tutela,aceptado_at")
    .eq("paciente_id", pacienteId)
    .order("aceptado_at", { ascending: false });
  if (error) return { data: [] as ConsentimientoRow[], error: error.message };
  type Raw = {
    id: string;
    version: string;
    es_menor: boolean;
    texto: string;
    firmantes: Responsable[] | null;
    asentimiento_menor: boolean | null;
    declara_tutela: boolean | null;
    aceptado_at: string;
  };
  return {
    data: ((data ?? []) as Raw[]).map((r) => ({
      id: r.id,
      version: r.version,
      esMenor: r.es_menor,
      texto: r.texto,
      firmantes: Array.isArray(r.firmantes) ? r.firmantes : [],
      asentimientoMenor: r.asentimiento_menor,
      declaraTutela: r.declara_tutela,
      aceptadoAt: r.aceptado_at,
    })),
    error: null,
  };
}

/** Pareja enlazada al expediente (null si no hay). */
export async function fetchParejaVinculada(pacienteId: string) {
  const supabase = getSupabaseClient();
  return supabase ? leerParejaVinculada(supabase, pacienteId) : null;
}

/** Quita el enlace entre los dos expedientes. Devuelve el error, si hubo. */
export async function desvincularPareja(pacienteId: string) {
  const supabase = getSupabaseClient();
  if (!supabase) return "Faltan las variables de Supabase.";
  const { error } = await supabase.from("gestionesjj_pacientes").update({ pareja_id: null }).or(`id.eq.${pacienteId},pareja_id.eq.${pacienteId}`);
  return error?.message ?? null;
}
