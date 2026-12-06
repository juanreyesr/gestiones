// Calendario académico (UPANA) para la coordinación.
//
// Fuente: calendario académico 2027 entregado por el propietario (imagen de la
// tabla oficial). Las fechas viajan como "YYYY-MM-DD" y se interpretan en la
// hora de Guatemala. Para agregar otro año, sumar sus eventos a EVENTOS.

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
  | "asueto";

export type EventoAcademico = {
  anio: number;
  trimestre: Trimestre;
  tipo: TipoEventoAcademico;
  modalidad: Modalidad;
  desde: string;
  hasta: string;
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
};

const NOMBRE_TRIMESTRE: Record<Trimestre, string> = { 1: "Primer trimestre", 2: "Segundo trimestre", 3: "Tercer trimestre" };

export const nombreTrimestre = (trimestre: Trimestre) => NOMBRE_TRIMESTRE[trimestre];

const ETIQUETA_MODALIDAD: Record<Modalidad, string> = {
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
export const EVENTOS: EventoAcademico[] = [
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
    // En la tabla dice «27 agosto - 3 de septiembre» (empieza un día antes que los exámenes).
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
].sort((a, b) => a.desde.localeCompare(b.desde) || a.hasta.localeCompare(b.hasta));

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
  const prefijo = conNombre ? `${tipo.emoji} ${tipo.nombre}` : "";
  const detalle = modalidad ? `<i>${modalidad}</i>: ${cuando}` : cuando;
  return conNombre ? `${prefijo} — ${detalle}` : detalle;
}

// ============================================================
// Consultas
// ============================================================

/** Trimestre en curso o el próximo (el que aún no termina sus clases). */
export function trimestreActual(hoy: string): { anio: number; trimestre: Trimestre } | null {
  const fin = new Map<string, string>();
  for (const e of EVENTOS) {
    if (e.tipo !== "finales") continue;
    const clave = `${e.anio}-${e.trimestre}`;
    if (!fin.has(clave) || e.hasta > fin.get(clave)!) fin.set(clave, e.hasta);
  }
  const siguiente = [...fin.entries()].sort((x, y) => x[1].localeCompare(y[1])).find(([, h]) => h >= hoy);
  if (!siguiente) return null;
  const [anio, numero] = siguiente[0].split("-").map(Number);
  return { anio, trimestre: numero as Trimestre };
}

export function eventosDelTrimestre(anio: number, numero: Trimestre) {
  return EVENTOS.filter((e) => e.anio === anio && e.trimestre === numero);
}

/** Eventos que siguen vigentes o empiezan en los próximos `dias` días. */
export function proximosEventos(hoy: string, dias: number) {
  const limite = sumarDiasYmd(hoy, dias);
  return EVENTOS.filter((e) => e.hasta >= hoy && e.desde <= limite);
}

export function eventosEnFecha(ymd: string) {
  return EVENTOS.filter((e) => e.desde <= ymd && e.hasta >= ymd);
}

// ============================================================
// Preguntas en lenguaje natural (Telegram)
// ============================================================

const normalizar = (texto: string) => texto.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

// El orden importa: lo más específico primero ("notas de parciales" no es "parciales").
const PATRONES: [RegExp, TipoEventoAcademico[]][] = [
  [/notas?.{0,25}extraordinari|ingreso.{0,25}extraordinari/, ["notas_extraordinarias"]],
  [/notas?.{0,25}parcial|ingreso.{0,25}parcial/, ["notas_parciales"]],
  [/notas?.{0,25}(final|zona)|ingreso.{0,25}final/, ["notas_finales"]],
  [/ingreso de notas|subir notas|notas al sistema|\bnotas\b/, ["notas_parciales", "notas_finales", "notas_extraordinarias"]],
  [/\bcapp\b|proyecciones|historial/, ["capp", "capp_extraordinarias"]],
  [/extraordinari|recuperaci/, ["extraordinarias"]],
  [/parcial/, ["parciales"]],
  [/finales|examen(es)? final|evaluacion(es)? final/, ["finales"]],
  [/bienvenida|primer ingreso|nuevo ingreso/, ["bienvenida"]],
  [/(inicio|inician|inicia|comienza|comienzan|empieza|empiezan|arranca|arrancan|entrada).{0,30}clases|clases.{0,30}(inicio|inician|comienza|empieza|arranca)/, ["inicio_clases"]],
  [/inscripci|asignacion de cursos/, ["inscripcion"]],
  [/pago.{0,20}matricula|pagar.{0,20}matricula/, ["pago_matricula"]],
  [/limpieza/, ["limpieza_matricula"]],
  [/retiro|cambio de asignaci/, ["cambio_asignaciones"]],
  [/asignaciones? especiales/, ["asignaciones_especiales"]],
  [/asignaciones? internas|\brca\b|casos especiales/, ["asignaciones_internas"]],
  [/grupos? en formacion/, ["grupos_formacion"]],
  [/asueto|feriado|fiestas? patronal|suspension de clases|no hay clases|hay clases/, ["asueto"]],
  [/\bclases\b/, ["inicio_clases"]],
];

export type PreguntaCalendario = { tipos: TipoEventoAcademico[]; trimestre: Trimestre | null; fecha: string | null };

function trimestreEnTexto(t: string): Trimestre | null {
  if (/\b(primer|primero|1er|1ro|1)\s*(trimestre|ciclo)|(trimestre|ciclo)\s*(1|uno)\b/.test(t)) return 1;
  if (/\b(segundo|2do|2)\s*(trimestre|ciclo)|(trimestre|ciclo)\s*(2|dos)\b/.test(t)) return 2;
  if (/\b(tercer|tercero|3er|3ro|3)\s*(trimestre|ciclo)|(trimestre|ciclo)\s*(3|tres)\b/.test(t)) return 3;
  return null;
}

/**
 * Reconoce preguntas por el calendario académico: "¿cuándo comienzan las
 * clases del primer trimestre?", "parciales del 2.º trimestre", "¿hay clases
 * el 15/09?". Devuelve null si el mensaje no es sobre el calendario.
 */
export function preguntaCalendarioAcademico(texto: string, anioBase = 2027): PreguntaCalendario | null {
  const t = normalizar(texto);
  const trimestre = trimestreEnTexto(t);
  const tipos = PATRONES.find(([patron]) => patron.test(t))?.[1] ?? [];
  const general = /calendario academico|\btrimestre|ciclo academico/.test(t);
  if (!tipos.length && !general && trimestre === null) return null;

  let fecha: string | null = null;
  const f = t.match(/\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?\b/);
  if (f) {
    const anio = f[3] ? Number(f[3].length === 2 ? `20${f[3]}` : f[3]) : anioBase;
    fecha = `${anio}-${f[2].padStart(2, "0")}-${f[1].padStart(2, "0")}`;
    if (Number.isNaN(mediodia(fecha).getTime())) fecha = null;
  }
  return { tipos, trimestre, fecha };
}

/** Respuesta en HTML de Telegram a una pregunta por el calendario. */
export function responderCalendario(pregunta: PreguntaCalendario, hoy: string): string {
  const { tipos, trimestre: numero, fecha } = pregunta;

  if (fecha) {
    const eventos = eventosEnFecha(fecha);
    const titulo = `📅 <b>${textoRango(fecha, fecha)}</b> en el calendario académico`;
    if (!eventos.length) return `${titulo}\nNo hay eventos ni suspensiones registrados ese día.`;
    return [titulo, ...eventos.map((e) => `• ${lineaEvento(e)} (${nombreTrimestre(e.trimestre)})`)].join("\n");
  }

  if (!tipos.length) {
    const actual = trimestreActual(hoy);
    const anio = actual?.anio ?? 2027;
    const n = numero ?? actual?.trimestre ?? 1;
    return textoTrimestre(anio, n, hoy, !numero && !actual);
  }

  const trimestres: Trimestre[] = numero ? [numero] : [1, 2, 3];
  const bloques: string[] = [];
  for (const tipo of tipos) {
    const info = TIPOS_EVENTO[tipo];
    const lineas: string[] = [];
    for (const n of trimestres) {
      const eventos = EVENTOS.filter((e) => e.tipo === tipo && e.trimestre === n);
      if (!eventos.length) continue;
      const pasado = eventos.every((e) => e.hasta < hoy);
      const marca = pasado ? "✔️" : "•";
      if (eventos.length === 1) lineas.push(`${marca} <b>${nombreTrimestre(n)}:</b> ${lineaEvento(eventos[0], false)}`);
      else lineas.push(`${marca} <b>${nombreTrimestre(n)}:</b>`, ...eventos.map((e) => `   – ${lineaEvento(e, false)}`));
    }
    if (lineas.length) bloques.push([`${info.emoji} <b>${info.nombre}</b>`, ...lineas].join("\n"));
  }
  if (!bloques.length) return "No encontré esa fecha en el calendario académico 2027.";
  const proximo = numero ? null : siguienteDe(tipos, numero, hoy);
  if (proximo) bloques.push(`👉 Lo próximo: <b>${TIPOS_EVENTO[proximo.tipo].nombre.toLowerCase()}</b> en ${diasHasta(hoy, proximo.desde)}.`);
  return ["🎓 <b>Calendario académico 2027</b>", ...bloques].join("\n\n");
}

function siguienteDe(tipos: TipoEventoAcademico[], numero: Trimestre | null, hoy: string) {
  return EVENTOS.find((e) => tipos.includes(e.tipo) && (!numero || e.trimestre === numero) && e.desde >= hoy) ?? null;
}

function diasHasta(hoy: string, ymd: string) {
  const dias = Math.round((mediodia(ymd).getTime() - mediodia(hoy).getTime()) / 86_400_000);
  if (dias === 0) return "hoy";
  if (dias === 1) return "1 día (mañana)";
  if (dias < 14) return `${dias} días`;
  if (dias < 60) return `${Math.round(dias / 7)} semanas (${dias} días)`;
  return `${Math.round(dias / 30)} meses (${dias} días)`;
}

/** Resumen de un trimestre: primero las fechas clave y luego los trámites. */
export function textoTrimestre(anio: number, numero: Trimestre, hoy: string, todoTerminado = false) {
  const eventos = eventosDelTrimestre(anio, numero);
  const clave = eventos.filter((e) => TIPOS_EVENTO[e.tipo].clave);
  const tramites = eventos.filter((e) => !TIPOS_EVENTO[e.tipo].clave);
  const linea = (e: EventoAcademico) => `${e.hasta < hoy ? "✔️" : "•"} ${lineaEvento(e)}`;
  return [
    `🎓 <b>${nombreTrimestre(numero)} ${anio}</b>${todoTerminado ? " (calendario ya concluido)" : ""}`,
    "",
    "<b>Fechas clave</b>",
    ...clave.map(linea),
    "",
    "<b>Trámites y límites administrativos</b>",
    ...tramites.map(linea),
    "",
    "Pregunta también: <i>¿cuándo son los parciales del segundo trimestre?</i>, <i>¿hay clases el 15/09?</i>",
  ].join("\n");
}

/** /calendario sin argumentos: lo que viene en los próximos 30 días y el trimestre en curso. */
export function textoProximos(hoy: string, dias = 30) {
  const eventos = proximosEventos(hoy, dias);
  const actual = trimestreActual(hoy);
  const cabecera = actual
    ? `🎓 <b>Calendario académico</b> · ${nombreTrimestre(actual.trimestre).toLowerCase()} ${actual.anio}`
    : "🎓 <b>Calendario académico</b>";
  if (!eventos.length) {
    const siguiente = EVENTOS.find((e) => e.desde > hoy);
    return [
      cabecera,
      `Nada en los próximos ${dias} días.`,
      siguiente ? `👉 Lo siguiente: ${lineaEvento(siguiente)} (en ${diasHasta(hoy, siguiente.desde)}).` : "No hay más eventos registrados.",
      "",
      "Usa <i>/calendario 1</i>, <i>/calendario 2</i> o <i>/calendario 3</i> para ver un trimestre completo.",
    ].join("\n");
  }
  return [
    cabecera,
    `<b>Próximos ${dias} días</b>`,
    ...eventos.map((e) => `• ${lineaEvento(e)}${e.desde > hoy ? ` <i>(en ${diasHasta(hoy, e.desde)})</i>` : " <i>(en curso)</i>"}`),
    "",
    "Usa <i>/calendario 1</i>, <i>/calendario 2</i> o <i>/calendario 3</i> para ver un trimestre completo, o pregunta: <i>¿cuándo son los finales?</i>",
  ].join("\n");
}

/**
 * Aviso diario (7:00 a. m.): todo lo que empieza dentro de 7 días ("la
 * próxima semana") y las fechas clave que empiezan hoy. null si no hay nada.
 */
export function avisoCalendarioAcademico(hoy: string): string | null {
  const enSemana = sumarDiasYmd(hoy, 7);
  const proximos = EVENTOS.filter((e) => e.desde === enSemana);
  // El mismo día solo las fechas clave (clases, evaluaciones, notas, asuetos), para no saturar.
  const deHoy = EVENTOS.filter((e) => e.desde === hoy && TIPOS_EVENTO[e.tipo].clave);
  if (!proximos.length && !deHoy.length) return null;

  const partesTexto = ["🎓 <b>Calendario académico</b>"];
  if (proximos.length) {
    partesTexto.push("", "📆 <b>La próxima semana:</b>", ...proximos.map((e) => `• ${lineaEvento(e)}`));
  }
  if (deHoy.length) {
    partesTexto.push("", "⏰ <b>Empieza hoy:</b>", ...deHoy.map((e) => `• ${lineaEvento(e)}`));
  }
  return partesTexto.join("\n");
}
