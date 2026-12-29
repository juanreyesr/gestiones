// Pruebas de las escalas publicadas (Rosenberg, Frost, ECR-S, PSWQ-11, RRS, BAS-2, AUDIT, SNAP-IV, C-SSRS). Ejecutar: pnpm test:escalas
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ANSIEDAD_ECR, calificarEscala, cambioEscala, EVITACION_ECR, INVERSOS_ECR, percentilPswq11, SUBESCALAS_FMPS } from "../src/lib/evaluaciones/escalas/calificacion.ts";
import { ESCALA_IDS, ESCALAS, itemVisible, opcionesDeItem } from "../src/lib/evaluaciones/escalas/catalogo.ts";
import { avanceEscala, datosEscalaGuardados, faltantesEscala, limpiarBorradorEscala, mismoRespondiente, validarEscala } from "../src/lib/evaluaciones/escalas/codigo.ts";
import { informeEscalaHtml } from "../src/lib/evaluaciones/escalas/informe-html.ts";
import { informePacienteEscala, opcionesPorDefectoEscala, tieneInformePaciente } from "../src/lib/evaluaciones/escalas/informe-paciente.ts";
import { pruebasDePropuesta } from "../src/lib/evaluaciones/escalas/propuestas.ts";
import { evolucionDelPaciente } from "../src/lib/evaluaciones/evolucion-paciente.ts";
import { leerInformePaciente } from "../src/lib/evaluaciones/informe-paciente.ts";
import { INSTRUMENTOS, instrumentoPorId } from "../src/lib/evaluaciones/instrumentos.ts";
import { REGISTRO } from "../src/lib/evaluaciones/registro.ts";
import { REGISTRO_SERVIDOR } from "../src/lib/evaluaciones/registro-servidor.ts";

let ok = 0;
const caso = (n, fn) => { fn(); ok++; console.log(`✔ ${n}`); };
const todos = (id, v) => ESCALAS[id].items.map((_, i) => (typeof v === "function" ? v(i + 1) : v));
const calificar = (id, items) => calificarEscala({ instrumento: id, items });
const sub = (id, items, s = "total") => calificar(id, items).subescalas.find((x) => x.id === s);
const datos = (id, items, extra = {}) => { const v = validarEscala(id, { items, ...extra }, { permitirAutor: true }); assert.ok(v.ok, v.error); return v.datos; };
const minimo = (id) => ESCALAS[id].items.map((_, i) => opcionesDeItem(ESCALAS[id], i)[0].v);
const maximo = (id) => ESCALAS[id].items.map((_, i) => opcionesDeItem(ESCALAS[id], i).at(-1).v);

caso("Catálogo: número de ítems de cada versión, sin ítems vacíos ni repetidos", () => {
  const n = { rosenberg: 10, fmps: 35, "ecr-s": 32, "pswq-11": 11, rrs: 22, "bas-2": 10, audit: 10, "snap-iv": 18, "c-ssrs": 7 };
  for (const id of ESCALA_IDS) {
    const e = ESCALAS[id];
    assert.equal(e.items.length, n[id], id);
    assert.equal(new Set(e.items).size, n[id], `${id} repetidos`);
    assert.ok(e.items.every((t) => t.length > 8) && e.fuente && e.uso, id);
    assert.match(id, /^[a-z0-9-]{2,40}$/, "id válido para la base de datos");
    e.items.forEach((_, i) => { const o = opcionesDeItem(e, i); assert.ok(o.length >= 2 && o[0].t && o.at(-1).t, `${id} ${i}`); });
    // El título público no debe adelantar el constructo.
    assert.doesNotMatch(e.tituloPublico, /autoestima|perfeccionismo|suicid|apego|rumiaci|TDAH|dependencia/i);
  }
});

caso("Rosenberg: inversos 2, 5, 8, 9 y 10; niveles en 25/26 y 29/30", () => {
  assert.equal(sub("rosenberg", todos("rosenberg", (n) => ([2, 5, 8, 9, 10].includes(n) ? 1 : 4))).valor, 40);
  assert.equal(sub("rosenberg", todos("rosenberg", (n) => ([2, 5, 8, 9, 10].includes(n) ? 4 : 1))).valor, 10);
  assert.equal(sub("rosenberg", todos("rosenberg", 2)).valor, 25);
  assert.equal(sub("rosenberg", todos("rosenberg", 2)).nivel, "Baja");
  const con = (suma) => { const i = todos("rosenberg", (n) => ([2, 5, 8, 9, 10].includes(n) ? 4 : 1)); let f = suma - 10; for (const n of [1, 3, 4, 6, 7]) while (f && i[n - 1] < 4) { i[n - 1]++; f--; } for (const n of [2, 5, 8, 9, 10]) while (f && i[n - 1] > 1) { i[n - 1]--; f--; } return sub("rosenberg", i); };
  assert.deepEqual([26, 29, 30].map((s) => [con(s).valor, con(s).nivel]), [[26, "Media"], [29, "Media"], [30, "Alta"]]);
});

caso("Frost: las 6 dimensiones cubren los 35 ítems una sola vez", () => {
  const nums = Object.values(SUBESCALAS_FMPS).flat().sort((a, b) => a - b);
  assert.deepEqual(nums, Array.from({ length: 35 }, (_, i) => i + 1));
  const c = calificar("fmps", todos("fmps", 1));
  assert.deepEqual(c.subescalas.map((s) => [s.valor, s.min, s.max]), [[35, 35, 175], [9, 9, 45], [4, 4, 20], [7, 7, 35], [5, 5, 25], [4, 4, 20], [6, 6, 30]]);
  assert.equal(c.subescalas.slice(1).reduce((s, x) => s + x.valor, 0), 35);
  const alto = calificar("fmps", todos("fmps", 5));
  assert.equal(alto.observaciones.length, 2);
  assert.equal(alto.subescalas.find((s) => s.id === "organizacion").tono, "leve", "organización alta no se marca como problema");
});

caso("ECR-S: 17 de evitación y 15 de ansiedad, inversos y rango 1–7", () => {
  assert.deepEqual([...EVITACION_ECR, ...ANSIEDAD_ECR].sort((a, b) => a - b), Array.from({ length: 32 }, (_, i) => i + 1));
  const alto = todos("ecr-s", (n) => (INVERSOS_ECR.includes(n) ? 1 : 7));
  assert.equal(sub("ecr-s", alto, "ansiedad").valor, 7);
  assert.equal(sub("ecr-s", alto, "evitacion").valor, 7);
  assert.equal(calificar("ecr-s", alto).observaciones.length, 1);
  assert.equal(sub("ecr-s", todos("ecr-s", 4), "evitacion").valor, 4);
  // Los inversos son frases de comodidad con la cercanía o de no temer el abandono.
  for (const n of INVERSOS_ECR) assert.match(ESCALAS["ecr-s"].items[n - 1], /cómodo|gusto|fácil|No me preocupa|cuento todo|discuto mis|No me importa|Ayuda mucho|Recurro/);
});

caso("PSWQ-11: percentiles publicados y niveles en 39 y 45", () => {
  assert.deepEqual([10, 16, 31, 39, 45, 48, 55].map(percentilPswq11), [null, 5, 50, 75, 90, 95, 95]);
  assert.equal(sub("pswq-11", todos("pswq-11", 1)).nivel, "Dentro de lo habitual");
  assert.equal(sub("pswq-11", todos("pswq-11", (n) => (n <= 6 ? 4 : 3))).valor, 39);
  assert.equal(sub("pswq-11", todos("pswq-11", (n) => (n <= 6 ? 4 : 3))).nivel, "Alta");
  assert.equal(sub("pswq-11", todos("pswq-11", 5)).nivel, "Muy alta");
});

caso("RRS y BAS-2: subescalas, promedio y sentido", () => {
  const rep = todos("rrs", (n) => ([5, 10, 13, 15, 16].includes(n) ? 4 : 1));
  assert.deepEqual(calificar("rrs", rep).subescalas.map((s) => s.valor), [37, 20, 5]);
  assert.equal(sub("rrs", rep, "reproches").nivel, "Muy por encima del promedio");
  assert.equal(sub("bas-2", todos("bas-2", 5)).texto, "5,0");
  assert.deepEqual([2, 3, 4].map((v) => sub("bas-2", todos("bas-2", v)).nivel), ["Baja", "Intermedia", "Alta"]);
  assert.match(cambioEscala("rosenberg", "total", 20, 25), /^\+5 · más favorable/);
  assert.match(cambioEscala("pswq-11", "total", 40, 30), /^−10 · más favorable/);
  assert.equal(cambioEscala("fmps", "organizacion", 10, 14), "+4");
});

caso("AUDIT: zonas de la OMS, saltos y alarma solo en la zona IV", () => {
  const con = (o) => todos("audit", (n) => o[n] ?? 0);
  const nivel = (o) => sub("audit", con(o)).nivel;
  assert.match(nivel({ 1: 4, 2: 3 }), /Zona I ·/);
  assert.match(nivel({ 1: 4, 2: 4 }), /Zona II ·/);
  assert.match(nivel({ 1: 4, 2: 4, 3: 4, 4: 4 }), /Zona III ·/);
  assert.match(nivel({ 1: 4, 2: 4, 3: 4, 4: 4, 5: 4 }), /Zona IV ·/);
  assert.equal(calificar("audit", con({ 1: 4, 2: 4, 3: 4, 4: 4, 5: 4 })).alertas.length, 1);
  assert.equal(calificar("audit", con({ 1: 4, 2: 4 })).alertas.length, 0);
  assert.equal(sub("audit", con({ 1: 1, 5: 1 }), "dependencia").nivel, "Para revisar");
  // Nunca bebe: se omiten 2 a 8 y basta con responder 1, 9 y 10.
  const abstemio = [0, null, null, null, null, null, null, null, 0, 0];
  assert.deepEqual(faltantesEscala("audit", abstemio), []);
  assert.equal(avanceEscala("audit", { items: abstemio }).total, 3);
  assert.equal(sub("audit", datos("audit", abstemio).items).valor, 0);
  assert.deepEqual(datos("audit", [0, 4, 4, 4, 4, 4, 4, 4, 0, 0]).items, abstemio, "lo que no corresponde no se guarda");
  assert.equal(validarEscala("audit", { items: [1, 0, 0, 0, 0, 0, 0, 0, 1, 0] }).ok, false, "9 y 10 solo admiten 0, 2 y 4");
});

caso("SNAP-IV: cortes 15 y 16, y conteo de síntomas", () => {
  const i = todos("snap-iv", (n) => (n <= 7 ? 2 : n === 8 ? 1 : 0));
  assert.equal(sub("snap-iv", i, "inatencion").valor, 15);
  assert.equal(sub("snap-iv", i, "inatencion").nivel, "Sobre el punto de corte");
  assert.equal(sub("snap-iv", i, "hiperactividad").nivel, "Bajo el punto de corte");
  assert.match(calificar("snap-iv", i).observaciones[0], /7 síntomas/);
});

caso("C-SSRS: triage, saltos y alarma en cualquier respuesta positiva", () => {
  const nivel = (items) => { const d = datos("c-ssrs", items); const c = calificarEscala(d); return [c.subescalas[0].nivel, c.alertas.length]; };
  assert.deepEqual(nivel([0, 0, null, null, null, 0, null]), ["Sin respuestas positivas", 0]);
  assert.deepEqual(nivel([1, 0, null, null, null, 0, null]), ["Riesgo bajo", 1]);
  assert.deepEqual(nivel([1, 1, 0, 0, 0, 0, null]), ["Riesgo bajo", 1]);
  assert.deepEqual(nivel([1, 1, 1, 0, 0, 0, null]), ["Riesgo moderado", 1]);
  assert.deepEqual(nivel([0, 0, null, null, null, 1, 0]), ["Riesgo moderado", 1]);
  assert.deepEqual(nivel([0, 0, null, null, null, 1, 1]), ["Riesgo alto", 1]);
  assert.deepEqual(nivel([1, 1, 0, 1, 0, 0, null]), ["Riesgo alto", 1]);
  assert.deepEqual(nivel([1, 1, 0, 0, 1, 0, null]), ["Riesgo alto", 1]);
  assert.equal(validarEscala("c-ssrs", { items: [1, 1, null, null, null, 0, null] }).ok, false, "con la 2 positiva hay que preguntar 3 a 5");
  assert.equal(validarEscala("c-ssrs", { items: [0, 0, null, null, null, 1, null] }).ok, false, "con la 6 positiva hay que preguntar los últimos 3 meses");
  assert.equal(itemVisible("c-ssrs", [0, 0, null, null, null, 0, null], 5), true, "la 6 se pregunta siempre");
});

caso("Validación: rechaza incompletas, fuera de escala y tipos raros; el borrador se limpia", () => {
  for (const id of ESCALA_IDS) {
    assert.ok(validarEscala(id, { items: minimo(id) }).ok, id);
    assert.equal(validarEscala(id, null).ok, false);
    assert.equal(validarEscala(id, { items: [] }).ok, false);
    assert.equal(validarEscala(id, { items: todos(id, 99) }).ok, false);
    assert.equal(validarEscala(id, { items: todos(id, "1") }).ok, false);
    assert.equal(validarEscala(id, { items: todos(id, null) }).ok, false);
  }
  const b = limpiarBorradorEscala("rosenberg", { items: [1, 9, "2", null], nombre: "x".repeat(500), relacion: "Jefe", comentario: 7 });
  assert.deepEqual(b.items, [1, ...Array(9).fill(null)]);
  assert.equal(b.nombre.length, 120); assert.equal(b.relacion, ""); assert.equal(b.comentario, "");
});

caso("Servidor: el enlace no puede hacerse pasar por el terapeuta, la entrevista se rechaza y el cuidador se identifica", () => {
  const r = REGISTRO_SERVIDOR.rosenberg.validar({ items: minimo("rosenberg"), autor: "terapeuta" }, {});
  assert.ok(r.ok); assert.equal(r.datos.autor, undefined); assert.equal(r.relacion, "Paciente");
  assert.equal(REGISTRO_SERVIDOR["c-ssrs"].validar({ items: minimo("c-ssrs") }, {}).ok, false);
  assert.equal(REGISTRO_SERVIDOR["snap-iv"].validar({ items: minimo("snap-iv") }, {}).ok, false);
  const s = REGISTRO_SERVIDOR["snap-iv"].validar({ items: minimo("snap-iv"), nombre: "Eva", relacion: "Madre" }, {});
  assert.ok(s.ok); assert.equal(s.relacion, "Madre"); assert.equal(s.nombre, "Eva");
});

caso("Registro: resumen, alarma, evolución e informes de todas las escalas", () => {
  for (const id of ESCALA_IDS) {
    const d = datos(id, maximo(id), { autor: "terapeuta", comentario: "<b>nota</b>" });
    assert.equal(datosEscalaGuardados(id, JSON.parse(JSON.stringify(d))).autor, "terapeuta");
    const fila = { id: "r", instrumento: id, datos: d, fecha: "2026-12-01", createdAt: "2026-12-01T10:00:00Z", respondienteNombre: "Ana", respondienteRelacion: "Paciente" };
    const r = REGISTRO[id].resumen(fila);
    assert.ok(r.insignia && r.puntuaciones.length, id);
    assert.equal(r.alarma, id === "c-ssrs" || id === "audit", id);
    const ev = evolucionDelPaciente([fila]);
    assert.equal(ev.series.length, 0); assert.equal(ev.hitos.length, 1); assert.equal(ev.hitos[0].tipo, "escala");
    const html = informeEscalaHtml({ datos: d, nombre: "Ana", fecha: "2026-12-01" }, [{ datos: datos(id, minimo(id)), nombre: "Ana", fecha: "2026-11-01" }], "privada");
    assert.match(html, /Aplicada por el terapeuta/); assert.match(html, /&lt;b&gt;nota/); assert.match(html, /Evolución/);
    assert.doesNotMatch(html, /undefined|NaN/);
    for (const extremo of [minimo(id), maximo(id)]) for (const s of calificar(id, extremo).subescalas) assert.ok(s.valor >= s.min && s.valor <= s.max && s.nivel && s.lectura, `${id} ${s.id}`);
  }
  assert.equal(REGISTRO.rosenberg.resumen({ datos: { items: [1] } }), null);
});

caso("Informe para el paciente: sin puntuaciones por defecto ni términos clínicos", () => {
  for (const id of ESCALA_IDS.filter(tieneInformePaciente)) for (const items of [minimo(id), maximo(id)]) {
    const d = datos(id, items);
    const inf = informePacienteEscala(d, opcionesPorDefectoEscala(d), { paciente: "Ana", fechaAplicacion: "2026-12-01", notas: "", profesional: "P" });
    assert.ok(leerInformePaciente(JSON.parse(JSON.stringify(inf))), id);
    assert.ok(inf.resultados.length && inf.resultados.every((r) => r.texto && r.puntuacion === undefined));
    assert.doesNotMatch(inf.resultados.map((r) => r.texto).join(" "), /patol|trastorno|síntoma|percentil|desadaptativ/i);
  }
  assert.equal(tieneInformePaciente("c-ssrs"), false); assert.equal(tieneInformePaciente("snap-iv"), false);
});

caso("Propuestas de la IA: reconoce las que ya se han sugerido y ofrece alternativa a las comerciales", () => {
  const ids = (t) => pruebasDePropuesta(t).map((p) => p.instrumento);
  assert.deepEqual(ids("Escala de Autoestima de Rosenberg y ECR-R"), ["ecr-s", "rosenberg"]);
  assert.deepEqual(ids("ECR-R (apego) y PSWQ o RRS"), ["ecr-s", "pswq-11", "rrs"]);
  assert.deepEqual(ids("ASSIST o AUDIT/DAST"), ["audit"]);
  assert.deepEqual(ids("BIQLI o BAS-2"), ["bas-2"]);
  assert.deepEqual(ids("C-SSRS o entrevista de riesgo"), ["c-ssrs"]);
  assert.deepEqual(ids("Escala de Perfeccionismo (Frost o Hewitt y Flett)"), ["fmps"]);
  assert.deepEqual(ids("Conners o SNAP-IV (padres y docentes)"), ["snap-iv"]);
  assert.deepEqual(ids("BDI-II y BAI"), ["mcea", "eapi"]);
  assert.deepEqual(ids("Inventario de Depresión de Beck (BDI-II) o PHQ-9"), ["mcea"]);
  assert.deepEqual(ids("PHQ-9 / GAD-7"), ["mcea", "eapi"]);
  assert.deepEqual(ids("Diario de sueño o CSHQ"), []);
  assert.deepEqual(ids("Registro de pensamientos"), []);
  assert.match(pruebasDePropuesta("BDI-II")[0].aviso, /comercial/);
  assert.equal(pruebasDePropuesta("PHQ-9")[0].aviso, undefined);
  const c = pruebasDePropuesta("C-SSRS")[0]; assert.equal(c.enviar, false); assert.equal(c.aplicar, true);
  for (const i of INSTRUMENTOS.filter((x) => x.id !== "ficha")) assert.ok(ids(i.nombre).includes(i.id), `por su nombre: ${i.id} (${i.nombre})`);
  for (const i of ["mcea", "eapi"]) assert.ok(instrumentoPorId(i));
});

caso("La evolución de un cuidador solo compara a la misma persona", () => {
  const q = (respondienteNombre, respondienteRelacion) => ({ respondienteNombre, respondienteRelacion });
  assert.equal(mismoRespondiente(q("María  López ", "Docente"), q("maria lopez", "Docente")), true);
  assert.equal(mismoRespondiente(q("Eva Ruiz", "Docente"), q("Ana Paz", "Docente")), false);
  assert.equal(mismoRespondiente(q("Eva Ruiz", "Docente"), q("Eva Ruiz", "Madre")), false);
});

caso("La página pública no importa la calificación", () => {
  for (const f of ["src/components/evaluaciones/escala-form.tsx", "src/components/evaluaciones/escala-pregunta.tsx", "src/lib/evaluaciones/escalas/catalogo.ts", "src/lib/evaluaciones/escalas/codigo.ts"])
    assert.doesNotMatch(readFileSync(f, "utf8"), /from ".*calificacion"/, f);
});

console.log(`\n${ok} pruebas correctas`);
