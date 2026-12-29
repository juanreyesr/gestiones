import assert from "node:assert/strict";
import { guardarRegistro } from "../src/lib/server/registros-paciente.ts";
let ok=0;
const sueno = (x) => ({ dormir: "23:00", latencia: 30, despertares: 2, despierto: 20, despertar: "06:30", levantarse: "07:00", calidad: 3, nota: "", ...x });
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
  // La alerta histórica sigue en el expediente: repetir la señal después de haberla atendido
  // y de haber escrito una nota neutral debe reabrirla, incluso para la misma fecha.
  filas[0].atendido_at = "atendida-1";
  assert.deepEqual(await animo("Hoy quiero morirme", 9), { riesgo: true, alertaNueva: true });
  assert.equal(filas[0].atendido_at, null);
  assert.equal(filas[0].alertas.length, 3);
  // Un reenvío idéntico de la nota ya atendida no es otra alarma.
  filas[0].atendido_at = "atendida-2";
  assert.deepEqual(await animo("Hoy quiero morirme", 9), { riesgo: true, alertaNueva: false });
  assert.equal(filas[0].atendido_at, "atendida-2");
  // Contexto nuevo, misma frase: sí requiere revisar la versión nueva.
  assert.deepEqual(await animo("Hoy quiero morirme. Me siento peor.", 9), { riesgo: true, alertaNueva: true });
  assert.equal(filas[0].atendido_at, null);
  assert.equal(filas[0].alertas.length, 3);
  // Un reintento exacto mientras está pendiente tampoco notifica otra vez.
  assert.deepEqual(await animo("Hoy quiero morirme. Me siento peor.", 9), { riesgo: true, alertaNueva: false });
  assert.equal(filas[0].atendido_at, null);
  // No reabrir por cambios puramente de espacios.
  filas[0].atendido_at = "atendida-3";
  assert.deepEqual(await animo("Hoy  quiero morirme. Me siento peor.", 9), { riesgo: true, alertaNueva: false });
  assert.equal(filas[0].atendido_at, "atendida-3");
  // Dos pestañas guardan a la vez la misma modificación con una señal nueva:
  // el CAS obliga a la segunda a releer y no notificar lo que ya guardó la primera.
  let simultanea;
  ganchos.trasLeer = async () => { simultanea = await animo("Me preocupa. Hoy quiero morirme.", 9); };
  assert.deepEqual(await animo("Me preocupa. Hoy quiero morirme.", 9), { riesgo: true, alertaNueva: false });
  assert.deepEqual(simultanea, { riesgo: true, alertaNueva: true });
  assert.equal(filas[0].atendido_at, null);
  // La atención de una versión mientras se retransmite esa misma versión se conserva.
  ganchos.trasLeer = async () => {
    await admin.from("gestionesjj_paciente_registros").update({ atendido_at: "atendida-concurrente" })
      .eq("id", filas[0].id).select("id");
  };
  assert.deepEqual(await animo("Me preocupa. Hoy quiero morirme.", 9), { riesgo: true, alertaNueva: false });
  assert.equal(filas[0].atendido_at, "atendida-concurrente");
  // Una nueva puntuación también cambia el contexto del registro de riesgo.
  assert.deepEqual(await guardarRegistro(admin, esp, { id: uid(9), tipo: "animo", fecha, datos: { animo: 1, ansiedad: 8, nota: "Me preocupa. Hoy quiero morirme." } }), { riesgo: true, alertaNueva: true });
  assert.equal(filas[0].atendido_at, null);
  ok += 8;
  console.log("✔ señales recurrentes, mismo fragmento con nuevo contexto, reintentos y cambios solo de formato");
  const pens = (id, e = esp) => guardarRegistro(admin, e, { id: uid(id), tipo: "pensamiento", fecha, datos: { situacion: "s", pensamiento: "p", emocion: "e", intensidad: 5 } });
  await pens(4); await pens(4); await pens(5);
  assert.equal(filas.length, 3);
  assert.equal((await pens(4, { ...esp, paciente_id: "otro" })).status, 400);
  assert.equal((await guardarRegistro(admin, esp, { id: uid(6), tipo: "sueno", fecha, datos: sueno() })).status, 409);
  assert.equal((await guardarRegistro(admin, esp, { id: "x", tipo: "animo", fecha, datos: {} })).status, 400);
  ok++;
  console.log("✔ guardar: uno por día, reintentar no duplica, corregir no borra la alerta y no toca lo de otro paciente");
}
console.log(ok + " pruebas correctas.");
