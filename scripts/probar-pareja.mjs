// Pruebas de terapia de pareja (coincidencias, tarjeta de Telegram y formulario). Ejecutar: pnpm test:pareja
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buscarCoincidencia } from "../src/lib/clinica/coincidencias.ts";
import { coincidenciasPareja, leerIdentidadesPareja, leerParejasDeSolicitudes, mismoPrimerNombre, sugerirPareja } from "../src/lib/clinica/pareja.ts";
import { pacientesComparablesVerificados } from "../src/lib/server/reservas-google.ts";
import { botonesParejaJuntos, textoParejaSolicitud, identidadParejaPendiente, botonesIdentidadPendiente } from "../src/lib/server/telegram-pareja.ts";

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
await caso("teléfono compartido, pareja abreviada aparece primero: cada expediente corresponde a su nombre", () => {
  const compartido = { ...luis, telefono: ana.telefono };
  const datos = { nombre: "Luis Muestra", telefono: ana.telefono };
  for (const candidatos of [[compartido, ana], [ana, compartido]]) {
    const s = coincidenciasPareja(candidatos, sol, datos);
    assert.deepEqual(ids(s), ["a", "l", "nombre"]);
    assert.equal(identidadParejaPendiente(pareja, s), false);
    // La reserva individual existente conserva la prioridad histórica de teléfono.
    assert.equal(buscarCoincidencia(candidatos, sol).paciente.id, candidatos[0].id);
  }
});
await caso("persona abreviada desconocida con teléfono de otra: exige decisión, no propone ni crea", () => {
  const datos = { nombre: "Luis", telefono: ana.telefono };
  const compartido = { ...luis, telefono: ana.telefono };
  const duda = coincidenciasPareja([compartido, ana], datos, sol);
  assert.equal(duda.solicitante, null);
  assert.equal(duda.revisarSolicitante, true);
  assert.equal(identidadParejaPendiente({ modo: "independiente" }, duda), true);
  assert.deepEqual(botonesIdentidadPendiente("s").flat().map(b => b.callback_data), ["sol:re:s"]);
  assert.deepEqual(botonesParejaJuntos("s", datos, pareja, duda).flat().map(b => b.callback_data), ["sol:re:s"]);
});
await caso("solicitante inequívoco y pareja ambigua: se revisan ambos solo en cita conjunta", () => {
  const otra = { nombre: "Luis Muestra", telefono: ana.telefono };
  const s = coincidenciasPareja([ana, luis, pac("x", "Luis Muestra Otro", ana.telefono)], sol, otra);
  assert.equal(s.solicitante.paciente.id, "a");
  assert.equal(s.pareja, null);
  assert.equal(s.revisarPareja, true);
  assert.equal(identidadParejaPendiente(pareja, s), true);
  assert.equal(identidadParejaPendiente({ modo: "independiente" }, s), false);
  assert.deepEqual(botonesParejaJuntos("s", sol, pareja, s).flat().map(b => b.callback_data), ["sol:re:s"]);
});
await caso("vínculo previo no sustituye apellido incompatible ni desambigua homónimos", async () => {
  const vinculo = () => cliente([{ data: { pareja_id: "l" } }, { data: { id: "l", nombre: luis.nombre } }]);
  const conOtro = [ana, luis, pac("x", "Luis Pérez Ramos", "")];
  const s = await sugerirPareja(vinculo(), conOtro, sol, { nombre: "Luis Pérez" });
  assert.equal(s.pareja.paciente.id, "x");
  const amb = await sugerirPareja(vinculo(), conOtro, sol, { nombre: "Luis" });
  assert.equal(amb.pareja, null);
  assert.equal(amb.revisarPareja, true);
});
await caso("lectura incompleta o fallida no se convierte en solicitudes individuales", async () => {
  const res = await leerParejasDeSolicitudes(cliente([{ data: [], count: 1, error: null }]), ["1"]);
  assert.equal(res.lecturaIncompleta, true);
  assert.equal((await leerParejasDeSolicitudes(cliente([{ data: [], count: 0, error: null }]), ["1"])).lecturaIncompleta, false);
  assert.equal((await leerParejasDeSolicitudes(cliente([{ data: null, error: { code: "57014" } }]), ["1"])).lecturaIncompleta, true);
  assert.equal((await leerParejasDeSolicitudes(cliente([{ data: null, error: { code: "42703" } }]), ["1"])).lecturaIncompleta, false);
});
await caso("el panel verifica la lista de identidad completa y no usa una lista vacía tras error", async () => {
  const paciente = { ...ana, estado: "activo" };
  assert.deepEqual(await leerIdentidadesPareja(cliente([{ data: [paciente], count: 1, error: null }])), [paciente]);
  assert.deepEqual(await leerIdentidadesPareja(cliente([{ data: [], count: 0, error: null }])), []);
  assert.equal(await leerIdentidadesPareja(cliente([{ data: [], count: 1, error: null }])), null);
  assert.equal(await leerIdentidadesPareja(cliente([{ data: null, count: null, error: { code: "57014" } }])), null);
  const modal = readFileSync(new URL("../src/components/clinica/solicitudes-view.tsx", import.meta.url), "utf8");
  assert.match(modal, /client \? leerIdentidadesPareja\(client\)/);
  assert.match(modal, /if \(verificada\?\.intento === intento && verificada\.pacientes\)[\s\S]*?pacientes=\{verificada\.pacientes\}/);
  assert.match(modal, /No se pudo verificar la lista completa de pacientes[\s\S]*?Reintentar/);
  assert.match(modal, /<AprobarModal\s+key=\{aprobando\.id\}/);
});
await caso("las rutas de aprobación exigen elegir explícitamente antes del RPC", () => {
  const modal = readFileSync(new URL("../src/components/clinica/solicitudes-view.tsx", import.meta.url), "utf8");
  assert.match(modal, /sugerida\.revisarSolicitante \? null/);
  assert.match(modal, /sugerida\.revisarPareja && !enlazada \? null/);
  const aprobar = modal.slice(modal.indexOf("const handleAprobar = async"), modal.indexOf("return (", modal.indexOf("const handleAprobar = async")));
  assert.match(aprobar, /if \(!modo\)[\s\S]*?return;[\s\S]*?if \(!modoPareja\)[\s\S]*?return;[\s\S]*?await aprobarSolicitud/);
  const telegram = readFileSync(new URL("../src/lib/server/telegram-bot.ts", import.meta.url), "utf8");
  const callback = telegram.slice(telegram.indexOf('if (accion === "ap" || accion === "vp" || juntos)'), telegram.indexOf('const parametros = { p_solicitud_id: id'));
  assert.match(callback, /if \(parejasLeidas\.lecturaIncompleta\)[\s\S]*?return;/);
  assert.match(callback, /if \(pareja\?\.modo === "juntos" && !juntos\)[\s\S]*?return;/);
  assert.match(callback, /if \(pareja \|\| vincular \|\| juntos\?\.\[2\] === "v"\)[\s\S]*?identidadParejaPendiente\(pareja, sugerencia\)[\s\S]*?return;/);
  assert.match(telegram, /identidadParejaPendiente\(pareja, sugerencia\)[\s\S]*?botonesIdentidadPendiente\(id, ubicacion\)/);
  const panel = readFileSync(new URL("../src/lib/clinica/solicitudes.ts", import.meta.url), "utf8");
  assert.match(panel, /if \(parejas\.lecturaIncompleta\) return \{ pendientes: \[\]/);
});
// El límite real puede ser menor que el tamaño solicitado: avanzar por filas recibidas.
const listado = Array.from({ length: 5103 }, (_, i) => ({ ...pac(`id-${String(i).padStart(5,"0")}`, `Persona ficticia ${i}`, null), estado: "activo" }));
function paginado({ errorPagina = -1, cambiarConteo = false, repetido = false, cap = 230 } = {}) {
  const rangos = [];
  const client = { from: tabla => {
    assert.equal(tabla, "gestionesjj_pacientes");
    const q = { select: (_columnas, opts) => { assert.equal(opts.count,"exact"); return q; }, order: c => { assert.equal(c,"id"); return q; }, range: (desde, hasta) => {
      rangos.push(desde);
      if (rangos.length === errorPagina) return Promise.resolve({ data: null, error: { code: "57014" }, count: null });
      const data = listado.slice(desde, Math.min(hasta + 1, desde + cap));
      if (repetido && rangos.length === 2) data[0] = listado[0];
      return Promise.resolve({ data, error: null, count: listado.length + (cambiarConteo && rangos.length > 1 ? 1 : 0) });
    } };return q;
  } };
  return {client,rangos};
}
await caso("panel y Telegram agotan más de 5000 expedientes incluso con límite menor", async () => {
  for (const leer of [leerIdentidadesPareja, pacientesComparablesVerificados]) {
    const {client,rangos} = paginado();const filas=await leer(client);
    assert.equal(filas.length,listado.length);assert.equal(new Set(filas.map(p=>p.id)).size,listado.length);
    assert.deepEqual(rangos.slice(0,3),[0,230,460]);assert.ok(filas.some(p=>p.id===listado.at(-1).id));
  }
});
await caso("panel y Telegram rechazan errores posteriores, conteo cambiante o IDs repetidos", async () => {
  for (const leer of [leerIdentidadesPareja, pacientesComparablesVerificados]) {
    for (const escenario of [{errorPagina:2},{cambiarConteo:true},{repetido:true}]) { assert.equal(await leer(paginado(escenario).client),null); }
  }
});
console.log(`\n${ok} pruebas correctas`);
