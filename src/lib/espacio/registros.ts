/**
 * Registros que llena el paciente en «Mi espacio»: ánimo, sueño y pensamientos.
 * Puro (sin base de datos): lo usan la página pública, el servidor y el panel.
 *
 * Sueño: los ítems del diario de consenso (Carney et al., 2012,
 * https://pmc.ncbi.nlm.nih.gov/articles/PMC3250369), con redacción propia y sin
 * la hora de meterse a la cama, que no entra en el cálculo. Tiempo en cama = de
 * intentar dormir a levantarse; dormido = en cama − (latencia + despierto en la
 * noche + despierto al final); eficiencia = dormido ÷ en cama (Dietch y Taylor,
 * 2021, https://pmc.ncbi.nlm.nih.gov/articles/PMC8314633).
 * Pensamientos: columnas habituales de la TCC (situación, emoción, pensamiento,
 * evidencia y alternativa).
 */

export const TIPOS_REGISTRO = ["animo", "sueno", "pensamiento"] as const;
export type TipoRegistro = (typeof TIPOS_REGISTRO)[number];
export const esTipoRegistro = (v: unknown): v is TipoRegistro => TIPOS_REGISTRO.includes(v as TipoRegistro);

export type DatosAnimo = { animo: number; ansiedad: number; nota: string };
export type DatosSueno = {
  dormir: string;
  latencia: number;
  despertares: number;
  despierto: number;
  despertar: string;
  levantarse: string;
  calidad: number;
  nota: string;
};
export type DatosPensamiento = {
  situacion: string;
  pensamiento: string;
  emocion: string;
  intensidad: number;
  aFavor: string;
  enContra: string;
  alternativa: string;
  intensidadDespues: number | null;
};
export type Contenido =
  | { tipo: "animo"; datos: DatosAnimo }
  | { tipo: "sueno"; datos: DatosSueno }
  | { tipo: "pensamiento"; datos: DatosPensamiento };
export type Registro = { id: string; fecha: string } & Contenido;

export const CALIDAD_SUENO = ["Muy mala", "Mala", "Regular", "Buena", "Muy buena"] as const;

/** AAAA-MM-DD en hora local. */
export const fechaISO = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const sumarDias = (fecha: string, dias: number) => {
  const d = new Date(`${fecha}T12:00:00`);
  d.setDate(d.getDate() + dias);
  return fechaISO(d);
};

/** Hoy o ayer en cualquier zona horaria: anotar de memoria varios días atrás ya no es un registro diario. */
export function fechaPermitida(fecha: unknown, ahora = Date.now()): fecha is string {
  if (typeof fecha !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return false;
  const t = Date.parse(`${fecha}T00:00:00Z`);
  if (Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== fecha) return false;
  const H = 3_600_000;
  return t <= ahora + 14 * H && t > ahora - 60 * H;
}

const minutos = (hora: string) => Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3));
/** Minutos de una hora a la siguiente, aunque cruce la medianoche. */
const entre = (a: string, b: string) => (minutos(b) - minutos(a) + 1440) % 1440;

export const minutosEnCama = (d: Pick<DatosSueno, "dormir" | "levantarse">) => entre(d.dormir, d.levantarse);

export function metricasSueno(d: DatosSueno) {
  const enCama = minutosEnCama(d);
  const dormido = entre(d.dormir, d.despertar) - d.latencia - d.despierto;
  return { enCama, dormido, eficiencia: Math.round((dormido / enCama) * 100) };
}

export const duracion = (min: number) => {
  const m = Math.round(min);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`;
};

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const entero = (v: unknown, min: number, max: number) => (typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : null);
const texto = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
type Validado = { registro: Contenido; error?: undefined } | { registro?: undefined; error: string };

/** Deja solo los campos conocidos; el mensaje de error es para el paciente. */
export function validarRegistro(tipo: TipoRegistro, crudo: unknown): Validado {
  const d = (crudo && typeof crudo === "object" ? crudo : {}) as Record<string, unknown>;
  if (tipo === "animo") {
    const animo = entero(d.animo, 0, 10);
    const ansiedad = entero(d.ansiedad, 0, 10);
    if (animo === null || ansiedad === null) return { error: "Elige un número en las dos escalas." };
    return { registro: { tipo, datos: { animo, ansiedad, nota: texto(d.nota, 1000) } } };
  }
  if (tipo === "sueno") {
    const horas = [d.dormir, d.despertar, d.levantarse];
    if (!horas.every((h) => typeof h === "string" && HORA.test(h))) return { error: "Completa las tres horas." };
    const latencia = entero(d.latencia, 0, 720);
    const despertares = entero(d.despertares, 0, 50);
    const despierto = entero(d.despierto, 0, 720);
    const calidad = entero(d.calidad, 1, 5);
    if (latencia === null || despertares === null || despierto === null) return { error: "Completa los minutos y las veces que despertaste. Si no aplica, escribe 0." };
    if (calidad === null) return { error: "Elige cómo dormiste." };
    const [dormir, despertar, levantarse] = horas as string[];
    const datos: DatosSueno = { dormir, latencia, despertares, despierto, despertar, levantarse, calidad, nota: texto(d.nota, 1000) };
    const { dormido, enCama } = metricasSueno(datos);
    if (enCama === 0 || enCama > 16 * 60) return { error: "Revisa las horas: parece que alguna quedó en a. m. en lugar de p. m., o al revés." };
    if (entre(dormir, despertar) > enCama) return { error: "La hora en que te levantaste debe ser igual o posterior a la hora en que despertaste." };
    if (dormido < 0) return { error: "Los minutos sin dormir suman más que el tiempo en cama. Revísalos." };
    return { registro: { tipo, datos } };
  }
  const situacion = texto(d.situacion, 2000);
  const pensamiento = texto(d.pensamiento, 2000);
  const emocion = texto(d.emocion, 200);
  const intensidad = entero(d.intensidad, 0, 10);
  if (!situacion || !pensamiento || !emocion || intensidad === null) return { error: "Completa qué pasó, qué pensaste, qué sentiste y con qué intensidad." };
  return {
    registro: {
      tipo,
      datos: {
        situacion,
        pensamiento,
        emocion,
        intensidad,
        aFavor: texto(d.aFavor, 2000),
        enContra: texto(d.enContra, 2000),
        alternativa: texto(d.alternativa, 2000),
        intensidadDespues: entero(d.intensidadDespues, 0, 10),
      },
    },
  };
}

/** Todo lo que se escribió con palabras propias, para buscar señales de riesgo. */
export const textosDeRegistro = (r: Contenido) => Object.values(r.datos).filter((v): v is string => typeof v === "string" && v !== "" && !HORA.test(v));

export type Promedio = { ahora: number; antes: number | null };
export type ResumenRegistros = {
  animo: (Promedio & { ansiedad: Promedio; dias: number }) | null;
  sueno: (Promedio & { eficiencia: number; dias: number }) | null;
  pensamientos: number;
};

/** Con menos días por semana, un promedio dice poco: no se compara. */
export const MIN_DIAS_COMPARAR = 3;

/** Los últimos 7 días frente a los 7 anteriores. Describe; no interpreta ni pone puntos de corte.
 * Quien vive en una zona adelantada puede anotar ya «mañana»: ese día entra cuando llega aquí. */
export function resumirRegistros(registros: Registro[], hoy: string): ResumenRegistros | null {
  const desde = sumarDias(hoy, -6);
  const previo = sumarDias(hoy, -13);
  const ahora = registros.filter((r) => r.fecha >= desde && r.fecha <= hoy);
  const antes = registros.filter((r) => r.fecha >= previo && r.fecha < desde);
  if (!ahora.length) return null;
  const media = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
  const promedio = <T,>(a: T[], b: T[], f: (x: T) => number): Promedio => ({
    ahora: media(a.map(f)),
    antes: a.length >= MIN_DIAS_COMPARAR && b.length >= MIN_DIAS_COMPARAR ? media(b.map(f)) : null,
  });
  const deAnimo = (l: Registro[]) => l.flatMap((r) => (r.tipo === "animo" ? [r.datos] : []));
  const deSueno = (l: Registro[]) => l.flatMap((r) => (r.tipo === "sueno" ? [metricasSueno(r.datos)] : []));
  const [a1, a0, s1, s0] = [deAnimo(ahora), deAnimo(antes), deSueno(ahora), deSueno(antes)];
  return {
    animo: a1.length ? { ...promedio(a1, a0, (d) => d.animo), ansiedad: promedio(a1, a0, (d) => d.ansiedad), dias: a1.length } : null,
    sueno: s1.length ? { ...promedio(s1, s0, (d) => d.dormido), eficiencia: Math.round(media(s1.map((d) => d.eficiencia))), dias: s1.length } : null,
    pensamientos: ahora.filter((r) => r.tipo === "pensamiento").length,
  };
}

/** Frases del resumen para el panel del terapeuta. */
export function lineasResumen(r: ResumenRegistros): string[] {
  const uno = (n: number) => (Math.round(n * 10) / 10).toString();
  const frente = (p: Promedio, f: (n: number) => string) => (p.antes === null ? "" : ` (semana anterior ${f(p.antes)})`);
  const dias = (n: number) => `${n} de 7 días`;
  return [
    r.animo && `Ánimo ${uno(r.animo.ahora)}/10${frente(r.animo, uno)} · ansiedad ${uno(r.animo.ansiedad.ahora)}/10${frente(r.animo.ansiedad, uno)} · ${dias(r.animo.dias)}`,
    r.sueno && `Sueño ${duracion(r.sueno.ahora)}${frente(r.sueno, duracion)} · eficiencia ${r.sueno.eficiencia} % · ${dias(r.sueno.dias)}`,
    r.pensamientos ? `${r.pensamientos} registro${r.pensamientos === 1 ? "" : "s"} de pensamientos` : null,
  ].filter((x): x is string => Boolean(x));
}
