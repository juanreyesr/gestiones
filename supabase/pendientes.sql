-- Migraciones pendientes (ver supabase/PENDIENTES.md). Pegar todo en Supabase → SQL Editor → Run.

-- ===== 076_gestionesjj_cas_horarios.sql =====
-- CAS UPANA: horarios de práctica (módulo INTERNO: solo el propietario lo ve en /admin).
-- Turnos (medias jornadas): lunes a viernes, mañana 8:00–12:00 y tarde 13:00–17:00; sábado, mañana
-- 8:00–12:00. Cada turno tiene 4 sesiones de 50 minutos. Cada estudiante cumple 8 horas semanales:
-- un día completo (mañana y tarde del mismo día) o dos medias jornadas en días distintos.
-- Hay 6 clínicas: en cada turno, cada clínica la ocupa un solo practicante.
-- Los turnos y las clínicas viven en el código (src/lib/cas/horarios.ts); aquí, las asignaciones.

-- Turnos en los que el aspirante puede asistir (null = sin especificar: se le considera disponible
-- en todos) y modalidad preferida.
alter table public.gestionesjj_cas_aspirantes
  add column if not exists turnos_disponibles text[]
    check (turnos_disponibles is null or turnos_disponibles <@ array[
      'lun_m','lun_t','mar_m','mar_t','mie_m','mie_t','jue_m','jue_t','vie_m','vie_t','sab_m'
    ]::text[]),
  add column if not exists modalidad text not null default 'indistinto'
    check (modalidad in ('indistinto', 'dia_completo', 'dos_medios'));

create table if not exists public.gestionesjj_cas_asignaciones (
  id uuid primary key default gen_random_uuid(),
  aspirante_id uuid not null references public.gestionesjj_cas_aspirantes(id) on delete cascade,
  turno text not null check (turno in ('lun_m','lun_t','mar_m','mar_t','mie_m','mie_t','jue_m','jue_t','vie_m','vie_t','sab_m')),
  clinica smallint not null check (clinica between 1 and 6),
  -- Fija: la organización automática no la mueve (la coordinación la puso a mano).
  fijo boolean not null default false,
  created_at timestamptz not null default now(),
  -- Una clínica, un practicante por turno; un practicante no repite turno.
  unique (turno, clinica),
  unique (aspirante_id, turno)
);

create index if not exists gestionesjj_cas_asignaciones_aspirante_idx
  on public.gestionesjj_cas_asignaciones (aspirante_id);

alter table public.gestionesjj_cas_asignaciones enable row level security;

drop policy if exists "cas_asignaciones_select_owner" on public.gestionesjj_cas_asignaciones;
drop policy if exists "cas_asignaciones_insert_owner" on public.gestionesjj_cas_asignaciones;
drop policy if exists "cas_asignaciones_update_owner" on public.gestionesjj_cas_asignaciones;
drop policy if exists "cas_asignaciones_delete_owner" on public.gestionesjj_cas_asignaciones;
create policy "cas_asignaciones_select_owner" on public.gestionesjj_cas_asignaciones for select to authenticated using (public.gestionesjj_is_owner());
create policy "cas_asignaciones_insert_owner" on public.gestionesjj_cas_asignaciones for insert to authenticated with check (public.gestionesjj_is_owner());
create policy "cas_asignaciones_update_owner" on public.gestionesjj_cas_asignaciones for update to authenticated using (public.gestionesjj_is_owner()) with check (public.gestionesjj_is_owner());
create policy "cas_asignaciones_delete_owner" on public.gestionesjj_cas_asignaciones for delete to authenticated using (public.gestionesjj_is_owner());

revoke all on public.gestionesjj_cas_asignaciones from anon;
