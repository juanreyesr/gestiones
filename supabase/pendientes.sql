-- Migraciones pendientes (ver supabase/PENDIENTES.md). Pegar todo en Supabase → SQL Editor → Run.

-- ===== 083_gestionesjj_compromisos_no_aplica.sql =====
-- Compromisos y tareas que «ya no aplican».
--
-- Un pendiente solo podia marcarse como cumplido, asi que los que dejaban de
-- tener sentido se arrastraban de sesion en sesion. Ahora se pueden retirar de
-- pendientes sin contarlos como cumplidos: no se borran y se pueden reactivar.
--
-- - gestionesjj_compromisos.no_aplica_at: cuando se marco (null = vigente).
-- - gestionesjj_autoinactivar_pacientes: misma funcion de la 010; solo cambia
--   que ya no lista esos compromisos como pendientes. De paso se retira a anon
--   el permiso de ejecutarla (Supabase lo concede por defecto y la 010 solo lo
--   quito a public); la tarea diaria la ejecuta postgres y no se ve afectada.
-- Solo toca objetos del modulo Clinica. Se puede ejecutar mas de una vez.

alter table public.gestionesjj_compromisos
  add column if not exists no_aplica_at timestamptz;

create or replace function public.gestionesjj_autoinactivar_pacientes()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  ult record;
  v_count int := 0;
  v_pendientes text;
  v_fecha text;
  v_resumen text;
begin
  for r in
    select p.id, p.created_by
    from public.gestionesjj_pacientes p
    where p.estado = 'activo'
      and exists (
        select 1 from public.gestionesjj_sesiones s
        where s.paciente_id = p.id and s.estado = 'finalizada'
      )
      and (
        select max(coalesce(s.finalizada_at, s.iniciada_at))
        from public.gestionesjj_sesiones s
        where s.paciente_id = p.id and s.estado = 'finalizada'
      ) < now() - interval '3 months'
      and not exists (
        select 1 from public.gestionesjj_sesiones s
        where s.paciente_id = p.id and s.estado = 'en_curso'
      )
      and not exists (
        select 1 from public.gestionesjj_citas c
        where c.paciente_id = p.id and c.inicio > now()
          and c.estado in ('pendiente', 'confirmada')
      )
  loop
    -- última sesión real (no autogenerada) para el resumen
    select * into ult
    from public.gestionesjj_sesiones s
    where s.paciente_id = r.id and s.estado = 'finalizada' and s.auto_generada = false
    order by coalesce(s.finalizada_at, s.iniciada_at) desc
    limit 1;

    if ult.id is null then
      select * into ult
      from public.gestionesjj_sesiones s
      where s.paciente_id = r.id and s.estado = 'finalizada'
      order by coalesce(s.finalizada_at, s.iniciada_at) desc
      limit 1;
    end if;

    select string_agg(
             '• ' || (case when c.tipo = 'compromiso' then 'Compromiso: ' else 'Tarea: ' end) || c.descripcion,
             E'\n' order by c.orden)
      into v_pendientes
    from public.gestionesjj_compromisos c
    where c.sesion_id = ult.id and c.cumplido = false
      and c.no_aplica_at is null;

    v_fecha := to_char(coalesce(ult.finalizada_at, ult.iniciada_at) at time zone 'America/Guatemala', 'DD/MM/YYYY');

    v_resumen :=
      'El estado del paciente cambió automáticamente a INACTIVO por inactividad: ' ||
      'han pasado más de 3 meses desde su última sesión (' || v_fecha || ').' ||
      E'\n\nResumen de la última sesión:\n' ||
      coalesce(nullif(btrim(ult.resumen), ''), 'No se registró un resumen en la última sesión.') ||
      coalesce(E'\n\nAspectos de seguimiento de la última sesión:\n' || nullif(btrim(ult.seguimiento), ''), '') ||
      coalesce(
        E'\n\nCompromisos y tareas pendientes de la última sesión:\n' || v_pendientes,
        E'\n\nLa última sesión no dejó compromisos ni tareas pendientes.'
      );

    insert into public.gestionesjj_sesiones
      (paciente_id, estado, modalidad, tema, notas, resumen, seguimiento, resumen_origen,
       iniciada_at, finalizada_at, auto_generada, created_by)
    values
      (r.id, 'finalizada', null, null, null, v_resumen, null, 'manual',
       now(), now(), true, r.created_by);

    update public.gestionesjj_pacientes set estado = 'inactivo' where id = r.id;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

revoke execute on function public.gestionesjj_autoinactivar_pacientes() from public, anon;
grant execute on function public.gestionesjj_autoinactivar_pacientes() to authenticated;

notify pgrst, 'reload schema';
