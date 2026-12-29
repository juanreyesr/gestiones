/** Escalas publicadas: validación estricta, borrador del guardado automático y avance. Sin calificación. */
import { ESCALAS, itemVisible, opcionesDeItem, RELACIONES_CUIDADOR, type EscalaId } from "./catalogo";

export type EscalaRespuesta = {
  v: 1;
  instrumento: EscalaId;
  /** Valor elegido por ítem; null = no se preguntó (salto del manual). */
  items: (number | null)[];
  /** Solo escalas de cuidadores. */
  nombre: string;
  relacion: string;
  /** Observaciones de quien responde o del terapeuta. */
  comentario: string;
  /** Solo si la aplicó el terapeuta en el panel. */
  autor?: "terapeuta";
  ref?: string;
  enviado?: string;
};
export type EscalaBorrador = Pick<EscalaRespuesta, "items" | "nombre" | "relacion" | "comentario">;

const objeto = (d: unknown) => (d && typeof d === "object" ? d : {}) as Record<string, unknown>;
const texto = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
const valorValido = (id: EscalaId, i: number, v: unknown): v is number => typeof v === "number" && opcionesDeItem(ESCALAS[id], i).some((o) => o.v === v);

export function limpiarBorradorEscala(id: EscalaId, datos: unknown): EscalaBorrador {
  const d = objeto(datos);
  const lista = Array.isArray(d.items) ? (d.items as unknown[]) : [];
  return {
    items: ESCALAS[id].items.map((_, i) => (valorValido(id, i, lista[i]) ? (lista[i] as number) : null)),
    nombre: texto(d.nombre, 120),
    relacion: (RELACIONES_CUIDADOR as readonly unknown[]).includes(d.relacion) ? (d.relacion as string) : "",
    comentario: texto(d.comentario, 2000),
  };
}

/** Preguntas visibles sin responder (índices desde 0, en orden). */
export const faltantesEscala = (id: EscalaId, items: readonly (number | null)[]) =>
  ESCALAS[id].items.map((_, i) => i).filter((i) => itemVisible(id, items, i) && items[i] === null);

export function avanceEscala(id: EscalaId, b: EscalaBorrador) {
  const visibles = b.items.map((v, i) => ({ v, i })).filter((x) => itemVisible(id, b.items, x.i));
  return { respondidas: visibles.filter((x) => x.v !== null).length, total: visibles.length };
}

/**
 * `permitirAutor`: solo el panel y la lectura de lo guardado conservan `autor`; lo que llega por el
 * enlace público nunca puede hacerse pasar por una aplicación del terapeuta.
 */
export function validarEscala(id: EscalaId, datos: unknown, { permitirAutor = false } = {}): { ok: true; datos: EscalaRespuesta } | { ok: false; error: string } {
  if (!datos || typeof datos !== "object") return { ok: false, error: "Las respuestas no son válidas." };
  const d = objeto(datos);
  const n = ESCALAS[id].items.length;
  if (!Array.isArray(d.items) || d.items.length !== n || !d.items.every((v, i) => v === null || valorValido(id, i, v))) {
    return { ok: false, error: "Faltan respuestas o hay valores fuera de la escala." };
  }
  const b = limpiarBorradorEscala(id, d);
  if (faltantesEscala(id, b.items).length) return { ok: false, error: "Faltan preguntas por responder." };
  return {
    ok: true,
    datos: {
      v: 1,
      instrumento: id,
      // Lo que no corresponde preguntar no se guarda, aunque se haya marcado antes de cambiar la respuesta.
      items: b.items.map((v, i) => (itemVisible(id, b.items, i) ? v : null)),
      nombre: b.nombre.trim(),
      relacion: b.relacion,
      comentario: b.comentario.trim(),
      ...(permitirAutor && d.autor === "terapeuta" ? { autor: "terapeuta" as const } : {}),
    },
  };
}

/** Respuesta guardada, lista para calificar (null si no es válida). */
export function datosEscalaGuardados(id: EscalaId, datos: unknown): EscalaRespuesta | null {
  const v = validarEscala(id, datos, { permitirAutor: true });
  return v.ok ? v.datos : null;
}

type Respondiente = { respondienteNombre: string | null; respondienteRelacion: string | null };
const normalizar = (s: string | null) =>
  (s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/** La misma persona respondió las dos veces: coinciden nombre y relación, sin importar tildes ni mayúsculas. */
export const mismoRespondiente = (a: Respondiente, b: Respondiente) =>
  normalizar(a.respondienteNombre) === normalizar(b.respondienteNombre) &&
  normalizar(a.respondienteRelacion) === normalizar(b.respondienteRelacion);
