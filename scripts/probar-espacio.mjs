// Pruebas de «Mi espacio» (qué ve el paciente, sesión con código y enlaces). Ejecutar: pnpm test:espacio
import assert from "node:assert/strict";
import { armarEspacio } from "../src/lib/espacio/vista.ts";
import { crearSesionEspacio, sesionEspacioValida } from "../src/lib/server/espacio-sesion.ts";
import { codigoNuevo, normalizarUrl } from "../src/lib/clinica/espacio.ts";
import { mensajeEspacio } from "../src/lib/clinica/mensaje-paciente.ts";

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
console.log(`\n${ok} pruebas correctas.`);
