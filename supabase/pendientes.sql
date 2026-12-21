-- Migraciones pendientes (ver supabase/PENDIENTES.md). Pegar todo en Supabase → SQL Editor → Run.

-- ============================================================
-- 082_gestionesjj_solicitudes_zona_horaria.sql
-- ============================================================
-- /agendar: zona horaria del paciente.
--
-- La pagina de agendar ya muestra los horarios en la hora local del
-- visitante (la detecta el navegador y ahora se puede cambiar a mano), pero
-- esa zona no se guardaba: al aprobar la solicitud, la zona del paciente se
-- deducia del telefono y, en paises con varias zonas (Estados Unidos,
-- Mexico...), se tomaba la primera. Un paciente de Alabama (hora del Centro)
-- recibia la confirmacion y los recordatorios en hora de Nueva York.
--
-- - gestionesjj_solicitudes_cita.zona_horaria: zona IANA elegida al agendar.
-- - gestionesjj_public_solicitar_cita: parametro nuevo p_zona_horaria al
--   final, con default (se reemplaza, no se sobrecarga, para que PostgREST
--   no tenga dos candidatas). Una zona que Postgres no reconoce se guarda
--   como null.
-- Al aprobar, el codigo copia la zona al expediente si este no tiene una
-- (src/lib/clinica/zona-solicitud.ts). Solo toca objetos del modulo Clinica.

alter table public.gestionesjj_solicitudes_cita
  add column if not exists zona_horaria text;

alter table public.gestionesjj_solicitudes_cita
  drop constraint if exists gestionesjj_solicitudes_zona_horaria_check;
alter table public.gestionesjj_solicitudes_cita
  add constraint gestionesjj_solicitudes_zona_horaria_check
  check (zona_horaria is null or (length(zona_horaria) <= 64 and zona_horaria ~ '^[A-Za-z_]+(/[A-Za-z_+-]+)+$'));

drop function if exists public.gestionesjj_public_solicitar_cita(text, text, text, text, timestamptz, boolean, boolean, boolean, boolean, text, boolean);

create function public.gestionesjj_public_solicitar_cita(
  p_nombre text,
  p_telefono text,
  p_email text,
  p_motivo text,
  p_inicio timestamptz,
  p_consentimiento boolean default false,
  p_ya_es_paciente boolean default false,
  p_primera_sesion boolean default false,
  p_dar_seguimiento boolean default false,
  p_modalidad text default null,
  p_necesita_ubicacion boolean default false,
  p_zona_horaria text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  cfg record;
  v_nombre text := btrim(coalesce(p_nombre, ''));
  v_telefono text := btrim(coalesce(p_telefono, ''));
  v_email text := nullif(btrim(coalesce(p_email, '')), '');
  v_motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
  v_modalidad text := nullif(lower(btrim(coalesce(p_modalidad, ''))), '');
  v_zona text := nullif(btrim(coalesce(p_zona_horaria, '')), '');
  v_fin timestamptz;
  v_id uuid;
begin
  select * into cfg from public.gestionesjj_disponibilidad where agendamiento_publico limit 1;
  if cfg is null then
    raise exception 'El agendamiento en línea no está disponible.';
  end if;
  if not coalesce(p_consentimiento, false) then
    raise exception 'Debe aceptar el consentimiento informado para solicitar una cita.';
  end if;
  if v_nombre = '' or length(v_nombre) > 120 then
    raise exception 'Ingrese un nombre válido.';
  end if;
  if v_telefono = '' or length(v_telefono) > 30 then
    raise exception 'Ingrese un teléfono válido.';
  end if;
  if v_email is not null and (length(v_email) > 160 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') then
    raise exception 'Ingrese un correo electrónico válido.';
  end if;
  if v_motivo is not null and length(v_motivo) > 500 then
    raise exception 'El motivo es demasiado largo (máximo 500 caracteres).';
  end if;
  if v_modalidad is not null and v_modalidad not in ('presencial', 'virtual') then
    raise exception 'Elija si la cita es presencial o virtual.';
  end if;
  -- La zona es informativa: si no es valida no se rechaza la cita, se omite.
  if v_zona is not null and (
    length(v_zona) > 64
    or v_zona !~ '^[A-Za-z_]+(/[A-Za-z_+-]+)+$'
    or not exists (select 1 from pg_catalog.pg_timezone_names t where t.name = v_zona)
  ) then
    v_zona := null;
  end if;

  perform pg_advisory_xact_lock(hashtext('gestionesjj_solicitudes_cita'));

  if (
    select count(*) from public.gestionesjj_solicitudes_cita s
    where s.estado = 'pendiente'
      and (s.telefono = v_telefono or (v_email is not null and s.email = v_email))
  ) >= 3 then
    raise exception 'Ya tiene solicitudes pendientes. Espere la confirmación antes de agendar otra.';
  end if;
  if (
    select count(*) from public.gestionesjj_solicitudes_cita s
    where s.created_at > now() - interval '1 hour'
  ) >= 10 then
    raise exception 'Hay demasiadas solicitudes en este momento. Intente de nuevo más tarde.';
  end if;

  if not exists (
    select 1 from public.gestionesjj_public_slots(
      (p_inicio at time zone cfg.zona_horaria)::date,
      (p_inicio at time zone cfg.zona_horaria)::date
    ) s
    where s.inicio = p_inicio
  ) then
    raise exception 'Ese horario ya no está disponible. Por favor elija otro.';
  end if;

  v_fin := p_inicio + make_interval(mins => cfg.duracion_min);

  insert into public.gestionesjj_solicitudes_cita
    (nombre, telefono, email, motivo, inicio, fin,
     ya_es_paciente, primera_sesion, dar_seguimiento, consentimiento_texto,
     modalidad, necesita_ubicacion, zona_horaria)
  values
    (v_nombre, v_telefono, v_email, v_motivo, p_inicio, v_fin,
     coalesce(p_ya_es_paciente, false), coalesce(p_primera_sesion, false),
     coalesce(p_dar_seguimiento, false), cfg.consentimiento_texto,
     v_modalidad,
     -- La ubicacion solo tiene sentido en una cita presencial.
     coalesce(p_necesita_ubicacion, false) and v_modalidad = 'presencial',
     v_zona)
  returning id into v_id;

  return v_id;
end;
$$;

revoke execute on function public.gestionesjj_public_solicitar_cita(text, text, text, text, timestamptz, boolean, boolean, boolean, boolean, text, boolean, text) from public;
grant execute on function public.gestionesjj_public_solicitar_cita(text, text, text, text, timestamptz, boolean, boolean, boolean, boolean, text, boolean, text) to anon, authenticated;
