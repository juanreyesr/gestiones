import { seTraslapan } from "./slots";
import type { CitaModalidad } from "./types";

/** Cita o sesión de la que se copia el día de la semana, la hora, la duración y la modalidad. */
export type BaseProximaCita = { inicio: string; duracionMin: number; modalidad: CitaModalidad };

export type OpcionProximaCita = { semanas: number; inicio: string; fin: string; ocupada: boolean };

/** Semanas que se ofrecen, contadas desde la primera fecha disponible (1 = la primera). */
const SEMANAS = [1, 2, 3, 4];

/** Misma hora local n días después (sumar 24 h fallaría en países con cambio de horario). */
function masDias(fecha: Date, dias: number) {
  const copia = new Date(fecha);
  copia.setDate(copia.getDate() + dias);
  return copia;
}

/** Redondea a la media hora más cercana (para sesiones abiertas a las 10:07 sin cita). */
export function redondearMediaHora(iso: string) {
  const fecha = new Date(iso);
  fecha.setMinutes(Math.round(fecha.getMinutes() / 30) * 30, 0, 0);
  return fecha.toISOString();
}

/**
 * Próximas fechas al mismo día de la semana y a la misma hora que la última
 * cita, siempre en el futuro. `ocupados`: citas activas y eventos de Google.
 */
export function opcionesProximaCita(
  base: BaseProximaCita,
  ocupados: { inicio: string; fin: string }[],
  ahora: Date = new Date()
): OpcionProximaCita[] {
  let primera = masDias(new Date(base.inicio), 7);
  while (primera <= ahora) primera = masDias(primera, 7);
  return SEMANAS.map((semanas) => {
    const inicioFecha = masDias(primera, (semanas - 1) * 7);
    const inicio = inicioFecha.toISOString();
    const fin = new Date(inicioFecha.getTime() + base.duracionMin * 60_000).toISOString();
    return { semanas, inicio, fin, ocupada: ocupados.some((o) => seTraslapan(inicio, fin, o.inicio, o.fin)) };
  });
}
