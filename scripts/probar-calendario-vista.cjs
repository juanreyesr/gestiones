// Monta el componente real, con Supabase, archivo, canvas y red ficticios.
// Instalar React 19.2.4, react-test-renderer 19.2.4 y TypeScript en carpeta temporal.
// UI_DEPS=/ruta/node_modules node --test scripts/probar-calendario-vista.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm'), { test } = require('node:test');
const root = process.env.REPO || require('node:path').resolve(__dirname,'..');
const deps = process.env.UI_DEPS || require('node:path').resolve(root,'node_modules');
const React = require(deps+'/react'), {act,create} = require(deps+'/react-test-renderer');
const jsx = require(deps+'/react/jsx-runtime'), ts = require(deps+'/typescript');
global.IS_REACT_ACT_ENVIRONMENT = true;
const tick = () => new Promise(r=>setImmediate(r));
const evento = (anio,nombre,desde = anio+'-02-01') => ({anio,trimestre:1,tipo:'otro',modalidad:'general',desde,hasta:desde,nombre});
const ev2027=evento(2027,'Calendario original 2027');
const ev2028=evento(2028,'Calendario original 2028');
function fixture({initialCount=2,reloadError=false}={}){
 const requests=[],writes=[],reads=[],rpcCalls=[];
 let dbRows=[ev2027,ev2028], resolveSave;
 let resolve, reject;
 const supabase = {
   auth:{getSession:async()=>({data:{session:{access_token:'sintetico'}}})},
   rpc(name,args){rpcCalls.push({name,args});return new Promise(r=>resolveSave=(result)=>{
      if (!result.error && result.data===args.p_eventos.length) dbRows=[...dbRows.filter(e=>e.anio!==args.p_anio),...args.p_eventos];
      r(result);
   })},
   from(){return {select(){return this},order(){reads.push(1);return Promise.resolve(reads.length>1 && reloadError?{data:null,error:{message:"Fallo de recarga"},count:null}:{data:dbRows,error:null,count:reads.length===1?initialCount:dbRows.length})},delete(){writes.push('delete');return this},eq(){return Promise.resolve({error:null})},insert(){writes.push('insert');return Promise.resolve({error:null})}}}
 };
 const fallback = new Proxy({}, {get:(_,k)=>k==='__esModule'?true:()=>null});
 const modules = {
  react:React, 'react/jsx-runtime':jsx, 'lucide-react':fallback,
  '@/lib/supabase':{getSupabaseClient:()=>supabase},
  '@/components/campo-fecha':{CampoFecha:({disabled,...props})=>React.createElement('select',{disabled,...props})}
 };
 const cache=new Map();
 function compile(rel){
   if(cache.has(rel))return cache.get(rel);
   const exports={};cache.set(rel,exports);
   const out=ts.transpileModule(fs.readFileSync(root+'/'+rel,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;
   vm.runInNewContext(out,{
     exports, require:n=>n==='@/lib/calendario-academico'?compile('src/lib/calendario-academico.ts'):modules[n]??fallback,
     Date,Intl,console,Promise,window:{confirm:()=>true},
     URL:{createObjectURL:()=> 'blob:sintetico',revokeObjectURL:()=>{}},
     Image:class {naturalWidth=100;naturalHeight=100;set src(_){this.onload()}},
     document:{createElement:()=>({getContext:()=>({fillRect(){},drawImage(){}}),toDataURL:()=> 'data:image/jpeg;base64,AAAA'})},
     fetch:(_url,init)=>{requests.push(JSON.parse(init.body));return new Promise((r,j)=>{resolve=r;reject=j})}
   });return exports;
 }
 const {CalendarioAcademicoView}=compile('src/components/coordinacion/calendario-academico-view.tsx');
 let m;
 const mount=async()=>{await act(async()=>{m=create(React.createElement(CalendarioAcademicoView));await tick()});};
 const t=x=>typeof x==='string'?x:x?.children?.map(t).join('')??'';
 const button=txt=>m.root.findAllByType('button').find(b=>t(b).includes(txt));
 const click=async b=>{assert.ok(b);await act(async()=>{b.props.onClick();await tick()})};
 const fileInput=()=>m.root.findAllByType('input').find(i=>i.props.type==='file');
 const change=async (node,value)=>{await act(async()=>{node.props.onChange({target:{value,files:[{name:'ficticio.jpg'}]}});await tick()})};
 const start=async()=>{await change(fileInput(),'');assert.equal(requests.length,1)};
 const finish=async eventos=>{await act(async()=>{resolve({ok:true,json:async()=>({eventos,observaciones:[]})});await tick()})};
 const fail=async()=>{await act(async()=>{reject(new Error('Error simulado'));await tick()})};
 const names=()=>m.root.findAllByType('input').filter(i=>i.props['aria-label']==='Nombre del evento').map(i=>i.props.value);
 const completeSave=async result=>{await act(async()=>{resolveSave(result);await tick()})};
 const unmount=async()=>act(async()=>m.unmount());
 return {mount,button,click,fileInput,change,start,finish,fail,names,unmount,requests,writes,reads,rpcCalls,completeSave,root:()=>m.root,output:()=>JSON.stringify(m.toJSON())};
}
test('Bloquea cambiar/crear año, editar, descartar, eliminar, añadir y guardar durante importación y evita doble solicitud',async()=>{
 const f=fixture();await f.mount();await f.click(f.button('2027'));
 const original=f.names()[0];assert.equal(original,ev2027.nombre);
 await f.change(f.root().findByProps({'aria-label':'Nombre del evento'}),'Edición local');
 const staleSwitch=f.button('2028'), staleAdd=f.button('Agregar fecha'), staleSave=f.button('Guardar calendario'), staleDiscard=f.button('Descartar cambios');
 const staleNew=f.root().findByProps({'aria-label':'Año nuevo'}), staleFile=f.fileInput(), staleEdit=f.root().findByProps({'aria-label':'Nombre del evento'});
 await f.start();assert.equal(f.requests[0].anio,2027);
 for(const b of f.root().findAllByType('button'))assert.equal(b.props.disabled,true,'botón bloqueado');
 for(const i of [...f.root().findAllByType('input'),...f.root().findAllByType('select')])assert.equal(i.props.disabled,true,'campo bloqueado');
 // Incluso los manejadores invocados directamente durante la espera no cambian datos ni disparan otra solicitud.
 const currentSwitch=f.button('2028'),currentSave=f.button('Guardar calendario'),currentDiscard=f.button('Descartar cambios');
 await f.click(currentSwitch);await f.click(currentSave);await f.click(currentDiscard);
 await f.click(staleSwitch);await f.click(staleAdd);await f.change(staleEdit,'No aplicar');
 await f.change(staleFile,'');assert.equal(f.requests.length,1);assert.equal(f.reads.length,1);assert.deepEqual(f.writes,[]);
 assert.deepEqual(f.names(),['Edición local']);
 await f.finish([evento(2027,'Importada 2027','2028-01-02')]); // Fechas limítrofes válidas.
 assert.deepEqual(f.names(),['Importada 2027']);assert.match(f.output(),/Guardar calendario 2027/);
 await f.click(f.button('2028'));assert.deepEqual(f.names(),[ev2028.nombre]);await f.unmount();
});
test('Rechaza respuesta con otro año y conserva filas originales',async()=>{
 const f=fixture();await f.mount();await f.click(f.button('2027'));await f.start();await f.finish([evento(2028,'No pertenece')]);
 assert.deepEqual(f.names(),[ev2027.nombre]);assert.match(f.output(),/respuesta contiene eventos de otro calendario/);
 assert.equal(f.button('2028').props.disabled,false);assert.deepEqual(f.writes,[]);await f.unmount();
});
test('Fallo de extracción conserva edición previa y habilita acciones',async()=>{
 const f=fixture();await f.mount();await f.click(f.button('2027'));
 await f.change(f.root().findByProps({'aria-label':'Nombre del evento'}),'Sin guardar');
 await f.start();await f.fail();assert.deepEqual(f.names(),['Sin guardar']);assert.match(f.output(),/No se pudo leer la imagen.|Error simulado/);
 assert.equal(f.button('Guardar calendario').props.disabled,false);assert.deepEqual(f.writes,[]);await f.unmount();
});

test('Guardar invoca solo una RPC, compara original y mantiene borrador si falla; reintento exitoso',async()=>{
 const f=fixture();await f.mount();await f.click(f.button('2027'));
 await f.change(f.root().findByProps({'aria-label':'Nombre del evento'}),'Borrador');
 const save=f.button('Guardar calendario');await f.click(save);await f.click(save);
 assert.equal(f.rpcCalls.length,1);assert.equal(f.rpcCalls[0].name,'gestionesjj_guardar_calendario');
 assert.equal(f.rpcCalls[0].args.p_original[0].nombre,ev2027.nombre);
 assert.equal(f.rpcCalls[0].args.p_eventos[0].nombre,'Borrador');
 assert.equal(f.button('2028').props.disabled,true);
 await f.completeSave({data:null,error:{code:'PGRST202',message:'no existe'}});
 assert.deepEqual(f.names(),['Borrador']);assert.match(f.output(),/Falta instalar la actualización/);assert.deepEqual(f.writes,[]);
 await f.click(f.button('Guardar calendario'));await f.completeSave({data:1,error:null});
 assert.match(f.output(),/Calendario 2027 guardado/);assert.deepEqual(f.names(),['Borrador']);assert.equal(f.rpcCalls.length,2);
 assert.deepEqual(f.writes,[]);await f.unmount();
});
test('Lectura inicial parcial no permite modificar fechas',async()=>{
 const f=fixture({initialCount:3});await f.mount();assert.match(f.output(),/lectura del calendario fue incompleta/);
 assert.equal(f.button('Guardar calendario'),undefined);assert.equal(f.button('Agregar año'),undefined);assert.deepEqual(f.rpcCalls,[]);await f.unmount();
});
test('Respuesta de guardado confirmada con fallo de recarga conserva resultado y no afirma recarga exitosa',async()=>{
 const f=fixture({reloadError:true});await f.mount();await f.click(f.button('2027'));
 await f.change(f.root().findByProps({'aria-label':'Nombre del evento'}),'Guardado confirmado');
 await f.click(f.button('Guardar calendario'));await f.completeSave({data:1,error:null});
 assert.match(f.output(),/guardado, pero no se pudo volver a leer/);assert.deepEqual(f.names(),['Guardado confirmado']);assert.deepEqual(f.writes,[]);await f.unmount();
});
