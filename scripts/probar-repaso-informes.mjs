// Ejecutar: node --test scripts/probar-repaso-informes.mjs
// Se ejecutan el componente, armarRepaso y el lector real con un cliente y
// renderizador de hooks ficticios. No se usa DOM, red, sesión ni base de datos.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { test, before } from "node:test";
import ts from "typescript";

const src = new URL("../src/", import.meta.url);
const componenteUrl = new URL("components/clinica/repaso-cita.tsx", src).href;
const scriptUrl = import.meta.url;
export const context = { cliente: null, estado: null, cargado: false };
const mock = (source) => "data:text/javascript," + encodeURIComponent(`import { context } from ${JSON.stringify(scriptUrl)}; ${source}`);
const mods = new Map([
  ["@/lib/supabase", mock("export const getSupabaseClient = () => context.cliente;")],
  ["@/lib/clinica/sesiones", mock("export const fetchSesionesDePaciente = async () => ({ data: [], error: null });")],
  ["@/lib/clinica/compromisos", mock("export const fetchCompromisosSinCumplir = async () => ({ data: [], error: null });")],
  ["./compromisos-pendientes", mock("export const CompromisosPendientes = () => null;")],
  ["lucide-react", mock("export const AlertTriangle = 'alerta', ChevronDown = 'flecha', ClipboardList = 'portapapeles';")],
  ["react", mock(`
    export const useState = () => [context.estado, v => { context.estado = typeof v === 'function' ? v(context.estado) : v; }];
    export const useCallback = fn => fn;
    export const useEffect = fn => { if (!context.cargado) { context.cargado = true; fn(); } };
  `)],
  ["react/jsx-runtime", mock("export const Fragment = 'fragmento'; export const jsx = (type, props) => ({type,props}); export const jsxs = jsx;")],
]);

registerHooks({
  resolve(specifier, ctx, next) {
    const dentro = ctx.parentURL?.startsWith(src.href);
    if (dentro && mods.has(specifier)) return { url: mods.get(specifier), shortCircuit: true };
    if (dentro && (specifier.startsWith("@/") || specifier.startsWith("."))) {
      const base = specifier.startsWith("@/") ? new URL(specifier.slice(2), src) : new URL(specifier, ctx.parentURL);
      for (const sufijo of ["", ".ts", ".tsx"]) {
        try { return next(base.href + sufijo, ctx); } catch { /* siguiente extensión */ }
      }
    }
    return next(specifier, ctx);
  },
  load(url, ctx, next) {
    if (url === componenteUrl) {
      const source = ts.transpileModule(readFileSync(new URL(url), "utf8"), {
        compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX },
      }).outputText;
      return { format: "module", source, shortCircuit: true };
    }
    return next(url, ctx);
  },
});

let RepasoDeCita, fetchInformesDeRespuestasConEstado, fetchInformesDeRespuestas;
before(async () => {
  ({ RepasoDeCita } = await import(componenteUrl));
  ({ fetchInformesDeRespuestasConEstado, fetchInformesDeRespuestas } =
    await import(new URL("lib/evaluaciones/evaluaciones.ts", src).href));
});

const respuesta = {
  id: "r-prueba", evaluacion_id: null, paciente_id: "p-ficticio", instrumento: "eapi",
  respondiente_nombre: "Paciente ficticio", respondiente_relacion: null, fecha: "2026-12-01",
  datos: { gad: Array(7).fill(1), dass: Array(21).fill(0), ptq: Array(15).fill(0), docs: null, safety: 1, func: 0 },
  origen: "enlace", created_at: "2026-12-01T15:00:00Z",
};
const atendida = {
  respuesta_id: respuesta.id, notas_privadas: null, notas_paciente: null, opciones: { alarmaAtendida: { at: "2026-12-02", nota: "prueba" } },
  contenido: null, token: null, publicado_at: null, updated_at: null,
};
const ok = (data) => ({ data, count: data.length, error: null });
const fallo = { data: null, count: null, error: { message: "fallo ficticio" } };
const settle = () => new Promise(resolve => setImmediate(resolve));

function cliente(informes, respuestas = [respuesta], registros = ok([])) {
  const yo = {
    informes,
    lecturas: [],
    from(tabla) {
      let opciones;
      const q = {
        select(_columnas, opts) { opciones = opts; return q; },
        eq() { return q; },
        order() { return q; },
        gte() { return q; },
        neq() { return q; },
        is() { return q; },
        limit() { return q; },
        in(columna, ids) {
          if (tabla === "gestionesjj_metas") return q;
          assert.equal(tabla, "gestionesjj_evaluacion_informes");
          assert.equal(columna, "respuesta_id");
          assert.deepEqual(ids, [respuesta.id]);
          return q;
        },
        then(resolve, reject) {
          return Promise.resolve().then(() => {
            yo.lecturas.push({ tabla, opciones });
            if (tabla === "gestionesjj_evaluacion_respuestas") return ok(respuestas);
            if (tabla === "gestionesjj_evaluaciones") return ok([]);
            if (tabla === "gestionesjj_paciente_registros") return registros;
            if (["gestionesjj_metas", "gestionesjj_meta_autoevaluaciones"].includes(tabla)) return ok([]);
            assert.equal(tabla, "gestionesjj_evaluacion_informes");
            if (yo.informes instanceof Error) throw yo.informes;
            return yo.informes;
          }).then(resolve, reject);
        },
      };
      return q;
    },
  };
  return yo;
}
function textos(nodo) {
  if (Array.isArray(nodo)) return nodo.map(textos).join("");
  if (nodo && typeof nodo === "object") return textos(nodo.props?.children);
  return typeof nodo === "string" || typeof nodo === "number" ? String(nodo) : "";
}
function buscar(nodo, pred) {
  if (Array.isArray(nodo)) return nodo.map(n => buscar(n, pred)).find(Boolean);
  if (!nodo || typeof nodo !== "object") return undefined;
  return pred(nodo) ? nodo : buscar(nodo.props?.children, pred);
}
async function abrir(c) {
  context.cliente = c;
  context.estado = null;
  context.cargado = false;
  RepasoDeCita({ pacienteId: "p-ficticio" });
  await settle();
  return RepasoDeCita({ pacienteId: "p-ficticio" });
}

test("consulta íntegra sin informe: alerta sin marcar como atendida", async () => {
  const c = cliente(ok([]));
  const vista = await abrir(c);
  assert.match(textos(vista), /sin marcar como atendida/);
  assert.doesNotMatch(textos(vista), /estado de atención desconocido|repaso está incompleto/);
  assert.equal(c.lecturas.find(l => l.tabla === "gestionesjj_evaluacion_informes").opciones.count, "exact");
});

test("consulta íntegra con informe atendido: no repite la alerta", async () => {
  const vista = await abrir(cliente(ok([atendida])));
  assert.doesNotMatch(textos(vista), /sin marcar como atendida|estado de atención desconocido|repaso está incompleto/);
  assert.equal(context.estado.repaso.alarmas.length, 0);
});

for (const [nombre, res] of [
  ["error devuelto", fallo],
  ["promesa rechazada", new Error("sin conexión")],
  ["respuesta parcial", { data: [], count: 1, error: null }],
  ["conteo no verificable", { data: [], count: null, error: null }],
]) {
  test(nombre + ": alerta visible con estado desconocido y reintento", async () => {
    const c = cliente(res);
    const vista = await abrir(c);
    assert.match(textos(vista), /No se pudo leer: informes\. El repaso está incompleto/);
    assert.match(textos(vista), /estado de atención desconocido/);
    assert.doesNotMatch(textos(vista), /sin marcar como atendida/);
    const retry = buscar(vista, n => n.type === "button" && textos(n) === "Reintentar");
    assert.ok(retry, "reintento disponible");
    c.informes = ok([atendida]);
    retry.props.onClick();
    await settle();
    const recuperada = RepasoDeCita({ pacienteId: "p-ficticio" });
    assert.equal(context.estado.repaso.alarmas.length, 0);
    assert.doesNotMatch(textos(recuperada), /estado de atención desconocido|repaso está incompleto/);
  });
}

test("sin respuestas no se consulta informes ni se muestra error ficticio", async () => {
  const c = cliente(fallo, []);
  const vista = await abrir(c);
  assert.equal(c.lecturas.filter(l => l.tabla === "gestionesjj_evaluacion_informes").length, 0);
  assert.doesNotMatch(textos(vista), /repaso está incompleto/);
});

test("registros de «Mi espacio»: alerta sin atender, atendida, fallo y sin la migración", async () => {
  const registro = (x) => ({ id: "g1", tipo: "animo", fecha: "2020-01-01", datos: { animo: 1, ansiedad: 9, nota: "" }, alertas: ["texto ficticio"], atendido_at: null, ...x });
  const ver = async (registros) => textos(await abrir(cliente(ok([]), [], registros)));
  assert.match(await ver(ok([registro()])), /Posible señal de riesgo: «texto ficticio»/);
  assert.doesNotMatch(await ver(ok([registro({ atendido_at: "2020-01-02" })])), /Posible señal/);
  assert.match(await ver(fallo), /No se pudo leer: registros del paciente/);
  assert.doesNotMatch(await ver({ data: null, error: { code: "PGRST205", message: "Could not find the table in the schema cache" } }), /No se pudo leer/);
});

test("lector original conserva contrato de mapa, incluso ante error devuelto", async () => {
  context.cliente = cliente(fallo);
  assert.deepEqual(await fetchInformesDeRespuestas([respuesta.id]), {});
  context.cliente = cliente(ok([atendida]));
  assert.equal((await fetchInformesDeRespuestas([respuesta.id]))[respuesta.id].opciones.alarmaAtendida.nota, "prueba");
  context.cliente = null;
  assert.ok((await fetchInformesDeRespuestasConEstado([respuesta.id])).error);
});
