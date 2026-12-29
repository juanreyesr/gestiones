import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { before, test } from "node:test";

const context = { admin: null, notices: [] };
export { context };
const moduleUrl = import.meta.url;
const synthetic = new Map([
  ["./telegram", "export const esc = String;"],
  ["next/server", "export const NextResponse = { json: (value) => value };"],
  ["@/lib/server/telegram", "export const appUrl = () => null, comparaSeguro = (a,b) => a === b, fechaLocal = () => '2026-12-22', isTelegramConfigured = () => true, leerConfig = async () => ({ chatId: 123, preferencias: { resumen_diario: true, pacientes_inactivos: true } }); export const enviarMensaje = async (_chat, texto) => (context.notices.push(texto), { ok: true });"],
  ["@/lib/server/telegram-bot", "export const construirResumenDiario = async () => ({ texto: 'Resumen ficticio' });"],
  ["@/lib/server/supabase-admin", "export const getSupabaseAdmin = () => context.admin;"],
  ["@/lib/server/cumpleanos-docentes", "export const avisoCumpleanosDocentes = async () => null;"],
  ["@/lib/server/cumpleanos-estudiantes", "export const avisoCumpleanosEstudiantesSemana = async () => null, diaSemana = () => 2;"],
  ["@/lib/server/cumpleanos-pacientes", "export const avisoCumpleanosPacientes = async () => null;"],
  ["@/lib/server/datos-pendientes", "export const avisosDatosPendientesManana = async () => [];"],
  ["@/lib/server/recordatorios-registros", "export const avisoSinAnotar = async () => null;"],
  ["@/lib/calendario-academico", "export const avisoCalendarioAcademico = () => null, resumenSemanalCalendario = () => null;"],
  ["@/lib/server/calendario-academico", "export const cargarEventosAcademicos = async () => [];"],
]);
const patientUrl = new URL("../src/lib/server/pacientes-inactivos.ts", moduleUrl).href;
const routeUrl = new URL("../src/app/api/telegram/resumen-diario/route.ts", moduleUrl).href;
registerHooks({
  resolve(specifier, ctx, next) {
    if (ctx.parentURL === routeUrl && specifier === "@/lib/server/pacientes-inactivos") {
      return { url: patientUrl, shortCircuit: true };
    }
    if ([patientUrl, routeUrl].includes(ctx.parentURL) && synthetic.has(specifier)) {
      const source = 'import { context } from ' + JSON.stringify(moduleUrl) + ';' + synthetic.get(specifier);
      return { url: "data:text/javascript," + encodeURIComponent(source), shortCircuit: true };
    }
    return next(specifier, ctx);
  },
});

let marcarPacientesInactivos, GET;
before(async () => {
  ({ marcarPacientesInactivos } = await import(patientUrl));
  ({ GET } = await import(routeUrl));
});
const ahora = new Date("2026-12-22T13:00:00Z");
const val = data => ({ data, error: null, count: data.length });
const fallo = { data: null, error: { message: "DETALLE_PRIVADO_FICTICIO" }, count: null };
const vacio = { inactivados: [], seguimientos: 0 };

function cliente({ total = 1, citas = [], proximas = [], sesiones = [], pareja = [], fallos = {} } = {}) {
  const pacientes = Array.from({ length: total }, (_, i) => ({
    id: "caso-" + i, nombre: "Paciente ficticio " + i, created_at: "2025-01-01T00:00:00Z",
  }));
  const cambios = [], lecturas = [];
  const inactivos = new Set();
  const admin = { from(tabla) {
    let operacion = "select", campos, opciones, datos, ids;
    const q = {
      select(c, o) { campos = c; opciones = o; return q; },
      eq() { return q; }, lt() { return q; }, gte() { return q; }, limit() { return q; }, not() { return q; },
      in(k, v) { if (k === "id" || k === "paciente_id") ids = v; return q; },
      update(v) { operacion = "update"; datos = v; return q; },
      delete() { operacion = "delete"; return q; },
      then(resolve, reject) {
        return Promise.resolve().then(() => {
          if (operacion !== "select") {
            cambios.push({ tabla, operacion, datos, ids });
            if (tabla === "gestionesjj_pacientes") ids.forEach(id => inactivos.add(id));
            return val((ids ?? []).map(id => ({ id })));
          }
          const tipo = tabla === "gestionesjj_pacientes" ? "pacientes"
            : tabla === "gestionesjj_sesiones" ? "sesiones"
            : campos === "pareja_paciente_id" ? "pareja"
            : campos === "paciente_id,inicio" ? "citas" : "proximas";
          const lote = ids?.[0] === "caso-150" ? 2 : 1;
          lecturas.push({ tipo, lote, opciones });
          const respuesta = fallos[tipo + "-" + lote] ?? fallos[tipo];
          if (respuesta instanceof Error) throw respuesta;
          if (tipo === "pareja") return respuesta ?? val(pareja);
          return respuesta ?? val(tipo === "pacientes" ? pacientes.filter(p => !inactivos.has(p.id)) :
            ({ citas, proximas, sesiones }[tipo]).filter(x => ids.includes(x.paciente_id)));
        }).then(resolve, reject);
      }
    };
    return q;
  }};
  return { admin, cambios, lecturas };
}

for (const lectura of ["pacientes", "citas", "proximas", "sesiones", "pareja"]) {
  test("error devuelto en " + lectura + ": no hay cambios", async (t) => {
    const c = cliente({ fallos: { [lectura]: fallo } });
    const log = t.mock.method(console, "warn", () => {});
    assert.deepEqual(await marcarPacientesInactivos(c.admin, ahora), vacio);
    assert.deepEqual(c.cambios, []);
    assert.equal(log.mock.callCount(), 1);
    assert.doesNotMatch(log.mock.calls[0].arguments.join(" "), /DETALLE_PRIVADO|caso-0/);
  });
}

test("quien asiste como pareja a una cita próxima no pasa a inactivo", async () => {
  const c = cliente({ total: 2, pareja: [{ pareja_paciente_id: "caso-0" }] });
  const { inactivados } = await marcarPacientesInactivos(c.admin, ahora);
  assert.deepEqual(inactivados.map((p) => p.id), ["caso-1"]);
});

test("sin la migración 084 la revisión funciona como antes", async () => {
  const c = cliente({ fallos: { pareja: { data: null, count: null, error: { code: "42703" } } } });
  assert.equal((await marcarPacientesInactivos(c.admin, ahora)).inactivados.length, 1);
});

test("lote posterior incompleto: tampoco se escribe el primer lote", async (t) => {
  t.mock.method(console, "warn", () => {});
  const c = cliente({ total: 151, fallos: { "sesiones-2": { data: [], count: 1, error: null } } });
  assert.deepEqual(await marcarPacientesInactivos(c.admin, ahora), vacio);
  assert.deepEqual(c.cambios, []);
  assert.equal(c.lecturas.filter(x => x.lote === 2).length, 3);
});

test("respuesta sin conteo verificable: no se interpreta como ausencia de actividad", async (t) => {
  t.mock.method(console, "warn", () => {});
  const c = cliente({ fallos: { citas: { data: [], count: null, error: null } } });
  assert.deepEqual(await marcarPacientesInactivos(c.admin, ahora), vacio);
  assert.deepEqual(c.cambios, []);
});

test("actividad reciente o cita próxima protege cada expediente; el elegible cambia una vez", async () => {
  const c = cliente({
    total: 4,
    citas: [{ paciente_id: "caso-0", inicio: "2026-12-10T19:00:00Z" }],
    proximas: [{ paciente_id: "caso-1" }],
    sesiones: [{ paciente_id: "caso-2", iniciada_at: "2026-12-15T19:00:00Z" }],
  });
  assert.deepEqual(await marcarPacientesInactivos(c.admin, ahora), {
    inactivados: [{ id: "caso-3", nombre: "Paciente ficticio 3", ultima: null }], seguimientos: 1,
  });
  assert.deepEqual(c.cambios.map(x => [x.tabla, x.datos, x.ids]), [
    ["gestionesjj_pacientes", { estado: "inactivo" }, ["caso-3"]],
    ["gestionesjj_evaluacion_seguimientos", { activo: false }, ["caso-3"]],
  ]);
  assert.deepEqual(await marcarPacientesInactivos(c.admin, ahora), vacio);
  assert.equal(c.cambios.length, 2);
});

for (const [titulo, respuesta] of [["error devuelto", fallo], ["promesa rechazada", new Error("error ficticio")]]) {
  test("ruta del cron con " + titulo + ": sigue el resumen sin tocar estados", async (t) => {
    t.mock.method(console, "warn", () => {});
    const c = cliente({ fallos: { sesiones: respuesta } });
    context.admin = c.admin;
    context.notices = [];
    const previo = process.env.CRON_SECRET;
    process.env.CRON_SECRET = "prueba-local";
    try {
      const res = await GET(new Request("https://local.invalid", { headers: { authorization: "Bearer prueba-local" } }));
      assert.deepEqual(res, { status: "enviado", enviados: ["resumen"] });
      assert.deepEqual(context.notices, ["Resumen ficticio"]);
      assert.equal(c.cambios.some(x => /pacientes|seguimientos/.test(x.tabla)), false);
    } finally {
      if (previo === undefined) delete process.env.CRON_SECRET;
      else process.env.CRON_SECRET = previo;
    }
  });
}
