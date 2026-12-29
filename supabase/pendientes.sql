-- Migraciones pendientes (ver supabase/PENDIENTES.md). Pegar todo en Supabase → SQL Editor → Run.

-- «Mi espacio», etapa 2: registros que llena el paciente (ánimo, sueño, pensamientos).
--
-- - gestionesjj_paciente_espacios.registros: cuáles activó el terapeuta. Vacío
--   por defecto: ninguno aparece solo.
-- - gestionesjj_paciente_registros: lo que anotó. Ánimo y sueño, uno por día;
--   pensamientos, los que haga falta. «alertas» guarda los fragmentos con posible
--   señal de riesgo y «atendido_at», cuándo los atendió el terapeuta.
--
-- anon no tiene acceso: el paciente escribe a través del servidor.
-- Requiere la 086. Solo toca objetos del módulo Clínica. Se puede ejecutar más de una vez.

alter table public.gestionesjj_paciente_espacios
  add column if not exists registros text[] not null default '{}';
alter table public.gestionesjj_paciente_espacios
  drop constraint if exists gestionesjj_paciente_espacios_registros_check;
alter table public.gestionesjj_paciente_espacios
  add constraint gestionesjj_paciente_espacios_registros_check
  check (registros <@ array['animo', 'sueno', 'pensamiento']::text[]);

create table if not exists public.gestionesjj_paciente_registros (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null default auth.uid() references auth.users(id) on delete cascade,
  paciente_id uuid not null references public.gestionesjj_pacientes(id) on delete cascade,
  tipo text not null check (tipo in ('animo', 'sueno', 'pensamiento')),
  fecha date not null,
  datos jsonb not null check (jsonb_typeof(datos) = 'object' and length(datos::text) <= 20000),
  alertas text[] not null default '{}',
  atendido_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists gestionesjj_paciente_registros_diario_idx
  on public.gestionesjj_paciente_registros (paciente_id, tipo, fecha) where tipo in ('animo', 'sueno');
create index if not exists gestionesjj_paciente_registros_fecha_idx
  on public.gestionesjj_paciente_registros (paciente_id, fecha desc);
create index if not exists gestionesjj_paciente_registros_created_by_idx
  on public.gestionesjj_paciente_registros (created_by);

alter table public.gestionesjj_paciente_registros enable row level security;
revoke all on public.gestionesjj_paciente_registros from anon;
grant select, insert, update, delete on public.gestionesjj_paciente_registros to authenticated, service_role;

drop policy if exists gestionesjj_paciente_registros_select_owner on public.gestionesjj_paciente_registros;
create policy gestionesjj_paciente_registros_select_owner on public.gestionesjj_paciente_registros
  for select to authenticated using ((select public.gestionesjj_is_owner()));
drop policy if exists gestionesjj_paciente_registros_insert_owner on public.gestionesjj_paciente_registros;
create policy gestionesjj_paciente_registros_insert_owner on public.gestionesjj_paciente_registros
  for insert to authenticated with check ((select public.gestionesjj_is_owner()) and (select auth.uid()) = created_by);
drop policy if exists gestionesjj_paciente_registros_update_owner on public.gestionesjj_paciente_registros;
create policy gestionesjj_paciente_registros_update_owner on public.gestionesjj_paciente_registros
  for update to authenticated using ((select public.gestionesjj_is_owner())) with check ((select public.gestionesjj_is_owner()));
drop policy if exists gestionesjj_paciente_registros_delete_owner on public.gestionesjj_paciente_registros;
create policy gestionesjj_paciente_registros_delete_owner on public.gestionesjj_paciente_registros
  for delete to authenticated using ((select public.gestionesjj_is_owner()));

drop trigger if exists gestionesjj_paciente_registros_set_updated_at on public.gestionesjj_paciente_registros;
create trigger gestionesjj_paciente_registros_set_updated_at before update on public.gestionesjj_paciente_registros
  for each row execute function public.gestionesjj_set_updated_at();
