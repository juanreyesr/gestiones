// Calendario académico (UPANA) para la coordinación.
//
// Los eventos viven en la tabla gestionesjj_calendario_academico (migración 079),
// editable en /admin → Coordinación → Calendario académico, donde también se
// sube el calendario de cada año desde la imagen que envía la universidad.
// EVENTOS_2027 es la copia de respaldo del calendario 2027 (imagen de la tabla
// oficial): se usa mientras la tabla no exista o esté vacía. Las fechas viajan
// como "YYYY-MM-DD" y se interpretan en la hora de Guatemala.

export type Trimestre = 1 | 2 | 3;
export type Modalidad = "entre_semana" | "fin_de_semana" | "general";

export type TipoEventoAcademico =
  | "inicio_clases"
  | "bienvenida"
  | "inscripcion"
  | "pago_matricula"
  | "cambio_asignaciones"
  | "asignaciones_especiales"
  | "asignaciones_internas"
  | "limpieza_matricula"
  | "grupos_formacion"
  | "parciales"
  | "notas_parciales"
  | "finales"
  | "notas_finales"
  | "capp"
  | "extraordinarias"
  | "notas_extraordinarias"
  | "capp_extraordinarias"
  | "asueto"
  | "otro";

export type EventoAcademico = {
  /** Año del calendario (el del documento), aunque el evento caiga en enero del siguiente. */
  anio: number;
  trimestre: Trimestre;
  tipo: TipoEventoAcademico;
  modalidad: Modalidad;
  desde: string;
  hasta: string;
  /** Nombre propio (obligatorio para «otro»; opcional para renombrar un tipo). */
  nombre?: string | null;
};

export const TIPOS_EVENTO: Record<TipoEventoAcademico, { nombre: string; emoji: string; clave: boolean }> = {
  inicio_clases: { nombre: "Inicio de clases", emoji: "🎒", clave: true },
  bienvenida: { nombre: "Bienvenida a estudiantes de primer ingreso", emoji: "👋", clave: true },
  inscripcion: { nombre: "Inscripción ordinaria (asignación de cursos)", emoji: "📝", clave: true },
  pago_matricula: { nombre: "Último día para pago de matrícula", emoji: "💳", clave: false },
  cambio_asignaciones: { nombre: "Límite para cambio de asignaciones y retiro de ciclo", emoji: "🔁", clave: false },
  asignaciones_especiales: {
    nombre: "Límite de envío de gestiones de asignaciones especiales (extraordinarias)",
    emoji: "📨",
    clave: false,
  },
  asignaciones_internas: { nombre: "Límite de asignaciones internas en atención a casos especiales (RCA)", emoji: "📌", clave: false },
  limpieza_matricula: { nombre: "Limpieza de matrícula", emoji: "🧹", clave: false },
  grupos_formacion: { nombre: "Límite para confirmar grupos en formación", emoji: "👥", clave: false },
  parciales: { nombre: "Evaluaciones parciales", emoji: "📝", clave: true },
  notas_parciales: { nombre: "Ingreso de notas parciales al sistema", emoji: "⌨️", clave: true },
  finales: { nombre: "Evaluaciones finales", emoji: "🎓", clave: true },
  notas_finales: { nombre: "Ingreso de notas de zona y finales al sistema", emoji: "⌨️", clave: true },
  capp: { nombre: "CAPP (paso de notas a historial), proyecciones y cargo de matrícula", emoji: "🗂️", clave: false },
  extraordinarias: { nombre: "Evaluaciones extraordinarias", emoji: "🧾", clave: true },
  notas_extraordinarias: { nombre: "Ingreso de notas extraordinarias al sistema", emoji: "⌨️", clave: true },
  capp_extraordinarias: {
    nombre: "CAPP, proyecciones, cambio de estatus y cargo de matrícula (extraordinarias)",
    emoji: "🗂️",
    clave: false,
  },
  asueto: { nombre: "Suspensión de clases por asueto y fiestas patronales según región", emoji: "🏖️", clave: true },
  otro: { nombre: "Otro evento", emoji: "📌", clave: true },
};

export const TIPOS_ORDEN = Object.keys(TIPOS_EVENTO) as TipoEventoAcademico[];
export const MODALIDADES: Modalidad[] = ["general", "entre_semana", "fin_de_semana"];

const NOMBRE_TRIMESTRE: Record<Trimestre, string> = { 1: "Primer trimestre", 2: "Segundo trimestre", 3: "Tercer trimestre" };

export const nombreTrimestre = (trimestre: Trimestre) => NOMBRE_TRIMESTRE[trimestre];

export const ETIQUETA_MODALIDAD: Record<Modalidad, string> = {
  entre_semana: "entre semana",
  fin_de_semana: "fin de semana",
  general: "",
};

type Fila = [TipoEventoAcademico, Modalidad, string, string?];

function trimestre(anio: number, numero: Trimestre, filas: Fila[]): EventoAcademico[] {
  return filas.map(([tipo, modalidad, desde, hasta]) => ({
    anio,
    trimestre: numero,
    tipo,
    modalidad,
    desde,
    hasta: hasta ?? desde,
  }));
}

/** Calendario académico 2027 (el tercer trimestre termina en enero de 2028). */
export const EVENTOS_2027: EventoAcademico[] = [
  ...trimestre(2027, 1, [
    ["inicio_clases", "entre_semana", "2027-01-25"],
    ["inicio_clases", "fin_de_semana", "2027-01-23", "2027-01-24"],
    ["bienvenida", "general", "2027-01-23"],
    ["inscripcion", "general", "2027-01-04", "2027-02-12"],
    ["pago_matricula", "general", "2027-02-11"],
    ["cambio_asignaciones", "general", "2027-02-12"],
    ["asignaciones_especiales", "general", "2027-02-16"],
    ["asignaciones_internas", "general", "2027-02-19"],
    ["limpieza_matricula", "general", "2027-02-13"],
    ["grupos_formacion", "general", "2027-02-12"],
    ["parciales", "entre_semana", "2027-03-08", "2027-03-12"],
    ["parciales", "fin_de_semana", "2027-03-13", "2027-03-14"],
    ["notas_parciales", "general", "2027-03-08", "2027-03-19"],
    ["asueto", "general", "2027-03-22", "2027-03-28"],
    ["finales", "entre_semana", "2027-04-26", "2027-04-30"],
    ["finales", "fin_de_semana", "2027-04-24", "2027-04-25"],
    ["notas_finales", "general", "2027-04-24", "2027-05-07"],
    ["capp", "general", "2027-05-08", "2027-05-12"],
    ["extraordinarias", "general", "2027-05-14", "2027-05-19"],
    ["notas_extraordinarias", "general", "2027-05-15", "2027-05-21"],
    ["capp_extraordinarias", "general", "2027-05-22", "2027-05-25"],
  ]),
  ...trimestre(2027, 2, [
    ["inicio_clases", "entre_semana", "2027-05-17", "2027-05-21"],
    ["inicio_clases", "fin_de_semana", "2027-05-22", "2027-05-23"],
    ["inscripcion", "general", "2027-05-13", "2027-06-01"],
    ["pago_matricula", "general", "2027-05-31"],
    ["cambio_asignaciones", "general", "2027-06-01"],
    ["asignaciones_especiales", "general", "2027-06-04"],
    ["asignaciones_internas", "general", "2027-06-08"],
    ["limpieza_matricula", "general", "2027-06-02"],
    ["grupos_formacion", "general", "2027-06-01"],
    ["asueto", "general", "2027-06-28"],
    ["parciales", "entre_semana", "2027-07-05", "2027-07-09"],
    ["parciales", "fin_de_semana", "2027-07-10", "2027-07-11"],
    ["notas_parciales", "general", "2027-07-05", "2027-07-16"],
    ["finales", "entre_semana", "2027-08-09", "2027-08-13"],
    ["finales", "fin_de_semana", "2027-08-14", "2027-08-15"],
    ["notas_finales", "general", "2027-08-09", "2027-08-20"],
    ["capp", "general", "2027-08-23", "2027-08-26"],
    ["extraordinarias", "general", "2027-08-28", "2027-09-01"],
    ["notas_extraordinarias", "general", "2027-08-27", "2027-09-03"],
    ["capp_extraordinarias", "general", "2027-09-04", "2027-09-07"],
  ]),
  ...trimestre(2027, 3, [
    ["inicio_clases", "entre_semana", "2027-08-30"],
    ["inicio_clases", "fin_de_semana", "2027-09-04", "2027-09-05"],
    ["inscripcion", "general", "2027-08-27", "2027-09-14"],
    ["pago_matricula", "general", "2027-09-13"],
    ["cambio_asignaciones", "general", "2027-09-14"],
    ["asignaciones_especiales", "general", "2027-09-17"],
    ["asignaciones_internas", "general", "2027-09-21"],
    ["limpieza_matricula", "general", "2027-09-16"],
    ["grupos_formacion", "general", "2027-09-14"],
    ["asueto", "general", "2027-09-15"],
    ["parciales", "entre_semana", "2027-10-11", "2027-10-15"],
    ["parciales", "fin_de_semana", "2027-10-16", "2027-10-17"],
    ["notas_parciales", "general", "2027-10-11", "2027-10-22"],
    ["asueto", "general", "2027-10-20"],
    ["asueto", "general", "2027-11-01"],
    ["finales", "entre_semana", "2027-11-22", "2027-11-26"],
    ["finales", "fin_de_semana", "2027-11-27", "2027-11-28"],
    ["notas_finales", "general", "2027-11-22", "2027-12-03"],
    ["capp", "general", "2027-12-06", "2027-12-09"],
    ["extraordinarias", "general", "2028-01-08", "2028-01-11"],
    ["notas_extraordinarias", "general", "2028-01-13"],
    ["capp_extraordinarias", "general", "2028-01-14", "2028-01-17"],
  ]),
].sort(ordenarEventos);

export function ordenarEventos(a: EventoAcademico, b: EventoAcademico) {
  return a.desde.localeCompare(b.desde) || a.hasta.localeCompare(b.hasta);
}

export const nombreEvento = (e: Pick<EventoAcademico, "tipo" | "nombre">) => e.nombre?.trim() || TIPOS_EVENTO[e.tipo].nombre;

const escaparHtml = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// ============================================================
// Fechas (hora de Guatemala, UTC-6 todo el año)
// ============================================================

const ZONA = "America/Guatemala";
const mediodia = (ymd: string) => new Date(`${ymd}T12:00:00-06:00`);
const fmt = (opciones: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("es-GT", { timeZone: ZONA, ...opciones });
const DIA_SEMANA = fmt({ weekday: "long" });
const DIA = fmt({ day: "numeric" });
const MES = fmt({ month: "long" });

export function sumarDiasYmd(ymd: string, dias: number) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: ZONA }).format(new Date(mediodia(ymd).getTime() + dias * 86_400_000));
}

function partes(ymd: string) {
  const fecha = mediodia(ymd);
  return { semana: DIA_SEMANA.format(fecha), dia: DIA.format(fecha), mes: MES.format(fecha), anio: ymd.slice(0, 4) };
}

/**
 * "lunes 25 de enero", "lunes 8 al viernes 12 de marzo",
 * "sábado 24 de abril al viernes 7 de mayo". El año solo se escribe si no es
 * el del calendario (p. ej. las extraordinarias de enero de 2028).
 */
export function textoRango(desde: string, hasta: string, anioBase = 2027) {
  const a = partes(desde);
  const b = partes(hasta);
  const anio = (p: ReturnType<typeof partes>) => (Number(p.anio) !== anioBase ? ` de ${p.anio}` : "");
  if (desde === hasta) return `${a.semana} ${a.dia} de ${a.mes}${anio(a)}`;
  if (a.mes === b.mes && a.anio === b.anio) return `${a.semana} ${a.dia} al ${b.semana} ${b.dia} de ${b.mes}${anio(b)}`;
  const anioA = a.anio !== b.anio ? anio(a) : "";
  return `${a.semana} ${a.dia} de ${a.mes}${anioA} al ${b.semana} ${b.dia} de ${b.mes}${anio(b)}`;
}

export function lineaEvento(evento: EventoAcademico, conNombre = true) {
  const tipo = TIPOS_EVENTO[evento.tipo];
  const modalidad = ETIQUETA_MODALIDAD[evento.modalidad];
  const cuando = textoRango(evento.desde, evento.hasta, evento.anio);
  const prefijo = conNombre ? `${tipo.emoji} ${escaparHtml(nombreEvento(evento))}` : "";
  const detalle = modalidad ? `<i>${modalidad}</i>: ${cuando}` : cuando;
  return conNombre ? `${prefijo} — ${detalle}` : detalle;
}

// ============================================================
// Consultas (todas reciben la lista de eventos: de la tabla o EVENTOS_2027)
// ============================================================

const diasEntre = (a: string, b: string) => Math.round((mediodia(b).getTime() - mediodia(a).getTime()) / 86_400_000);

/**
 * Trimestre en curso o el próximo: el primero cuyas evaluaciones finales aún
 * no terminan (o, si no tiene finales cargadas, su último evento).
 */
export function trimestreActual(eventos: EventoAcademico[], hoy: string): { anio: number; trimestre: Trimestre } | null {
  const fin = new Map<string, { finales: string | null; ultimo: string }>();
  for (const e of eventos) {
    const clave = `${e.anio}-${e.trimestre}`;
    const actual = fin.get(clave) ?? { finales: null, ultimo: e.hasta };
    if (e.hasta > actual.ultimo) actual.ultimo = e.hasta;
    if (e.tipo === "finales" && (!actual.finales || e.hasta > actual.finales)) actual.finales = e.hasta;
    fin.set(clave, actual);
  }
  const siguiente = [...fin.entries()]
    .map(([clave, f]) => [clave, f.finales ?? f.ultimo] as const)
    .sort((x, y) => x[1].localeCompare(y[1]))
    .find(([, h]) => h >= hoy);
  if (!siguiente) return null;
  const [anio, numero] = siguiente[0].split("-").map(Number);
  return { anio, trimestre: numero as Trimestre };
}

/** Año del calendario que corresponde a hoy (el en curso, o el último cargado). */
export function anioVigente(eventos: EventoAcademico[], hoy: string) {
  return trimestreActual(eventos, hoy)?.anio ?? Math.max(...eventos.map((e) => e.anio), Number(hoy.slice(0, 4)));
}

export function aniosDisponibles(eventos: EventoAcademico[]) {
  return [...new Set(eventos.map((e) => e.anio))].sort();
}

export function eventosDelTrimestre(eventos: EventoAcademico[], anio: number, numero: Trimestre) {
  return eventos.filter((e) => e.anio === anio && e.trimestre === numero);
}

/** Eventos que siguen vigentes o empiezan en los próximos `dias` días. */
export function proximosEventos(eventos: EventoAcademico[], hoy: string, dias: number) {
  const limite = sumarDiasYmd(hoy, dias);
  return eventos.filter((e) => e.hasta >= hoy && e.desde <= limite);
}

export function eventosEnFecha(eventos: EventoAcademico[], ymd: string) {
  return eventos.filter((e) => e.desde <= ymd && e.hasta >= ymd);
}

// ============================================================
// Preguntas en lenguaje natural (Telegram)
// ============================================================

const normalizar = (texto: string) => texto.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

// El orden importa: lo más específico primero ("notas de parciales" no es "parciales").
const PATRONES: [RegExp, TipoEventoAcademico[]][] = [
  // Los nombres de trámites pueden mencionar «extraordinarias» o «notas»;
  // reconocerlos antes de las evaluaciones y del ingreso de calificaciones.
  [/asignaciones? especiales/, ["asignaciones_especiales"]],
  [/asignaciones? internas|\brca\b|casos especiales/, ["asignaciones_internas"]],
  [/\bcapp\b.*extraordinari|extraordinari.*\bcapp\b|proyecciones.*extraordinari|extraordinari.*proyecciones/, ["capp_extraordinarias"]],
  [/paso de notas a historial/, ["capp"]],
  [/\bcapp\b|proyecciones|historial/, ["capp", "capp_extraordinarias"]],
  [/notas?.{0,25}extraordinari|ingreso.{0,25}extraordinari/, ["notas_extraordinarias"]],
  [/notas?.{0,25}parcial|ingreso.{0,25}parcial/, ["notas_parciales"]],
  [/notas?.{0,25}(final|zona)|ingreso.{0,25}final/, ["notas_finales"]],
  [/ingreso de notas|subir notas|notas al sistema|\bnotas\b/, ["notas_parciales", "notas_finales", "notas_extraordinarias"]],
  [/extraordinari|recuperaci/, ["extraordinarias"]],
  [/parcial/, ["parciales"]],
  [/finales|examen(es)? final|evaluacion(es)? final/, ["finales"]],
  [/bienvenida|primer ingreso|nuevo ingreso/, ["bienvenida"]],
  [/(inicio|inician|inicia|comienza|comienzan|empieza|empiezan|arranca|arrancan|entrada).{0,30}clases|clases.{0,30}(inicio|inician|comienza|empieza|arranca)/, ["inicio_clases"]],
  [/inscripci|asignacion de cursos/, ["inscripcion"]],
  [/pago.{0,20}matricula|pagar.{0,20}matricula/, ["pago_matricula"]],
  [/limpieza/, ["limpieza_matricula"]],
  [/retiro|cambio de asignaci/, ["cambio_asignaciones"]],
  [/grupos? en formacion/, ["grupos_formacion"]],
  [/asueto|feriado|fiestas? patronal|suspension de clases|no hay clases|hay clases/, ["asueto"]],
  [/\bclases\b/, ["inicio_clases"]],
];

export type PreguntaCalendario = {
  tipos: TipoEventoAcademico[];
  trimestre: Trimestre | null;
  fecha: string | null;
  anio: number | null;
};

function trimestreEnTexto(t: string): Trimestre | null {
  if (/\b(primer|primero|1er|1ro|1)\s*(trimestre|ciclo)|(trimestre|ciclo)\s*(1|uno)\b/.test(t)) return 1;
  if (/\b(segundo|2do|2)\s*(trimestre|ciclo)|(trimestre|ciclo)\s*(2|dos)\b/.test(t)) return 2;
  if (/\b(tercer|tercero|3er|3ro|3)\s*(trimestre|ciclo)|(trimestre|ciclo)\s*(3|tres)\b/.test(t)) return 3;
  return null;
}

/**
 * Reconoce preguntas por el calendario académico: "¿cuándo comienzan las
 * clases del primer trimestre?", "parciales del 2.º trimestre 2028", "¿hay
 * clases el 15/09?". Devuelve null si el mensaje no es sobre el calendario.
 */
export function preguntaCalendarioAcademico(texto: string): PreguntaCalendario | null {
  const t = normalizar(texto);
  const trimestre = trimestreEnTexto(t);
  const tipos = PATRONES.find(([patron]) => patron.test(t))?.[1] ?? [];
  const general = /calendario academico|\btrimestre|ciclo academico/.test(t);
  if (!tipos.length && !general && trimestre === null) return null;

  let fecha: string | null = null;
  const f = t.match(/\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?\b/);
  if (f) {
    // Sin año: se resuelve con el calendario vigente al responder.
    const anio = f[3] ? (f[3].length === 2 ? `20${f[3]}` : f[3]) : "0000";
    fecha = `${anio}-${f[2].padStart(2, "0")}-${f[1].padStart(2, "0")}`;
  }
  const anio = t.replace(f?.[0] ?? "", "").match(/\b(20\d{2})\b/);
  return { tipos, trimestre, fecha, anio: anio ? Number(anio[1]) : null };
}

/** Respuesta en HTML de Telegram a una pregunta por el calendario. */
export function responderCalendario(eventos: EventoAcademico[], pregunta: PreguntaCalendario, hoy: string): string {
  if (!eventos.length) return "Todavía no hay un calendario académico cargado. Súbelo en /admin → Coordinación → Calendario académico.";
  const { tipos, trimestre: numero } = pregunta;
  const anios = aniosDisponibles(eventos);
  const anio = pregunta.anio ?? anioVigente(eventos, hoy);
  if (!anios.includes(anio)) {
    return `No tengo cargado el calendario académico ${anio}. Disponibles: ${anios.join(", ")}. Puedes subirlo en /admin → Coordinación → Calendario académico.`;
  }
  const delAnio = eventos.filter((e) => e.anio === anio);

  if (pregunta.fecha) {
    let fecha = pregunta.fecha;
    if (fecha.startsWith("0000")) {
      // Sin año: la próxima vez que cae esa fecha (desde hoy), igual que la agenda.
      const mmdd = fecha.slice(4);
      fecha = `${hoy.slice(0, 4)}${mmdd}`;
      if (fecha < hoy) fecha = `${Number(hoy.slice(0, 4)) + 1}${mmdd}`;
    }
    if (Number.isNaN(mediodia(fecha).getTime())) return "No reconocí esa fecha. Escríbela como 15/09 o 15/09/2027.";
    const enFecha = eventosEnFecha(eventos, fecha);
    const titulo = `📅 <b>${textoRango(fecha, fecha, Number(hoy.slice(0, 4)))}</b> en el calendario académico`;
    if (!enFecha.length) return `${titulo}\nNo hay eventos ni suspensiones registrados ese día.`;
    return [titulo, ...enFecha.map((e) => `• ${lineaEvento(e)} (${nombreTrimestre(e.trimestre)} ${e.anio})`)].join("\n");
  }

  if (!tipos.length) {
    const actual = trimestreActual(eventos, hoy);
    const n = numero ?? (actual?.anio === anio ? actual.trimestre : 1);
    return textoTrimestre(eventos, anio, n, hoy);
  }

  const trimestres: Trimestre[] = numero ? [numero] : [1, 2, 3];
  const bloques: string[] = [];
  for (const tipo of tipos) {
    const info = TIPOS_EVENTO[tipo];
    const lineas: string[] = [];
    for (const n of trimestres) {
      const del = delAnio.filter((e) => e.tipo === tipo && e.trimestre === n);
      if (!del.length) continue;
      const marca = del.every((e) => e.hasta < hoy) ? "✔️" : "•";
      if (del.length === 1) lineas.push(`${marca} <b>${nombreTrimestre(n)}:</b> ${lineaEvento(del[0], false)}`);
      else lineas.push(`${marca} <b>${nombreTrimestre(n)}:</b>`, ...del.map((e) => `   – ${lineaEvento(e, false)}`));
    }
    if (lineas.length) bloques.push([`${info.emoji} <b>${info.nombre}</b>`, ...lineas].join("\n"));
  }
  if (!bloques.length) return `No encontré esa fecha en el calendario académico ${anio}.`;
  if (!numero) {
    const proximo = delAnio.find((e) => tipos.includes(e.tipo) && e.desde >= hoy);
    if (proximo) bloques.push(`👉 Lo próximo: <b>${nombreEvento(proximo).toLowerCase()}</b> en ${diasHasta(hoy, proximo.desde)}.`);
  }
  return [`🎓 <b>Calendario académico ${anio}</b>`, ...bloques].join("\n\n");
}

function diasHasta(hoy: string, ymd: string) {
  const dias = diasEntre(hoy, ymd);
  if (dias === 0) return "hoy";
  if (dias === 1) return "1 día (mañana)";
  if (dias < 14) return `${dias} días`;
  if (dias < 60) return `${Math.round(dias / 7)} semanas (${dias} días)`;
  return `${Math.round(dias / 30)} meses (${dias} días)`;
}

/** Resumen de un trimestre: primero las fechas clave y luego los trámites. */
export function textoTrimestre(eventos: EventoAcademico[], anio: number, numero: Trimestre, hoy: string) {
  const del = eventosDelTrimestre(eventos, anio, numero);
  if (!del.length) return `No hay eventos cargados para el ${nombreTrimestre(numero).toLowerCase()} ${anio}.`;
  const clave = del.filter((e) => TIPOS_EVENTO[e.tipo].clave);
  const tramites = del.filter((e) => !TIPOS_EVENTO[e.tipo].clave);
  const linea = (e: EventoAcademico) => `${e.hasta < hoy ? "✔️" : "•"} ${lineaEvento(e)}`;
  return [
    `🎓 <b>${nombreTrimestre(numero)} ${anio}</b>`,
    "",
    "<b>Fechas clave</b>",
    ...clave.map(linea),
    ...(tramites.length ? ["", "<b>Trámites y límites administrativos</b>", ...tramites.map(linea)] : []),
    "",
    "Pregunta también: <i>¿cuándo son los parciales del segundo trimestre?</i>, <i>¿hay clases el 15/09?</i>",
  ].join("\n");
}

/** Misma resolución de argumentos que usa Telegram; no consulta servicios. */
export function resolverComandoCalendario(eventos: EventoAcademico[], argumento: string, hoy: string): string {
  const arg = argumento.trim();
  const numero = arg.match(/^([123])(?:\s+(20\d{2}))?$/);
  if (numero) {
    const anio = numero[2] ? Number(numero[2]) : anioVigente(eventos, hoy);
    return textoTrimestre(eventos, anio, Number(numero[1]) as Trimestre, hoy);
  }
  const pregunta = arg ? preguntaCalendarioAcademico(arg) : null;
  return pregunta ? responderCalendario(eventos, pregunta, hoy) : textoProximos(eventos, hoy);
}

/** /calendario sin argumentos: lo que viene en los próximos 30 días y el trimestre en curso. */
export function textoProximos(eventos: EventoAcademico[], hoy: string, dias = 30) {
  const lista = proximosEventos(eventos, hoy, dias);
  const actual = trimestreActual(eventos, hoy);
  const cabecera = actual
    ? `🎓 <b>Calendario académico</b> · ${nombreTrimestre(actual.trimestre).toLowerCase()} ${actual.anio}`
    : "🎓 <b>Calendario académico</b>";
  const pie = "Usa <i>/calendario 1</i>, <i>/calendario 2</i> o <i>/calendario 3</i> para ver un trimestre completo, o pregunta: <i>¿cuándo son los finales?</i>";
  if (!lista.length) {
    const siguiente = eventos.find((e) => e.desde > hoy);
    return [
      cabecera,
      `Nada en los próximos ${dias} días.`,
      siguiente
        ? `👉 Lo siguiente: ${lineaEvento(siguiente)} (en ${diasHasta(hoy, siguiente.desde)}).`
        : "No hay más eventos cargados. Sube el calendario del próximo año en /admin → Coordinación → Calendario académico.",
      "",
      pie,
    ].join("\n");
  }
  return [
    cabecera,
    `<b>Próximos ${dias} días</b>`,
    ...lista.map((e) => `• ${lineaEvento(e)}${e.desde > hoy ? ` <i>(en ${diasHasta(hoy, e.desde)})</i>` : " <i>(en curso)</i>"}`),
    "",
    pie,
  ].join("\n");
}

/**
 * Aviso diario (7:00 a. m.): todo lo que empieza dentro de 7 días ("la
 * próxima semana") y las fechas clave que empiezan hoy. null si no hay nada.
 */
export function avisoCalendarioAcademico(eventos: EventoAcademico[], hoy: string): string | null {
  const enSemana = sumarDiasYmd(hoy, 7);
  const proximos = eventos.filter((e) => e.desde === enSemana);
  // El mismo día solo las fechas clave (clases, evaluaciones, notas, asuetos), para no saturar.
  const deHoy = eventos.filter((e) => e.desde === hoy && TIPOS_EVENTO[e.tipo].clave);
  if (!proximos.length && !deHoy.length) return null;

  const partesTexto = ["🎓 <b>Calendario académico</b>"];
  if (proximos.length) partesTexto.push("", "📆 <b>La próxima semana:</b>", ...proximos.map((e) => `• ${lineaEvento(e)}`));
  if (deHoy.length) partesTexto.push("", "⏰ <b>Empieza hoy:</b>", ...deHoy.map((e) => `• ${lineaEvento(e)}`));
  return partesTexto.join("\n");
}

/**
 * Resumen de los lunes (7:00 a. m.): lo que ocurre esta semana (lunes a
 * domingo, incluido lo que ya venía en curso) y lo que empieza la próxima.
 * null si las dos semanas están vacías.
 */
export function resumenSemanalCalendario(eventos: EventoAcademico[], lunes: string): string | null {
  const domingo = sumarDiasYmd(lunes, 6);
  const lunesSig = sumarDiasYmd(lunes, 7);
  const domingoSig = sumarDiasYmd(lunes, 13);
  const estaSemana = eventos.filter((e) => e.desde <= domingo && e.hasta >= lunes);
  const proxima = eventos.filter((e) => e.desde >= lunesSig && e.desde <= domingoSig);
  if (!estaSemana.length && !proxima.length) return null;

  const linea = (e: EventoAcademico) => `• ${lineaEvento(e)}${e.desde < lunes ? " <i>(continúa)</i>" : ""}`;
  return [
    "🗓 <b>Resumen semanal · calendario académico</b>",
    `Semana del ${textoRango(lunes, domingo, Number(lunes.slice(0, 4)))}`,
    "",
    "<b>Esta semana:</b>",
    ...(estaSemana.length ? estaSemana.map(linea) : ["Sin fechas del calendario."]),
    "",
    "<b>La próxima semana:</b>",
    ...(proxima.length ? proxima.map(linea) : ["Sin fechas del calendario."]),
  ].join("\n");
}
