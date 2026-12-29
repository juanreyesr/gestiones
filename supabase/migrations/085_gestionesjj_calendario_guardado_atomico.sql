-- Reemplazar el calendario de un año en una sola transacción. No altera fechas al instalarse.
-- Mantener RLS y autorización del propietario; nunca usar SECURITY DEFINER.
create or replace function public.gestionesjj_guardar_calendario(
  p_anio integer,
  p_original jsonb,
  p_eventos jsonb
)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_actual jsonb;
  v_original jsonb;
  v_insertadas integer;
begin
  if not coalesce(public.gestionesjj_is_owner(), false) then
    raise exception 'No autorizado para guardar el calendario.' using errcode = '42501';
  end if;
  if p_anio is null or p_anio not between 2020 and 2100
    or jsonb_typeof(p_original) is distinct from 'array'
    or jsonb_typeof(p_eventos) is distinct from 'array' then
    raise exception 'Calendario inválido.' using errcode = '22023';
  end if;
  -- Serializa las escrituras también cuando todavía no hay filas para un año.
  lock table public.gestionesjj_calendario_academico in share row exclusive mode;
  select coalesce(jsonb_agg(to_jsonb(e) order by to_jsonb(e)), '[]'::jsonb)
  into v_actual
  from (
    select anio, trimestre, tipo, modalidad, desde, hasta, nombre
    from public.gestionesjj_calendario_academico where anio = p_anio
  ) e;
  select coalesce(jsonb_agg(e order by e), '[]'::jsonb)
  into v_original from jsonb_array_elements(p_original) e;
  -- Evita sustituir información que no se cargó o cambió en otra sesión.
  if v_actual is distinct from v_original then
    raise exception 'El calendario cambió o la lectura fue incompleta. Conserva tus cambios y vuelve a cargar antes de guardar.' using errcode = '40001';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_eventos) e
    where jsonb_typeof(e) is distinct from 'object'
      or e->'anio' is distinct from to_jsonb(p_anio)
  ) then
    raise exception 'Hay fechas que pertenecen a otro calendario.' using errcode = '22023';
  end if;
  delete from public.gestionesjj_calendario_academico where anio = p_anio;
  insert into public.gestionesjj_calendario_academico (anio, trimestre, tipo, modalidad, desde, hasta, nombre)
  select p_anio, e.trimestre, e.tipo, e.modalidad, e.desde, e.hasta, e.nombre
  from jsonb_to_recordset(p_eventos)
    as e(trimestre smallint, tipo text, modalidad text, desde date, hasta date, nombre text);
  get diagnostics v_insertadas = row_count;
  if v_insertadas <> jsonb_array_length(p_eventos) then
    raise exception 'No se guardaron todas las fechas.';
  end if;
  return v_insertadas;
end;
$$;

revoke execute on function public.gestionesjj_guardar_calendario(integer, jsonb, jsonb) from public, anon;
grant execute on function public.gestionesjj_guardar_calendario(integer, jsonb, jsonb) to authenticated;
