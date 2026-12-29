/**
 * Instrumentos que se pueden asignar a un paciente desde su expediente.
 * Solo metadatos aquí (lo usa también la página pública).
 *
 * Para agregar uno nuevo (cada pieza se declara una sola vez):
 *  1. Contenido, validación (validar*, limpiarBorrador*, avance*) y calificación en src/lib/evaluaciones/<id>/.
 *  2. Su entrada en INSTRUMENTOS (abajo).
 *  3. Registro único de cálculo: src/lib/evaluaciones/registro.ts (resumen, avance, evolución, nombre corto).
 *  4. Registro del servidor: src/lib/evaluaciones/registro-servidor.ts (validar y limpiar el avance).
 *  5. Formulario con el molde común (formulario-comun.tsx) y su entrada en
 *     src/components/evaluaciones/formularios.tsx.
 *  6. Informe (profesional + InformePacientePanel) y, si hace falta, opciones al asignar, en
 *     src/components/clinica/registro-informes.tsx.
 *  Una escala publicada de opciones cerradas NO necesita esos pasos: basta escalas/ (ver escalas/catalogo.ts).
 *  7. Un script de pruebas en scripts/ (ejemplo completo: jjr, scripts/probar-jjr.mjs).
 */
import { LISTA_ESCALAS, type EscalaId } from "./escalas/catalogo";

export type InstrumentoId = EscalaId | "b-breve" | "eapi" | "riasec" | "valores" | "temperamentos" | "jjr84" | "jjr176" | "mcea" | "ficha";

export type Instrumento = {
  id: InstrumentoId;
  nombre: string;
  descripcion: string;
  /** Quién responde: el propio paciente o sus padres / cuidadores. */
  responde: "paciente" | "cuidador";
  /** Envíos que admite un enlace por defecto (p. ej. 2 cuidadores). */
  respuestasPorDefecto: number;
  /** Título que ve quien responde (si es distinto del nombre). */
  tituloPublico?: string;
  /** Tiene informe para enviar al paciente (con notas del psicólogo). */
  informePaciente?: boolean;
  /** Edad mínima propuesta (se avisa al asignar si el paciente es menor). */
  edadMinima?: number;
  /** Entrevista: la aplica el terapeuta en el panel; no se envía por enlace. */
  soloTerapeuta?: boolean;
};

export const INSTRUMENTOS: readonly Instrumento[] = [
  {
    id: "b-breve",
    nombre: "B-Breve · Entorno del niño (polidipsia psicógena)",
    descripcion:
      "16 ítems + 2 preguntas de seguridad para padres o cuidadores. Calificación automática por áreas, discrepancia entre cuidadores y seguimiento.",
    responde: "cuidador",
    respuestasPorDefecto: 2,
  },
  {
    id: "eapi",
    nombre: "Evaluación de estrés, ansiedad y pensamientos intrusivos (EAPI)",
    descripcion:
      "Escalas que se eligen al asignar (juntas o por separado): Escala del Trastorno de Ansiedad Generalizada de 7 ítems (GAD-7), Escalas de Depresión, Ansiedad y Estrés de 21 ítems (DASS-21), Cuestionario de Pensamiento Perseverativo (PTQ) y Escala Dimensional de Obsesiones y Compulsiones (DOCS), más una pregunta de seguridad. Calificación automática, señales, hipótesis según el Manual Diagnóstico y Estadístico de los Trastornos Mentales (DSM-5-TR) y la Clasificación Internacional de Enfermedades (CIE-11), informes por escala o unificados, seguimiento e informe para el paciente.",
    responde: "paciente",
    respuestasPorDefecto: 1,
    tituloPublico: "EAPI versión JJ",
    informePaciente: true,
  },
  {
    id: "riasec",
    nombre: "Test de intereses vocacionales (RIASEC)",
    descripcion:
      "36 afirmaciones del modelo de Holland RIASEC (Realista, Investigador, Artístico, Social, Emprendedor, Convencional), 8 a 10 min. Código Holland, hexágono, diferenciación, consistencia, estilo de respuesta, carreras para explorar, seguimiento e informe para enviar.",
    responde: "paciente",
    respuestasPorDefecto: 1,
    tituloPublico: "Test de intereses vocacionales · versión JJ",
    informePaciente: true,
  },
  {
    id: "valores",
    nombre: "Cuestionario de valores laborales",
    descripcion:
      "Complemento del test de intereses (RIASEC): 24 afirmaciones sobre 8 valores (Logro, Independencia, Reconocimiento, Relaciones, Servicio a los demás, Apoyo, Estabilidad y condiciones, Creatividad y variedad) y elección de los 3 principales, 5 a 7 min. Prioridades, concordancia entre lo elegido y lo puntuado, estilo de respuesta, cruce con el código RIASEC si existe, seguimiento e informe para enviar.",
    responde: "paciente",
    respuestasPorDefecto: 1,
    tituloPublico: "Cuestionario de valores laborales · versión JJ",
    informePaciente: true,
  },
  {
    id: "temperamentos",
    nombre: "Test de características comportamentales JJR",
    descripcion:
      "Instrumento propio y orientativo (sin baremos): 40 afirmaciones (10 por estilo, escala 0–4), 8 a 10 min. Cuatro estilos con nombres modernos (sociable y entusiasta, decidido y enérgico, reflexivo y sensible, sereno y constante; la clasificación clásica de los temperamentos queda como referencia entre paréntesis). Puntaje por estilo, tipo de perfil (predominante, combinado, codominantes o poco diferenciado), tercera influencia, dimensiones (hacia afuera y reacción intensa), estilo de respuesta, ítems destacados, implicaciones para la terapia, seguimiento e informe para enviar al paciente. Desde 14 años.",
    responde: "paciente",
    respuestasPorDefecto: 1,
    tituloPublico: "Test de características comportamentales JJR",
    informePaciente: true,
    edadMinima: 14,
  },
  {
    id: "jjr84",
    nombre: "Intereses Vocacionales JJR Actualizada (JJR-84)",
    descripcion:
      "Instrumento propio (v0.2): 84 actividades, 14 campos × 6 (ingeniería y oficios, ciencia, salud, ambiente, software, datos e IA, educación, comunidad, negocios, operaciones, comunicación, diseño, música, derecho). Respuesta 0–4 o «no comprendo». Informe con las áreas de mayor a menor inclinación, gráfica de barras, actividades que más le gustaron y rutas para conocer; informe al paciente listo para enviar. Desde 16 años.",
    responde: "paciente",
    respuestasPorDefecto: 1,
    tituloPublico: "Cuestionario de intereses vocacionales JJR",
    informePaciente: true,
    edadMinima: 16,
  },
  {
    id: "jjr176",
    nombre: "Intereses Vocacionales JJR, banco ampliado de investigación (JJR-INV-176)",
    descripcion:
      "Versión de investigación (v0.3.0): forma A o B de 130 actividades (84 anclas de JJR-84 + 28 candidatos + 18 de áreas exploratorias: turismo y hospitalidad, deporte, artes escénicas, animales, servicios personales, agropecuaria). Solo las anclas puntúan; candidatos y áreas exploratorias se muestran como respuestas para conversar. Mismo informe ordenado por inclinación que JJR-84; protocolo separado (no se comparan entre sí). Desde 16 años.",
    responde: "paciente",
    respuestasPorDefecto: 1,
    tituloPublico: "Cuestionario de intereses vocacionales JJR",
    informePaciente: true,
    edadMinima: 16,
  },
  {
    id: "mcea",
    nombre: "Mapa Cognitivo-Emocional Adaptativo (MCEA)",
    descripcion:
      "Tamizaje adaptativo de 6 a 15 minutos: empieza con el Cuestionario de Salud del Paciente de 9 ítems (PHQ-9), el filtro de ansiedad (GAD-2) y preguntas puente, y solo abre los módulos que la persona necesita: Escala del Trastorno de Ansiedad Generalizada (GAD-7), Cuestionario de Pensamiento Perseverativo (PTQ, rumiación), pensamientos automáticos negativos, distorsiones cognitivas, autosabotaje, patrones de pareja y recursos personales, más un registro guiado opcional. Alerta de riesgo (ítem 9 del PHQ-9), hipótesis clínicas, cambio fiable entre aplicaciones (la reevaluación repite los módulos de la línea base) e informe para el paciente.",
    responde: "paciente",
    respuestasPorDefecto: 1,
    tituloPublico: "Mapa Cognitivo-Emocional",
    informePaciente: true,
  },
  {
    id: "ficha",
    nombre: "Fichas terapéuticas JJR (TCC)",
    descripcion:
      "Biblioteca propia de fichas de trabajo de terapia cognitivo-conductual, por etapas del tratamiento (lote 1: evaluación y formulación, y psicoeducación; 8 fichas). Se elige la ficha al asignar: motivo de consulta y metas, línea de vida del problema, ciclo situación-pensamiento-emoción-cuerpo-conducta, valores, ansiedad, círculo del desánimo, pensamientos que vuelven y evitación. El paciente la responde por enlace (con ayudas y ejemplos); en el expediente se ve su respuesta con tablas, la guía para el terapeuta, la ficha en blanco para imprimir (PDF A4) y un aviso si el texto libre contiene palabras de riesgo. Sin calificación. Al asignarla se agrega una tarea a la sesión del paciente.",
    responde: "paciente",
    respuestasPorDefecto: 1,
    tituloPublico: "Ficha de trabajo · JJR",
  },
  // Escalas publicadas (Rosenberg, Frost, ECR-S, PSWQ-11…): se declaran una vez en escalas/catalogo.ts.
  ...LISTA_ESCALAS.map(
    (e): Instrumento => ({
      id: e.id,
      nombre: e.nombre,
      descripcion: `${e.mide}. ${e.items.length} preguntas, ${e.minutos}.${e.soloTerapeuta ? " Entrevista: la aplica el terapeuta." : ""}`,
      responde: e.responde,
      respuestasPorDefecto: 1,
      tituloPublico: e.tituloPublico,
      informePaciente: e.responde === "paciente" && !e.soloTerapeuta,
      ...(e.edadMinima ? { edadMinima: e.edadMinima } : {}),
      ...(e.soloTerapeuta ? { soloTerapeuta: true } : {}),
    })
  ),
];

export const instrumentoPorId = (id: string) => INSTRUMENTOS.find((i) => i.id === id) ?? null;
