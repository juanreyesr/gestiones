import { ZONA_CONSULTORIO } from "@/lib/paises";

/** Costo de la consulta que se muestra en /agendar. Para cambiarlo, basta con editar estos textos. */
export const COSTO_GUATEMALA = "Q150";
export const COSTO_EXTRANJERO = "$50 USD";

/**
 * ¿La persona está en Guatemala? Lo dicen la zona horaria de su dispositivo o
 * el país de su conexión (`paisConexion`); basta uno, porque hay equipos en
 * Guatemala con otra zona y conexiones con VPN. Si la persona eligió su país
 * en la página, solo cuenta lo que eligió.
 */
export function estaEnGuatemala(datos: { zona: string; paisConexion?: string | null; eligioZona?: boolean }) {
  return datos.zona === ZONA_CONSULTORIO || (!datos.eligioZona && datos.paisConexion === "GT");
}
