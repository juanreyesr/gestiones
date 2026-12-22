// Pruebas del flujo de la clínica (próxima cita, búsqueda y borradores). Ejecutar: pnpm test:clinica
process.env.TZ = "America/Guatemala";
import assert from "node:assert/strict";
import { coincideBusqueda } from "../src/lib/clinica/buscar-paciente.ts";
import { borrarBorrador, guardarBorrador, leerBorrador, resumenInicial } from "../src/lib/clinica/borrador-sesion.ts";
import { opcionesProximaCita, redondearMediaHora } from "../src/lib/clinica/proxima-cita.ts";
import { textoCitaAgendada, textoRecordatorioCita } from "../src/lib/clinica/recordatorio.ts";
import { agruparPendientes, armarRepaso, esPendienteAntiguo, recortar, separarCompromisos } from "../src/lib/clinica/repaso.ts";
import { pacientesSinProximaCita } from "../src/lib/clinica/sin-proxima-cita.ts";

let ok = 0;
const caso = async (n, fn) => { await fn(); ok++; console.log(`✔ ${n}`); };

const base = { inicio: "2026-12-22T16:00:00.000Z", duracionMin: 50, modalidad: "virtual" };
const ahora = new Date("2026-12-22T17:00:00Z");

await caso("propone el mismo día y hora de las siguientes 4 semanas", () => {
  const o = opcionesProximaCita(base, [], ahora);
  assert.deepEqual(o.map((x) => x.inicio.slice(0, 16)), ["2026-12-29T16:00", "2027-01-05T16:00", "2027-01-12T16:00", "2027-01-19T16:00"]);
  assert.equal(o[0].fin, "2026-12-29T16:50:00.000Z");
});
await caso("si la última cita fue hace meses, solo propone fechas futuras", () => {
  const o = opcionesProximaCita({ ...base, inicio: "2026-09-01T16:00:00.000Z" }, [], ahora);
  assert.equal(o[0].inicio, "2026-12-29T16:00:00.000Z");
});
await caso("marca ocupadas las que se traslapan y no las que solo colindan", () => {
  const o = opcionesProximaCita(base, [
    { inicio: "2026-12-29T16:30:00Z", fin: "2026-12-29T17:00:00Z" },
    { inicio: "2027-01-05T16:50:00Z", fin: "2027-01-05T17:40:00Z" },
  ], ahora);
  assert.deepEqual(o.map((x) => x.ocupada), [true, false, false, false]);
});
await caso("redondea a la media hora", () => {
  assert.equal(redondearMediaHora("2026-12-22T16:07:31Z"), "2026-12-22T16:00:00.000Z");
  assert.equal(redondearMediaHora("2026-12-22T16:48:00Z"), "2026-12-22T17:00:00.000Z");
});

await caso("búsqueda sin tildes, en cualquier orden y por teléfono", () => {
  const p = { nombre: "María José Pérez Núñez", telefono: "+502 5555-1234" };
  for (const t of ["maria", "PEREZ maria", "nuñez", "5555 1234", "55551234", ""]) assert.ok(coincideBusqueda(p, t), t);
  for (const t of ["lopez", "9999", "maria lopez", "-"]) assert.ok(!coincideBusqueda(p, t), t);
});

await caso("sin próxima cita: solo activos recientes y nadie si falló la lectura", () => {
  const ps = [{ id: "a", estado: "activo" }, { id: "b", estado: "activo" }, { id: "c", estado: "alta" }, { id: "d", estado: "activo" }, { id: "e", estado: "activo" }];
  const ult = { a: "2026-12-15T16:00:00Z", b: "2026-12-15T16:00:00Z", c: "2026-12-15T16:00:00Z", d: "2026-08-01T16:00:00Z", e: "2026-12-01T16:00:00Z" };
  assert.deepEqual(pacientesSinProximaCita(ps, ult, { b: "2026-12-29T16:00:00Z" }, ahora).map((x) => x.paciente.id), ["e", "a"]);
  assert.deepEqual(pacientesSinProximaCita(ps, ult, null, ahora), []);
});

await caso("el cierre conserva lo editado y avisa si cambiaron las notas", () => {
  const b = { notasBase: "uno", resumen: "uno", seguimiento: "", compromisos: [], tareas: [], origen: "manual", descartados: [], propuestas: [] };
  assert.deepEqual(resumenInicial("uno dos", undefined), { resumen: "uno dos", notasCambiaron: false });
  assert.deepEqual(resumenInicial("uno dos", b), { resumen: "uno dos", notasCambiaron: false });
  assert.deepEqual(resumenInicial("uno dos", { ...b, resumen: "editado" }), { resumen: "editado", notasCambiaron: true });
  guardarBorrador("s", { cumplidos: ["x"] });
  guardarBorrador("s", { cierre: b });
  assert.deepEqual(leerBorrador("s"), { cumplidos: ["x"], cierre: b });
  borrarBorrador("s");
  assert.deepEqual(leerBorrador("s"), {});
});

await caso("mensajes de cita: el recordatorio no cambia y la confirmación aclara la zona", () => {
  assert.match(textoRecordatorioCita("Ana Pérez", base.inicio), /^Hola Ana, te recuerdo tu cita el martes, 22 de diciembre de 2026 a las 10:00/);
  assert.match(textoCitaAgendada("Ana Pérez", base.inicio), /^Hola Ana, tu próxima cita quedó agendada para el martes/);
  assert.match(textoCitaAgendada("Ana", base.inicio, "Europe/Madrid"), /en Guatemala serán las 10:00/);
});

await caso("el repaso separa lo de la última sesión de lo antiguo", () => {
  const ultima = { id: "b", iniciadaAt: "2026-12-08T16:00:00Z" };
  const c = (id, sesionId, creadoAt, noAplicaAt = null) => ({ id, sesionId, creadoAt, noAplicaAt });
  const items = [
    c("nuevo", "b", "2026-12-08T17:00:00+00:00"),
    c("trasladado", "b", "2026-10-01T17:00:00Z"), // el cierre lo movió a la última sesión, pero es antiguo
    c("viejo", "a", "2026-10-01T17:00:00Z"),
    c("retirado", "b", "2026-12-08T17:00:00Z", "2026-12-09T00:00:00Z"),
  ];
  const ids = (g) => Object.fromEntries(Object.entries(g).map(([k, v]) => [k, v.map((x) => x.id)]));
  assert.deepEqual(ids(separarCompromisos(items, ultima)), { recientes: ["nuevo"], anteriores: ["trasladado", "viejo"], noAplican: ["retirado"] });
  assert.deepEqual(ids(separarCompromisos(items, null)).recientes, []);
});
await caso("el resumen largo se corta en palabra completa y el corto queda igual", () => {
  assert.equal(recortar("texto corto"), null);
  assert.match(recortar("palabra ".repeat(100)), /palabra…$/);
  assert.ok(recortar("palabra ".repeat(100)).length <= 321);
});
await caso("el repaso usa la última finalizada, avisa de la abierta y compara evaluaciones", () => {
  const s = (id, estado, iniciadaAt) => ({ id, estado, iniciadaAt });
  const g = (t) => t.split("").map(Number);
  const r = (id, fecha, gad, safety = 0) => ({ id, pacienteId: "p", instrumento: "eapi", respondienteNombre: "Ana", fecha, createdAt: `${fecha}T15:00:00Z`, datos: { gad: g(gad), dass: g("000000000000000000000"), ptq: g("000000000000000"), docs: null, safety, func: 0 } });
  const sesiones = [s("x", "en_curso", "2026-12-20T16:00:00Z"), s("a", "finalizada", "2026-12-01T16:00:00Z"), s("b", "finalizada", "2026-12-08T16:00:00Z")];
  const rep = armarRepaso(sesiones, [r("r1", "2026-11-01", "1111111", 1), r("r2", "2026-12-01", "2222222")], {});
  assert.equal(rep.ultima.id, "b");
  assert.equal(rep.sinFinalizar.id, "x");
  assert.equal(rep.evaluacion.fecha, "2026-12-01");
  assert.equal(rep.evaluacion.cambios.find((c) => c.id === "gad").tendencia, "empeora");
  assert.deepEqual(rep.deterioros.map((d) => [d.id, d.antes, d.ahora]), [["gad", 7, 14]]);
  assert.deepEqual(rep.alarmas.map((a) => a.id), ["r1"]);
  assert.deepEqual(armarRepaso(sesiones, [r("r1", "2026-11-01", "1111111", 1)], { r1: { opciones: { alarmaAtendida: { at: "2026-11-02" } } } }).alarmas, []);
  assert.equal(armarRepaso([], [], {}).ultima, null);
});

await caso("la limpieza agrupa por paciente: primero quien más acumula y lo más antiguo arriba", () => {
  const c = (id, pacienteId, pacienteNombre, creadoAt) => ({ id, pacienteId, pacienteNombre, creadoAt });
  const g = agruparPendientes([c(1, "a", "Ana", "2026-12-01T00:00:00Z"), c(2, "b", "Beto", "2026-12-05T00:00:00Z"), c(3, "b", "Beto", "2026-09-05T00:00:00Z"), c(4, "c", null, "2026-10-05T00:00:00Z")]);
  assert.deepEqual(g.map((x) => [x.nombre, x.items.map((i) => i.id)]), [["Beto", [3, 2]], ["Ana", [1]], ["Sin nombre", [4]]]);
  assert.ok(esPendienteAntiguo({ creadoAt: "2026-11-01T00:00:00Z" }, ahora));
  assert.ok(!esPendienteAntiguo({ creadoAt: "2026-12-01T00:00:00Z" }, ahora));
});

const { estaEnGuatemala, motivoConAvisoZona } = await import("../src/lib/clinica/costo-consulta.ts");
await caso("el costo sale en quetzales solo si la persona está en Guatemala", () => {
  const gt = "America/Guatemala", ny = "America/New_York";
  assert.ok(estaEnGuatemala({ zona: gt }));
  assert.ok(estaEnGuatemala({ zona: ny, paisConexion: "GT" }));
  assert.ok(!estaEnGuatemala({ zona: ny, paisConexion: "US" }));
  assert.ok(!estaEnGuatemala({ zona: "Asia/Tokyo" }));
});
await caso("el aviso de zona va al inicio del motivo, sin perder el texto ni pasar de 500", () => {
  assert.equal(motivoConAvisoZona("Ansiedad", null), "Ansiedad");
  assert.equal(motivoConAvisoZona(null, "  "), null);
  assert.equal(motivoConAvisoZona(null, "Xela"), "[Avisa que no está en la zona detectada. Dice estar en: Xela]");
  const largo = motivoConAvisoZona("a".repeat(370), "b".repeat(90));
  assert.ok(largo.length <= 500 && largo.endsWith("a".repeat(370)));
});

console.log(`\n${ok} pruebas correctas.`);
