// Pruebas de «Mi espacio», etapa 3: metas compartidas, recordatorios y biblioteca. Ejecutar: pnpm test:espacio
import assert from "node:assert/strict";
import { filtrarMateriales, temasDe } from "../src/lib/clinica/biblioteca.ts";
import { MATERIALES_SUGERIDOS } from "../src/lib/clinica/materiales-sugeridos.ts";
import { mensajeRecordarEspacio } from "../src/lib/clinica/mensaje-paciente.ts";
import { textoValoracion } from "../src/lib/clinica/metas-compartidas.ts";
import { enlaceGoogleCalendar, horaValida, icsRecordatorio, primerDia } from "../src/lib/espacio/recordatorio.ts";
import { armarEspacio } from "../src/lib/espacio/vista.ts";
import { leerMetas, valorarMeta } from "../src/lib/server/metas-paciente.ts";

process.env.NEXT_PUBLIC_APP_URL = "https://ejemplo.test";
const { avisoSinAnotar } = await import("../src/lib/server/recordatorios-registros.ts");

let ok = 0;
const caso = async (n, fn) => { await fn(); ok++; console.log(`✔ ${n}`); };
const t = "2027-01-01T00:00:00Z";

/** Base en memoria con los filtros que usan estas funciones. */
const base = (tablas, errores = {}) => ({
  tablas,
  from(tabla) {
    const filtros = [];
    let cambios, orden, tope;
    const valor = () => {
      if (errores[tabla]) return { data: null, error: { code: errores[tabla], message: "x" } };
      let filas = (tablas[tabla] ?? []).filter((f) => filtros.every((x) => x(f)));
      if (cambios) filas.forEach((f) => Object.assign(f, cambios));
      if (orden) filas = [...filas].sort((a, b) => String(a[orden.c]).localeCompare(String(b[orden.c])) * (orden.asc ? 1 : -1));
      return { data: filas.slice(0, tope ?? 1000), error: null };
    };
    const q = {
      select: () => q,
      eq: (c, v) => (filtros.push((f) => f[c] === v), q),
      in: (c, v) => (filtros.push((f) => v.includes(f[c])), q),
      not: (c, _op, v) => (filtros.push((f) => f[c] !== v && f[c] !== undefined), q),
      order: (c, o) => ((orden = { c, asc: o.ascending }), q),
      limit: (n) => ((tope = n), q),
      update: (c) => ((cambios = c), q),
      upsert: async (fila, { onConflict }) => {
        if (errores[tabla]) return { error: { code: errores[tabla] } };
        const claves = onConflict.split(",");
        const previa = (tablas[tabla] ??= []).find((f) => claves.every((k) => f[k] === fila[k]));
        if (previa) Object.assign(previa, fila); else tablas[tabla].push({ ...fila });
        return { error: null };
      },
      maybeSingle: async () => { const r = valor(); return { data: r.data?.[0] ?? null, error: r.error }; },
      then: (si, no) => Promise.resolve(valor()).then(si, no),
    };
    return q;
  },
});
const uid = (n) => `00000000-0000-4000-8000-00000000000${n}`;
const meta = (n, x) => ({ id: uid(n), paciente_id: "p1", meta: `Meta ${n}`, indicador: "INDICADOR-INTERNO", plazo: null, estado: "activa", orden: n, compartida_at: t, ...x });
const espacio = { id: "e", paciente_id: "p1", created_by: "d", codigo: "1", activo: true };
const hoyUtc = new Date().toISOString().slice(0, 10);

await caso("metas: solo las compartidas, activas o logradas, sin indicador ni puntuación del terapeuta", async () => {
  const admin = base({
    gestionesjj_metas: [meta(1), meta(2, { compartida_at: null }), meta(3, { estado: "descartada" }), meta(4, { estado: "pausada" }), meta(5, { estado: "lograda" }), meta(6, { paciente_id: "otro" })],
    gestionesjj_meta_autoevaluaciones: [
      { paciente_id: "p1", meta_id: uid(1), fecha: "2027-01-08", puntuacion: 6, nota: "SECRETO" },
      { paciente_id: "p1", meta_id: uid(1), fecha: "2027-01-01", puntuacion: 4 },
      { paciente_id: "otro", meta_id: uid(6), fecha: "2027-01-01", puntuacion: 9 },
    ],
  });
  const leidas = await leerMetas(admin, "p1");
  const e = armarEspacio({ nombre: "Ana", esMenor: false, cita: null, compromisos: [], evaluaciones: [], asignaciones: [], ...leidas });
  assert.deepEqual(e.metas.map((m) => [m.texto, m.lograda]), [["Meta 1", false], ["Meta 5", true]]);
  assert.deepEqual(e.metas[0].valoraciones, [{ fecha: "2027-01-01", puntuacion: 4 }, { fecha: "2027-01-08", puntuacion: 6 }]);
  assert.ok(!/INDICADOR|SECRETO/.test(JSON.stringify(e)));
});
await caso("sin la migración 088 el espacio sigue; con un fallo real pide reintentar", async () => {
  assert.deepEqual(await leerMetas(base({}, { gestionesjj_metas: "42703" }), "p1"), { metas: [], valoraciones: [] });
  assert.equal(await leerMetas(base({}, { gestionesjj_metas: "500" }), "p1"), null);
  assert.equal(await leerMetas(base({ gestionesjj_metas: [meta(1)] }, { gestionesjj_meta_autoevaluaciones: "500" }), "p1"), null);
});
await caso("puntuar: una por día, solo en metas propias, activas y compartidas", async () => {
  const admin = base({ gestionesjj_metas: [meta(1), meta(2, { compartida_at: null }), meta(3, { paciente_id: "otro" }), meta(5, { estado: "lograda" })] });
  const valorar = (n, valor, fecha = hoyUtc) => valorarMeta(admin, espacio, { id: uid(n), fecha, valor });
  assert.equal((await valorar(1, 4)).status, 200);
  assert.equal((await valorar(1, 7)).status, 200);
  assert.deepEqual(admin.tablas.gestionesjj_meta_autoevaluaciones.map((f) => [f.paciente_id, f.puntuacion]), [["p1", 7]]);
  for (const n of [2, 3, 5]) assert.equal((await valorar(n, 4)).status, 404);
  for (const malo of [-1, 11, 4.5, "4", null, NaN]) assert.equal((await valorar(1, malo)).status, 400);
  assert.equal((await valorar(1, 4, "2020-01-01")).status, 400);
  assert.equal(admin.tablas.gestionesjj_meta_autoevaluaciones.length, 1);
});
await caso("resumen de cómo se puntúa: la última y la anterior, sin importar el orden", () => {
  assert.equal(textoValoracion([]), null);
  assert.match(textoValoracion([{ fecha: "2027-01-08", puntuacion: 6 }, { fecha: "2027-01-01", puntuacion: 4 }]), /^6\/10 el 08.*2027 \(antes 4\)$/);
  assert.ok(!textoValoracion([{ fecha: "2027-01-08", puntuacion: 0 }]).includes("antes"));
});

const pac = (id, x) => ({ id, nombre: `Persona ${id}`, telefono: "+502 5555 0000", pais: "GT", es_menor: false, whatsapp_recordatorios: true, estado: "activo", ...x });
const esp = (n, p, x) => ({ id: `e${n}`, paciente_id: p, token: `tok-${n}`, activo: true, registros: ["animo"], recordar_dias: 3, recordado_at: "2027-01-01T18:00:00Z", ...x });
await caso("aviso sin anotar: respeta los días, no se repite y solo donde se activó", async () => {
  const reg = (p, fecha) => ({ paciente_id: p, fecha });
  const admin = base({
    gestionesjj_pacientes: [pac("a"), pac("b"), pac("c"), pac("d", { estado: "inactivo" }), pac("e"), pac("f", { whatsapp_recordatorios: false }), pac("g"), pac("h")],
    gestionesjj_paciente_espacios: [
      esp(1, "a"), esp(2, "b"), esp(3, "c", { recordar_dias: null }), esp(4, "d"), esp(5, "e", { registros: [] }), esp(6, "f"),
      esp(7, "g", { recordado_at: "2027-01-09T13:00:00Z" }), esp(8, "h", { activo: false }),
    ],
    gestionesjj_paciente_registros: [reg("a", "2027-01-05"), reg("a", "2027-01-07"), reg("b", "2027-01-08"), reg("c", "2027-01-01"), reg("g", "2027-01-02")],
  });
  const aviso = await avisoSinAnotar(admin, "2027-01-10");
  assert.match(aviso.texto, /Persona a<\/b>: 3 días sin anotar/);
  assert.match(aviso.texto, /Persona f<\/b>: aún no ha anotado nada \(prefiere no recibir recordatorios\)/);
  for (const no of ["b", "c", "d", "e", "g", "h"]) assert.ok(!aviso.texto.includes(`Persona ${no}<`), no);
  assert.equal(aviso.botones.length, 1);
  assert.match(decodeURIComponent(aviso.botones[0][0].url), /wa\.me\/50255550000.*https:\/\/ejemplo\.test\/mi-espacio\/tok-1/s);
  await aviso.marcar();
  assert.equal(await avisoSinAnotar(admin, new Intl.DateTimeFormat("en-CA", { timeZone: "America/Guatemala" }).format(new Date())), null);
});
await caso("aviso sin anotar: con muchos pacientes cabe en un mensaje y los que no salen quedan para el siguiente", async () => {
  const ids = Array.from({ length: 40 }, (_, i) => `n${i}`);
  const admin = base({ gestionesjj_pacientes: ids.map((id) => pac(id, { nombre: "Nombre Larguísimo ".repeat(8) })), gestionesjj_paciente_espacios: ids.map((id, i) => esp(i, id, { recordado_at: "2026-01-01T18:00:00Z" })), gestionesjj_paciente_registros: [] });
  const hoy = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Guatemala" }).format(new Date());
  for (const [quedan, salen] of [[25, 15], [10, 15], [0, 10]]) {
    const aviso = await avisoSinAnotar(admin, hoy);
    assert.ok(aviso.texto.length < 4000);
    assert.equal(aviso.botones.length, salen);
    assert.equal(/Y (\d+) más/.exec(aviso.texto)?.[1] ?? "0", String(quedan));
    await aviso.marcar();
  }
});
await caso("aviso sin anotar: sin la migración o si no se pudo leer, no dice nada", async () => {
  assert.equal(await avisoSinAnotar(base({}, { gestionesjj_paciente_espacios: "42703" }), "2027-01-10"), null);
  const datos = { gestionesjj_pacientes: [pac("a")], gestionesjj_paciente_espacios: [esp(1, "a")] };
  assert.equal(await avisoSinAnotar(base(datos, { gestionesjj_paciente_registros: "500" }), "2027-01-10"), null);
});
await caso("el mensaje no dice qué anota; si es menor, va dirigido a sus padres", () => {
  const m = mensajeRecordarEspacio("Ana Ficticia", "https://x.test/e", false);
  assert.match(m, /^Hola, Ana\./);
  assert.ok(!/ánimo|sueño|pensamiento|terapia|psic|código/i.test(m));
  assert.match(mensajeRecordarEspacio("Ana Ficticia", "https://x.test/e", true), /^Hola\. Te recuerdo entrar al espacio de seguimiento de Ana/);
});
await caso("recordatorio de calendario: hora local, con final y sin datos del paciente", () => {
  assert.equal(primerDia("20:00", new Date(2027, 0, 31, 9, 0)), "2027-01-31");
  assert.equal(primerDia("20:00", new Date(2027, 0, 31, 20, 0)), "2027-02-01");
  for (const [h, vale] of [["00:00", true], ["23:59", true], ["24:00", false], ["8:00", false], ["20:00\r\nX", false], [null, false]]) assert.equal(horaValida(h), vale, String(h));
  const ics = icsRecordatorio("2027-01-31", "23:55", "u", new Date(t));
  assert.match(ics, /DTSTART:20270131T235500\r\nDTEND:20270201T000500\r\nRRULE:FREQ=DAILY;COUNT=30\r\n/);
  assert.ok(ics.split("\r\n").every((l) => new TextEncoder().encode(l).length <= 75));
  const g = new URL(enlaceGoogleCalendar("2027-01-31", "20:00"));
  assert.equal(g.searchParams.get("dates"), "20270131T200000/20270131T201000");
  assert.equal(g.searchParams.get("recur"), "RRULE:FREQ=DAILY;COUNT=30");
  for (const x of [ics, g.href]) assert.ok(!/espacio|psic|terap/i.test(x));
});
await caso("biblioteca: busca sin tildes y combina el tema; las sugeridas son únicas y de fuentes oficiales", () => {
  const m = [{ titulo: "Higiene del sueño", tema: "Sueño", indicaciones: null }, { titulo: "Respiración", tema: "Ansiedad", indicaciones: "Antes de dormir" }, { titulo: "Sin tema", tema: null, indicaciones: null }];
  assert.deepEqual(filtrarMateriales(m, "SUENO").map((x) => x.titulo), ["Higiene del sueño"]);
  assert.deepEqual(filtrarMateriales(m, "dormir respiracion").map((x) => x.titulo), ["Respiración"]);
  assert.equal(filtrarMateriales(m, "", "Ansiedad").length, 1);
  assert.equal(filtrarMateriales(m, " ").length, 3);
  assert.deepEqual(temasDe([...m, m[0]]), ["Ansiedad", "Sueño"]);
  assert.equal(new Set(MATERIALES_SUGERIDOS.map((s) => s.url)).size, MATERIALES_SUGERIDOS.length);
  for (const s of MATERIALES_SUGERIDOS) {
    assert.match(s.url, /^https:\/\/(www\.nimh\.nih\.gov|medlineplus\.gov|www\.paho\.org)\//);
    assert.ok(s.titulo.length <= 160 && s.tema.length <= 60);
  }
});

console.log(`\n${ok} pruebas correctas.`);
