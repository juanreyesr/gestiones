import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { runInNewContext } from "node:vm";
import { test } from "node:test";

// Ejecuta los dos handlers reales del expediente con un backend y estado React ficticios.
// No importa la app ni crea un cliente Supabase.
const source = readFileSync(new URL("../src/components/clinica/paciente-expediente.tsx", import.meta.url), "utf8");
const editSource = source.match(/  const cambiarCompromiso = [\s\S]*?\n  const \[proximaCita,/)[0].replace(/\n  const \[proximaCita,$/, "");
const exportSource = source.match(/onClick=\{(async \(\) => \{\n\s*\/\/ Expediente completo:[\s\S]*?\n\s*\})\}\n\s*type="button"/)[1];
const compile = (s) => stripTypeScriptTypes(s);

const item = (id) => ({ id, cumplido: false, noAplicaAt: null, descripcion: "Compromiso ficticio" });
const record = (id, commitments, estado = "finalizada") => ({ id, compromisos: commitments, estado });

function state() {
  let sinCumplir = [item("c1"), item("c2")];
  let sesiones = [record("s1", [item("c1")]), record("s2", [item("c2")])];
  let exported = null;
  let backend = { data: [record("s1", [item("c1")]), record("s2", [item("c2")])], error: null };
  let error = "";
  let exporting = false;
  let exportFailure = false;
  const context = {
    paciente: { id: "paciente-ficticio" }, sesiones, consentimientos: [],
    setSinCumplir: (fn) => { sinCumplir = fn(sinCumplir); },
    setSesiones: (fn) => { sesiones = typeof fn === "function" ? fn(sesiones) : fn; context.sesiones = sesiones; },
    setExportando: (value) => { exporting = value; },
    setError: (value) => { error = value; },
    fetchSesionesDePaciente: async (id) => { assert.equal(id, "paciente-ficticio"); return backend; },
    fetchEvaluacionesDePaciente: async () => ({ respuestas: [] }),
    fetchInformesDeRespuestas: async () => ({}),
    fetchDocumentos: async () => ({ data: [] }),
    fetchMetas: async () => ({ data: [] }),
    exportarExpedientePdf: async (_paciente, history) => {
      if (exportFailure) throw new Error("Error ficticio");
      exported = history;
    },
  };
  return {
    cambiar: runInNewContext(compile(editSource + "\ncambiarCompromiso;"), context),
    exportar: runInNewContext(compile("(" + exportSource + ")"), context),
    setBackend: (value) => { backend = value; },
    setExportFailure: (value) => { exportFailure = value; },
    history: () => sesiones,
    pending: () => sinCumplir,
    exported: () => exported,
    error: () => error,
    exporting: () => exporting,
  };
}

test("Ya no aplica y reactivar actualizan historial y pendientes; otras sesiones intactas", () => {
  const s = state(), untouched = s.history()[1];
  const date = "2026-12-23T00:00:00Z";
  s.cambiar("c1", { noAplicaAt: date });
  assert.equal(s.pending()[0].noAplicaAt, date);
  assert.equal(s.history()[0].compromisos[0].noAplicaAt, date);
  assert.equal(s.history()[1], untouched);
  s.cambiar("c1", { noAplicaAt: null });
  assert.equal(s.history()[0].compromisos[0].noAplicaAt, null);
});

test("cumplido y reversión por error conservan sincronizadas las dos vistas", () => {
  const s = state();
  s.cambiar("c1", { cumplido: true });
  assert.equal(s.history()[0].compromisos[0].cumplido, true);
  s.cambiar("c1", { cumplido: false });
  assert.equal(s.history()[0].compromisos[0].cumplido, false);
  assert.equal(s.pending()[0].cumplido, false);
});

test("exportación inmediata toma estado guardado aun con historial local anterior", async () => {
  const s = state(), date = "2026-12-23T00:00:00Z";
  s.setBackend({ error: null, data: [record("s1", [{ ...item("c1"), noAplicaAt: date }]), record("s-open", [], "en_curso")] });
  await s.exportar();
  assert.equal(s.exported().length, 1);
  assert.equal(s.exported()[0].compromisos[0].noAplicaAt, date);
  assert.equal(s.history()[0].compromisos[0].noAplicaAt, date);
  assert.equal(s.exporting(), false);
});

test("si falla la lectura no exporta historia obsoleta y permite reintentar", async () => {
  const s = state();
  s.setBackend({ data: [], error: "fallo ficticio" });
  await s.exportar();
  assert.equal(s.exported(), null);
  assert.match(s.error(), /historial actualizado/);
  assert.equal(s.exporting(), false);
  s.setBackend({ error: null, data: [record("s1", [item("c1")])] });
  await s.exportar();
  assert.equal(s.exported().length, 1);
  assert.equal(s.error(), "");
});

test("si falla la generación desbloquea la exportación y muestra error", async () => {
  const s = state();
  s.setExportFailure(true);
  await s.exportar();
  assert.equal(s.exported(), null);
  assert.equal(s.exporting(), false);
  assert.match(s.error(), /generar el PDF/);
});
