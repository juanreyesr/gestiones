import { ZONA_CONSULTORIO } from "@/lib/paises";

/** Costo de la consulta que se muestra en /agendar. Para cambiarlo, basta con editar estos textos. */
export const COSTO_GUATEMALA = "Q150";
export const COSTO_EXTRANJERO = "$50 USD";

/**
 * ¿La persona está en Guatemala? Lo dicen la zona horaria de su dispositivo o
 * el país de su conexión (`paisConexion`); basta uno, porque hay equipos en
 * Guatemala con otra zona y conexiones con VPN. Nunca depende de lo que la
 * persona elija en la página: elegir otro país no debe cambiar el costo.
 */
export function estaEnGuatemala(datos: { zona: string; paisConexion?: string | null }) {
  return datos.zona === ZONA_CONSULTORIO || datos.paisConexion === "GT";
}

/** Largo máximo del lugar que escribe quien avisa que no está en la zona detectada. */
export const MAX_AVISO_ZONA = 60;

/** Motivo de la solicitud con ese aviso al inicio (la base admite 500 caracteres). */
export function motivoConAvisoZona(motivo: string | null, avisoZona: unknown) {
  const lugar = typeof avisoZona === "string" ? avisoZona.replace(/\s+/g, " ").trim().slice(0, MAX_AVISO_ZONA) : "";
  if (!lugar) return motivo;
  return `[Avisa que no está en la zona detectada. Dice estar en: ${lugar}] ${motivo ?? ""}`.trim().slice(0, 500);
}
