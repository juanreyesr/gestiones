// Tipos de aviso de Telegram, compartidos entre el servidor y el panel.

export type TipoNotificacion =
  | "citas_solicitudes"
  | "reservas_google"
  | "citas_recordatorio"
  | "citas_canceladas"
  | "pacientes_inactivos"
  | "registros_sin_anotar"
  | "google_recordatorio"
  | "supervision_recordatorio"
  | "control_revision_avisos"
  | "whatsapp_respuestas"
  | "estudiantes_mensajes"
  | "estudiantes_entregas"
  | "cursos_solicitudes"
  | "encuestas_respuestas"
  | "evaluaciones_respuestas"
  | "pagos_paypal"
  | "cumpleanos_pacientes"
  | "cumpleanos_docentes"
  | "cumpleanos_estudiantes"
  | "resumen_diario"
  | "respaldo_mensual"
  | "datos_completados"
  | "datos_pendientes"
  | "cas_preinscripciones"
  | "leads_upana"
  | "tests_ventas"
  | "tests_alertas"
  | "calendario_academico";

export const NOTIFICACIONES: { id: TipoNotificacion; etiqueta: string; porDefecto: boolean }[] = [
  { id: "citas_solicitudes", etiqueta: "Solicitudes de cita (Clínica)", porDefecto: true },
  { id: "reservas_google", etiqueta: "Reservas de Calendly u otros sistemas (vía Google Calendar)", porDefecto: true },
  { id: "citas_recordatorio", etiqueta: "Recordatorio 1 hora antes de cada cita", porDefecto: true },
  {
    id: "citas_canceladas",
    etiqueta: "Cita cancelada desde el panel, con botón para avisarle al paciente por WhatsApp (y el enlace para reprogramar)",
    porDefecto: true,
  },
  { id: "google_recordatorio", etiqueta: "Aviso 1 hora antes de mis compromisos de Google Calendar", porDefecto: true },
  { id: "supervision_recordatorio", etiqueta: "Recordatorio 5 minutos antes de cada supervisión docente", porDefecto: true },
  {
    id: "control_revision_avisos",
    etiqueta: "Control de revisión: evaluaciones pendientes y felicitaciones (7:00 p. m. del día límite y lunes siguiente)",
    porDefecto: true,
  },
  { id: "whatsapp_respuestas", etiqueta: "Respuestas de pacientes al recordatorio de WhatsApp (confirmar / reprogramar)", porDefecto: true },
  { id: "estudiantes_mensajes", etiqueta: "Mensajes de estudiantes", porDefecto: true },
  { id: "estudiantes_entregas", etiqueta: "Entregas de tareas", porDefecto: true },
  { id: "cursos_solicitudes", etiqueta: "Solicitudes de inscripción a cursos", porDefecto: true },
  { id: "pagos_paypal", etiqueta: "Pagos de consultas recibidos por PayPal", porDefecto: true },
  { id: "encuestas_respuestas", etiqueta: "Respuestas de encuestas", porDefecto: false },
  {
    id: "evaluaciones_respuestas",
    etiqueta: "Evaluaciones respondidas por pacientes (con alerta si marcan la pregunta de seguridad o escriben algo de riesgo en «Mi espacio»)",
    porDefecto: true,
  },
  { id: "cumpleanos_pacientes", etiqueta: "Cumpleaños de pacientes, con botón para felicitarlos por WhatsApp (7:00 a. m.)", porDefecto: true },
  {
    id: "cumpleanos_docentes",
    etiqueta: "Cumpleaños de docentes, con botón para felicitarlos por WhatsApp (7:00 a. m.; también una semana antes)",
    porDefecto: true,
  },
  {
    id: "cumpleanos_estudiantes",
    etiqueta: "Cumpleaños de estudiantes de la semana (lunes 7:00 a. m.)",
    porDefecto: true,
  },
  { id: "datos_completados", etiqueta: "Paciente completó sus datos generales y firmó el consentimiento", porDefecto: true },
  {
    id: "datos_pendientes",
    etiqueta: "Un día antes de la cita: pacientes sin datos generales ni consentimiento, con mensaje de WhatsApp listo (7:00 a. m.)",
    porDefecto: true,
  },
  { id: "cas_preinscripciones", etiqueta: "CAS (Centro de Atención en Salud): nueva preinscripción de un estudiante desde el formulario público", porDefecto: true },
  {
    id: "leads_upana",
    etiqueta: "UPANA Leads: nuevo interesado registrado en el formulario público (con botones para ver su ficha y escribirle por WhatsApp)",
    porDefecto: true,
  },
  { id: "tests_ventas", etiqueta: "Tests en línea: venta de un test o reevaluación (PayPal o tarjeta)", porDefecto: true },
  { id: "tests_alertas", etiqueta: "Tests en línea: alerta si alguien marca la pregunta de seguridad (riesgo)", porDefecto: true },
  {
    id: "calendario_academico",
    etiqueta: "Calendario académico (Coordinación): resumen de la semana cada lunes, aviso una semana antes y el mismo día de clases, evaluaciones, ingreso de notas y límites (7:00 a. m.)",
    porDefecto: true,
  },
  {
    id: "pacientes_inactivos",
    etiqueta: "Pacientes que pasan a inactivos (3 meses sin sesión, 7:00 a. m.) y los que regresan al aprobarles una cita",
    porDefecto: true,
  },
  {
    id: "registros_sin_anotar",
    etiqueta: "Pacientes que dejaron de anotar en «Mi espacio», con botón para recordárselo por WhatsApp (7:00 a. m.; solo donde lo actives en el expediente)",
    porDefecto: true,
  },
  { id: "resumen_diario", etiqueta: "Resumen diario (7:00 a. m.)", porDefecto: true },
  { id: "respaldo_mensual", etiqueta: "Recordatorio para descargar el respaldo de datos (día 1 de cada mes, 7:00 a. m.)", porDefecto: true },
];

export type Preferencias = Record<TipoNotificacion, boolean>;
