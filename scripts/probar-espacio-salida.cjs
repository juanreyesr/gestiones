// Instalar en directorio temporal: npm install --save-exact react@19.2.4 react-test-renderer@19.2.4 typescript@5.9.3
// UI_DEPS=/ruta/node_modules node --test scripts/probar-espacio-salida.cjs
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const deps = process.env.UI_DEPS || path.resolve(__dirname, '..', 'node_modules');
const React = require(path.join(deps, 'react'));
const { act, create } = require(path.join(deps, 'react-test-renderer'));
const ts = require(path.join(deps, 'typescript'));
global.IS_REACT_ACT_ENVIRONMENT = true;
const tick = () => new Promise(r => setImmediate(r));
const respuesta = (estado, espacio) => ({ ok: true, json: async () => ({ estado, espacio }) });
const espacio = (nombre) => ({ nombre, cita: null, tareas: [{ id: '1', texto: 'TAREA PRIVADA ' + nombre, hecha: false }], metas: [], evaluaciones: [], asignaciones: [], registros: { activos: [], recientes: [] } });
function fixture() {
  const listeners = new Map(), requests = [];
  const events = { addEventListener: (k, v) => listeners.set(k, v), removeEventListener: (k, v) => { if (listeners.get(k) === v) listeners.delete(k); } };
  // Ignorar intencionalmente AbortSignal: una respuesta en tránsito puede llegar aun después de abortar.
  const mockFetch = (url, options = {}) => new Promise(resolve => requests.push({ url, options, resolve }));
  const source = readFileSync(path.resolve(__dirname, '../src/components/espacio/mi-espacio.tsx'), 'utf8');
  const js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const exported = {};
  const icons = new Proxy({}, { get: () => () => null });
  vm.runInNewContext(js, { exports: exported, require: n => n === 'react' ? React : n === 'react/jsx-runtime' ? require(path.join(deps, n)) : n === 'lucide-react' ? icons : { MetasEspacio: () => null, RegistrosEspacio: () => null }, document: { ...events, visibilityState: 'visible' }, window: events, fetch: mockFetch, AbortController, console, Promise });
  let root;
  const content = () => JSON.stringify(root.toJSON());
  const button = label => root.root.findAllByType('button').find(b => b.children.includes(label));
  const respond = (i, payload) => act(async () => { requests[i].resolve(payload); await tick(); });
  const event = name => act(async () => { listeners.get(name)?.({ persisted: true }); await tick(); });
  const click = label => act(async () => { assert.ok(button(label), label); button(label).props.onClick(); await tick(); });
  const mount = async (token = 'uno') => { await act(async () => { root = create(React.createElement(exported.MiEspacio,{token,crisis:[]})); await tick(); }); };
  const switchToken = token => act(async () => { root.update(React.createElement(exported.MiEspacio,{token,crisis:[]})); await tick(); });
  const login = () => act(async () => { const input=root.root.findAllByType('input').find(i=>i.props.inputMode==='numeric');input.props.onChange({target:{value:'123456'}}); await tick(); });
  const submit = () => act(async () => { root.root.findByType('form').props.onSubmit({preventDefault(){}}); await tick(); });
  const toggleTarea = () => act(async () => { const input=root.root.findAllByType("input").find(i=>i.props.type==="checkbox");input.props.onChange();await tick(); });
  const unmount = () => act(async () => root.unmount());
  return { content, mount, switchToken, requests, respond, event, click, login, submit, toggleTarea, unmount };
}
const ok = n => respuesta('ok', espacio(n));
test('Salir oculta los datos inmediatamente; GET tardío no los repone ni se recarga tras salir; PIN permite entrar nuevamente', async () => {
  const f=fixture(); await f.mount(); await f.respond(0,ok('UNO')); assert.match(f.content(),/TAREA PRIVADA UNO/);
  await f.event('visibilitychange'); await f.click('Salir'); assert.doesNotMatch(f.content(),/TAREA PRIVADA UNO/);
  assert.equal(f.requests[1].options.signal.aborted,true);
  await f.event('visibilitychange'); assert.equal(f.requests.length,3);
  await f.respond(2,respuesta('codigo')); assert.match(f.content(),/Entra a tu espacio/);
  await f.respond(1,ok('UNO')); assert.match(f.content(),/Entra a tu espacio/); assert.doesNotMatch(f.content(),/TAREA PRIVADA UNO/);
  await f.event('pageshow'); assert.equal(f.requests.length,3);
  await f.login(); await f.submit(); await f.respond(3,respuesta('ok')); await f.respond(4,ok('DOS')); assert.match(f.content(),/TAREA PRIVADA DOS/); await f.unmount();
});
test('Fallo de cierre no repone datos; exige reintentar el cierre',async()=>{
  const f=fixture(); await f.mount(); await f.respond(0,ok('UNO'));
  await f.event('visibilitychange'); await f.click('Salir'); await f.respond(2,{ok:false,json:async()=>({})});
  assert.match(f.content(),/No se confirmó el cierre/); await f.respond(1,ok('UNO')); await f.event('pageshow');
  assert.doesNotMatch(f.content(),/TAREA PRIVADA UNO/);assert.equal(f.requests.length,3);
  await f.click('Reintentar cierre');await f.respond(3,respuesta('codigo'));assert.match(f.content(),/Entra a tu espacio/);await f.unmount();
});
test('Lectura más reciente prevalece frente a respuestas anteriores',async()=>{
  const f=fixture(); await f.mount(); await f.event('pageshow'); await f.respond(1,respuesta('codigo')); await f.respond(0,ok('UNO'));
  assert.match(f.content(),/Entra a tu espacio/); assert.doesNotMatch(f.content(),/TAREA PRIVADA UNO/);await f.unmount();
});
test('Cambiar token desmonta estado anterior; respuestas de anterior no reaparecen',async()=>{
  const f=fixture();await f.mount();await f.respond(0,ok('UNO'));await f.event('visibilitychange');await f.switchToken('dos');
  assert.doesNotMatch(f.content(),/TAREA PRIVADA UNO/);assert.match(f.requests[2].url,/dos$/);await f.respond(2,ok('DOS'));await f.respond(1,ok('UNO'));assert.match(f.content(),/TAREA PRIVADA DOS/);assert.doesNotMatch(f.content(),/TAREA PRIVADA UNO/);await f.unmount();
});
test('Un GET no autorizado de la sesión anterior no borra la sesión nueva',async()=>{
  const f=fixture(); await f.mount(); await f.respond(0,ok('UNO'));
  // Un GET disparado antes de salir puede devolver un 401 después de iniciar de nuevo.
  await f.event('visibilitychange'); await f.click('Salir'); await f.respond(2,respuesta('codigo'));
  await f.login(); await f.submit(); await f.respond(3,respuesta('ok')); await f.respond(4,ok('DOS'));
  await f.respond(1,respuesta('codigo')); assert.match(f.content(),/TAREA PRIVADA DOS/); assert.doesNotMatch(f.content(),/TAREA PRIVADA UNO/); await f.unmount();
});

test('Una mutación pendiente de la sesión anterior no provoca recarga ni afecta a la nueva',async()=>{
  const f=fixture(); await f.mount(); await f.respond(0,ok('UNO'));
  await f.toggleTarea(); await f.click('Salir'); await f.respond(2,respuesta('codigo'));
  await f.login(); await f.submit(); await f.respond(3,respuesta('ok')); await f.respond(4,ok('DOS'));
  await f.respond(1,{ok:false,status:401}); assert.equal(f.requests.length,5);
  assert.match(f.content(),/TAREA PRIVADA DOS/); assert.doesNotMatch(f.content(),/No se guardó el cambio/);await f.unmount();
});

test('Agenda no disponible: no invita a duplicar cita, conserva tareas y permite reintentar', async()=>{
  const f=fixture();await f.mount();await f.respond(0,respuesta('ok',{...espacio('UNO'),citaNoDisponible:true}));
  assert.match(f.content(),/No se pudo verificar tu próxima cita/);
  assert.doesNotMatch(f.content(),/No tienes una cita agendada|Agendar una cita/);
  assert.match(f.content(),/TAREA PRIVADA UNO/);await f.click('Consultar de nuevo');
  await f.respond(1,ok('UNO'));assert.match(f.content(),/No tienes una cita agendada/);await f.unmount();
});

test('Una respuesta 200 inesperada no confirma el cierre; los datos siguen ocultos',async()=>{
  const f=fixture();await f.mount();await f.respond(0,ok('UNO'));await f.click('Salir');
  await f.respond(1,respuesta('ok'));assert.match(f.content(),/No se confirmó el cierre/);
  assert.doesNotMatch(f.content(),/TAREA PRIVADA UNO/);await f.event('pageshow');assert.equal(f.requests.length,2);await f.unmount();
});
