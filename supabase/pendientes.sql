-- Migraciones pendientes (ver supabase/PENDIENTES.md). Pegar todo en Supabase → SQL Editor → Run.

-- ===== 084_gestionesjj_terapia_pareja.sql =====
-- Terapia de pareja en /agendar.
--
-- La persona marca «Terapia de pareja» y elige:
-- - juntos: una sola solicitud y una sola cita (se cobra a quien la pidio);
--   al aprobar, el propietario decide si tambien queda en el expediente de
--   la pareja (existente o nuevo) o solo con su nombre.
-- - independiente: dos solicitudes enlazadas, cada una con su horario. Se
--   guardan las dos o ninguna, y cada quien paga su sesion.
--
-- IMPORTANTE: citas y solicitudes guardan pareja_paciente_id SIN llave
-- foranea. Con una segunda llave hacia pacientes, PostgREST respondería
-- «relacion ambigua» (PGRST201) en todas las consultas que ya traen
-- gestionesjj_pacientes(nombre). Un disparador la limpia si se borra el
-- paciente.
-- Solo toca objetos del modulo Clinica. Se puede ejecutar mas de una vez.

-- ============================================================
-- COLUMNAS
-- ============================================================
alter table public.gestionesjj_solicitudes_cita
  add column if not exists pareja_modo text,
  add column if not exists pareja_nombre text,
  add column if not exists pareja_telefono text,
  add column if not exists pareja_paciente_id uuid,
  add column if not exists pareja_solicitud_id uuid references public.gestionesjj_solicitudes_cita(id) on delete set null,
  -- true si esta aprobacion enlazo los dos expedientes (para poder deshacerlo).
  add column if not exists pareja_vinculada boolean not null default false,
  -- La llenó otra persona: el consentimiento se pide antes de la primera sesion.
  add column if not exists consentimiento_pendiente boolean not null default false;

alter table public.gestionesjj_solicitudes_cita
  drop constraint if exists gestionesjj_solicitudes_pareja_check;
alter table public.gestionesjj_solicitudes_cita
  add constraint gestionesjj_solicitudes_pareja_check
  check (pareja_modo is null or (pareja_modo in ('juntos', 'independiente') and pareja_nombre is not null));

create index if not exists gestionesjj_solicitudes_pareja_solicitud_idx
  on public.gestionesjj_solicitudes_cita (pareja_solicitud_id) where pareja_solicitud_id is not null;

alter table public.gestionesjj_citas
  add column if not exists pareja_nombre text,
  add column if not exists pareja_paciente_id uuid;

create index if not exists gestionesjj_citas_pareja_paciente_idx
  on public.gestionesjj_citas (pareja_paciente_id) where pareja_paciente_id is not null;

alter table public.gestionesjj_pacientes
  add column if not exists pareja_id uuid references public.gestionesjj_pacientes(id) on delete set null;

create index if not exists gestionesjj_pacientes_pareja_idx
  on public.gestionesjj_pacientes (pareja_id) where pareja_id is not null;

-- Copia de una sesion conjunta en el expediente de la pareja (una por sesion).
alter table public.gestionesjj_sesiones
  add column if not exists pareja_sesion_id uuid references public.gestionesjj_sesiones(id) on delete set null;

create unique index if not exists gestionesjj_sesiones_pareja_sesion_idx
  on public.gestionesjj_sesiones (pareja_sesion_id) where pareja_sesion_id is not null;

create or replace function public.gestionesjj_limpiar_pareja_borrada()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.gestionesjj_citas set pareja_paciente_id = null where pareja_paciente_id = old.id;
  update public.gestionesjj_solicitudes_cita set pareja_paciente_id = null where pareja_paciente_id = old.id;
  return null;
end;
$$;

revoke execute on function public.gestionesjj_limpiar_pareja_borrada() from public, anon, authenticated;

drop trigger if exists gestionesjj_pacientes_limpiar_pareja on public.gestionesjj_pacientes;
create trigger gestionesjj_pacientes_limpiar_pareja
  after delete on public.gestionesjj_pacientes
  for each row execute function public.gestionesjj_limpiar_pareja_borrada();

-- ============================================================
-- PAGINA PUBLICA
-- ============================================================
-- La pagina solo ofrece la opcion si esta funcion existe (migracion aplicada).
create or replace function public.gestionesjj_public_pareja_disponible()
returns boolean
language sql
immutable
set search_path = ''
as $$ select true $$;

revoke execute on function public.gestionesjj_public_pareja_disponible() from public;
grant execute on function public.gestionesjj_public_pareja_disponible() to anon, authenticated;

-- Todas las validaciones y limites viven en gestionesjj_public_solicitar_cita.
-- Nunca informa si alguna de las dos personas ya es paciente.
create or replace function public.gestionesjj_public_solicitar_cita_pareja(
  p_solicitante jsonb,
  p_modo text,
  p_pareja jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_nombre text := btrim(coalesce(p_solicitante ->> 'nombre', ''));
  v_pareja_nombre text := btrim(coalesce(p_pareja ->> 'nombre', ''));
  v_pareja_telefono text := nullif(btrim(coalesce(p_pareja ->> 'telefono', '')), '');
  v_acepta boolean := coalesce((p_pareja ->> 'consentimiento')::boolean, false);
  v_sol uuid;
  v_sol_pareja uuid;
begin
  if p_modo is null or p_modo not in ('juntos', 'independiente') then
    raise exception 'Elija si la atención será juntos o de forma independiente.';
  end if;
  if v_pareja_nombre = '' or length(v_pareja_nombre) > 120 then
    raise exception 'Ingrese el nombre de su pareja.';
  end if;
  if length(v_pareja_telefono) > 30 then
    raise exception 'Ingrese un teléfono válido para su pareja.';
  end if;

  v_sol := public.gestionesjj_public_solicitar_cita(
    p_nombre => p_solicitante ->> 'nombre',
    p_telefono => p_solicitante ->> 'telefono',
    p_email => p_solicitante ->> 'email',
    p_motivo => p_solicitante ->> 'motivo',
    p_inicio => (p_solicitante ->> 'inicio')::timestamptz,
    p_consentimiento => (p_solicitante ->> 'consentimiento')::boolean,
    p_ya_es_paciente => (p_solicitante ->> 'ya_es_paciente')::boolean,
    p_primera_sesion => (p_solicitante ->> 'primera_sesion')::boolean,
    p_dar_seguimiento => (p_solicitante ->> 'dar_seguimiento')::boolean,
    p_modalidad => p_solicitante ->> 'modalidad',
    p_necesita_ubicacion => (p_solicitante ->> 'necesita_ubicacion')::boolean,
    p_zona_horaria => p_solicitante ->> 'zona_horaria'
  );

  if p_modo = 'independiente' then
    begin
      v_sol_pareja := public.gestionesjj_public_solicitar_cita(
        p_nombre => v_pareja_nombre,
        p_telefono => v_pareja_telefono,
        p_email => p_pareja ->> 'email',
        p_motivo => p_pareja ->> 'motivo',
        p_inicio => (p_pareja ->> 'inicio')::timestamptz,
        -- Si no lo acepto la propia persona, abajo queda como pendiente.
        p_consentimiento => true,
        p_ya_es_paciente => (p_pareja ->> 'ya_es_paciente')::boolean,
        p_primera_sesion => (p_pareja ->> 'primera_sesion')::boolean,
        p_dar_seguimiento => (p_pareja ->> 'dar_seguimiento')::boolean,
        p_modalidad => p_pareja ->> 'modalidad',
        p_necesita_ubicacion => (p_pareja ->> 'necesita_ubicacion')::boolean,
        p_zona_horaria => p_solicitante ->> 'zona_horaria'
      );
    exception when raise_exception then
      -- Al relanzar se anula tambien la solicitud de la primera persona.
      raise exception 'Cita de su pareja: %', sqlerrm;
    end;

    update public.gestionesjj_solicitudes_cita
    set pareja_modo = 'independiente', pareja_nombre = v_nombre,
        pareja_telefono = nullif(btrim(coalesce(p_solicitante ->> 'telefono', '')), ''),
        pareja_solicitud_id = v_sol,
        consentimiento_pendiente = not v_acepta,
        consentimiento_texto = case when v_acepta then consentimiento_texto end
    where id = v_sol_pareja;
  end if;

  update public.gestionesjj_solicitudes_cita
  set pareja_modo = p_modo, pareja_nombre = v_pareja_nombre,
      pareja_telefono = v_pareja_telefono, pareja_solicitud_id = v_sol_pareja
  where id = v_sol;

  return jsonb_build_object('solicitud_id', v_sol, 'pareja_solicitud_id', v_sol_pareja);
end;
$$;

revoke execute on function public.gestionesjj_public_solicitar_cita_pareja(jsonb, text, jsonb) from public;
grant execute on function public.gestionesjj_public_solicitar_cita_pareja(jsonb, text, jsonb) to anon, authenticated;

-- ============================================================
-- APROBAR
-- ============================================================
-- Enlaza dos expedientes como pareja. Nunca reemplaza un vinculo anterior:
-- devuelve false si alguno ya tenia uno. Solo la usan las funciones de abajo.
create or replace function public.gestionesjj_vincular_pareja(p_a uuid, p_b uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_a is null or p_b is null or p_a = p_b then
    return false;
  end if;
  perform 1 from public.gestionesjj_pacientes where id in (p_a, p_b) order by id for update;
  if exists (select 1 from public.gestionesjj_pacientes where id in (p_a, p_b) and pareja_id is not null) then
    return false;
  end if;
  update public.gestionesjj_pacientes
  set pareja_id = case when id = p_a then p_b else p_a end
  where id in (p_a, p_b);
  return true;
end;
$$;

revoke execute on function public.gestionesjj_vincular_pareja(uuid, uuid) from public, anon, authenticated;

-- Igual que en la 039, con dos cambios: un consentimiento pendiente no se
-- registra como aceptado, y al aprobar la segunda de dos solicitudes
-- independientes se enlazan los expedientes.
create or replace function public.gestionesjj_aprobar_solicitud(
  p_solicitud_id uuid,
  p_paciente_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  sol record;
  v_paciente uuid := p_paciente_id;
  v_cita uuid;
  v_otro uuid;
begin
  if not public.gestionesjj_is_owner() then
    raise exception 'No autorizado.';
  end if;

  select * into sol from public.gestionesjj_solicitudes_cita where id = p_solicitud_id for update;
  if sol is null then
    raise exception 'La solicitud no existe.';
  end if;
  if sol.estado <> 'pendiente' then
    raise exception 'La solicitud ya no está pendiente.';
  end if;

  if v_paciente is null then
    insert into public.gestionesjj_pacientes
      (nombre, telefono, email, motivo_consulta, consentimiento_texto, consentimiento_aceptado_at, created_by)
    values
      (sol.nombre, sol.telefono, sol.email, sol.motivo, sol.consentimiento_texto,
       case when sol.consentimiento_pendiente then null else sol.created_at end, (select auth.uid()))
    returning id into v_paciente;
  elsif sol.consentimiento_texto is not null then
    update public.gestionesjj_pacientes
    set consentimiento_texto = sol.consentimiento_texto,
        consentimiento_aceptado_at = sol.created_at
    where id = v_paciente;
  end if;

  insert into public.gestionesjj_citas (paciente_id, inicio, fin, estado, origen, modalidad, motivo, gcal_sync_status, created_by)
  values (v_paciente, sol.inicio, sol.fin, 'confirmada', 'publica', coalesce(sol.modalidad, 'presencial'), sol.motivo, 'pendiente', (select auth.uid()))
  returning id into v_cita;

  update public.gestionesjj_solicitudes_cita
  set estado = 'aprobada', paciente_id = v_paciente, cita_id = v_cita
  where id = p_solicitud_id;

  if sol.pareja_modo = 'independiente' and sol.pareja_solicitud_id is not null then
    select s.paciente_id into v_otro
    from public.gestionesjj_solicitudes_cita s
    where s.id = sol.pareja_solicitud_id and s.estado = 'aprobada';
    if public.gestionesjj_vincular_pareja(v_paciente, v_otro) then
      update public.gestionesjj_solicitudes_cita set pareja_vinculada = true where id = p_solicitud_id;
    end if;
  end if;

  return v_cita;
end;
$$;

revoke execute on function public.gestionesjj_aprobar_solicitud(uuid, uuid) from public, anon;
grant execute on function public.gestionesjj_aprobar_solicitud(uuid, uuid) to authenticated;

-- Aprueba una cita «juntos». La pareja: p_pareja_paciente_id (expediente
-- existente), p_crear_pareja (expediente nuevo) o ninguno (solo el nombre).
create or replace function public.gestionesjj_aprobar_solicitud_pareja(
  p_solicitud_id uuid,
  p_paciente_id uuid,
  p_pareja_paciente_id uuid,
  p_crear_pareja boolean
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  sol record;
  v_cita uuid;
  v_paciente uuid;
  v_pareja uuid := p_pareja_paciente_id;
  v_vinculada boolean;
begin
  if not public.gestionesjj_is_owner() then
    raise exception 'No autorizado.';
  end if;
  if p_pareja_paciente_id is not null and p_pareja_paciente_id = p_paciente_id then
    raise exception 'La pareja debe ser otra persona.';
  end if;

  v_cita := public.gestionesjj_aprobar_solicitud(p_solicitud_id, p_paciente_id);
  select * into sol from public.gestionesjj_solicitudes_cita where id = p_solicitud_id;
  if sol.pareja_modo is distinct from 'juntos' then
    raise exception 'Esta solicitud no es una cita de pareja juntos.';
  end if;
  v_paciente := sol.paciente_id;

  if v_pareja is null and coalesce(p_crear_pareja, false) then
    -- Sin consentimiento: la pareja lo firma en su propia hoja de datos.
    insert into public.gestionesjj_pacientes (nombre, telefono, created_by)
    values (sol.pareja_nombre, coalesce(sol.pareja_telefono, ''), (select auth.uid()))
    returning id into v_pareja;
  end if;

  update public.gestionesjj_citas
  set pareja_nombre = coalesce((select p.nombre from public.gestionesjj_pacientes p where p.id = v_pareja), sol.pareja_nombre),
      pareja_paciente_id = v_pareja
  where id = v_cita;

  v_vinculada := public.gestionesjj_vincular_pareja(v_paciente, v_pareja);
  update public.gestionesjj_solicitudes_cita
  set pareja_paciente_id = v_pareja, pareja_vinculada = v_vinculada
  where id = p_solicitud_id;

  return v_cita;
end;
$$;

revoke execute on function public.gestionesjj_aprobar_solicitud_pareja(uuid, uuid, uuid, boolean) from public, anon;
grant execute on function public.gestionesjj_aprobar_solicitud_pareja(uuid, uuid, uuid, boolean) to authenticated;

-- Envoltorio para Telegram (service role), igual que en la 036.
create or replace function public.gestionesjj_telegram_aprobar_solicitud_pareja(
  p_solicitud_id uuid,
  p_owner_id uuid,
  p_paciente_id uuid,
  p_pareja_paciente_id uuid,
  p_crear_pareja boolean
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text;
begin
  select email into v_email from auth.users where id = p_owner_id;
  if v_email is null then
    raise exception 'No autorizado.';
  end if;

  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', p_owner_id, 'email', v_email, 'role', 'authenticated')::text,
    true
  );

  return public.gestionesjj_aprobar_solicitud_pareja(p_solicitud_id, p_paciente_id, p_pareja_paciente_id, p_crear_pareja);
end;
$$;

revoke execute on function public.gestionesjj_telegram_aprobar_solicitud_pareja(uuid, uuid, uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.gestionesjj_telegram_aprobar_solicitud_pareja(uuid, uuid, uuid, uuid, boolean) to service_role;

-- ============================================================
-- SESION CONJUNTA EN EL EXPEDIENTE DE LA PAREJA
-- ============================================================
-- Copia SOLO el resumen y los acuerdos nuevos. Las notas, el seguimiento, las
-- propuestas y los pendientes anteriores se quedan en el expediente original.
-- Sin cita_id: el cobro es unicamente de quien pidio la cita.
-- Corre con los permisos de quien la llama (RLS del propietario).
create or replace function public.gestionesjj_copiar_sesion_pareja(
  p_sesion_id uuid,
  p_compromisos text[],
  p_tareas text[]
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  ses record;
  v_copia uuid;
begin
  select s.*, c.pareja_paciente_id as pareja, p.nombre as paciente_nombre into ses
  from public.gestionesjj_sesiones s
  join public.gestionesjj_citas c on c.id = s.cita_id and c.paciente_id = s.paciente_id
  join public.gestionesjj_pacientes p on p.id = s.paciente_id
  where s.id = p_sesion_id and s.estado = 'finalizada';
  if ses.pareja is null then
    raise exception 'La sesión no tiene una pareja con expediente.';
  end if;

  select id into v_copia from public.gestionesjj_sesiones where pareja_sesion_id = p_sesion_id;
  if v_copia is not null then
    return v_copia;
  end if;

  insert into public.gestionesjj_sesiones
    (paciente_id, estado, modalidad, tema, resumen, resumen_origen, iniciada_at, finalizada_at, pareja_sesion_id)
  values
    (ses.pareja, 'finalizada', ses.modalidad, ses.tema,
     'Sesión de pareja con ' || ses.paciente_nombre || E'.\n\n' || coalesce(ses.resumen, ''),
     ses.resumen_origen, ses.iniciada_at, ses.finalizada_at, p_sesion_id)
  returning id into v_copia;

  insert into public.gestionesjj_compromisos (sesion_id, paciente_id, tipo, descripcion, orden)
  select v_copia, ses.pareja, x.tipo, btrim(x.descripcion), x.orden - 1
  from (
    select 'compromiso' as tipo, t.d as descripcion, t.o as orden from unnest(p_compromisos) with ordinality t(d, o)
    union all
    select 'tarea', t.d, t.o from unnest(p_tareas) with ordinality t(d, o)
  ) x
  where btrim(coalesce(x.descripcion, '')) <> '';

  return v_copia;
end;
$$;

revoke execute on function public.gestionesjj_copiar_sesion_pareja(uuid, text[], text[]) from public, anon;
grant execute on function public.gestionesjj_copiar_sesion_pareja(uuid, text[], text[]) to authenticated;

-- ============================================================
-- INACTIVACION AUTOMATICA
-- Misma funcion de la 083: tambien cuenta la cita a la que se asiste como pareja.
-- ============================================================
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
        where (c.paciente_id = p.id or c.pareja_paciente_id = p.id) and c.inicio > now()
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
