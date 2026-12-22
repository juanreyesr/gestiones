// Pruebas del flujo de la clínica (próxima cita, búsqueda y borradores). Ejecutar: pnpm test:clinica
process.env.TZ = "America/Guatemala";
import assert from "node:assert/strict";
import { coincideBusqueda } from "../src/lib/clinica/buscar-paciente.ts";
import { borrarBorrador, guardarBorrador, leerBorrador, resumenInicial } from "../src/lib/clinica/borrador-sesion.ts";
import { opcionesProximaCita, redondearMediaHora } from "../src/lib/clinica/proxima-cita.ts";
import { textoCitaAgendada, textoRecordatorioCita } from "../src/lib/clinica/recordatorio.ts";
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

console.log(`\n${ok} pruebas correctas.`);
