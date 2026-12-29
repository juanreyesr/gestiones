/** Escalas publicadas: informe para quien respondió (lenguaje sencillo, sin etiquetas clínicas). Solo panel. */
import type { InformePaciente, OpcionesInforme, TonoResultado } from "../informe-paciente";
import { calificarEscala } from "./calificacion";
import { ESCALAS, type EscalaId } from "./catalogo";
import type { EscalaRespuesta } from "./codigo";

const NIVEL: Record<TonoResultado, string> = { bien: "A su favor", leve: "Para cuidar", atencion: "Para trabajar", alto: "Para trabajar primero" };

export const areasEscala = (datos: EscalaRespuesta) => calificarEscala(datos).subescalas.map((s) => ({ id: s.id, nombre: s.nombre }));
export const opcionesPorDefectoEscala = (datos: EscalaRespuesta): OpcionesInforme => ({
  incluir: Object.fromEntries(areasEscala(datos).map((a) => [a.id, true])),
  mostrarPuntuaciones: false,
  incluirAyuda: false,
});
/** Las de cuidadores y la entrevista de riesgo se conversan; no generan informe para el paciente. */
export const tieneInformePaciente = (id: EscalaId) => ESCALAS[id].responde === "paciente" && !ESCALAS[id].soloTerapeuta;

export function informePacienteEscala(
  datos: EscalaRespuesta,
  opciones: OpcionesInforme,
  extra: { paciente: string; fechaAplicacion: string; notas: string; profesional: string }
): InformePaciente {
  const e = ESCALAS[datos.instrumento];
  return {
    v: 1,
    titulo: `Resultados · ${e.tituloPublico}`,
    paciente: extra.paciente,
    fechaAplicacion: extra.fechaAplicacion,
    emitido: new Date().toISOString(),
    profesional: extra.profesional,
    intro: "Este resumen recoge lo que mostraron sus respuestas. No es un diagnóstico: es un punto de partida para conversar en sesión y decidir juntos qué trabajar.",
    resultados: calificarEscala(datos)
      .subescalas.filter((s) => opciones.incluir[s.id] !== false)
      .map((s) => ({
        area: s.nombre,
        periodo: "Según sus respuestas",
        nivel: NIVEL[s.tono],
        tono: s.tono,
        texto: s.paciente,
        puntuacion: opciones.mostrarPuntuaciones ? `${s.texto} de ${s.max}` : undefined,
      })),
    notas: extra.notas.trim(),
    ayuda: null,
    aviso: "Los resultados dependen del momento en que respondió y pueden cambiar. Si algo de lo que lee le preocupa, coméntelo con su psicólogo.",
  };
}
