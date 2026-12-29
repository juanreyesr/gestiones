-- Migraciones pendientes (ver supabase/PENDIENTES.md). Pegar todo en Supabase → SQL Editor → Run.

-- «Mi espacio», etapa 3: metas compartidas, recordatorios para anotar y biblioteca de materiales.
--
-- - gestionesjj_metas.compartida_at: el terapeuta decide cuáles ve el paciente;
--   ninguna se comparte sola.
-- - gestionesjj_meta_autoevaluaciones: qué tan cerca se siente el paciente de su
--   meta (0 a 10, una por día). Aparte de gestionesjj_meta_avances, que es la
--   puntuación del terapeuta y nunca sale hacia el paciente.
-- - gestionesjj_paciente_espacios: recordar_dias (cada cuántos días sin anotar
--   avisarle al terapeuta; null = no avisar) y recordado_at (último aviso).
-- - gestionesjj_materiales: biblioteca del terapeuta. Al asignar se copia al
--   paciente: editar o borrar aquí no cambia lo ya asignado. Los archivos van en
--   el bucket privado que ya existe, en «biblioteca/».
--
-- anon no tiene acceso a nada: la página pública pasa por el servidor.
-- Requiere la 071, la 086 y la 087. Se puede ejecutar más de una vez.

alter table public.gestionesjj_metas
  add column if not exists compartida_at timestamptz;

alter table public.gestionesjj_paciente_espacios
  add column if not exists recordar_dias smallint check (recordar_dias between 1 and 14),
  add column if not exists recordado_at timestamptz;

create table if not exists public.gestionesjj_meta_autoevaluaciones (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null default auth.uid() references auth.users(id) on delete cascade,
  paciente_id uuid not null references public.gestionesjj_pacientes(id) on delete cascade,
  meta_id uuid not null references public.gestionesjj_metas(id) on delete cascade,
  fecha date not null,
  puntuacion smallint not null check (puntuacion between 0 and 10),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint gestionesjj_meta_autoevaluaciones_dia_uq unique (meta_id, fecha)
);

create table if not exists public.gestionesjj_materiales (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null default auth.uid() references auth.users(id) on delete cascade,
  tipo text not null check (tipo in ('lectura', 'enlace', 'archivo')),
  titulo text not null check (length(btrim(titulo)) between 1 and 160),
  tema text check (length(tema) <= 60),
  indicaciones text check (length(indicaciones) <= 2000),
  contenido text check (length(contenido) <= 30000),
  url text check (url ~* '^https?://' and length(url) <= 2000),
  archivo_path text unique check (archivo_path like 'biblioteca/%'),
  archivo_nombre text check (length(archivo_nombre) between 1 and 255),
  mime text,
  tamano integer check (tamano between 0 and 20971520),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint gestionesjj_materiales_segun_tipo_check check (
    (tipo <> 'lectura' or contenido is not null)
    and (tipo <> 'enlace' or url is not null)
    and (tipo <> 'archivo' or (archivo_path is not null and archivo_nombre is not null))
  )
);

create index if not exists gestionesjj_meta_autoevaluaciones_paciente_idx
  on public.gestionesjj_meta_autoevaluaciones (paciente_id, fecha desc);
create index if not exists gestionesjj_meta_autoevaluaciones_created_by_idx
  on public.gestionesjj_meta_autoevaluaciones (created_by);
create index if not exists gestionesjj_materiales_created_by_idx
  on public.gestionesjj_materiales (created_by);

-- ============================================================
-- ACCESO: solo el propietario (panel) y el servidor (página del paciente)
-- ============================================================
do $$
declare
  t text;
begin
  foreach t in array array['gestionesjj_meta_autoevaluaciones', 'gestionesjj_materiales'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated, service_role', t);

    execute format('drop policy if exists %I on public.%I', t || '_select_owner', t);
    execute format('create policy %I on public.%I for select to authenticated using ((select public.gestionesjj_is_owner()))', t || '_select_owner', t);
    execute format('drop policy if exists %I on public.%I', t || '_insert_owner', t);
    execute format(
      'create policy %I on public.%I for insert to authenticated with check ((select public.gestionesjj_is_owner()) and (select auth.uid()) = created_by)',
      t || '_insert_owner', t);
    execute format('drop policy if exists %I on public.%I', t || '_update_owner', t);
    execute format(
      'create policy %I on public.%I for update to authenticated using ((select public.gestionesjj_is_owner())) with check ((select public.gestionesjj_is_owner()))',
      t || '_update_owner', t);
    execute format('drop policy if exists %I on public.%I', t || '_delete_owner', t);
    execute format('create policy %I on public.%I for delete to authenticated using ((select public.gestionesjj_is_owner()))', t || '_delete_owner', t);

    execute format('drop trigger if exists %I on public.%I', t || '_set_updated_at', t);
    execute format(
      'create trigger %I before update on public.%I for each row execute function public.gestionesjj_set_updated_at()',
      t || '_set_updated_at', t);
  end loop;
end;
$$;
