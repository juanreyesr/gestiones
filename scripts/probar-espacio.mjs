// Pruebas de «Mi espacio» (qué ve el paciente, sesión con código y enlaces). Ejecutar: pnpm test:espacio
import assert from "node:assert/strict";
import { armarEspacio } from "../src/lib/espacio/vista.ts";
import { crearSesionEspacio, sesionEspacioValida } from "../src/lib/server/espacio-sesion.ts";
import { codigoNuevo, normalizarUrl } from "../src/lib/clinica/espacio.ts";
import { mensajeEspacio } from "../src/lib/clinica/mensaje-paciente.ts";

import { fechaPermitida, lineasResumen, metricasSueno, resumirRegistros, textosDeRegistro, validarRegistro } from "../src/lib/espacio/registros.ts";
import { leerCitaPublica } from "../src/lib/server/cita-publica.ts";
import { guardarRegistro } from "../src/lib/server/registros-paciente.ts";

let ok = 0;
const caso = (n, fn) => { fn(); ok++; console.log(`✔ ${n}`); };
const t = "2027-01-01T00:00:00Z";
const comp = (id, x) => ({ id, descripcion: id, cumplido: false, no_aplica_at: null, compartido_at: t, paciente_hecho_at: null, ...x });
const ev = (instrumento, x) => ({ token: instrumento, instrumento, estado: "abierta", etiqueta: "Ana Ficticia", borrador: null, ...x });
const asig = (id, tipo, x) => ({ id, tipo, titulo: id, indicaciones: null, contenido: null, url: null, documento_id: null, visto_at: null, completado_at: null, ...x });
const armar = (x) => armarEspacio({ nombre: "Ana Ficticia", esMenor: false, cita: null, compromisos: [], evaluaciones: [], asignaciones: [], ...x });

caso("solo salen las tareas compartidas y pendientes", () => {
  const e = armar({ compromisos: [comp("si"), comp("oculta", { compartido_at: null }), comp("cumplida", { cumplido: true }), comp("no-aplica", { no_aplica_at: t }), comp("hecha", { paciente_hecho_at: t })] });
  assert.deepEqual(e.tareas, [{ id: "si", texto: "si", hecha: false }, { id: "hecha", texto: "hecha", hecha: true }]);
});
caso("ningún campo clínico que venga de más llega al paciente", () => {
  const secreto = "NOTA-SECRETA";
  const e = armar({
    compromisos: [comp("a", { notas: secreto })],
    evaluaciones: [ev("eapi", { nota: secreto, opciones: secreto, borrador: { safety: secreto } })],
    asignaciones: [asig("e", "enlace", { url: "https://a.com", contenido: secreto, nota: secreto })],
  });
  assert.ok(!JSON.stringify(e).includes(secreto));
  assert.equal(e.evaluaciones[0].empezada, true);
  assert.equal(e.evaluaciones[0].titulo, "EAPI versión JJ");
});
caso("evaluaciones: ni la entrevista de riesgo ni las cerradas; las de cuidadores solo si es menor", () => {
  const evaluaciones = [ev("rosenberg"), ev("c-ssrs"), ev("eapi", { estado: "completa" }), ev("snap-iv", { etiqueta: "Mamá" }), ev("inventado")];
  assert.deepEqual(armar({ evaluaciones }).evaluaciones.map((e) => [e.token, e.para]), [["rosenberg", null]]);
  assert.deepEqual(armar({ evaluaciones, esMenor: true }).evaluaciones.map((e) => [e.token, e.para]), [["rosenberg", null], ["snap-iv", "Mamá"]]);
});
caso("materiales: sin archivo borrado ni direcciones peligrosas", () => {
  const e = armar({ asignaciones: [asig("l", "lectura", { contenido: "x" }), asig("sin", "archivo"), asig("a", "archivo", { documento_id: "d" }), asig("js", "enlace", { url: "javascript:alert(1)" })] });
  assert.deepEqual(e.asignaciones.map((a) => a.id), ["l", "a"]);
  assert.ok(!JSON.stringify(e).includes("documento_id"));
});
caso("la sesión vence, no se puede alterar y cambia con el código", () => {
  const esp = { id: "1", codigo: "123456" };
  const ahora = Date.parse(t);
  const { valor, segundos } = crearSesionEspacio(esp, false, "s", ahora);
  const vale = (v, e = esp, sec = "s", cuando = ahora) => sesionEspacioValida(v, e, sec, cuando);
  assert.equal(segundos, 43200);
  assert.ok(vale(valor));
  assert.ok(!vale(valor, { ...esp, codigo: "654321" }));
  assert.ok(!vale(valor, { ...esp, id: "2" }));
  assert.ok(!vale(valor, esp, "otro"));
  assert.ok(!vale(valor, esp, "s", ahora + 43200_000));
  const [v, firma] = valor.split(".");
  assert.ok(!vale(`${Number(v) + 999999}.${firma}`));
  for (const malo of [undefined, "", ".", "x.y", `${v}.`]) assert.ok(!vale(malo));
  assert.equal(crearSesionEspacio(esp, true, ""), null);
});
caso("código de 6 números y direcciones normalizadas", () => {
  for (let i = 0; i < 200; i++) assert.match(codigoNuevo(), /^\d{6}$/);
  assert.equal(normalizarUrl(" www.sitio.com/a "), "https://www.sitio.com/a");
  for (const malo of ["", "hola", "javascript:alert(1)", "data:text/html,x", "a b.com"]) assert.equal(normalizarUrl(malo), null);
});
caso("el mensaje de WhatsApp lleva el enlace y avisa que el código va aparte", () => {
  const m = mensajeEspacio("Ana Ficticia", "https://x/mi-espacio/1", false, 9);
  assert.match(m, /Buenos días, Ana/);
  assert.match(m, /código de 6 números que te doy aparte/);
  assert.match(mensajeEspacio("Ana Ficticia", "u", true, 9), /espacio de seguimiento de Ana/);
});
const sueno = (x) => ({ dormir: "23:00", latencia: 30, despertares: 2, despierto: 20, despertar: "06:30", levantarse: "07:00", calidad: 3, nota: "", ...x });
caso("sueño: cruza la medianoche, calcula la eficiencia y detecta horas mal puestas", () => {
  assert.deepEqual(metricasSueno(sueno()), { enCama: 480, dormido: 400, eficiencia: 83 });
  assert.deepEqual(metricasSueno(sueno({ dormir: "01:00", latencia: 0, despierto: 0, despertar: "07:00" })), { enCama: 360, dormido: 360, eficiencia: 100 });
  assert.ok(validarRegistro("sueno", sueno()).registro);
  for (const [x, re] of [
    [{ dormir: "11:00" }, /a\. m\./],
    [{ levantarse: "06:00" }, /igual o posterior/],
    [{ latencia: 400, despierto: 200 }, /suman más/],
    [{ dormir: "" }, /tres horas/],
    [{ despertares: undefined }, /escribe 0/],
    [{ calidad: 9 }, /cómo dormiste/],
  ]) assert.match(validarRegistro("sueno", sueno(x)).error, re);
});
caso("ánimo y pensamientos: lo obligatorio, los límites y sin campos de más", () => {
  assert.deepEqual(validarRegistro("animo", { animo: 0, ansiedad: 10, nota: " x ", extra: 1 }).registro.datos, { animo: 0, ansiedad: 10, nota: "x" });
  for (const d of [null, { animo: 5 }, { animo: 11, ansiedad: 1 }, { animo: "5", ansiedad: 1 }, { animo: 1.5, ansiedad: 1 }]) assert.ok(validarRegistro("animo", d).error);
  assert.ok(validarRegistro("pensamiento", { situacion: "a", pensamiento: "b", emocion: "c" }).error);
  const { datos } = validarRegistro("pensamiento", { situacion: "a", pensamiento: "b".repeat(9000), emocion: "c", intensidad: 0 }).registro;
  assert.equal(datos.pensamiento.length, 2000);
  assert.equal(datos.intensidadDespues, null);
  assert.deepEqual(textosDeRegistro({ tipo: "sueno", datos: sueno({ nota: "n" }) }), ["n"]);
});
caso("solo hoy o ayer, en cualquier zona horaria", () => {
  const ahora = Date.parse("2027-03-10T18:00:00Z");
  for (const f of ["2027-03-10", "2027-03-09", "2027-03-11"]) assert.ok(fechaPermitida(f, ahora), f);
  for (const f of ["2027-03-07", "2027-03-12", "2027-02-30", "hoy", null]) assert.ok(!fechaPermitida(f, ahora), String(f));
});
caso("resumen: 7 días frente a los 7 anteriores y sin comparar con pocos datos", () => {
  const dia = (fecha, animo) => ({ id: fecha, fecha, tipo: "animo", datos: { animo, ansiedad: 5, nota: "" } });
  const semana = ["04", "06", "10"].map((d) => dia(`2027-03-${d}`, 4));
  const previa = ["01", "02", "03"].map((d) => dia(`2027-03-${d}`, 7));
  assert.match(lineasResumen(resumirRegistros([...semana, ...previa], "2027-03-10"))[0], /^Ánimo 4\/10 \(semana anterior 7\) · ansiedad 5\/10 \(semana anterior 5\) · 3 de 7 días$/);
  assert.match(lineasResumen(resumirRegistros([...semana, previa[0]], "2027-03-10"))[0], /^Ánimo 4\/10 · /);
  assert.equal(resumirRegistros(previa, "2027-03-10"), null);
  assert.match(lineasResumen(resumirRegistros([...semana, dia("2027-03-11", 10)], "2027-03-10"))[0], /^Ánimo 4\/10 · .* · 3 de 7 días$/);
});
caso("al paciente solo le llegan sus registros activos y nunca las alertas", () => {
  const registros = [
    { id: "1", tipo: "animo", fecha: "2027-01-01", datos: { animo: 3, ansiedad: 4, nota: "", interno: "NOTA-SECRETA" }, alertas: ["NOTA-SECRETA"] },
    { id: "2", tipo: "sueno", fecha: "2027-01-01", datos: sueno() },
  ];
  const e = armar({ registrosActivos: ["animo", "inventado"], registros });
  assert.deepEqual(e.registros, { activos: ["animo"], recientes: [{ id: "1", tipo: "animo", fecha: "2027-01-01", datos: { animo: 3, ansiedad: 4, nota: "" } }] });
  assert.deepEqual(armar({}).registros, { activos: [], recientes: [] });
});

// Base mínima en memoria con la unicidad real de la migración 087.
const base = (registros) => {
  const filas = [];
  let reloj = 0;
  const ganchos = {};
  const admin = { from: (tabla) => {
    const filtros = [];
    let cambio = null;
    const aplicar = () => { const l = lista(); if (cambio) l.forEach((r) => Object.assign(r, cambio, { updated_at: ++reloj })); return l; };
    const lista = () => (tabla.endsWith("espacios") ? [{ id: "esp", registros }] : filas).filter((r) => filtros.every(([k, v]) => r[k] === v));
    const q = {
      select: () => q,
      eq: (k, v) => (filtros.push([k, v]), q),
      update: (c) => ((cambio = c), q),
      insert: async (r) => {
        if (filas.some((f) => f.id === r.id || (r.tipo !== "pensamiento" && f.paciente_id === r.paciente_id && f.tipo === r.tipo && f.fecha === r.fecha))) return { error: { code: "23505" } };
        filas.push({ atendido_at: null, updated_at: ++reloj, ...r });
        return { error: null };
      },
      maybeSingle: async () => {
        const data = lista()[0] ? { ...lista()[0] } : null;
        if (!tabla.endsWith("espacios")) { const g = ganchos.trasLeer; ganchos.trasLeer = null; await g?.(); }
        return { data, error: null };
      },
      then: (ok) => ok({ data: aplicar(), error: null }),
    };
    return q;
  } };
  return { admin, filas, ganchos };
};
{
  const esp = { id: "esp", paciente_id: "p1", created_by: "d", codigo: "1", activo: true };
  const fecha = new Date().toISOString().slice(0, 10);
  const uid = (n) => `00000000-0000-4000-8000-00000000000${n}`;
  const { admin, filas, ganchos } = base(["animo", "pensamiento"]);
  const animo = (nota, id = 1) => guardarRegistro(admin, esp, { id: uid(id), tipo: "animo", fecha, datos: { animo: 2, ansiedad: 8, nota } });
  assert.deepEqual(await animo("Hoy quiero morirme"), { riesgo: true, alertaNueva: true });
  filas[0].atendido_at = "x";
  assert.deepEqual(await animo("Mejor", 2), { riesgo: false, alertaNueva: false });
  assert.equal(filas.length, 1);
  assert.equal(filas[0].datos.nota, "Mejor");
  assert.equal(filas[0].alertas.length, 1);
  assert.equal(filas[0].atendido_at, "x");
  assert.equal((await animo("Pienso en suicidarme", 3)).alertaNueva, true);
  assert.equal(filas[0].atendido_at, null);
  // Dos pestañas a la vez: la que no trae riesgo leyó antes, pero no borra la alerta de la otra.
  ganchos.trasLeer = () => animo("No quiero vivir", 7);
  await animo("Todo bien", 8);
  assert.equal(filas[0].datos.nota, "Todo bien");
  assert.equal(filas[0].alertas.length, 3);
  const pens = (id, e = esp) => guardarRegistro(admin, e, { id: uid(id), tipo: "pensamiento", fecha, datos: { situacion: "s", pensamiento: "p", emocion: "e", intensidad: 5 } });
  await pens(4); await pens(4); await pens(5);
  assert.equal(filas.length, 3);
  assert.equal((await pens(4, { ...esp, paciente_id: "otro" })).status, 400);
  assert.equal((await guardarRegistro(admin, esp, { id: uid(6), tipo: "sueno", fecha, datos: sueno() })).status, 409);
  assert.equal((await guardarRegistro(admin, esp, { id: "x", tipo: "animo", fecha, datos: {} })).status, 400);
  ok++;
  console.log("✔ guardar: uno por día, reintentar no duplica, corregir no borra la alerta y no toca lo de otro paciente");
}
{
  const fila = {
    id: "c1", inicio: "2027-01-15T21:00:00Z", fin: "2027-01-15T22:00:00Z", estado: "confirmada", modalidad: "virtual", contacto_nombre: null, contacto_telefono: null,
    gestionesjj_pacientes: { nombre: "Titular Ficticio", telefono: null, pais: "GT", zona_horaria: "America/Guatemala" },
  };
  const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: fila, error: null }) };
  const admin = { from: () => q };
  const titular = await leerCitaPublica(admin, "c1");
  const pareja = await leerCitaPublica(admin, "c1", { pais: "ES", zona_horaria: "Europe/Madrid", telefono: null });
  caso("la pareja que asiste a una cita ajena ve la hora de su propia zona", () => {
    assert.match(titular.hora, /^3:00/); assert.equal(titular.aclaracion, "");
    assert.match(pareja.hora, /^10:00/); assert.match(pareja.aclaracion, /en Guatemala serán las 3:00/);
  });
}

console.log(`\n${ok} pruebas correctas.`);
