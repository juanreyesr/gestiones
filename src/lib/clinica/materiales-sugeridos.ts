/**
 * Lecturas gratuitas en español de fuentes oficiales para empezar la biblioteca.
 * Solo enlaces a la página original (revisados el 29 dic 2026): el contenido y
 * sus actualizaciones son de cada institución.
 */
export type MaterialSugerido = { titulo: string; tema: string; fuente: string; url: string; indicaciones: string };

const NIMH = "https://www.nimh.nih.gov/health/publications/espanol/";
const MEDLINE = "https://medlineplus.gov/spanish/ency/patientinstructions/";
const nimh = (titulo: string, tema: string, ruta: string, indicaciones: string): MaterialSugerido => ({ titulo, tema, fuente: "NIMH", url: NIMH + ruta, indicaciones });

export const MATERIALES_SUGERIDOS: MaterialSugerido[] = [
  {
    titulo: "En tiempos de estrés, haz lo que importa (guía ilustrada)",
    tema: "Estrés",
    fuente: "OPS/OMS",
    url: "https://www.paho.org/es/documentos/tiempos-estres-haz-lo-que-importa-guia-ilustrada-version-adaptada-para-america-latina",
    indicaciones: "Descarga la guía y lee la primera sección. Practica el ejercicio unos minutos al día y conversamos cómo te fue.",
  },
  nimh("¡Estoy tan estresado!", "Estrés", "estoy-tan-estresado", "Léela y anota qué señales de estrés reconoces en ti."),
  {
    titulo: "Técnicas de relajación para el estrés",
    tema: "Estrés",
    fuente: "MedlinePlus",
    url: `${MEDLINE}000874.htm`,
    indicaciones: "Elige una técnica y practícala una vez al día, en un momento tranquilo.",
  },
  nimh("El trastorno de ansiedad generalizada: lo que debe saber", "Ansiedad", "trastorno-de-ansiedad-generalizada-cuando-no-se-pueden-controlar-las-preocupaciones-new", "Léelo y marca lo que se parece a lo que vives y lo que no."),
  nimh("El trastorno de pánico: lo que usted debe saber", "Ansiedad", "trastorno-de-panico-cuando-el-miedo-agobia", "Léelo y anota tus dudas para la próxima sesión."),
  nimh("El trastorno de ansiedad social: lo que usted debe saber", "Ansiedad", "trastorno-de-ansiedad-social-mas-alla-de-la-simple-timidez", "Léelo y anota en qué situaciones te pasa."),
  nimh("Depresión", "Depresión", "depresion-sp", "Léelo y anota tus dudas para la próxima sesión."),
  {
    titulo: "¿No puede dormir? Pruebe con estos consejos",
    tema: "Sueño",
    fuente: "MedlinePlus",
    url: `${MEDLINE}000853.htm`,
    indicaciones: "Elige uno o dos consejos y pruébalos esta semana.",
  },
  nimh("Trastorno por estrés postraumático", "Trauma", "trastorno-por-estres-postraumatico", "Léelo a tu ritmo. Si algo te incomoda, detente y lo conversamos."),
  nimh("Cómo ayudar a los niños y adolescentes tras una experiencia traumática", "Crianza", "como-ayudar-los-ninos", "Lee la parte que corresponde a la edad de tu hijo o hija."),
  nimh("Trastorno obsesivo-compulsivo", "TOC", "trastorno-obsesivo-compulsivo", "Léelo y anota tus dudas para la próxima sesión."),
  nimh("TDAH en adultos: 4 cosas que debe saber", "TDAH", "el-trastorno-de-deficit-de-atencion-con-hiperactividad-en-adultos-4-cosas-que-usted-debe-saber", "Léelo y anota qué te ayuda a organizarte."),
];
