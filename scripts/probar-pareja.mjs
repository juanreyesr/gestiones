// Pruebas de terapia de pareja (coincidencias, tarjeta de Telegram y formulario). Ejecutar: pnpm test:pareja
import assert from "node:assert/strict";
import { coincidenciasPareja, leerParejasDeSolicitudes, mismoPrimerNombre, sugerirPareja } from "../src/lib/clinica/pareja.ts";
import { botonesParejaJuntos, textoParejaSolicitud } from "../src/lib/server/telegram-pareja.ts";

let ok = 0;
const caso = async (n, fn) => { await fn(); ok++; console.log(`✔ ${n}`); };
const pac = (id, nombre, telefono) => ({ id, nombre, telefono, email: null, pais: null });
const ana = pac("a", "Ana Ficticia López", "+502 1111 1111");
const luis = pac("l", "Luis Alberto Muestra Gómez", "+502 2222 2222");
const sol = { nombre: "Ana Ficticia López", telefono: "+502 11111111", email: null };
const ids = (r) => [r.solicitante?.paciente.id ?? null, r.pareja?.paciente.id ?? null, r.pareja?.por ?? null];
const cliente = (respuestas) => ({ from: () => { const q = new Proxy({}, { get: (_, k) => (k === "then" ? (res) => res(respuestas.shift()) : () => q) }); return q; } });

await caso("reconoce a los dos por teléfono", () =>
  assert.deepEqual(ids(coincidenciasPareja([ana, luis], sol, { nombre: "Luis", telefono: "+502 2222-2222" })), ["a", "l", "teléfono"]));
await caso("sin teléfono: nombre y un apellido, si solo hay un expediente posible", () => {
  assert.deepEqual(ids(coincidenciasPareja([ana, luis], sol, { nombre: "luis muestra" })), ["a", "l", "nombre"]);
  assert.deepEqual(ids(coincidenciasPareja([ana, luis, pac("x", "Luis Muestra Otro", "")], sol, { nombre: "Luis Muestra" })), ["a", null, null]);
  assert.deepEqual(ids(coincidenciasPareja([ana, luis], sol, { nombre: "Luis" })), ["a", null, null]);
});
await caso("teléfono compartido: no confunde a uno con el otro", () => {
  const compartido = pac("l", "Luis Muestra", "+502 1111 1111");
  assert.deepEqual(ids(coincidenciasPareja([compartido, ana], sol, { nombre: "Luis Muestra", telefono: "+502 11111111" })), ["a", "l", "nombre"]);
  assert.deepEqual(ids(coincidenciasPareja([compartido], sol, { nombre: "Luis Muestra" })), [null, "l", "nombre"]);
  assert.deepEqual(ids(coincidenciasPareja([ana], sol, { nombre: "Luis Muestra", telefono: "+502 11111111" })), ["a", null, null]);
});
await caso("la pareja ya enlazada tiene prioridad, si el nombre corresponde", async () => {
  const vinculo = () => cliente([{ data: { pareja_id: "l" } }, { data: { id: "l", nombre: luis.nombre } }]);
  assert.deepEqual(ids(await sugerirPareja(vinculo(), [ana, luis], sol, { nombre: "Luis" })), ["a", "l", "vínculo"]);
  assert.deepEqual(ids(await sugerirPareja(vinculo(), [ana, luis], sol, { nombre: "Pedro" })), ["a", null, null]);
  assert.ok(mismoPrimerNombre("Raúl X", "raul") && !mismoPrimerNombre("", ""));
});
await caso("sin la migración 084 no hay pareja y nada falla", async () =>
  assert.equal((await leerParejasDeSolicitudes(cliente([{ data: null, error: { code: "42703", message: "x" } }]), ["1"])).size, 0));

const pareja = { modo: "juntos", nombre: "Luis <b>", telefono: "+502 2", otraSolicitudId: null, otraInicio: null, otraEstado: null, consentimientoPendiente: false };
await caso("Telegram, juntos: botones según las coincidencias y dentro del límite", () => {
  const id = "00000000-0000-4000-8000-000000000001";
  const con = botonesParejaJuntos(id, sol, pareja, coincidenciasPareja([ana, luis], sol, { nombre: "Luis Muestra" })).flat();
  assert.deepEqual(con.map((b) => b.callback_data.split(":")[1]), ["pvv", "pvn", "pvs", "re"]);
  assert.equal(con[0].text, "✅ Aprobar para ambos: Ana y Luis");
  const sin = botonesParejaJuntos(id, sol, pareja, { solicitante: null, pareja: null }).flat();
  assert.deepEqual(sin.map((b) => b.callback_data.split(":")[1]), ["pnn", "pns", "re"]);
  for (const b of [...con, ...sin]) assert.ok(Buffer.byteLength(b.callback_data) <= 64);
});
await caso("Telegram: texto seguro, cobro a una sola persona y consentimiento pendiente", () => {
  const t = textoParejaSolicitud(sol, pareja, { solicitante: null, pareja: null });
  assert.match(t, /se cobra a Ana/);
  assert.match(t, /Luis &lt;b&gt;/);
  const i = textoParejaSolicitud(sol, { ...pareja, modo: "independiente", otraInicio: "2027-01-05T16:00:00Z", otraEstado: "pendiente", consentimientoPendiente: true });
  assert.match(i, /Cada quien paga su sesión/);
  assert.match(i, /falta que acepte el consentimiento/);
});
console.log(`\n${ok} pruebas correctas`);
