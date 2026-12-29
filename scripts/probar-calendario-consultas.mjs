// Datos ficticios, sin Telegram, Supabase ni fechas del calendario real.
// Ejecutar: node --experimental-strip-types --no-warnings scripts/probar-calendario-consultas.mjs
import assert from "node:assert/strict";
import { preguntaCalendarioAcademico, responderCalendario, resolverComandoCalendario, textoRango, TIPOS_EVENTO } from "../src/lib/calendario-academico.ts";

const hoy = "2027-01-01";
const tipos = ["asignaciones_especiales", "asignaciones_internas", "capp", "capp_extraordinarias", "extraordinarias", "notas_extraordinarias", "parciales", "notas_parciales", "finales", "notas_finales", "inicio_clases", "inscripcion", "pago_matricula", "cambio_asignaciones", "bienvenida", "asueto", "limpieza_matricula", "grupos_formacion"];
const eventos = tipos.map((tipo, i) => ({ anio: 2027, trimestre: 1, tipo, nombre: `FICTICIO_${tipo}`, modalidad: "general", desde: `2027-02-${String(i + 1).padStart(2, "0")}`, hasta: `2027-02-${String(i + 1).padStart(2, "0")}` }));
eventos.push({ ...eventos[0], trimestre: 2, nombre: "FICTICIO_SEGUNDO" }, { ...eventos[0], anio: 2028, nombre: "FICTICIO_OTRO_ANIO" });
const consultas = [
  ["Límite de envío de gestiones de asignaciones especiales (extraordinarias)", ["asignaciones_especiales"]],
  ["¿Cuándo son las asignaciones especiales extraordinarias?", ["asignaciones_especiales"]],
  ["Límite de asignaciones internas en atención a casos especiales (RCA)", ["asignaciones_internas"]],
  ["RCA", ["asignaciones_internas"]],
  ["CAPP (paso de notas a historial), proyecciones y cargo de matrícula", ["capp"]],
  ["¿Cuándo es el paso de notas a historial?", ["capp"]],
  ["CAPP, proyecciones, cambio de estatus y cargo de matrícula (extraordinarias)", ["capp_extraordinarias"]],
  ["¿Cuándo son las proyecciones extraordinarias?", ["capp_extraordinarias"]],
  ["CAPP", ["capp", "capp_extraordinarias"]],
  ["Evaluaciones extraordinarias", ["extraordinarias"]],
  ["Ingreso de notas extraordinarias al sistema", ["notas_extraordinarias"]],
  ["Evaluaciones parciales", ["parciales"]],
  ["Ingreso de notas parciales al sistema", ["notas_parciales"]],
  ["Evaluaciones finales", ["finales"]],
  ["Ingreso de notas de zona y finales al sistema", ["notas_finales"]],
  ["¿Cuándo inician las clases?", ["inicio_clases"]],
  ["Inscripción ordinaria (asignación de cursos)", ["inscripcion"]],
  ["Último día para pago de matrícula", ["pago_matricula"]],
  ["Límite para cambio de asignaciones y retiro de ciclo", ["cambio_asignaciones"]],
  ["Bienvenida a estudiantes de primer ingreso", ["bienvenida"]],
  ["Suspensión de clases por asueto", ["asueto"]],
  ["Limpieza de matrícula", ["limpieza_matricula"]],
  ["Límite para confirmar grupos en formación", ["grupos_formacion"]],
  ["ingreso de notas", ["notas_parciales", "notas_finales", "notas_extraordinarias"]],
];
let ok = 0;
for (const [texto, esperados] of consultas) {
  const pregunta = preguntaCalendarioAcademico(`${texto} del primer trimestre 2027`);
  assert.deepEqual(pregunta, {tipos: esperados, trimestre: 1, fecha: null, anio: 2027}, texto);
  const respuesta = responderCalendario(eventos, pregunta, hoy);
  assert.equal(resolverComandoCalendario(eventos, `${texto} del primer trimestre 2027`, hoy), respuesta, texto);
  // Cada tipo tiene una fecha ficticia distinta; no puede mostrar la de otro trámite.
  const visibles = eventos.slice(0, tipos.length).filter(e => respuesta.includes(textoRango(e.desde, e.hasta, e.anio))).map(e => e.tipo);
  assert.deepEqual(new Set(visibles), new Set(esperados), texto);
  for (const tipo of tipos) assert.equal(respuesta.includes(`<b>${TIPOS_EVENTO[tipo].nombre}</b>`), esperados.includes(tipo), texto);
  ok++;
}

const trimestre = resolverComandoCalendario(eventos, "1 2027", hoy);
assert.match(trimestre, /Primer trimestre 2027/);
assert.match(trimestre, /Fechas clave/);
assert.match(trimestre, /Trámites y límites administrativos/);
assert.deepEqual(new Set([...trimestre.matchAll(/\bFICTICIO_([a-z_]+)\b/g)].map(m => m[1])), new Set(tipos));
assert.doesNotMatch(trimestre, /FICTICIO_SEGUNDO|FICTICIO_OTRO_ANIO/);
ok++;
assert.equal(preguntaCalendarioAcademico("quiero confirmar una cita de pareja"), null);
ok++;
assert.match(resolverComandoCalendario(eventos, "", hoy), /Próximos 30 días|Nada en los próximos 30 días/);
ok++;
console.log(`${ok} pruebas de consultas académicas aprobadas`);
