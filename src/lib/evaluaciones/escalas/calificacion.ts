/**
 * Escalas publicadas: calificación y lectura. SOLO panel y servidor (la página pública no la
 * importa). Los valores de referencia son los del artículo o manual citado en `referencia`; cuando
 * la escala no tiene puntos de corte clínicos se dice así, y el nivel solo ubica a la persona
 * frente a la muestra del estudio. Ninguna banda es un diagnóstico.
 */
import type { TonoResultado } from "../informe-paciente";
import type { EscalaId } from "./catalogo";
import type { EscalaRespuesta } from "./codigo";

export type SubescalaResultado = {
  id: string;
  nombre: string;
  valor: number;
  /** Valor listo para mostrar («24», «3,4»). */
  texto: string;
  min: number;
  max: number;
  nivel: string;
  tono: TonoResultado;
  referencia: string;
  /** Para el terapeuta. */
  lectura: string;
  /** Para el informe del paciente. */
  paciente: string;
};
export type ResultadoEscala = {
  subescalas: SubescalaResultado[];
  /** Señales que el terapeuta debe revisar (marcan «Alarma»). */
  alertas: string[];
  observaciones: string[];
  /** Límites de interpretación. */
  notas: string[];
  /** Texto breve para la lista. */
  insignia: string;
};

type Items = readonly (number | null)[];
const redondeo = (v: number, dec: number) => Math.round(v * 10 ** dec) / 10 ** dec;
const mostrar = (v: number, dec = 0) => v.toFixed(dec).replace(".", ",");
/** Suma de ítems (numerados desde 1, como en los manuales). Lo no preguntado vale 0. */
const suma = (items: Items, nums: readonly number[]) => nums.reduce((s, n) => s + (items[n - 1] ?? 0), 0);
const todos = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

/** Ubicación frente a la media y la desviación estándar de la muestra del estudio. */
function frenteAMuestra(v: number, media: number, de: number): { nivel: string; k: -1 | 0 | 1 | 2 } {
  if (v >= media + 2 * de) return { nivel: "Muy por encima del promedio", k: 2 };
  if (v >= media + de) return { nivel: "Por encima del promedio", k: 1 };
  if (v <= media - de) return { nivel: "Por debajo del promedio", k: -1 };
  return { nivel: "Dentro del promedio", k: 0 };
}
const TONO_MUESTRA: Record<string, TonoResultado> = { "-1": "bien", "0": "bien", "1": "leve", "2": "atencion" };

/* ------------------------------ claves de corrección ------------------------------ */

export const INVERSOS_ROSENBERG = [2, 5, 8, 9, 10] as const;
export const SUBESCALAS_FMPS = {
  errores: [9, 10, 13, 14, 18, 21, 23, 25, 34],
  dudas: [17, 28, 32, 33],
  estandares: [4, 6, 12, 16, 19, 24, 30],
  expectativas: [1, 11, 15, 20, 26],
  criticas: [3, 5, 22, 35],
  organizacion: [2, 7, 8, 27, 29, 31],
} as const;
export const SUBESCALAS_RRS = { reproches: [5, 10, 13, 15, 16], reflexion: [7, 11, 12, 20, 21] } as const;
/** Números en la versión final de 32 ítems (entre paréntesis en el artículo, los de 36). */
export const EVITACION_ECR = [1, 3, 4, 6, 8, 10, 11, 13, 15, 17, 19, 21, 23, 24, 27, 29, 31] as const;
export const ANSIEDAD_ECR = [2, 5, 7, 9, 12, 14, 16, 18, 20, 22, 25, 26, 28, 30, 32] as const;
export const INVERSOS_ECR = [3, 13, 17, 20, 23, 24, 27, 29, 31] as const;

/** Percentiles del PSWQ-11, muestra total (Sandín et al., 2009, tabla 6). */
const PERCENTILES_PSWQ11: readonly [number, number][] = [
  [95, 48], [90, 45], [85, 43], [80, 41], [75, 39], [70, 37], [65, 35], [60, 34], [55, 33], [50, 31],
  [45, 30], [40, 29], [35, 27], [30, 26], [25, 24], [20, 23], [15, 20], [10, 18], [5, 16],
];
export const percentilPswq11 = (total: number) => PERCENTILES_PSWQ11.find(([, corte]) => total >= corte)?.[0] ?? null;

/* ------------------------------ calificadores ------------------------------ */

const CALIFICAR: Record<EscalaId, (items: Items) => ResultadoEscala> = {
  rosenberg: (items) => {
    const total = todos(10).reduce((s, n) => s + ((INVERSOS_ROSENBERG as readonly number[]).includes(n) ? 5 - items[n - 1]! : items[n - 1]!), 0);
    const k = total <= 25 ? 0 : total <= 29 ? 1 : 2;
    const nivel = ["Baja", "Media", "Alta"][k];
    return {
      subescalas: [
        {
          id: "total", nombre: "Autoestima global", valor: total, texto: mostrar(total), min: 10, max: 40, nivel,
          tono: (["atencion", "leve", "bien"] as const)[k],
          referencia: "Hasta 25 baja, 26–29 media, 30–40 alta (convención de uso, no son cortes clínicos)",
          lectura: ["La valoración de sí es predominantemente negativa: explorar autocrítica, origen y situaciones en que aparece.", "Valoración de sí intermedia: conviene ver en qué áreas baja.", "Valoración de sí favorable."][k],
          paciente: [
            "En este momento le cuesta verse con aprecio y suele fijarse más en lo que falta que en lo que ya tiene. Esto se puede trabajar: aprenderemos a reconocer la autocrítica y a tratarle con más justicia.",
            "Tiene una imagen de sí con aspectos buenos y otros que le pesan. Veremos en qué situaciones baja y cómo sostenerla.",
            "Reconoce su valor y sus cualidades. Es un apoyo importante para lo que estamos trabajando.",
          ][k],
        },
      ],
      alertas: [],
      observaciones: [],
      notas: ["Rosenberg no publicó puntos de corte clínicos: el nivel es orientativo. Lo más útil es comparar a la persona consigo misma en el tiempo."],
      insignia: `Autoestima ${total}/40 · ${nivel.toLowerCase()}`,
    };
  },

  fmps: (items) => {
    const def = [
      ["errores", "Preocupación por los errores", 20.09, 7.72, "Vive el error como fracaso o pérdida de valor. Es la dimensión central del perfeccionismo desadaptativo.", "Los errores le pesan mucho y a veces los siente como un fracaso personal."],
      ["dudas", "Dudas sobre las acciones", 11.01, 3.67, "Duda de haber hecho bien las cosas: explorar repetición, comprobación y demoras.", "Suele quedarse con la duda de si hizo bien las cosas y eso le quita tiempo o tranquilidad."],
      ["estandares", "Estándares personales", 20.22, 6.14, "Metas muy altas. Por sí solas no son un problema: importa si se combinan con preocupación por los errores.", "Se pone metas altas. Es una fortaleza cuando van acompañadas de flexibilidad y descanso."],
      ["expectativas", "Expectativas de los padres", 11.9, 4.98, "Percibe que sus padres esperaban mucho: explorar cómo lo vive hoy.", "Siente que en su familia se esperaba mucho de usted."],
      ["criticas", "Críticas de los padres", 7.43, 3.66, "Percibe crítica o poca comprensión de sus errores en la familia.", "Recuerda críticas o poca comprensión cuando se equivocaba."],
      ["organizacion", "Organización", 20.15, 5.78, "Gusto por el orden. Suele ser un rasgo adaptativo; no se interpreta como problema.", "El orden y la organización son importantes para usted."],
    ] as const;
    const subescalas = def.map(([id, nombre, media, de, lectura, paciente]): SubescalaResultado => {
      const nums = SUBESCALAS_FMPS[id];
      const v = suma(items, nums);
      const m = frenteAMuestra(v, media, de);
      const rasgo = id === "organizacion" || id === "estandares";
      return {
        id, nombre, valor: v, texto: mostrar(v), min: nums.length, max: nums.length * 5, nivel: m.nivel,
        tono: rasgo ? (m.k > 0 ? "leve" : "bien") : TONO_MUESTRA[m.k],
        referencia: `Media ${mostrar(media, 1)} (DE ${mostrar(de, 1)})`,
        lectura: m.k > 0 ? lectura : "Sin elevación frente a la muestra de referencia.",
        paciente: m.k > 0 ? paciente : "Este aspecto está dentro de lo habitual.",
      };
    });
    const total = suma(items, todos(35));
    const t = frenteAMuestra(total, 90.72, 22.48);
    const alto = (id: string) => subescalas.find((s) => s.id === id)!.nivel.includes("encima");
    return {
      subescalas: [
        {
          id: "total", nombre: "Perfeccionismo, total", valor: total, texto: mostrar(total), min: 35, max: 175, nivel: t.nivel, tono: TONO_MUESTRA[t.k],
          referencia: "Media 90,7 (DE 22,5)",
          lectura: "El total mezcla aspectos adaptativos y desadaptativos: leer sobre todo las dimensiones.",
          paciente: t.k > 0 ? "La exigencia ocupa un lugar importante en su vida. Buscaremos conservar lo que le ayuda y soltar lo que le desgasta." : "Su nivel general de exigencia está dentro de lo habitual.",
        },
        ...subescalas,
      ],
      alertas: [],
      observaciones: [
        ...(alto("errores") && alto("estandares") ? ["Estándares altos junto con preocupación por los errores: patrón de perfeccionismo desadaptativo. Considerar experimentos conductuales de «hacerlo suficientemente bien»."] : []),
        ...(alto("dudas") ? ["Dudas sobre las acciones elevadas: descartar síntomas obsesivo-compulsivos (la escala DOCS está en el EAPI)."] : []),
      ],
      notas: ["Sin puntos de corte clínicos. La referencia es una muestra de 582 mujeres universitarias españolas (Gelabert et al., 2011): tomarla con cautela en hombres, otras edades y Guatemala."],
      insignia: `FMPS ${total}/175 · errores ${subescalas[0].texto}/45`,
    };
  },

  "ecr-s": (items) => {
    const valor = (n: number) => ((INVERSOS_ECR as readonly number[]).includes(n) ? 8 - items[n - 1]! : items[n - 1]!);
    const media = (nums: readonly number[]) => redondeo(nums.reduce((s, n) => s + valor(n), 0) / nums.length, 2);
    const ansiedad = media(ANSIEDAD_ECR);
    const evitacion = media(EVITACION_ECR);
    const a = frenteAMuestra(ansiedad, 4.2, 0.93);
    const e = frenteAMuestra(evitacion, 2.59, 0.91);
    return {
      subescalas: [
        {
          id: "ansiedad", nombre: "Ansiedad ante el abandono", valor: ansiedad, texto: mostrar(ansiedad, 1), min: 1, max: 7, nivel: a.nivel, tono: TONO_MUESTRA[a.k],
          referencia: "Media 4,2 (DE 0,9)",
          lectura: a.k > 0 ? "Temor al rechazo y necesidad de confirmación: explorar qué los activa y cómo los expresa a la pareja." : "Sin elevación frente a la muestra de referencia.",
          paciente: a.k > 0 ? "En sus relaciones aparece con frecuencia el temor a que le dejen o a no importar lo suficiente. Trabajaremos en pedir cercanía con calma y en sentir más seguridad." : "Vive sus relaciones con un nivel habitual de seguridad sobre el afecto de la otra persona.",
        },
        {
          id: "evitacion", nombre: "Evitación de la intimidad", valor: evitacion, texto: mostrar(evitacion, 1), min: 1, max: 7, nivel: e.nivel, tono: TONO_MUESTRA[e.k],
          referencia: "Media 2,6 (DE 0,9)",
          lectura: e.k > 0 ? "Incomodidad con la cercanía y con depender del otro: explorar cómo toma distancia y qué protege con ella." : "Sin elevación frente a la muestra de referencia.",
          paciente: e.k > 0 ? "Le cuesta abrirse o apoyarse en su pareja y tiende a tomar distancia para sentirse a salvo. Iremos a su ritmo para que la cercanía se sienta segura." : "Se siente razonablemente cómodo/a con la cercanía y con apoyarse en su pareja.",
        },
      ],
      alertas: [],
      observaciones: a.k > 0 && e.k > 0 ? ["Ansiedad y evitación altas a la vez: puede haber deseo de cercanía junto con temor a ella."] : [],
      notas: ["Son dos dimensiones continuas: evitar rotular a la persona con un «estilo». Referencia: población general del País Vasco (Alonso-Arbiol et al., 2007, estudio 2, con los 36 ítems); no hay baremo guatemalteco."],
      insignia: `Ansiedad ${mostrar(ansiedad, 1)} · evitación ${mostrar(evitacion, 1)} (1–7)`,
    };
  },

  "pswq-11": (items) => {
    const total = suma(items, todos(11));
    const p = percentilPswq11(total);
    const k = total >= 45 ? 2 : total >= 39 ? 1 : 0;
    const nivel = ["Dentro de lo habitual", "Alta", "Muy alta"][k];
    return {
      subescalas: [
        {
          id: "total", nombre: "Preocupación", valor: total, texto: mostrar(total), min: 11, max: 55, nivel, tono: (["bien", "leve", "atencion"] as const)[k],
          referencia: `${p === null ? "Por debajo del percentil 5" : `Percentil ${p} o más`} · 39 = percentil 75, 45 = percentil 90`,
          lectura: k ? "Preocupación frecuente y difícil de controlar: explorar criterios de ansiedad generalizada (complementar con GAD-7)." : "Sin elevación frente a la muestra de referencia.",
          paciente: k ? "Las preocupaciones ocupan mucho espacio y cuesta detenerlas. Aprenderemos a distinguir las que tienen solución de las que solo dan vueltas." : "Su nivel de preocupación está dentro de lo habitual.",
        },
      ],
      alertas: [],
      observaciones: [],
      notas: ["Los niveles usan los percentiles 75 y 90 de 1052 personas no clínicas de España (Sandín et al., 2009): indican qué tan frecuente es la puntuación, no un diagnóstico."],
      insignia: `Preocupación ${total}/55 · ${nivel.toLowerCase()}`,
    };
  },

  rrs: (items) => {
    const total = suma(items, todos(22));
    const rep = suma(items, SUBESCALAS_RRS.reproches);
    const ref = suma(items, SUBESCALAS_RRS.reflexion);
    const t = frenteAMuestra(total, 44.5, 12.5);
    const r = frenteAMuestra(rep, 10.1, 3.4);
    const f = frenteAMuestra(ref, 10.1, 3.2);
    return {
      subescalas: [
        {
          id: "total", nombre: "Rumiación, total", valor: total, texto: mostrar(total), min: 22, max: 88, nivel: t.nivel, tono: TONO_MUESTRA[t.k], referencia: "Media 44,5 (DE 12,5)",
          lectura: t.k > 0 ? "Responde a la tristeza dándole vueltas: factor que mantiene el ánimo bajo." : "Sin elevación frente a la muestra de referencia.",
          paciente: t.k > 0 ? "Cuando está triste, los pensamientos suelen dar muchas vueltas y eso alarga el malestar. Practicaremos formas de notarlo y salir de ese círculo." : "Cuando está triste, los pensamientos no se quedan dando vueltas más de lo habitual.",
        },
        {
          id: "reproches", nombre: "Reproches", valor: rep, texto: mostrar(rep), min: 5, max: 20, nivel: r.nivel, tono: TONO_MUESTRA[r.k], referencia: "Media 10,1 (DE 3,4)",
          lectura: r.k > 0 ? "Es el componente más ligado a síntomas depresivos: priorizarlo en la intervención." : "Sin elevación frente a la muestra de referencia.",
          paciente: r.k > 0 ? "Aparecen con frecuencia preguntas como «¿por qué a mí?» o comparaciones que lastiman. Son un buen punto para empezar." : "Los reproches hacia sí están dentro de lo habitual.",
        },
        {
          id: "reflexion", nombre: "Reflexión", valor: ref, texto: mostrar(ref), min: 5, max: 20, nivel: f.nivel, tono: "bien", referencia: "Media 10,1 (DE 3,2)",
          lectura: "Intento deliberado de entender lo que siente; se asocia poco con depresión. No se interpreta como problema por sí sola.",
          paciente: f.k > 0 ? "Dedica tiempo a entender lo que siente. Es un recurso que podemos aprovechar para buscar soluciones." : "Su forma de reflexionar sobre lo que siente está dentro de lo habitual.",
        },
      ],
      alertas: [],
      observaciones: [],
      notas: ["Sin puntos de corte clínicos. Referencia: 254 adultos de España (Hervás, 2008). Varios ítems se superponen con síntomas depresivos: leerla junto con el PHQ-9."],
      insignia: `Rumiación ${total}/88 · reproches ${rep}/20`,
    };
  },

  "bas-2": (items) => {
    const media = redondeo(suma(items, todos(10)) / 10, 1);
    const k = media < 3 ? 0 : media < 4 ? 1 : 2;
    const nivel = ["Baja", "Intermedia", "Alta"][k];
    return {
      subescalas: [
        {
          id: "total", nombre: "Apreciación corporal", valor: media, texto: mostrar(media, 1), min: 1, max: 5, nivel, tono: (["atencion", "leve", "bien"] as const)[k],
          referencia: "Promedio de 1 a 5 (3 = «a veces», 4 = «a menudo»)",
          lectura: k === 0 ? "Aprecia poco su cuerpo: explorar evitación, comparación y conducta alimentaria." : k === 1 ? "Aprecio corporal variable: ver en qué situaciones baja." : "Relación favorable con su cuerpo.",
          paciente: [
            "Hoy le cuesta sentir aprecio por su cuerpo. Trabajaremos en tratarlo con más respeto y en depender menos de la comparación.",
            "Hay momentos en que se siente bien con su cuerpo y otros en que no. Veremos qué ayuda a que los primeros sean más frecuentes.",
            "Tiene una relación de respeto y aprecio con su cuerpo.",
          ][k],
        },
      ],
      alertas: [],
      observaciones: [],
      notas: ["La escala no tiene puntos de corte: el nivel solo traduce el promedio a las opciones de respuesta."],
      insignia: `Apreciación corporal ${mostrar(media, 1)}/5`,
    };
  },

  audit: (items) => {
    const total = suma(items, todos(10));
    const k = total <= 7 ? 0 : total <= 15 ? 1 : total <= 19 ? 2 : 3;
    const nivel = ["Zona I · bajo riesgo", "Zona II · consumo de riesgo", "Zona III · consumo perjudicial", "Zona IV · posible dependencia"][k];
    const maximo = [4, 5, 6].some((n) => (items[n - 1] ?? 0) >= 2) || [9, 10].some((n) => items[n - 1] === 4);
    const sub = (id: string, nombre: string, nums: number[], lectura: string, elevado: boolean): SubescalaResultado => {
      const v = suma(items, nums);
      return {
        id, nombre, valor: v, texto: mostrar(v), min: 0, max: nums.length * 4, nivel: elevado ? "Para revisar" : "Sin señales", tono: elevado ? "atencion" : "bien",
        referencia: `Preguntas ${nums[0]} a ${nums[nums.length - 1]}`, lectura: elevado ? lectura : "Sin señales en estas preguntas.",
        paciente: elevado ? "Hay aspectos de esta área que conviene conversar." : "Sin señales de preocupación en esta área.",
      };
    };
    return {
      subescalas: [
        {
          id: "total", nombre: "Consumo de alcohol, total", valor: total, texto: mostrar(total), min: 0, max: 40, nivel, tono: (["bien", "leve", "atencion", "alto"] as const)[k],
          referencia: "0–7, 8–15, 16–19 y 20–40 (OMS, 2001)",
          lectura: ["Educación sobre el alcohol.", "Consejo simple para reducir el consumo de riesgo.", "Consejo simple más terapia breve y seguimiento continuado.", "Derivar a un especialista para evaluación diagnóstica y tratamiento."][k],
          paciente: [
            "Su consumo está en la zona de bajo riesgo.",
            "Su forma de beber puede llegar a afectar su salud. Conversaremos sobre cómo reducirla.",
            "Su forma de beber ya puede estar afectándole. Haremos un plan para reducirla y revisaremos cómo va.",
            "Es importante hacer una evaluación más completa de su consumo, con apoyo especializado. No tiene que resolverlo a solas.",
          ][k],
        },
        sub("consumo", "Nivel de consumo", [1, 2, 3], "Puntúa en cantidad o en consumo de 6 o más: consumo en un nivel de riesgo.", (items[1] ?? 0) >= 1 || (items[2] ?? 0) >= 1),
        sub("dependencia", "Señales de dependencia", [4, 5, 6], "Presencia o inicio de dependencia: evaluar síntomas de abstinencia antes de aconsejar suspender.", suma(items, [4, 5, 6]) > 0),
        sub("dano", "Daños relacionados", [7, 8, 9, 10], "Ya hay consecuencias relacionadas con el alcohol.", suma(items, [7, 8, 9, 10]) > 0),
      ],
      alertas: k === 3 ? [`AUDIT ${total}/40: posible dependencia de alcohol. La OMS recomienda derivar a evaluación especializada.`] : [],
      observaciones: [
        ...(maximo && k < 3 ? ["Por sus respuestas en dependencia o daños, el manual sugiere el nivel máximo de intervención aunque el total sea menor de 20."] : []),
        ...(total === 7 ? ["En mujeres y en mayores de 65 años, el manual sugiere usar 7 como punto de corte."] : []),
      ],
      notas: ["Tamizaje, no diagnóstico. No mide otras sustancias."],
      insignia: `AUDIT ${total}/40 · ${nivel.split(" · ")[1]}`,
    };
  },

  "snap-iv": (items) => {
    const area = (id: string, nombre: string, nums: number[], corte: number): { s: SubescalaResultado; sintomas: number } => {
      const v = suma(items, nums);
      const sintomas = nums.filter((n) => (items[n - 1] ?? 0) >= 2).length;
      const sobre = v >= corte;
      const s: SubescalaResultado = {
        id, nombre, valor: v, texto: mostrar(v), min: 0, max: 27, nivel: sobre ? "Sobre el punto de corte" : "Bajo el punto de corte", tono: sobre ? "atencion" : "bien",
        referencia: `Corte ${corte}/27 · ${sintomas} de 9 síntomas en «mucho» o «demasiado»`,
        lectura: sobre || sintomas >= 6 ? "Amerita evaluación completa: historia del desarrollo, dos ambientes (casa y escuela) y descarte de ansiedad, sueño y aprendizaje." : "Sin elevación en esta área según quien responde.",
        paciente: sobre ? "Hay conductas en esta área que conviene evaluar con más detalle." : "Sin señales de preocupación en esta área.",
      };
      return { s, sintomas };
    };
    const ina = area("inatencion", "Inatención", todos(9), 15);
    const hip = area("hiperactividad", "Hiperactividad e impulsividad", todos(9).map((n) => n + 9), 16);
    return {
      subescalas: [ina.s, hip.s],
      alertas: [],
      observaciones: [ina, hip].filter((x) => x.sintomas >= 6).map((x) => `${x.s.nombre}: ${x.sintomas} síntomas frecuentes (el DSM pide 6 o más en menores de 17 años, en dos o más ambientes).`),
      notas: ["Puntos de corte de la adaptación argentina (Grañana et al., 2011); varían entre países. Comparar siempre un informe de casa con uno de la escuela."],
      insignia: `Inatención ${ina.s.texto}/27 · hiperactividad ${hip.s.texto}/27`,
    };
  },

  "c-ssrs": (items) => {
    const si = (n: number) => items[n - 1] === 1;
    const k = si(4) || si(5) || si(7) ? 3 : si(3) || si(6) ? 2 : si(1) || si(2) ? 1 : 0;
    const nivel = ["Sin respuestas positivas", "Riesgo bajo", "Riesgo moderado", "Riesgo alto"][k];
    const lectura = [
      "Sin ideación ni conducta suicida referida. Reevaluar si cambia el estado clínico.",
      "Ideación sin método ni intención: evaluar factores de riesgo y protección, y dar seguimiento.",
      "Evaluación de riesgo completa hoy, plan de seguridad y contacto de apoyo.",
      "Requiere medidas de seguridad inmediatas: no dejar a la persona sola, restringir medios, avisar a su contacto y derivar a emergencia o psiquiatría.",
    ][k];
    return {
      subescalas: [
        { id: "total", nombre: "Nivel de riesgo", valor: k, texto: nivel, min: 0, max: 3, nivel, tono: (["bien", "leve", "atencion", "alto"] as const)[k], referencia: "Respuesta positiva de mayor nivel (Columbia Lighthouse Project)", lectura, paciente: "" },
      ],
      alertas: k ? [`C-SSRS: ${nivel.toLowerCase()}. ${lectura}`] : [],
      observaciones: [],
      notas: ["El tamizaje orienta y no sustituye el juicio clínico. Ante la duda, actuar según el nivel superior."],
      insignia: `C-SSRS · ${nivel.toLowerCase()}`,
    };
  },
};

export const calificarEscala = (d: Pick<EscalaRespuesta, "instrumento" | "items">): ResultadoEscala => CALIFICAR[d.instrumento](d.items);

/** Una puntuación más alta es favorable (en las demás, indica más dificultad). */
export const MAS_ES_MEJOR: readonly EscalaId[] = ["rosenberg", "bas-2"];

/** Diferencia entre dos aplicaciones, sin afirmar un cambio fiable (estas escalas no lo tienen establecido aquí). */
export function cambioEscala(id: EscalaId, subescala: string, antes: number, ahora: number): string {
  const d = redondeo(ahora - antes, 2);
  if (d === 0) return "Sin cambio";
  // Rasgos que no son buenos ni malos por sí solos: solo la diferencia.
  if (["organizacion", "estandares", "reflexion"].includes(subescala)) return `${d > 0 ? "+" : "−"}${mostrar(Math.abs(d))}`;
  const favorable = MAS_ES_MEJOR.includes(id) ? d > 0 : d < 0;
  return `${d > 0 ? "+" : "−"}${mostrar(Math.abs(d), Number.isInteger(d) ? 0 : 1)} · ${favorable ? "más favorable" : "menos favorable"}`;
}
