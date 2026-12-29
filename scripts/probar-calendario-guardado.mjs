// Pruebas locales con PostgreSQL WASM, sin conexión a Supabase.
// Instalar @electric-sql/pglite en una carpeta temporal y pasar PGLITE_MODULE (ruta absoluta).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
const { PGlite } = await import(process.env.PGLITE_MODULE ? pathToFileURL(process.env.PGLITE_MODULE).href : "@electric-sql/pglite");
const db = new PGlite();
const raiz = new URL("../", import.meta.url);
const leer = (p) => readFileSync(new URL(p, raiz), "utf8");
await db.exec(`
  create role anon; create role authenticated;
  create schema auth;
  create function auth.jwt() returns jsonb language sql stable as
    $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
  grant usage on schema auth to authenticated;
`);
await db.exec(leer("supabase/migrations/002_gestionesjj_owner_lock.sql").split("drop policy")[0]);
await db.exec(leer("supabase/migrations/079_gestionesjj_calendario_academico.sql").split("-- Calendario 2027")[0]);
await db.exec("grant select, insert, update, delete on public.gestionesjj_calendario_academico to authenticated");
const evento = (anio, nombre, desde = `${anio}-01-10`) => ({
  anio, trimestre:1, tipo:"otro", modalidad:"general", desde, hasta:desde, nombre,
});
const tabla = "public.gestionesjj_calendario_academico";
const inicial = [evento(2091,"A"), evento(2091,"B"), evento(2092,"Otro año")];
for (const e of inicial) await db.query(`insert into ${tabla} (anio,trimestre,tipo,modalidad,desde,hasta,nombre) values ($1,$2,$3,$4,$5,$6,$7)`, Object.values(e));
const read = async (anio) => (await db.query(`select anio,trimestre,tipo,modalidad,desde::text,hasta::text,nombre from ${tabla} where anio=$1 order by nombre`, [anio])).rows;
const before = await read(2091);
await db.exec(leer("supabase/migrations/085_gestionesjj_calendario_guardado_atomico.sql"));
assert.deepEqual(await read(2091), before);
let total = 1;
console.log("✓ Instalar migración no cambia fechas");
const role = async (rol, email) => {
  await db.exec("reset role");
  await db.query("select set_config('request.jwt.claims',$1,false)", [JSON.stringify({email})]);
  await db.exec(`set role ${rol}`);
};
const owner = "lic.juanreyesr@gmail.com";
const rpc = async (original, eventos, anio=2091) => (await db.query("select public.gestionesjj_guardar_calendario($1,$2::jsonb,$3::jsonb) as n",
  [anio, JSON.stringify(original), JSON.stringify(eventos)])).rows[0].n;
const ok = (name) => { total++; console.log("✓ "+name); };
await role("anon", owner);
await assert.rejects(rpc(before, []), /permission denied/i); ok("Anónimo no puede ejecutar");
await role("authenticated", "no-propietario@example.invalid");
await assert.rejects(rpc(before, []), /No autorizado/i); ok("Autenticado no propietario no puede ejecutar");
await role("authenticated", owner);
assert.deepEqual(await read(2091), before);
const other = await read(2092);
const nuevo = [evento(2091,"C"),evento(2091,"D","2092-01-01")];
await assert.rejects(rpc(before,[nuevo[0], {...nuevo[1],tipo:"invalido"}]), /check constraint/i);
assert.deepEqual(await read(2091), before); ok("Fallo real de inserción revierte borrado y conserva fechas");
await assert.rejects(rpc(before,[{...nuevo[0], anio:2092}]), /otro calendario/);
assert.deepEqual(await read(2091), before); ok("Rechaza año cruzado antes de borrar");
await assert.rejects(rpc(before.slice(0,1), nuevo), /lectura fue incompleta/);
assert.deepEqual(await read(2091), before); ok("Rechaza lectura parcial");
assert.equal(await rpc([...before].reverse(),nuevo),2); assert.deepEqual(await read(2091),nuevo);
assert.deepEqual(await read(2092),other); ok("Reemplazo válido orden independiente; otro año intacto y fecha limítrofe válida");
await assert.rejects(rpc(before, []), /calendario cambió/); assert.deepEqual(await read(2091),nuevo); ok("Rechaza borrador desactualizado de otra sesión");
await assert.rejects(rpc(nuevo,null), /Calendario inválido/); assert.deepEqual(await read(2091),nuevo); ok("Rechaza payload null");
assert.equal(await rpc([], [evento(2093,"Nuevo")], 2093),1); ok("Crear año nuevo");
assert.equal(await rpc(nuevo, []),0); assert.deepEqual(await read(2091),[]); assert.deepEqual(await read(2092),other); ok("Vaciado explícito aislado al año seleccionado");
await db.close();
console.log(`${total} pruebas de PostgreSQL local superadas`);
