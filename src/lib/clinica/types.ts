import type { Responsable } from "./consentimiento";
import type { ParejaSolicitud } from "./pareja";

export type PacienteEstado = "activo" | "inactivo" | "alta";
export type SesionEstado = "en_curso" | "finalizada";
export type SesionModalidad = "seguimiento" | "tema_nuevo";
export type ResumenOrigen = "ia" | "manual";
export type CompromisoTipo = "compromiso" | "tarea";
export type CitaEstado = "pendiente" | "confirmada" | "completada" | "cancelada" | "no_asistio";
export type CitaOrigen = "interna" | "publica";
export type CitaModalidad = "presencial" | "virtual";
export type SolicitudEstado = "pendiente" | "aprobada" | "rechazada" | "expirada";
export type GcalSyncStatus = "sincronizada" | "pendiente" | "error" | "no_configurado";

export type HijoInfo = { nombre: string; edad: string };

export const CONVIVE_OPCIONES = [
  "Pareja",
  "Padres",
  "Hijos",
  "Hermanos",
  "Abuelos",
  "Tíos",
  "Amigos",
  "Otros",
] as const;

export type Moneda = "GTQ" | "USD";

export type PacienteRow = {
  id: string;
  nombre: string;
  telefono: string;
  email: string | null;
  /** ISO (GT, HN, ES...). null = se deduce del "+codigo" del telefono o Guatemala. */
  pais: string | null;
  /** Zona IANA. null = la principal del pais. */
  zonaHoraria: string | null;
  fechaNacimiento: string | null;
  genero: string | null;
  ocupacion: string | null;
  escolaridad: string | null;
  estadoCivil: string | null;
  direccion: string | null;
  emergenciaNombre: string | null;
  emergenciaTelefono: string | null;
  emergenciaRelacion: string | null;
  motivoConsulta: string | null;
  /** «¿Qué le gustaría trabajar?» de la hoja de datos generales (migración 066; ausente si no está aplicada). */
  motivoPaciente?: string | null;
  antecedentesMedicos: string | null;
  antecedentesPsicologicos: string | null;
  antecedentesFamiliares: string | null;
  medicacionActual: string | null;
  referidoPor: string | null;
  notasGenerales: string | null;
  tieneHijos: boolean | null;
  hijos: HijoInfo[];
  viveSolo: boolean | null;
  conviveCon: string[];
  conviveOtros: string | null;
  horarioTrabajo: string | null;
  estado: PacienteEstado;
  createdAt: string;
  datosToken: string | null;
  datosCompletadosAt: string | null;
  consentimientoAceptadoAt: string | null;
  /** Recibe el recordatorio automatico de WhatsApp 24 h antes de cada cita. */
  whatsappRecordatorios: boolean;
  /** Tarifa por sesion de este paciente (null = sin definir). */
  tarifa: number | null;
  tarifaMoneda: Moneda;
  /** Lo marca el psicologo: adapta la hoja de datos y el consentimiento a padres o tutores. */
  esMenor: boolean;
  /** Padres o tutores que firmaron el consentimiento (si es menor). */
  responsables: Responsable[];
  /** Documento de identificacion del paciente adulto. */
  identificacion: string | null;
};

export type PacientePayload = {
  nombre: string;
  telefono: string;
  email?: string | null;
  pais?: string | null;
  zona_horaria?: string | null;
  fecha_nacimiento?: string | null;
  genero?: string | null;
  ocupacion?: string | null;
  escolaridad?: string | null;
  estado_civil?: string | null;
  direccion?: string | null;
  emergencia_nombre?: string | null;
  emergencia_telefono?: string | null;
  emergencia_relacion?: string | null;
  motivo_consulta?: string | null;
  antecedentes_medicos?: string | null;
  antecedentes_psicologicos?: string | null;
  antecedentes_familiares?: string | null;
  medicacion_actual?: string | null;
  referido_por?: string | null;
  notas_generales?: string | null;
  tiene_hijos?: boolean | null;
  hijos?: HijoInfo[];
  vive_solo?: boolean | null;
  convive_con?: string[];
  convive_otros?: string | null;
  horario_trabajo?: string | null;
  estado?: PacienteEstado;
  whatsapp_recordatorios?: boolean;
  es_menor?: boolean;
  identificacion?: string | null;
};

export type CompromisoRow = {
  id: string;
  sesionId: string;
  pacienteId: string;
  tipo: CompromisoTipo;
  descripcion: string;
  cumplido: boolean;
  cumplidoEnSesionId: string | null;
  /** Cuándo se marcó «ya no aplica» (migración 083). Deja de estar pendiente sin contar como cumplido. */
  noAplicaAt: string | null;
  /** «Mi espacio» (migración 086): cuándo se compartió con el paciente y cuándo lo marcó como hecho. */
  compartidoAt?: string | null;
  pacienteHechoAt?: string | null;
  creadoAt: string;
  orden: number;
};

/** Propuesta clinica sugerida por la IA y guardada en el historial de la sesion. */
export type PropuestaClinica = {
  tipo: "tecnica" | "terapia" | "evaluacion";
  nombre: string;
  justificacion: string;
  /** Seguimiento en el plan de tratamiento (sin valor = pendiente). */
  estado?: "pendiente" | "aplicada" | "descartada";
  /** Fecha (ISO) en que se marco como aplicada o descartada. */
  estadoAt?: string | null;
};

export type SesionRow = {
  id: string;
  pacienteId: string;
  citaId: string | null;
  estado: SesionEstado;
  modalidad: SesionModalidad | null;
  tema: string | null;
  notas: string | null;
  resumen: string | null;
  seguimiento: string | null;
  resumenOrigen: ResumenOrigen | null;
  iniciadaAt: string;
  finalizadaAt: string | null;
  compromisos: CompromisoRow[];
  propuestasIa: PropuestaClinica[];
};

export type CitaRow = {
  id: string;
  pacienteId: string | null;
  pacienteNombre: string | null;
  contactoNombre: string | null;
  contactoTelefono: string | null;
  contactoEmail: string | null;
  inicio: string;
  fin: string;
  estado: CitaEstado;
  origen: CitaOrigen;
  modalidad: CitaModalidad | null;
  motivo: string | null;
  notas: string | null;
  motivoEstado: string | null;
  gcalEventId: string | null;
  gcalSyncStatus: GcalSyncStatus | null;
  pagada: boolean;
  pagadaAt: string | null;
  /** Monto de la cita; se copia de la tarifa del paciente al atenderla o pagarla. */
  monto: number | null;
  moneda: Moneda | null;
  /** Lo que entregó realmente el paciente (null = pagó justo lo que le tocaba). */
  montoPagado: number | null;
  /** Cita de pareja (juntos): la otra persona. El cobro es solo de `pacienteId`. */
  pareja?: ParejaCita | null;
};

/** `pacienteId` null: solo quedó el nombre, sin expediente. */
export type ParejaCita = { nombre: string; pacienteId: string | null };

export type SolicitudRow = {
  id: string;
  nombre: string;
  telefono: string;
  email: string | null;
  motivo: string | null;
  inicio: string;
  fin: string;
  estado: SolicitudEstado;
  pacienteId: string | null;
  citaId: string | null;
  createdAt: string;
  yaEsPaciente: boolean;
  primeraSesion: boolean;
  darSeguimiento: boolean;
  modalidad: "presencial" | "virtual" | null;
  necesitaUbicacion: boolean;
  pareja?: ParejaSolicitud | null;
};

export type RangoHorario = { inicio: string; fin: string };

export type HorarioSemanal = Record<string, RangoHorario[]>;

export type DisponibilidadConfig = {
  id: string | null;
  zonaHoraria: string;
  duracionMin: number;
  bufferMin: number;
  antelacionMinHoras: number;
  antelacionMaxDias: number;
  agendamientoPublico: boolean;
  horarioSemanal: HorarioSemanal;
  consentimientoTexto: string;
  direccionConsultorio: string;
  ubicacionMapsUrl: string;
};

export const PACIENTE_ESTADOS: { value: PacienteEstado; label: string }[] = [
  { value: "activo", label: "Activo" },
  { value: "inactivo", label: "Inactivo" },
  { value: "alta", label: "Alta terapéutica" },
];

export const CITA_ESTADOS: { value: CitaEstado; label: string }[] = [
  { value: "pendiente", label: "Pendiente" },
  { value: "confirmada", label: "Confirmada" },
  { value: "completada", label: "Completada" },
  { value: "cancelada", label: "Cancelada" },
  { value: "no_asistio", label: "No asistió" },
];
