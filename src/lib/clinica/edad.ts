/** Años cumplidos hoy; `null` si no hay fecha de nacimiento válida. */
export function edadHoy(fechaNacimiento: string | null, hoy = new Date()) {
  if (!fechaNacimiento || !/^\d{4}-\d{2}-\d{2}/.test(fechaNacimiento)) return null;
  const [anio, mes, dia] = fechaNacimiento.slice(0, 10).split("-").map(Number);
  const antesDelCumple = hoy.getMonth() + 1 < mes || (hoy.getMonth() + 1 === mes && hoy.getDate() < dia);
  return hoy.getFullYear() - anio - (antesDelCumple ? 1 : 0);
}
