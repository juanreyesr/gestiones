-- Migraciones pendientes (ver supabase/PENDIENTES.md). Pegar todo en Supabase → SQL Editor → Run.
-- Aplicar DESPUÉS de que el código esté publicado (la 077 cambia la firma de las RPC públicas).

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

-- ===== 077_gestionesjj_cas_turnos_formulario.sql =====
-- CAS (Centro de Atención en Salud): el formulario público y «Actualizar mis datos» piden los días y
-- jornadas disponibles con casillas (turnos de la migración 076) y la modalidad preferida, en lugar de
-- texto libre. El texto queda como «Comentarios» opcionales. Requiere la 076 (columnas
-- turnos_disponibles y modalidad). Mínimo: dos medias jornadas (8 horas semanales).
-- Seleccionar turnos NO asegura el horario: lo asigna la coordinación según disponibilidad y orden.

drop function if exists public.gestionesjj_public_cas_preinscripcion(text, text, text, text, text, text, text, boolean, text);

create or replace function public.gestionesjj_public_cas_preinscripcion(
  p_nombre text,
  p_carne text,
  p_practica text,
  p_telefono text,
  p_correo_institucional text,
  p_correo_personal text,
  p_disponibilidad text,
  p_consentimiento boolean,
  p_campus text,
  p_turnos text[],
  p_modalidad text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_nombre text := nullif(regexp_replace(btrim(coalesce(p_nombre, '')), '\s+', ' ', 'g'), '');
  v_carne text := upper(nullif(btrim(coalesce(p_carne, '')), ''));
  v_tel text := nullif(btrim(coalesce(p_telefono, '')), '');
  v_ci text := lower(nullif(btrim(coalesce(p_correo_institucional, '')), ''));
  v_cp text := lower(nullif(btrim(coalesce(p_correo_personal, '')), ''));
  v_disp text := nullif(btrim(coalesce(p_disponibilidad, '')), '');
  v_campus text := nullif(regexp_replace(btrim(coalesce(p_campus, '')), '\s+', ' ', 'g'), '');
  v_correo_re text := '^[^@\s]+@[^@\s]+\.[^@\s]+$';
  v_orden bigint;
  v_turnos text[] := (select array_agg(distinct t order by t) from unnest(coalesce(p_turnos, '{}'::text[])) t);
  v_modalidad text := coalesce(nullif(p_modalidad, ''), 'indistinto');
begin
  -- Formulario cerrado desde /admin: no se recibe nada (sin fila de configuración = abierto).
  if exists (select 1 from public.gestionesjj_cas_config where id and not formulario_abierto) then
    return 'cerrado';
  end if;

  if coalesce(p_consentimiento, false) is not true
     or v_nombre is null or char_length(v_nombre) not between 3 and 160
     or v_carne is null or char_length(v_carne) > 40
     or coalesce(p_practica, '') not in ('consejeria_cuarto', 'profesional_quinto')
     or v_tel is null or char_length(v_tel) > 40 or char_length(regexp_replace(v_tel, '\D', '', 'g')) < 8
     or v_ci is null or v_ci !~* v_correo_re or char_length(v_ci) > 200
     or (v_cp is not null and (v_cp !~* v_correo_re or char_length(v_cp) > 200))
     or (v_disp is not null and char_length(v_disp) > 1000)
     or v_campus is null or char_length(v_campus) > 80
     -- Al menos dos medias jornadas (8 horas) entre los turnos que existen.
     or v_turnos is null or cardinality(v_turnos) < 2
     or not (v_turnos <@ array['lun_m','lun_t','mar_m','mar_t','mie_m','mie_t','jue_m','jue_t','vie_m','vie_t','sab_m']::text[])
     or v_modalidad not in ('indistinto', 'dia_completo', 'dos_medios') then
    return 'invalido';
  end if;

  if exists (select 1 from public.gestionesjj_cas_aspirantes where lower(btrim(carne)) = lower(v_carne)) then
    return 'duplicado';
  end if;

  insert into public.gestionesjj_cas_aspirantes
    (nombre_completo, carne, practica, telefono, correo_institucional, correo_personal, disponibilidad, campus,
     turnos_disponibles, modalidad, estado, origen, consentimiento_at, created_by)
  values
    (v_nombre, v_carne, p_practica, v_tel, v_ci, v_cp, v_disp, v_campus,
     v_turnos, v_modalidad, 'aspirante', 'formulario', now(), null)
  returning orden_inscripcion into v_orden;
  -- «ok:17»: la API separa el número para mostrárselo al estudiante.
  return 'ok:' || v_orden;
exception
  when unique_violation then
    return 'duplicado';
  when check_violation or not_null_violation then
    return 'invalido';
end;
$$;

revoke execute on function public.gestionesjj_public_cas_preinscripcion(text, text, text, text, text, text, text, boolean, text, text[], text) from public;
grant execute on function public.gestionesjj_public_cas_preinscripcion(text, text, text, text, text, text, text, boolean, text, text[], text) to anon, authenticated;

create or replace function public.gestionesjj_public_cas_mis_datos(p_carne text, p_correo_institucional text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'nombre_completo', a.nombre_completo,
    'carne', a.carne,
    'practica', a.practica,
    'telefono', a.telefono,
    'correo_institucional', a.correo_institucional,
    'correo_personal', a.correo_personal,
    'campus', a.campus,
    'disponibilidad', a.disponibilidad,
    'orden_inscripcion', a.orden_inscripcion,
    'turnos_disponibles', a.turnos_disponibles,
    'modalidad', a.modalidad,
    'created_at', a.created_at
  )
  from public.gestionesjj_cas_aspirantes a
  where lower(btrim(a.carne)) = lower(btrim(coalesce(p_carne, '')))
    and a.correo_institucional = lower(btrim(coalesce(p_correo_institucional, '')))
    and btrim(coalesce(p_carne, '')) <> ''
    and btrim(coalesce(p_correo_institucional, '')) <> ''
  limit 1;
$$;

revoke execute on function public.gestionesjj_public_cas_mis_datos(text, text) from public;
grant execute on function public.gestionesjj_public_cas_mis_datos(text, text) to anon, authenticated;

drop function if exists public.gestionesjj_public_cas_actualizar_datos(text, text, text, text, text, text, text);

create or replace function public.gestionesjj_public_cas_actualizar_datos(
  p_carne text,
  p_correo_institucional text,
  p_nombre text,
  p_telefono text,
  p_correo_personal text,
  p_campus text,
  p_disponibilidad text,
  p_turnos text[],
  p_modalidad text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_nombre text := nullif(regexp_replace(btrim(coalesce(p_nombre, '')), '\s+', ' ', 'g'), '');
  v_tel text := nullif(btrim(coalesce(p_telefono, '')), '');
  v_cp text := lower(nullif(btrim(coalesce(p_correo_personal, '')), ''));
  v_campus text := nullif(regexp_replace(btrim(coalesce(p_campus, '')), '\s+', ' ', 'g'), '');
  v_disp text := nullif(btrim(coalesce(p_disponibilidad, '')), '');
  v_correo_re text := '^[^@\s]+@[^@\s]+\.[^@\s]+$';
  v_turnos text[] := (select array_agg(distinct t order by t) from unnest(coalesce(p_turnos, '{}'::text[])) t);
  v_modalidad text := coalesce(nullif(p_modalidad, ''), 'indistinto');
begin
  if btrim(coalesce(p_carne, '')) = '' or btrim(coalesce(p_correo_institucional, '')) = '' then
    return 'no_encontrado';
  end if;

  select a.id into v_id
  from public.gestionesjj_cas_aspirantes a
  where lower(btrim(a.carne)) = lower(btrim(p_carne))
    and a.correo_institucional = lower(btrim(p_correo_institucional))
  limit 1
  for update;

  if v_id is null then
    return 'no_encontrado';
  end if;

  if v_nombre is null or char_length(v_nombre) not between 3 and 160
     or v_tel is null or char_length(v_tel) > 40 or char_length(regexp_replace(v_tel, '\D', '', 'g')) < 8
     or (v_cp is not null and (v_cp !~* v_correo_re or char_length(v_cp) > 200))
     or v_campus is null or char_length(v_campus) > 80
     or (v_disp is not null and char_length(v_disp) > 1000)
     or v_turnos is null or cardinality(v_turnos) < 2
     or not (v_turnos <@ array['lun_m','lun_t','mar_m','mar_t','mie_m','mie_t','jue_m','jue_t','vie_m','vie_t','sab_m']::text[])
     or v_modalidad not in ('indistinto', 'dia_completo', 'dos_medios') then
    return 'invalido';
  end if;

  update public.gestionesjj_cas_aspirantes
  set nombre_completo = v_nombre,
      telefono = v_tel,
      correo_personal = v_cp,
      campus = v_campus,
      disponibilidad = v_disp,
      turnos_disponibles = v_turnos,
      modalidad = v_modalidad,
      actualizado_por_estudiante_at = now()
  where id = v_id;
  return 'ok';
exception
  when check_violation or not_null_violation then
    return 'invalido';
end;
$$;

revoke execute on function public.gestionesjj_public_cas_actualizar_datos(text, text, text, text, text, text, text, text[], text) from public;
grant execute on function public.gestionesjj_public_cas_actualizar_datos(text, text, text, text, text, text, text, text[], text) to anon, authenticated;

-- ===== 078_gestionesjj_cas_disponibilidad_inicial.sql =====
-- CAS (Centro de Atención en Salud): disponibilidad de los 19 primeros preinscritos, traducida del
-- texto libre que escribieron («Disponibilidad tentativa») a turnos y modalidad, para poder organizar
-- los horarios. Se identifica a cada uno por su número de orden de inscripción (no por datos personales)
-- y solo se llena si aún no tiene turnos (no pisa correcciones hechas por el estudiante o en /admin).
-- Requiere la 076.

with prefs(n, turnos, modalidad) as (values
  (1,  array['lun_m','lun_t','mie_m','mie_t','vie_m','vie_t'], 'indistinto'),   -- «Lunes, miércoles y viernes»
  (2,  array['lun_m','lun_t'], 'dia_completo'),                                 -- «De preferencia día lunes todo el día»
  (3,  array['lun_m','lun_t'], 'dia_completo'),                                 -- «Lunes, todo el día»
  (4,  array['lun_m','lun_t'], 'dia_completo'),                                 -- «Lunes todo el día»
  (5,  array['lun_m','lun_t'], 'dia_completo'),                                 -- «Lunes en horario de práctica»
  (6,  array['lun_m','lun_t'], 'dia_completo'),                                 -- «Lunes en horario de práctica»
  (7,  array['mar_m','mar_t','mie_m','mie_t'], 'dia_completo'),                 -- «Martes o miércoles día completo»
  (8,  array['mar_m','mar_t','mie_m','mie_t'], 'dia_completo'),                 -- «Martes o miércoles día completo»
  (9,  array['mar_m','mar_t','mie_m','mie_t'], 'dia_completo'),                 -- «Martes o miércoles día completo»
  (10, array['mie_m','mie_t','jue_m','jue_t'], 'dia_completo'),                 -- «Miércoles día completo / Jueves día completo»
  (11, array['mie_m','mie_t','jue_m','jue_t'], 'dia_completo'),                 -- «Miércoles día completo / Jueves día completo»
  (12, array['mar_t','mie_t'], 'dos_medios'),                                   -- «Martes y miércoles por la tarde»
  (13, array['lun_m','lun_t'], 'dia_completo'),                                 -- «Lunes en horario de práctica»
  (14, array['mie_m','mie_t','jue_m','jue_t'], 'dia_completo'),                 -- «Miércoles día completo / Jueves día completo»
  (15, array['mie_t','vie_m'], 'dos_medios'),                                   -- «Miércoles por la tarde y viernes por la mañana»
  (16, array['mie_m','mie_t'], 'dia_completo'),                                 -- «Miércoles todo el día»
  (17, array['mie_m','mie_t'], 'dia_completo'),                                 -- «Miércoles todo el día»
  (18, array['mie_m','mie_t','jue_m','jue_t'], 'indistinto'),                   -- «Miércoles o jueves todo el día, o por la mañana»
  (19, array['mie_m','mie_t','jue_m','jue_t'], 'indistinto')                    -- «Jueves y miércoles todo el día»
)
update public.gestionesjj_cas_aspirantes a
set turnos_disponibles = prefs.turnos::text[],
    modalidad = prefs.modalidad
from prefs
where a.orden_inscripcion = prefs.n
  and a.turnos_disponibles is null;
