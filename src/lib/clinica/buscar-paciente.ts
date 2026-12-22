import { normalizarNombre } from "./coincidencias";

type Buscable = { nombre: string; telefono: string | null };

/**
 * Búsqueda tolerante: ignora tildes y mayúsculas, acepta las palabras en
 * cualquier orden («perez ana») y el teléfono con o sin espacios ni guiones.
 */
export function coincideBusqueda(paciente: Buscable, busqueda: string) {
  const termino = busqueda.trim();
  if (!termino) return true;
  if (/^[\d\s()+-]+$/.test(termino)) {
    const digitos = termino.replace(/\D/g, "");
    return digitos.length > 0 && (paciente.telefono ?? "").replace(/\D/g, "").includes(digitos);
  }
  const palabras = normalizarNombre(termino).split(" ").filter(Boolean);
  const nombre = normalizarNombre(paciente.nombre);
  return palabras.length > 0 && palabras.every((palabra) => nombre.includes(palabra));
}
