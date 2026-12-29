// Prueba aislada del servicio usado por el panel y Telegram. No conecta servicios.
// Ejecutar: node --test scripts/probar-deshacer-pareja.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { registerHooks } from "node:module";

const eventos = [];
globalThis.__eventoGooglePrueba = (id) => eventos.push(id);
const stubs = {
  "@/lib/clinica/coincidencias": "export const buscarCoincidencia = () => null;",
  "./google-calendar": "export async function deleteEvent(id) { globalThis.__eventoGooglePrueba(id); } export async function marcarEventoGestiones() {}",
  "./reservas-google": "export const botonesReserva=()=>[], pacientesComparables=async()=>[], textoReserva=()=>'';",
  "./telegram": "export async function editarMensaje() {}",
};
const src = new URL("../src/lib/server/deshacer-solicitudes.ts", import.meta.url).href;
registerHooks({ resolve(specifier, context, nextResolve) {
  if (context.parentURL === src && Object.hasOwn(stubs, specifier)) return { url: "data:text/javascript," + encodeURIComponent(stubs[specifier]), shortCircuit: true };
  return nextResolve(specifier, context);
} });
const { deshacerSolicitud } = await import(src);

const SOL = "gestionesjj_solicitudes_cita", PAC = "gestionesjj_pacientes", CITA = "gestionesjj_citas", SES = "gestionesjj_sesiones", EVAL = "gestionesjj_evaluaciones", DOC = "gestionesjj_paciente_documentos";
function fixture({ mode = "juntos", preexisting = false, metadata = true, linked = true, unrelated = false, fail = "" } = {}) {
  const main = { id:"a", nombre:"Ficticio A", telefono:"001", created_at: preexisting?"2026-01-01":"2026-12-24", pareja_id: linked ? (unrelated ? "c" : "b") : null };
  const other = { id:"b", nombre:"Ficticio B", telefono:"002", created_at: preexisting?"2026-01-01":"2026-12-24", pareja_id: linked ? (unrelated ? "c" : "a") : null };
  const db = {
    [SOL]: [{id:"s", estado:"aprobada", nombre:main.nombre, telefono:main.telefono, created_at:"2026-12-23", paciente_id:"a", cita_id:"cita", pareja_modo:mode, pareja_paciente_id:mode==="juntos"?"b":null, pareja_nombre:other.nombre, pareja_telefono:other.telefono, pareja_vinculada:mode==="juntos"&&linked, pareja_solicitud_id:mode==="independiente"?"o":null}],
    [PAC]: mode?[main,other]:[main],
    [CITA]: [{id:"cita", paciente_id:"a", pareja_paciente_id:mode==="juntos"?"b":null, estado:"confirmada", gcal_event_id:"evento-ficticio"}],
    [SES]: [],
    [EVAL]: mode&&metadata?[{id:"ev",paciente_id:"a"}]:[],
    [DOC]: mode&&metadata?[{id:"doc",paciente_id:"b"}]:[],
  };
  if (mode==="independiente") {
    db[SOL].push({id:"o", estado:"aprobada", paciente_id:"b", cita_id:"cita-b", pareja_vinculada:linked, pareja_solicitud_id:"s", pareja_modo:mode});
    db[CITA].push({id:"cita-b", paciente_id:"b", estado:"confirmada"});
  }
  const writes=[];
  const admin={from(table) {
    let pred=()=>true, kind="read", payload, columns="", count=false;
    const run=()=>{
      const matches=db[table].filter(pred);
      if (kind==="read") {
        const pairRead=table===SOL&&columns.startsWith("pareja_modo");
        const otherRead=table===SOL&&columns.startsWith("id,paciente_id,pareja_vinculada");
        if ((fail==="couple"&&pairRead)||(fail==="other"&&otherRead)||(fail==="cita"&&table===CITA)||(fail==="session"&&table===SES)) return {data:null,count:null,error:{message:"simulado"}};
        return count?{count:matches.length,error:null}:{data:matches.map(r=>({...r})),error:null};
      }
      writes.push([kind,table,matches.map(x=>x.id),payload]);
      if(kind==="update")matches.forEach(x=>Object.assign(x,payload));
      if(kind==="delete"){
        db[table]=db[table].filter(x=>!pred(x));
        // Modelo de las FK CASCADE de migraciones 057/064.
        if(table===PAC) for(const child of [EVAL,DOC]) db[child]=db[child].filter(x=>!matches.some(p=>p.id===x.paciente_id));
      }
      return {data:matches,error:null};
    };
    return {
      select(c,opts){columns=c;count=!!opts?.count;return this;},
      eq(k,v){const prev=pred;pred=x=>prev(x)&&x[k]===v;return this;},
      in(k,vs){const prev=pred;pred=x=>prev(x)&&vs.includes(x[k]);return this;},
      or(value){const prev=pred; const clauses=[...value.matchAll(/and\(id\.eq\.([^,]+),pareja_id\.eq\.([^\)]+)\)/g)];assert.equal(clauses.length,2);pred=x=>prev(x)&&clauses.some(([,id,pair])=>x.id===id&&x.pareja_id===pair);return this;},
      delete(){kind="delete";return this;},
      update(x){kind="update";payload=x;return this;},
      async maybeSingle(){const r=run();return {...r,data:r.data?.[0]??null};},
      then(resolve,reject){return Promise.resolve().then(run).then(resolve,reject);},
    };
  }};
  return {db,writes,admin};
}
test("juntos: no borra los expedientes nuevos con evaluación/documento como únicos registros",async()=>{
  const {db,admin,writes}=fixture();
  assert.equal((await deshacerSolicitud(admin,"s")).ok,true);
  assert.equal(db[PAC].length,2);assert.equal(db[EVAL].length,1);assert.equal(db[DOC].length,1);
  assert.equal(db[CITA].length,0);assert.deepEqual(db[PAC].map(x=>x.pareja_id),[null,null]);
  assert.equal(db[SOL][0].estado,"pendiente");assert.equal(db[SOL][0].pareja_paciente_id,null);
  assert.ok(!writes.some(([kind,table])=>kind==="delete"&&table===PAC));
});
test("juntos: conserva ambos aunque estén recién creados y vacíos", async()=>{
  const {db,admin}=fixture({metadata:false});
  assert.equal((await deshacerSolicitud(admin,"s")).ok,true);assert.equal(db[PAC].length,2);
});
test("juntos: conserva ambos preexistentes y no toca vínculos preexistentes",async()=>{
  const {db,admin}=fixture({preexisting:true,linked:false});
  db[PAC][0].pareja_id="b";db[PAC][1].pareja_id="a";
  assert.equal((await deshacerSolicitud(admin,"s")).ok,true);
  assert.deepEqual(db[PAC].map(x=>x.pareja_id),["b","a"]);
});
test("no toca un vínculo posterior a otra persona",async()=>{
  const {db,admin}=fixture({unrelated:true});
  assert.equal((await deshacerSolicitud(admin,"s")).ok,true);
  assert.deepEqual(db[PAC].map(x=>x.pareja_id),["c","c"]);
});
test("independiente: deshace solo la solicitud elegida y conserva los expedientes y la otra cita",async()=>{
  const {db,admin}=fixture({mode:"independiente"});
  assert.equal((await deshacerSolicitud(admin,"s")).ok,true);
  assert.equal(db[PAC].length,2);assert.deepEqual(db[CITA].map(x=>x.id),["cita-b"]);assert.equal(db[SOL][1].estado,"aprobada");
  assert.deepEqual(db[SOL].map(x=>x.pareja_vinculada),[false,false]);
});
test("fallo de lectura de tipo de pareja o solicitud enlazada: no modifica nada",async()=>{
  for(const [mode,fail] of [["juntos","couple"],["independiente","other"]]){
    const {db,admin,writes}=fixture({mode,fail});
    assert.equal((await deshacerSolicitud(admin,"s")).ok,false);assert.equal(writes.length,0);assert.equal(db[PAC].length,2);assert.equal(db[SOL][0].estado,"aprobada");
  }
});
test("fallo de lectura de cita o sesiones: no elimina cita ni expedientes",async()=>{
  for(const fail of ["cita","session"]){
    const {db,admin,writes}=fixture({fail});
    const prev=eventos.length;
    assert.equal((await deshacerSolicitud(admin,"s")).ok,false);assert.equal(writes.length,0);assert.equal(db[PAC].length,2);assert.equal(eventos.length,prev);
  }
});
test("individual: sigue quitando al paciente recién creado y vacío; conserva el preexistente",async()=>{
  for(const preexisting of [false,true]){
    const {db,admin}=fixture({mode:null,preexisting});
    assert.equal((await deshacerSolicitud(admin,"s")).ok,true);
    assert.equal(db[PAC].length,preexisting?1:0);assert.equal(db[CITA].length,0);
  }
});
test("metadatos parciales o modo desconocido: no se presume que la solicitud sea individual",async()=>{
  for(const mutate of [
    row=>delete row.pareja_modo,
    row=>row.pareja_modo="desconocido",
    row=>delete row.pareja_vinculada,
    row=>delete row.pareja_paciente_id,
    row=>row.pareja_modo=null, // referencias contradictorias
  ]) {
    const {db,admin,writes}=fixture();
    mutate(db[SOL][0]);
    assert.equal((await deshacerSolicitud(admin,"s")).ok,false);
    assert.equal(writes.length,0);assert.equal(db[PAC].length,2);
  }
});
test("independiente: si falta la referencia enlazada, la fila o metadatos recíprocos, no modifica nada",async()=>{
  for(const mutate of [
    db=>db[SOL][0].pareja_solicitud_id=null,
    db=>delete db[SOL][0].pareja_solicitud_id,
    db=>db[SOL].splice(1,1),
    db=>delete db[SOL][1].pareja_vinculada,
    db=>db[SOL][1].pareja_solicitud_id="otra",
  ]){
    const {db,admin,writes}=fixture({mode:"independiente"});
    mutate(db);
    assert.equal((await deshacerSolicitud(admin,"s")).ok,false);
    assert.equal(writes.length,0);assert.equal(db[PAC].length,2);
  }
});
test("independiente: la otra solicitud existe pero sigue pendiente, sin expediente aún",async()=>{
  const {db,admin}=fixture({mode:"independiente",linked:false});
  Object.assign(db[SOL][1],{estado:"pendiente",paciente_id:null,cita_id:null});
  assert.equal((await deshacerSolicitud(admin,"s")).ok,true);
  assert.equal(db[PAC].length,2);assert.equal(db[SOL][1].estado,"pendiente");
});
