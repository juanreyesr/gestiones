// Pruebas sintéticas de las lecturas de agenda de Mi espacio, sin red ni base real.
// node --experimental-strip-types --no-warnings --import ./scripts/ts-resolver.mjs scripts/probar-espacio-citas.mjs
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
registerHooks({ resolve(specifier, ctx, next) { return next(specifier === "next/headers" ? "next/headers.js" : specifier, ctx); } });
const { leerEspacio } = await import("../src/lib/server/espacio-paciente.ts");
const { formatear } = await import("../src/lib/clinica/recordatorio.ts");
const { citaDeToken, tokenCita } = await import("../src/lib/server/cita-publica.ts");
process.env.CRON_SECRET = "clave-ficticia-prueba";
const pacienteId = "pac-ficticio";
const espacio = { id: "esp-ficticio", paciente_id: pacienteId, created_by: "dueño-ficticio", codigo: "123456", activo: true };
const id = "10000000-0000-4000-8000-000000000001";
const inicio = new Date(Date.now() + 2 * 86400000).toISOString();
const fin = new Date(Date.parse(inicio) + 3600000).toISOString();
const titular = { nombre: "Titular Ficticio", telefono: null, pais: "GT", zona_horaria: "America/Guatemala" };
const lector = { pais: "ES", zona_horaria: "Europe/Madrid", telefono: null };
const detalle = { id, inicio, fin, estado: "confirmada", modalidad: "virtual", contacto_nombre: null, contacto_telefono: null, gestionesjj_pacientes: titular };
const ok = data => ({ data, error: null });
const error = data => ({ data, error: { code: "NETWORK" } });
const candidata = { id, inicio };
const tarea = { id: "tarea-ficticia", descripcion: "Tarea ficticia", cumplido: false, no_aplica_at: null, compartido_at: inicio, paciente_hecho_at: null };
function base({ propia = ok([]), pareja = ok([]), cita = ok(detalle), ubicacion = ok(lector), pertenencia = "paciente_id", reasignada = false } = {}) {
  const llamadas = [];
  const admin = { from(tabla) {
    const filtros = {}, query = {};
    let columnas;
    Object.assign(query, {
      select(c) { columnas = c; return query; },
      eq(k,v) { filtros[k] = v; return query; },
      in() { return query; },
      gt() { return query; },
      not() { return query; },
      order() { return query; },
      limit() { return query; },
      maybeSingle: async () => result(),
      then(resolve) { resolve(result()); }
    });
    function result() {
      llamadas.push({ tabla, columnas, filtros: { ...filtros } });
      if (tabla === "gestionesjj_citas") {
        if (columnas === "id,inicio") {
          assert.equal(filtros.paciente_id ?? filtros.pareja_paciente_id, pacienteId);
          return filtros.paciente_id ? propia : pareja;
        }
        // El detalle solo se devuelve si mantiene la pertenencia al expediente y rol.
        assert.equal(filtros.id, id);
        assert.equal(filtros[pertenencia], pacienteId, "detalle de cita debe filtrar pertenencia");
        return reasignada ? ok(null) : cita;
      }
      if (tabla === "gestionesjj_pacientes") {
        assert.equal(filtros.id, pacienteId);
        return columnas === "nombre,es_menor" ? ok({ nombre: "Paciente Ficticio", es_menor: false }) : ubicacion;
      }
      if (tabla === "gestionesjj_paciente_espacios") return ok({ registros: [] });
      if (tabla === "gestionesjj_compromisos") return ok([tarea]);
      return ok([]);
    }
    return query;
  }};
  return { admin, llamadas };
}
let n = 0;
const caso = async (nombre, fn) => { await fn(); n++; console.log("✔ " + nombre); };
const leer = async opts => {
  const { admin } = base(opts);
  return leerEspacio(admin, espacio);
};
const noDisponible = async opts => {
  const e = await leer(opts);
  assert.ok(e, "el espacio y las tareas permanecen disponibles");
  assert.equal(e.cita, null);
  assert.equal(e.citaNoDisponible, true);
  assert.equal(e.tareas[0].id, tarea.id);
};
await caso("Lectura propia fallida", () => noDisponible({ propia: error(null) }));
await caso("Lectura de pareja fallida aunque propia esté vacía", () => noDisponible({ pareja: error(null) }));
await caso("Lectura de pareja fallida aunque haya cita propia", () => noDisponible({ propia: ok([candidata]), pareja: error(null) }));
await caso("Datos de agenda nulos sin error", () => noDisponible({ pareja: ok(null) }));
await caso("Fila de agenda incompleta", () => noDisponible({ propia: ok([{ id }]) }));
await caso("Fallo de detalle incluso con datos parciales", () => noDisponible({ propia: ok([candidata]), cita: error(detalle) }));
await caso("Detalle desaparecido", () => noDisponible({ propia: ok([candidata]), cita: ok(null) }));
await caso("Detalle reasignado", () => noDisponible({ propia: ok([candidata]), reasignada: true }));
await caso("Detalle sin hora final", () => noDisponible({ propia: ok([candidata]), cita: ok({ ...detalle, fin: null }) }));
await caso("Detalle cancelado", () => noDisponible({ propia: ok([candidata]), cita: ok({ ...detalle, estado: "cancelada" }) }));
await caso("Detalle reprogramado", () => noDisponible({ propia: ok([candidata]), cita: ok({ ...detalle, inicio: fin }) }));
await caso("Zona del lector no disponible", () => noDisponible({ pareja: ok([candidata]), pertenencia: "pareja_paciente_id", ubicacion: error(null) }));
await caso("Sin cita tras dos lecturas completas", async () => {
  const e = await leer({});
  assert.equal(e.cita, null);
  assert.equal(e.citaNoDisponible, undefined);
});
await caso("Titular con enlace suyo y hora propia", async () => {
  const e = await leer({ propia: ok([candidata]) });
  assert.equal(e.cita.hora, formatear(inicio, "America/Guatemala").hora);
  assert.equal(e.cita.enlace, "/cita/" + tokenCita(id));
  assert.equal(citaDeToken(e.cita.enlace.slice(6)), id);
  assert.equal(e.citaNoDisponible, undefined);
});
await caso("Pareja con zona propia, sin enlace al titular ni datos privados", async () => {
  const e = await leer({ pareja: ok([candidata]), pertenencia: "pareja_paciente_id" });
  assert.ok(e.cita.hora.startsWith(formatear(inicio, "Europe/Madrid").hora));
  assert.match(e.cita.hora, /Guatemala/);
  assert.equal(e.cita.enlace, null);
  assert.equal(e.citaNoDisponible, undefined);
  assert.ok(!JSON.stringify(e.cita).includes(titular.nombre));
});
console.log(n, "pruebas correctas.");
