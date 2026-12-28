import type { PropuestaClinica, ResumenOrigen } from "./types";

/**
 * Lo escrito en una sesión que todavía no llega a la base: las notas sin
 * confirmar, lo marcado como cumplido y el formulario de cierre. Así no se
 * pierde al volver a las notas o al cambiar de pestaña dentro del panel.
 *
 * Vive solo en la memoria de la página: es información clínica y no debe
 * quedar guardada en el dispositivo.
 */
export type BorradorCierre = {
  /** Notas con las que se precargó el resumen (para saber si después cambiaron). */
  notasBase: string;
  resumen: string;
  seguimiento: string;
  compromisos: string[];
  tareas: string[];
  origen: ResumenOrigen;
  /** Pendientes que se desmarcaron: ya no se les da seguimiento. */
  descartados: string[];
  propuestas: Array<PropuestaClinica & { guardar: boolean }>;
};

type BorradorSesion = { notas?: string; cumplidos?: string[]; cierre?: BorradorCierre; copiarAPareja?: boolean };

const borradores = new Map<string, BorradorSesion>();

export const leerBorrador = (sesionId: string): BorradorSesion => borradores.get(sesionId) ?? {};

export function guardarBorrador(sesionId: string, cambios: Partial<BorradorSesion>) {
  borradores.set(sesionId, { ...borradores.get(sesionId), ...cambios });
}

/** Al finalizar o descartar la sesión. */
export const borrarBorrador = (sesionId: string) => void borradores.delete(sesionId);

/**
 * Resumen con el que abre el cierre: el del borrador o, si no se había tocado
 * (sigue igual a las notas de entonces), las notas actuales.
 */
export function resumenInicial(notas: string, borrador: BorradorCierre | undefined) {
  const actuales = notas.trim();
  if (!borrador) return { resumen: actuales, notasCambiaron: false };
  if (borrador.resumen.trim() === borrador.notasBase.trim()) return { resumen: actuales, notasCambiaron: false };
  return { resumen: borrador.resumen, notasCambiaron: borrador.notasBase.trim() !== actuales };
}
