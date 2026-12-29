/**
 * Metas compartidas en «Mi espacio». El paciente puntúa de 0 a 10 qué tan cerca
 * se siente, igual que las medidas idiográficas de metas (Goals Form: Cooper et
 * al., 2022, J Clin Psychol; Lloyd et al., 2019, Clin Psychol Sci Pract). Dar
 * seguimiento al avance y anotarlo favorece alcanzarlo (Harkin et al., 2016,
 * Psychol Bull 142(2), 198–229). Sin puntos de corte: se compara con uno mismo.
 */
export type Valoracion = { fecha: string; puntuacion: number };

export const puntuacionValida = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 10;

/** De la más antigua a la más reciente. */
export const ordenarValoraciones = (v: Valoracion[]) => [...v].sort((a, b) => a.fecha.localeCompare(b.fecha));

/** La última y la anterior a esa, para comparar. */
export function ultimaValoracion(v: Valoracion[]) {
  const orden = ordenarValoraciones(v);
  const ultima = orden.at(-1);
  return ultima ? { ...ultima, antes: orden.at(-2)?.puntuacion ?? null } : null;
}
