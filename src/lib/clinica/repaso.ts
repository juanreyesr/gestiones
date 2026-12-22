/**
 * Repaso de 30 segundos antes de una cita: qué se trabajó, qué quedó pendiente
 * y qué dicen las evaluaciones. SOLO panel del psicólogo.
 */
import type { CompromisoRow, SesionRow } from "@/lib/clinica/types";
import { atencionDe, type EvaluacionRespuestaRow, type InformeRow } from "@/lib/evaluaciones/evaluaciones";
import { deteriorosFiables, evolucionDelPaciente, type Deterioro, type SerieEvolucion } from "@/lib/evaluaciones/evolucion-paciente";
import { esFichaDelTerapeuta } from "@/lib/evaluaciones/fichas/codigo";
import { resumenRespuesta } from "@/lib/evaluaciones/resumen-respuesta";

const LARGO_RESUMEN = 320;

/**
 * Lo que se acordó en la última sesión va a la vista; lo más antiguo, aparte para
 * que no lo tape. Al cerrar una sesión los pendientes se trasladan a ella, así que
 * no basta con mirar a qué sesión pertenecen: cuenta cuándo se crearon.
 */
export function separarCompromisos<T extends Pick<CompromisoRow, "sesionId" | "creadoAt" | "noAplicaAt">>(
  items: T[],
  ultima: Pick<SesionRow, "id" | "iniciadaAt"> | null
) {
  const vigentes = items.filter((c) => !c.noAplicaAt);
  const esReciente = (c: T) => ultima !== null && c.sesionId === ultima.id && Date.parse(c.creadoAt) >= Date.parse(ultima.iniciadaAt);
  return {
    recientes: vigentes.filter(esReciente),
    anteriores: vigentes.filter((c) => !esReciente(c)),
    noAplican: items.filter((c) => c.noAplicaAt),
  };
}

/** Corta en una palabra completa. `null` si el texto ya es corto. */
export function recortar(texto: string, largo = LARGO_RESUMEN) {
  const limpio = texto.trim();
  // Un margen: no vale la pena esconder solo unas palabras.
  if (limpio.length <= largo * 1.2) return null;
  const corte = limpio.slice(0, largo);
  const espacio = corte.lastIndexOf(" ");
  return `${(espacio > largo / 2 ? corte.slice(0, espacio) : corte).trimEnd()}…`;
}

export type RepasoCita = {
  ultima: SesionRow | null;
  sinFinalizar: SesionRow | null;
  alarmas: { id: string; instrumento: string; fecha: string; textos: string[] }[];
  deterioros: Deterioro[];
  evaluacion: { instrumento: string; fecha: string; puntuaciones: string[]; cambios: Pick<SerieEvolucion, "id" | "sigla" | "tendencia">[] } | null;
};

export function armarRepaso(sesiones: SesionRow[], respuestas: EvaluacionRespuestaRow[], informes: Record<string, InformeRow>): RepasoCita {
  const finalizadas = sesiones.filter((s) => s.estado === "finalizada").sort((a, b) => Date.parse(b.iniciadaAt) - Date.parse(a.iniciadaAt));
  const fechaDe = (r: EvaluacionRespuestaRow) => r.fecha ?? r.createdAt.slice(0, 10);
  // Una ficha que llenó el terapeuta no es una evaluación del paciente.
  const delPaciente = respuestas
    .filter((r) => !(r.instrumento === "ficha" && esFichaDelTerapeuta(r.datos)))
    .sort((a, b) => (fechaDe(b) + b.createdAt).localeCompare(fechaDe(a) + a.createdAt));
  const { series } = evolucionDelPaciente(respuestas);
  const reciente = delPaciente[0];
  const resumen = reciente ? resumenRespuesta(reciente) : null;

  return {
    ultima: finalizadas[0] ?? null,
    sinFinalizar: sesiones.find((s) => s.estado === "en_curso") ?? null,
    alarmas: respuestas.flatMap((r) => {
      const { alertas, instrumento } = resumenRespuesta(r);
      return alertas.length && !atencionDe(informes[r.id]) ? [{ id: r.id, instrumento, fecha: fechaDe(r), textos: alertas }] : [];
    }),
    deterioros: deteriorosFiables(series),
    evaluacion:
      reciente && resumen
        ? {
            instrumento: resumen.instrumento,
            fecha: fechaDe(reciente),
            puntuaciones: resumen.puntuaciones,
            // Solo las escalas que midió esta evaluación y que ya tenían una medición anterior.
            cambios: series
              .filter((s) => s.tendencia && s.puntos.at(-1)?.respuestaId === reciente.id)
              .map(({ id, sigla, tendencia }) => ({ id, sigla, tendencia })),
          }
        : null,
  };
}
