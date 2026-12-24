/** Ejecución: node --test scripts/probar-sesiones-clinica.mjs. No usa servicio remoto. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const load = (path, mock) => {
  const source = readFileSync(new URL("../" + path, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } });
  const exports = {};
  vm.runInNewContext(outputText, { exports, require: mock, console, Date });
  return exports;
};
const rows = [
  { id: "antigua", paciente_id: "ficticio", cita_id: "cita-a", estado: "en_curso", iniciada_at: "2026-12-21T12:00:00Z" },
  { id: "reciente", paciente_id: "ficticio", cita_id: "cita-b", estado: "en_curso", iniciada_at: "2026-12-22T12:00:00Z" },
  { id: "otro", paciente_id: "otro-ficticio", cita_id: "cita-c", estado: "en_curso", iniciada_at: "2026-12-22T12:00:00Z" },
  { id: "cerrada", paciente_id: "ficticio", cita_id: "cita-d", estado: "finalizada", iniciada_at: "2026-12-20T12:00:00Z" },
];
function suite({ fail = false, nullData = false } = {}) {
  let inserts = 0;
  const mock = { from(table) {
    assert.equal(table, "gestionesjj_sesiones");
    let found = [...rows];
    return {
      select() { return this; },
      eq(k, v) { found = found.filter((r) => r[k] === v); return this; },
      order() { found.sort((a,b) => b.iniciada_at.localeCompare(a.iniciada_at)); return this; },
      limit(n) { return Promise.resolve({ data: fail || nullData ? null : found.slice(0,n), error: fail ? { message: "simulado" } : null }); },
      insert(payload) { inserts++; assert.equal(payload.paciente_id, "ficticio"); return this; },
      single() { return Promise.resolve({ data: { id: "nueva" }, error: null }); },
    };
  } };
  const lib = load("src/lib/clinica/sesiones.ts", id => { assert.equal(id, "@/lib/supabase"); return { getSupabaseClient: () => mock }; });
  return { lib, inserts: () => inserts };
}

test("Inicio selecciona la sesión exacta aunque exista una más reciente", async () => {
  const { lib } = suite();
  assert.equal((await lib.fetchSesionEnCurso("ficticio", "antigua")).data.id, "antigua");
  assert.equal((await lib.fetchSesionAbiertaExacta("ficticio", { id:"antigua" })).data.id, "antigua");
});
test("no confunde sesiones de otros pacientes ni reabre una finalizada", async () => {
  const { lib } = suite();
  assert.equal((await lib.fetchSesionAbiertaExacta("ficticio",{id:"otro"})).data, null);
  assert.equal((await lib.fetchSesionAbiertaExacta("ficticio",{id:"cerrada"})).data, null);
});
test("Agenda encuentra la cita exacta entre dos abiertas; iniciarSesion reutiliza sin insertar", async () => {
  const { lib, inserts } = suite();
  assert.equal((await lib.fetchSesionAbiertaExacta("ficticio",{citaId:"cita-a"})).data.id,"antigua");
  assert.equal((await lib.iniciarSesion("ficticio","cita-a")).id,"antigua");
  assert.equal(inserts(),0);
});
test("si no existe una sesión para la cita, permite crear", async () => {
  const { lib, inserts } = suite();
  assert.equal((await lib.iniciarSesion("ficticio","cita-nueva")).id,"nueva");
  assert.equal(inserts(),1);
});
test("si falla la lectura de una cita, no inserta ni retorna otra sesión", async () => {
  for (const opts of [{fail:true},{nullData:true}]) {
    const {lib,inserts} = suite(opts);
    const resultado = await lib.iniciarSesion("ficticio","cita-a");
    assert.equal(resultado.id,null); assert.ok(resultado.error); assert.equal(inserts(),0);
    assert.ok((await lib.fetchSesionEnCurso("ficticio","antigua")).error);
  }
});
