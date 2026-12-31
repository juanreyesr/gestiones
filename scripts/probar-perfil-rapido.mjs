// Pruebas del perfil rápido del paciente. Ejecutar: pnpm test:perfil
process.env.TZ = "America/Guatemala";
import assert from "node:assert/strict";
import { edadHoy } from "../src/lib/clinica/edad.ts";
import { alertasDelPaciente, citaSiguiente, lineasPersonales, procesoDelPaciente, textoConvivencia, textoHijos } from "../src/lib/clinica/perfil-rapido.ts";

let ok = 0;
const caso = (n, fn) => { fn(); ok++; console.log(`✔ ${n}`); };
const hoy = new Date("2026-12-31T18:00:00Z");
const vacio = { fechaNacimiento: null, estadoCivil: null, ocupacion: null, escolaridad: null, tieneHijos: null, hijos: [], viveSolo: null, conviveCon: [], conviveOtros: null };

caso("edad: antes, el día y después del cumpleaños", () => {
  assert.equal(edadHoy("1992-12-31", hoy), 34);
  assert.equal(edadHoy("1993-01-01", hoy), 33);
  assert.equal(edadHoy("1992-06-15", hoy), 34);
  assert.equal(edadHoy(null, hoy), null);
  assert.equal(edadHoy("ayer", hoy), null);
});
caso("hijos: edades en número, en texto libre, sin edades y sin responder", () => {
  const h = (...e) => ({ tieneHijos: true, hijos: e.map((edad) => ({ nombre: "X", edad })) });
  assert.equal(textoHijos(h("8", "5")), "2 hijos (8 y 5 años)");
  assert.equal(textoHijos(h("8", "5", "1")), "3 hijos (8, 5 y 1 años)");
  assert.equal(textoHijos(h("1")), "1 hijo (1 año)");
  assert.equal(textoHijos(h("8 meses")), "1 hijo (8 meses)");
  assert.equal(textoHijos(h("")), "1 hijo");
  assert.equal(textoHijos(h()), "Tiene hijos");
  assert.equal(textoHijos({ tieneHijos: false, hijos: [] }), "Sin hijos");
  assert.equal(textoHijos({ tieneHijos: null, hijos: [] }), null);
});
caso("convivencia y datos generales: solo lo que se sabe", () => {
  assert.equal(textoConvivencia({ viveSolo: false, conviveCon: ["Pareja", "Otros"], conviveOtros: "una tía" }), "Vive con: Pareja, una tía");
  assert.equal(textoConvivencia({ viveSolo: true, conviveCon: [], conviveOtros: null }), "Vive solo/a");
  assert.deepEqual(lineasPersonales(vacio, hoy), []);
  assert.deepEqual(lineasPersonales({ ...vacio, fechaNacimiento: "1992-06-15", ocupacion: " Contadora ", viveSolo: true }, hoy), ["34 años · Contadora", "Vive solo/a"]);
});
const tarea = (id, creadoAt, x = {}) => ({ id, sesionId: "s2", creadoAt, noAplicaAt: null, cumplido: false, ...x });
caso("proceso: cuenta las finalizadas y separa lo trasladado de sesiones viejas", () => {
  const nueva = tarea("a", "2026-12-20T16:00:00Z", { cumplido: true });
  const vieja = tarea("b", "2026-10-01T16:00:00Z");
  const retirada = tarea("c", "2026-12-20T16:00:00Z", { noAplicaAt: "2026-12-21T00:00:00Z" });
  const s = (id, estado, iniciadaAt, compromisos = []) => ({ id, estado, iniciadaAt, compromisos });
  const p = procesoDelPaciente([s("s1", "finalizada", "2026-10-01T15:00:00Z"), s("s3", "en_curso", "2026-12-30T15:00:00Z"), s("s2", "finalizada", "2026-12-20T15:00:00Z", [nueva, vieja, retirada])], [vieja, retirada]);
  assert.deepEqual([p.total, p.primera.id, p.ultima.id, p.anteriores], [2, "s1", "s2", 1]);
  assert.deepEqual(p.tareas.map((t) => t.id), ["a"]);
  assert.deepEqual(procesoDelPaciente([], []), { total: 0, primera: null, ultima: null, tareas: [], anteriores: 0 });
});
caso("próxima cita: ni la que se ve, ni canceladas, ni pasadas", () => {
  const c = (id, inicio, estado = "confirmada") => ({ id, inicio, estado });
  const citas = [c("d", "2027-01-14T15:00:00Z"), c("actual", "2026-12-31T15:00:00Z"), c("x", "2027-01-02T15:00:00Z", "cancelada"), c("b", "2027-01-07T15:00:00Z", "pendiente")];
  assert.equal(citaSiguiente(citas, citas[1], hoy).id, "b");
  assert.equal(citaSiguiente(citas, { id: "vieja", inicio: "2026-11-01T15:00:00Z" }, hoy).id, "b");
  assert.equal(citaSiguiente([citas[1]], citas[1], hoy), null);
});
caso("alertas: incluye las atendidas, la más reciente primero", () => {
  const r = (id, fecha, alertas, atendidoAt = null) => ({ id, fecha, alertas, atendidoAt });
  const a = alertasDelPaciente([], {}, [r("1", "2026-11-01", ["x"], "2026-11-01T10:00:00Z"), r("2", "2026-12-01", ["y"]), r("3", "2026-12-02", [])]);
  assert.deepEqual(a.map((x) => [x.id, x.atendida]), [["2", false], ["1", true]]);
  const eapi = { id: "e", instrumento: "eapi", fecha: "2026-12-26", createdAt: "2026-12-26T00:00:00Z", datos: { gad: Array(7).fill(1), dass: Array(21).fill(0), ptq: Array(15).fill(0), docs: null, safety: 1, func: 0 } };
  const informe = { e: { opciones: { alarmaAtendida: { at: "2026-12-26T10:00:00Z", nota: "" } } } };
  assert.equal(alertasDelPaciente([eapi], {}, [])[0].atendida, false);
  assert.equal(alertasDelPaciente([eapi], informe, [])[0].atendida, true);
  assert.equal(alertasDelPaciente([eapi], {}, [], false)[0].atendida, null);
});
console.log(`\n${ok} casos correctos`);
