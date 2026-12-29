-- Migraciones pendientes (ver supabase/PENDIENTES.md). Pegar todo en Supabase → SQL Editor → Run.

-- «Mi espacio»: página personal del paciente (/mi-espacio/<token> + código).
--
-- - gestionesjj_paciente_espacios: un enlace y un código de 6 dígitos por
--   paciente. El código es un segundo candado: quien reciba el enlace reenviado
--   no entra. Tras 5 intentos fallidos se bloquea 15 minutos.
-- - gestionesjj_paciente_asignaciones: lecturas, enlaces y archivos que el
--   terapeuta asigna, con cuándo se abrieron y se completaron.
-- - gestionesjj_compromisos: compartido_at (el terapeuta decide cuáles ve el
--   paciente; ninguno se comparte solo) y paciente_hecho_at (lo marcó el
--   paciente; «cumplido» lo sigue decidiendo el terapeuta).
--
-- anon no tiene acceso a nada: la página pública pasa por el servidor.
-- Solo toca objetos del módulo Clínica. Se puede ejecutar más de una vez.

create table if not exists public.gestionesjj_paciente_espacios (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null default auth.uid() references auth.users(id) on delete cascade,
  paciente_id uuid not null unique references public.gestionesjj_pacientes(id) on delete cascade,
  token uuid not null unique default gen_random_uuid(),
  codigo text not null check (codigo ~ '^[0-9]{6}$'),
  activo boolean not null default true,
  intentos_fallidos integer not null default 0,
  bloqueado_hasta timestamptz,
  ultimo_acceso_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.gestionesjj_paciente_asignaciones (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null default auth.uid() references auth.users(id) on delete cascade,
  paciente_id uuid not null references public.gestionesjj_pacientes(id) on delete cascade,
  tipo text not null check (tipo in ('lectura', 'enlace', 'archivo')),
  titulo text not null check (length(btrim(titulo)) between 1 and 160),
  indicaciones text check (length(indicaciones) <= 2000),
  contenido text check (length(contenido) <= 30000),
  url text check (url ~* '^https?://' and length(url) <= 2000),
  documento_id uuid references public.gestionesjj_paciente_documentos(id) on delete set null,
  visto_at timestamptz,
  completado_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint gestionesjj_asignaciones_contenido_check check (
    (tipo <> 'lectura' or contenido is not null) and (tipo <> 'enlace' or url is not null)
  )
);

create index if not exists gestionesjj_paciente_asignaciones_paciente_idx
  on public.gestionesjj_paciente_asignaciones (paciente_id, created_at desc);
create index if not exists gestionesjj_paciente_asignaciones_documento_idx
  on public.gestionesjj_paciente_asignaciones (documento_id) where documento_id is not null;

alter table public.gestionesjj_compromisos
  add column if not exists compartido_at timestamptz,
  add column if not exists paciente_hecho_at timestamptz;

-- ============================================================
-- ACCESO: solo el propietario (panel) y el servidor (página del paciente)
-- ============================================================
do $$
declare
  t text;
begin
  foreach t in array array['gestionesjj_paciente_espacios', 'gestionesjj_paciente_asignaciones'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated, service_role', t);

    execute format('drop policy if exists %I on public.%I', t || '_select_owner', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.gestionesjj_is_owner())', t || '_select_owner', t);
    execute format('drop policy if exists %I on public.%I', t || '_insert_owner', t);
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (public.gestionesjj_is_owner() and (select auth.uid()) = created_by)',
      t || '_insert_owner', t);
    execute format('drop policy if exists %I on public.%I', t || '_update_owner', t);
    execute format(
      'create policy %I on public.%I for update to authenticated using (public.gestionesjj_is_owner()) with check (public.gestionesjj_is_owner())',
      t || '_update_owner', t);
    execute format('drop policy if exists %I on public.%I', t || '_delete_owner', t);
    execute format('create policy %I on public.%I for delete to authenticated using (public.gestionesjj_is_owner())', t || '_delete_owner', t);

    execute format('drop trigger if exists %I on public.%I', t || '_set_updated_at', t);
    execute format(
      'create trigger %I before update on public.%I for each row execute function public.gestionesjj_set_updated_at()',
      t || '_set_updated_at', t);
  end loop;
end;
$$;

-- ============================================================
-- ENTRAR CON EL CÓDIGO
-- ============================================================
-- Bloquea la fila mientras compara: varios intentos a la vez no se saltan el límite.
-- Responde: ok | codigo | bloqueado | cerrado | invalido.
create or replace function public.gestionesjj_espacio_entrar(p_token uuid, p_codigo text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  e record;
  v_intentos integer;
begin
  select id, codigo, activo, intentos_fallidos, bloqueado_hasta into e
  from public.gestionesjj_paciente_espacios where token = p_token for update;
  if not found then return 'invalido'; end if;
  if not e.activo then return 'cerrado'; end if;
  if e.bloqueado_hasta > now() then return 'bloqueado'; end if;

  if e.codigo = p_codigo then
    update public.gestionesjj_paciente_espacios
    set intentos_fallidos = 0, bloqueado_hasta = null, ultimo_acceso_at = now() where id = e.id;
    return 'ok';
  end if;

  v_intentos := e.intentos_fallidos + 1;
  update public.gestionesjj_paciente_espacios
  set intentos_fallidos = case when v_intentos >= 5 then 0 else v_intentos end,
      bloqueado_hasta = case when v_intentos >= 5 then now() + interval '15 minutes' end
  where id = e.id;
  return case when v_intentos >= 5 then 'bloqueado' else 'codigo' end;
end;
$$;

revoke execute on function public.gestionesjj_espacio_entrar(uuid, text) from public, anon, authenticated;
grant execute on function public.gestionesjj_espacio_entrar(uuid, text) to service_role;
