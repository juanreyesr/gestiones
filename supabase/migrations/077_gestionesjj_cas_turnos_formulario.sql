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
