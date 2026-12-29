/**
 * Recordatorio diario que el paciente pone en su propio calendario. No dice de
 * qué se trata ni lleva el enlace: otras personas pueden ver ese calendario.
 */
const TITULO = "Un momento para mí";
export const DIAS_RECORDATORIO = 30;
const REGLA = `FREQ=DAILY;COUNT=${DIAS_RECORDATORIO}`;

export const horaValida = (v: unknown): v is string => typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

/** Hoy si la hora no ha pasado; si no, mañana. En la hora local de quien lo pone. */
export function primerDia(hora: string, ahora: Date) {
  const d = new Date(ahora);
  if (`${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}` >= hora) d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Sin zona horaria: suena a esa hora donde esté la persona. */
function franja(dia: string, hora: string) {
  const inicio = new Date(`${dia}T${hora}:00Z`);
  const compacto = (d: Date) => d.toISOString().slice(0, 19).replace(/[-:]/g, "");
  return { inicio: compacto(inicio), fin: compacto(new Date(inicio.getTime() + 10 * 60_000)) };
}

export function enlaceGoogleCalendar(dia: string, hora: string) {
  const { fin, inicio } = franja(dia, hora);
  return `https://calendar.google.com/calendar/render?${new URLSearchParams({ action: "TEMPLATE", text: TITULO, dates: `${inicio}/${fin}`, recur: `RRULE:${REGLA}` })}`;
}

export function icsRecordatorio(dia: string, hora: string, uid: string, ahora = new Date()) {
  const { fin, inicio } = franja(dia, hora);
  return `${[
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Recordatorio//ES",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${uid}`,
    `DTSTAMP:${ahora.toISOString().slice(0, 19).replace(/[-:]/g, "")}Z`,
    `DTSTART:${inicio}`,
    `DTEND:${fin}`,
    `RRULE:${REGLA}`,
    `SUMMARY:${TITULO}`,
    "TRANSP:TRANSPARENT",
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    `DESCRIPTION:${TITULO}`,
    "TRIGGER:PT0S",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n")}\r\n`;
}
