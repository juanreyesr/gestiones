/**
 * Escalas publicadas que la IA suele sugerir y que se aplican por enlace (el paciente o su
 * cuidador) o en el panel (el terapeuta). Solo el contenido: preguntas, opciones, instrucciones,
 * fuente y condiciones de uso. La página pública importa este archivo, así que la calificación
 * va aparte (calificacion.ts).
 *
 * Las preguntas se transcribieron de la versión en español citada en `fuente`; no se modifican
 * (solo se corrigen erratas ortográficas). Para agregar otra escala: su definición aquí, su
 * calificación en calificacion.ts y las palabras que la identifican en propuestas.ts.
 */
export const ESCALA_IDS = ["rosenberg", "fmps", "ecr-s", "pswq-11", "rrs", "bas-2", "audit", "snap-iv", "c-ssrs"] as const;
export type EscalaId = (typeof ESCALA_IDS)[number];
export const esEscala = (id: unknown): id is EscalaId => typeof id === "string" && (ESCALA_IDS as readonly string[]).includes(id);

export type OpcionEscala = { v: number; t: string };
export type Escala = {
  id: EscalaId;
  sigla: string;
  /** Nombre profesional (panel e informes). */
  nombre: string;
  /** Título que ve quien responde: no adelanta qué mide. */
  tituloPublico: string;
  mide: string;
  responde: "paciente" | "cuidador";
  /** Entrevista: solo la aplica el terapeuta; no se envía por enlace. */
  soloTerapeuta?: boolean;
  trato: "tu" | "usted";
  minutos: string;
  edadMinima?: number;
  instruccion: string;
  items: readonly string[];
  /** Opciones de todas las preguntas o, si cambian, las de cada una. */
  opciones: readonly OpcionEscala[] | readonly (readonly OpcionEscala[])[];
  fuente: string;
  /** Condiciones de uso verificadas (se muestran al terapeuta). */
  uso: string;
};

const rango = (desde: number, hasta: number, textos: Record<number, string>): OpcionEscala[] =>
  Array.from({ length: hasta - desde + 1 }, (_, i) => ({ v: desde + i, t: textos[desde + i] ?? "" }));

const FRECUENCIA_AUDIT = rango(0, 4, { 0: "Nunca", 1: "Menos de una vez al mes", 2: "Mensualmente", 3: "Semanalmente", 4: "A diario o casi a diario" });
const DANO_AUDIT: OpcionEscala[] = [
  { v: 0, t: "No" },
  { v: 2, t: "Sí, pero no en el curso del último año" },
  { v: 4, t: "Sí, el último año" },
];
const SI_NO: OpcionEscala[] = [
  { v: 0, t: "No" },
  { v: 1, t: "Sí" },
];

export const ESCALAS: Record<EscalaId, Escala> = {
  rosenberg: {
    id: "rosenberg",
    sigla: "RSE",
    nombre: "Escala de Autoestima de Rosenberg (RSE)",
    tituloPublico: "Cuestionario sobre cómo te ves",
    mide: "Autoestima global",
    responde: "paciente",
    trato: "tu",
    minutos: "2 a 3 minutos",
    edadMinima: 12,
    instruccion: "Lee las frases que figuran a continuación y señala el nivel de acuerdo o desacuerdo que tienes con cada una de ellas.",
    items: [
      "Me siento una persona tan valiosa como las otras",
      "Generalmente me inclino a pensar que soy un fracaso",
      "Creo que tengo algunas cualidades buenas",
      "Soy capaz de hacer las cosas tan bien como los demás",
      "Creo que no tengo mucho de lo que estar orgulloso/a",
      "Tengo una actitud positiva hacia mí mismo/a",
      "En general me siento satisfecho/a conmigo mismo/a",
      "Me gustaría tener más respeto por mí mismo/a",
      "Realmente me siento inútil en algunas ocasiones",
      "A veces pienso que no sirvo para nada",
    ],
    opciones: rango(1, 4, { 1: "Muy en desacuerdo", 2: "En desacuerdo", 3: "De acuerdo", 4: "Muy de acuerdo" }),
    fuente: "Rosenberg (1965); versión en español de Atienza, Balaguer y Moreno (2000), Universitat de València.",
    uso: "Dominio público, también para traducciones y adaptaciones, citando la fuente (Departamento de Sociología, Universidad de Maryland).",
  },
  fmps: {
    id: "fmps",
    sigla: "FMPS",
    nombre: "Escala Multidimensional de Perfeccionismo de Frost (FMPS)",
    tituloPublico: "Cuestionario sobre metas y exigencia",
    mide: "Perfeccionismo en 6 dimensiones",
    responde: "paciente",
    trato: "usted",
    minutos: "7 a 10 minutos",
    edadMinima: 16,
    instruccion: "Elija el número que mejor corresponda a su grado de acuerdo en cada frase: 1 = en total desacuerdo, 5 = completamente de acuerdo.",
    items: [
      "Mis padres me fijaron metas muy altas",
      "La organización es muy importante para mí",
      "Cuando era niño/a fui castigado por no hacer las cosas a la perfección",
      "Si no me fijo metas muy elevadas probablemente acabaré siendo una persona de segunda categoría",
      "Mis padres nunca intentaron entender mis errores",
      "Es importante para mí ser absolutamente competente en todo lo que hago",
      "Soy una persona ordenada",
      "Intento ser una persona organizada",
      "Si fallo en el trabajo, en la escuela o en casa soy un fracaso como persona",
      "Debo preocuparme si cometo un error",
      "Mis padres querían que yo fuera el/la mejor en todo",
      "Me fijo metas más elevadas que la mayoría de la gente",
      "Si alguien hace mejor que yo las cosas en el trabajo, en la escuela o en casa me siento como si hubiera fracasado completamente",
      "Si fallo en parte, es tan malo como fracasar completamente",
      "Para mi familia solo son buenos los resultados excelentes",
      "Soy muy bueno/a concentrando mis esfuerzos para alcanzar una meta",
      "Incluso cuando hago algo muy cuidadosamente, a menudo siento que no lo he hecho del todo bien",
      "Odio no ser el/la mejor en todo lo que hago",
      "Me propongo metas excesivamente altas",
      "Mis padres han esperado grandes cosas de mí",
      "La gente probablemente tendrá peor opinión de mí si cometo un error",
      "Pienso que nunca llegaré a satisfacer las expectativas de mis padres",
      "Si no hago las cosas tan bien como el resto de personas quiere decir que soy inferior a ellas",
      "Otras personas parecen conformarse con menos que yo",
      "Si no lo hago bien siempre, la gente no me respetará",
      "Mis padres siempre han tenido más expectativas sobre mi futuro que yo",
      "Trato de ser una persona ordenada",
      "En general tengo dudas acerca de lo que hago",
      "La limpieza tiene mucha importancia para mí",
      "Espero hacer las cosas de cada día mejor que la mayoría de la gente",
      "Soy una persona organizada",
      "Tiendo a atrasarme en mi trabajo porque repito las cosas una y otra vez",
      "Me lleva mucho tiempo hacer las cosas correctamente",
      "Cuantos menos errores cometa más personas me querrán",
      "Siento que nunca cumpliré las expectativas de mis padres",
    ],
    opciones: rango(1, 5, { 1: "En total desacuerdo", 5: "Completamente de acuerdo" }),
    fuente: "Frost et al. (1990); versión española de Gelabert et al. (2011), Psicothema, 23(1), 133-139.",
    uso: "Los ítems están publicados íntegros en Psicothema (acceso abierto). No encontré una licencia expresa para uso clínico: conviene confirmarla con los autores.",
  },
  "ecr-s": {
    id: "ecr-s",
    sigla: "ECR-S",
    nombre: "Experiencias en Relaciones Cercanas, versión española (ECR-S)",
    tituloPublico: "Cuestionario sobre relaciones de pareja",
    mide: "Apego adulto: ansiedad y evitación",
    responde: "paciente",
    trato: "usted",
    minutos: "6 a 8 minutos",
    edadMinima: 16,
    instruccion:
      "Estas frases describen cómo se siente en sus relaciones de pareja. Responda pensando en cómo vive las relaciones en general, no solo en lo que ocurre en la actual: 1 = totalmente en desacuerdo, 7 = totalmente de acuerdo.",
    // Versión final de 32 ítems: los autores eliminaron el 4, 12, 26 y 29 de los 36 originales.
    items: [
      "Prefiero no mostrar a mi pareja cómo me siento por dentro",
      "Me preocupa que me abandonen",
      "Me siento muy cómodo/a teniendo un alto grado de intimidad con mi pareja",
      "Cuando mi pareja comienza a establecer mayor intimidad conmigo, me doy cuenta que me suelo cerrar",
      "Me preocupa que mi pareja no se interese por mí tanto como me intereso yo por ella",
      "Me siento violento/a cuando mi pareja quiere demasiada intimidad afectiva",
      "Me preocupa bastante el hecho de perder a mi pareja",
      "No me siento cómodo/a abriéndome a mi pareja",
      "A menudo deseo que los sentimientos de mi pareja hacia mí fueran tan fuertes como mis sentimientos hacia él/ella",
      "Quiero acercarme afectivamente a mi pareja, pero a la vez marco las distancias con él/ella",
      "Me pongo nervioso/a cuando mi pareja consigue demasiada intimidad afectiva conmigo",
      "Me preocupa estar solo/a",
      "Me siento a gusto compartiendo mis sentimientos y pensamientos íntimos con mi pareja",
      "A veces mi deseo de excesiva intimidad asusta a la gente",
      "Intento evitar establecer un grado de intimidad muy elevado con mi pareja",
      "Necesito que mi pareja me confirme constantemente que me ama",
      "Encuentro relativamente fácil establecer intimidad afectiva con mi pareja",
      "A veces siento que presiono a mi pareja para que muestre más sentimientos, más compromiso",
      "Encuentro difícil permitirme depender de mi pareja",
      "No me preocupa a menudo la idea de ser abandonado/a",
      "Prefiero no tener demasiada intimidad afectiva con mi pareja",
      "Si no puedo hacer que mi pareja muestre interés por mí, me disgusto o me enfado",
      "Se lo cuento todo a mi pareja",
      "Normalmente discuto mis problemas y preocupaciones con mi pareja",
      "Cuando no tengo una relación, me siento un poco ansioso/a e inseguro/a",
      "Me siento frustrado/a cuando mi pareja no me hace tanto caso como a mí me gustaría",
      "No me importa pedirle a mi pareja consuelo, consejo, o ayuda",
      "Me siento frustrado/a si mi pareja no está disponible cuando la necesito",
      "Ayuda mucho recurrir a la pareja en épocas de crisis",
      "Cuando mi pareja me critica, me siento muy mal",
      "Recurro a mi pareja para muchas cosas, entre otras, consuelo y tranquilidad",
      "Me tomo a mal que mi pareja pase tiempo lejos de mí",
    ],
    opciones: rango(1, 7, { 1: "Totalmente en desacuerdo", 7: "Totalmente de acuerdo" }),
    fuente: "Brennan, Clark y Shaver (1998); versión española de Alonso-Arbiol, Balluerka y Shaver (2007), Personal Relationships, 14, 45-63.",
    uso: "La familia ECR es libre para investigación no comercial, según sus autores; el uso comercial requiere permiso. Para consulta privada conviene confirmarlo con los autores.",
  },
  "pswq-11": {
    id: "pswq-11",
    sigla: "PSWQ-11",
    nombre: "Cuestionario de Preocupación de Pensilvania, 11 ítems (PSWQ-11)",
    tituloPublico: "Cuestionario sobre preocupaciones",
    mide: "Preocupación patológica (rasgo)",
    responde: "paciente",
    trato: "usted",
    minutos: "2 a 3 minutos",
    edadMinima: 16,
    instruccion:
      "Lea cada enunciado y elija el número que mejor se ajuste a su forma de sentir habitual: 1 = no es en absoluto típico en mí, 5 = es muy típico en mí. No piense demasiado cada frase.",
    items: [
      "Me agobian mis preocupaciones",
      "Son muchas las circunstancias que hacen que me sienta preocupado/a",
      "Sé que no debería estar tan preocupado/a por las cosas, pero no puedo hacer nada por evitarlo",
      "Cuando estoy bajo estados de tensión tiendo a preocuparme muchísimo",
      "Siempre estoy preocupado/a por algo",
      "Tan pronto como termino una tarea, enseguida empiezo a preocuparme sobre alguna otra cosa que debo hacer",
      "Toda mi vida he sido una persona muy preocupada",
      "Soy consciente de que me he preocupado excesivamente por las cosas",
      "Una vez que comienzan mis preocupaciones no puedo detenerlas",
      "Estoy preocupado/a constantemente",
      "Cuando tengo algún proyecto no dejo de preocuparme hasta haberlo efectuado",
    ],
    opciones: rango(1, 5, { 1: "Nada típico en mí", 2: "Poco típico", 3: "Relativamente típico", 4: "Bastante típico", 5: "Muy típico en mí" }),
    fuente: "Meyer et al. (1990); validación española de Sandín, Chorot, Valiente y Lostao (2009), Revista de Psicopatología y Psicología Clínica, 14(2), 107-122.",
    uso: "El original se describe como de dominio público (documentación de CamCOPS). La versión española está publicada íntegra en acceso abierto.",
  },
  rrs: {
    id: "rrs",
    sigla: "RRS",
    nombre: "Escala de Respuestas Rumiativas (RRS)",
    tituloPublico: "Cuestionario sobre los pensamientos cuando hay tristeza",
    mide: "Rumiación: reproches y reflexión",
    responde: "paciente",
    trato: "tu",
    minutos: "4 a 5 minutos",
    edadMinima: 16,
    instruccion:
      "Las personas piensan y hacen distintas cosas cuando se sienten tristes, deprimidas o abatidas. Indica con qué frecuencia piensas o actúas de esa manera cuando estás abatido/a, triste o deprimido/a. Indica lo que generalmente haces, no lo que crees que deberías hacer.",
    items: [
      "Piensas en lo solo/a que te sientes",
      "Piensas «No seré capaz de hacer mi trabajo/tarea si no soy capaz de quitarme esto de encima»",
      "Piensas en tus sensaciones de fatiga y molestias",
      "Piensas en lo duro que te resulta concentrarte",
      "Piensas: «¿Qué he hecho yo para merecerme esto?»",
      "Piensas en lo pasivo/a y desmotivado/a que te sientes",
      "Analizas los sucesos recientes para entender por qué estás deprimido/a",
      "Piensas acerca de cómo pareces no sentir ya nada",
      "Piensas «¿Por qué no puedo conseguir hacer las cosas?»",
      "Piensas «¿Por qué siempre reacciono de esta forma?»",
      "Te vas por ahí solo/a y piensas en por qué te sientes así",
      "Escribes lo que estás pensando y lo analizas",
      "Piensas acerca de una situación reciente, anhelando que hubiera ido mejor",
      "Piensas: «No seré capaz de concentrarme si continúo sintiéndome de esta manera»",
      "Piensas «¿Por qué tengo problemas que el resto de las personas no tienen?»",
      "Piensas: «¿Por qué no puedo controlar las cosas mejor?»",
      "Piensas en lo triste que te sientes",
      "Piensas sobre todos tus defectos, debilidades, fallos y equivocaciones",
      "Piensas sobre cómo no te apetece hacer nada",
      "Analizas tu forma de ser para intentar comprender por qué estás deprimido/a",
      "Te vas solo/a a algún sitio para pensar sobre cómo te sientes",
      "Piensas en cómo estás de irritado/a contigo mismo/a",
    ],
    opciones: rango(1, 4, { 1: "Casi nunca", 2: "Algunas veces", 3: "A menudo", 4: "Casi siempre" }),
    fuente: "Nolen-Hoeksema y Morrow (1991); adaptación al castellano de Hervás (2008), Revista de Psicopatología y Psicología Clínica, 13(2), 111-121.",
    uso: "La adaptación está publicada íntegra en acceso abierto. No encontré una licencia expresa para uso clínico: conviene confirmarla con el autor.",
  },
  "bas-2": {
    id: "bas-2",
    sigla: "BAS-2",
    nombre: "Escala de Apreciación Corporal-2 (BAS-2)",
    tituloPublico: "Cuestionario sobre la relación con su cuerpo",
    mide: "Imagen corporal positiva",
    responde: "paciente",
    trato: "usted",
    minutos: "2 a 3 minutos",
    edadMinima: 12,
    instruccion:
      "A continuación, leerá algunas frases sobre pensamientos acerca de su cuerpo. Lea cada una de ellas y escoja la respuesta con la que mejor se identifica. No hay respuestas «buenas» ni «malas».",
    items: [
      "Respeto mi cuerpo",
      "Me siento bien con mi cuerpo",
      "Siento que mi cuerpo tiene al menos algunas cualidades buenas",
      "Tengo una actitud positiva hacia mi cuerpo",
      "Estoy atenta/o a las necesidades de mi cuerpo",
      "Siento amor por mi cuerpo",
      "Aprecio las características diferentes y únicas de mi cuerpo",
      "Mi comportamiento revela mi actitud positiva hacia mi cuerpo; por ejemplo, mantengo mi frente en alto y sonrío",
      "Estoy cómoda(o) en mi cuerpo",
      "Siento que soy bella/guapo incluso si soy diferente a las imágenes de personas atractivas en los medios de comunicación (ej. modelos, actrices/actores)",
    ],
    opciones: rango(1, 5, { 1: "Nunca", 2: "Rara vez", 3: "A veces", 4: "A menudo", 5: "Siempre" }),
    fuente: "Tylka y Wood-Barcalow (2015); adaptación transcultural al español de Puerto Rico publicada en PubMed Central (PMC11655708).",
    uso: "Uso libre en investigación y clínica si no se modifican los ítems (Tracy Tylka, Ohio State University).",
  },
  audit: {
    id: "audit",
    sigla: "AUDIT",
    nombre: "Cuestionario de Identificación de los Trastornos debidos al Consumo de Alcohol (AUDIT)",
    tituloPublico: "Cuestionario sobre consumo de alcohol",
    mide: "Consumo de riesgo, perjudicial y posible dependencia de alcohol",
    responde: "paciente",
    trato: "usted",
    minutos: "2 a 3 minutos",
    edadMinima: 15,
    instruccion:
      "Debido a que el uso del alcohol puede afectar su salud e interferir con ciertos medicamentos y tratamientos, es importante que le hagamos algunas preguntas sobre su uso del alcohol. Sus respuestas serán confidenciales, así que sea honesto por favor. Una consumición equivale, por ejemplo, a una cerveza, una copa de vino o un trago de licor.",
    items: [
      "¿Con qué frecuencia consume alguna bebida alcohólica?",
      "¿Cuántas consumiciones de bebidas alcohólicas suele realizar en un día de consumo normal?",
      "¿Con qué frecuencia toma 6 o más bebidas alcohólicas en un solo día?",
      "¿Con qué frecuencia en el curso del último año ha sido incapaz de parar de beber una vez había empezado?",
      "¿Con qué frecuencia en el curso del último año no pudo hacer lo que se esperaba de usted porque había bebido?",
      "¿Con qué frecuencia en el curso del último año ha necesitado beber en ayunas para recuperarse después de haber bebido mucho el día anterior?",
      "¿Con qué frecuencia en el curso del último año ha tenido remordimientos o sentimientos de culpa después de haber bebido?",
      "¿Con qué frecuencia en el curso del último año no ha podido recordar lo que sucedió la noche anterior porque había estado bebiendo?",
      "¿Usted o alguna otra persona ha resultado herido porque usted había bebido?",
      "¿Algún familiar, amigo, médico o profesional sanitario ha mostrado preocupación por un consumo de bebidas alcohólicas o le ha sugerido que deje de beber?",
    ],
    opciones: [
      rango(0, 4, { 0: "Nunca", 1: "Una o menos veces al mes", 2: "De 2 a 4 veces al mes", 3: "De 2 a 3 veces a la semana", 4: "4 o más veces a la semana" }),
      rango(0, 4, { 0: "1 o 2", 1: "3 o 4", 2: "5 o 6", 3: "De 7 a 9", 4: "10 o más" }),
      FRECUENCIA_AUDIT,
      FRECUENCIA_AUDIT,
      FRECUENCIA_AUDIT,
      FRECUENCIA_AUDIT,
      FRECUENCIA_AUDIT,
      FRECUENCIA_AUDIT,
      DANO_AUDIT,
      DANO_AUDIT,
    ],
    fuente: "Babor, Higgins-Biddle, Saunders y Monteiro (2001), Organización Mundial de la Salud, versión en español de auto-pase.",
    uso: "La OMS permite reproducirlo libremente, pero no venderlo ni usarlo con fines comerciales.",
  },
  "snap-iv": {
    id: "snap-iv",
    sigla: "SNAP-IV",
    nombre: "Escala SNAP-IV de atención e hiperactividad, 18 ítems",
    tituloPublico: "Escala de comportamiento",
    mide: "Síntomas de inatención e hiperactividad/impulsividad en niños y adolescentes",
    responde: "cuidador",
    trato: "usted",
    minutos: "4 a 5 minutos",
    instruccion: "Marque la opción que mejor describa al niño, niña o adolescente.",
    items: [
      "No presta atención, es descuidado en sus tareas",
      "Se le hace difícil concentrarse en sus tareas o juegos",
      "Parece no escuchar lo que le dicen",
      "No obedece instrucciones o termina tareas",
      "Se le dificulta organizar su trabajo",
      "Evita lo que no le gusta, no se concentra",
      "Siempre pierde artículos escolares o del hogar (como sus juguetes, lápices o libros)",
      "Se distrae con estímulo externo con frecuencia",
      "Es olvidadizo en la rutina diaria",
      "Hace movimientos continuos con los pies y manos",
      "Se sale de su asiento cuando no debe",
      "Se trepa o corretea cuando no es apropiado",
      "No puede hacer nada con calma",
      "Es intranquilo y parece que tiene un motor",
      "Habla excesivamente",
      "Contesta antes de tiempo",
      "Se le hace difícil esperar su turno",
      "Interrumpe las actividades de otros",
    ],
    opciones: rango(0, 3, { 0: "No", 1: "Un poco", 2: "Mucho", 3: "Demasiado" }),
    fuente: "Swanson, Nolan y Pelham; versión en español de Columbia University / NYSPI (2004), distribuida por la Universidad de Florida.",
    uso: "La distribuyen gratis universidades para uso clínico. No encontré una licencia expresa del autor (J. Swanson, UC Irvine).",
  },
  "c-ssrs": {
    id: "c-ssrs",
    sigla: "C-SSRS",
    nombre: "Escala Columbia de riesgo suicida, tamizaje reciente (C-SSRS)",
    tituloPublico: "Entrevista",
    mide: "Ideación y conducta suicida: último mes, toda la vida y últimos 3 meses",
    responde: "paciente",
    soloTerapeuta: true,
    trato: "usted",
    minutos: "2 a 5 minutos",
    instruccion: "Formule las preguntas en voz alta, tal como están escritas. Las preguntas 1 a 5 se refieren al último mes; la 6, a toda la vida. Ejemplos para la 6: juntar píldoras, conseguir un arma, regalar cosas de valor, escribir una carta de despedida, tomar píldoras, cortarse o intentar colgarse.",
    items: [
      "¿Ha deseado estar muerto(a) o poder dormirse y no despertar?",
      "¿Ha tenido realmente la idea de suicidarse?",
      "¿Ha pensado en cómo llevaría esto a cabo?",
      "¿Ha tenido estas ideas y en cierto grado la intención de llevarlas a cabo?",
      "¿Ha comenzado a elaborar o ha elaborado los detalles sobre cómo suicidarse? ¿Tiene intenciones de llevar a cabo este plan?",
      "¿Alguna vez ha hecho algo, comenzado a hacer algo o se ha preparado para hacer algo para terminar su vida?",
      "¿Fue esto en los últimos 3 meses?",
    ],
    opciones: SI_NO,
    fuente: "Posner et al., The Columbia Lighthouse Project; tamizaje «Reciente» en español de Estados Unidos (2026).",
    uso: "Gratuita en entornos comunitarios y de salud. Es la versión en español de Estados Unidos: el proyecto Columbia tiene una para Guatemala que se puede solicitar.",
  },
};

export const LISTA_ESCALAS: readonly Escala[] = ESCALA_IDS.map((id) => ESCALAS[id]);

/** Relación de quien responde por un niño, niña o adolescente. */
export const RELACIONES_CUIDADOR = ["Madre", "Padre", "Docente", "Otro cuidador"] as const;

export function opcionesDeItem(e: Escala, i: number): readonly OpcionEscala[] {
  const primera = e.opciones[0];
  return Array.isArray(primera) ? (e.opciones as readonly (readonly OpcionEscala[])[])[i] : (e.opciones as readonly OpcionEscala[]);
}

/**
 * ¿Se pregunta este ítem (índice desde 0) con lo ya respondido? Saltos de los manuales:
 *  - AUDIT: si nunca bebe (1 = 0), se pasa a las preguntas 9 y 10.
 *  - C-SSRS: 3 a 5 solo si respondió «Sí» a la 2; los últimos 3 meses, solo si respondió «Sí» a la 6.
 */
export function itemVisible(id: EscalaId, items: readonly (number | null)[], i: number): boolean {
  if (id === "audit" && i >= 1 && i <= 7) return items[0] !== 0;
  if (id === "c-ssrs" && i >= 2 && i <= 4) return items[1] === 1;
  if (id === "c-ssrs" && i === 6) return items[5] === 1;
  return true;
}
