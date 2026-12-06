-- Migraciones pendientes (ver supabase/PENDIENTES.md). Pegar todo en Supabase → SQL Editor → Run.

-- ===== 079_gestionesjj_calendario_academico.sql =====
-- Calendario académico (Coordinación UPANA): fechas de cada trimestre, editables en
-- /admin → Coordinación → Calendario académico, donde también se sube el calendario de un año
-- nuevo desde la imagen oficial. El bot de Telegram responde y recuerda con estos datos.
-- Módulo INTERNO de coordinación: solo el propietario lee y escribe; no se comparte con el Aula virtual.

create table if not exists public.gestionesjj_calendario_academico (
  id uuid primary key default gen_random_uuid(),
  -- Año del calendario (el del documento), aunque el evento caiga en enero del siguiente.
  anio smallint not null check (anio between 2020 and 2100),
  trimestre smallint not null check (trimestre between 1 and 3),
  tipo text not null check (tipo in ('inicio_clases', 'bienvenida', 'inscripcion', 'pago_matricula', 'cambio_asignaciones', 'asignaciones_especiales', 'asignaciones_internas', 'limpieza_matricula', 'grupos_formacion', 'parciales', 'notas_parciales', 'finales', 'notas_finales', 'capp', 'extraordinarias', 'notas_extraordinarias', 'capp_extraordinarias', 'asueto', 'otro')),
  modalidad text not null default 'general' check (modalidad in ('general', 'entre_semana', 'fin_de_semana')),
  desde date not null,
  hasta date not null,
  -- Nombre propio: obligatorio para «otro», opcional para renombrar un tipo.
  nombre text check (nombre is null or char_length(nombre) <= 200),
  created_at timestamptz not null default now(),
  check (hasta >= desde),
  check (tipo <> 'otro' or coalesce(btrim(nombre), '') <> '')
);

create index if not exists gestionesjj_calendario_academico_anio_idx
  on public.gestionesjj_calendario_academico (anio, desde);

alter table public.gestionesjj_calendario_academico enable row level security;

drop policy if exists "calendario_academico_select_owner" on public.gestionesjj_calendario_academico;
drop policy if exists "calendario_academico_insert_owner" on public.gestionesjj_calendario_academico;
drop policy if exists "calendario_academico_update_owner" on public.gestionesjj_calendario_academico;
drop policy if exists "calendario_academico_delete_owner" on public.gestionesjj_calendario_academico;
create policy "calendario_academico_select_owner" on public.gestionesjj_calendario_academico for select to authenticated using (public.gestionesjj_is_owner());
create policy "calendario_academico_insert_owner" on public.gestionesjj_calendario_academico for insert to authenticated with check (public.gestionesjj_is_owner());
create policy "calendario_academico_update_owner" on public.gestionesjj_calendario_academico for update to authenticated using (public.gestionesjj_is_owner()) with check (public.gestionesjj_is_owner());
create policy "calendario_academico_delete_owner" on public.gestionesjj_calendario_academico for delete to authenticated using (public.gestionesjj_is_owner());

revoke all on public.gestionesjj_calendario_academico from anon;

-- Calendario 2027 (solo si todavía no hay filas de ese año).
insert into public.gestionesjj_calendario_academico (anio, trimestre, tipo, modalidad, desde, hasta)
select v.anio, v.trimestre, v.tipo, v.modalidad, v.desde::date, v.hasta::date
from (values
  (2027, 1, 'inicio_clases', 'entre_semana', '2027-01-25', '2027-01-25'),
  (2027, 1, 'inicio_clases', 'fin_de_semana', '2027-01-23', '2027-01-24'),
  (2027, 1, 'bienvenida', 'general', '2027-01-23', '2027-01-23'),
  (2027, 1, 'inscripcion', 'general', '2027-01-04', '2027-02-12'),
  (2027, 1, 'pago_matricula', 'general', '2027-02-11', '2027-02-11'),
  (2027, 1, 'cambio_asignaciones', 'general', '2027-02-12', '2027-02-12'),
  (2027, 1, 'asignaciones_especiales', 'general', '2027-02-16', '2027-02-16'),
  (2027, 1, 'asignaciones_internas', 'general', '2027-02-19', '2027-02-19'),
  (2027, 1, 'limpieza_matricula', 'general', '2027-02-13', '2027-02-13'),
  (2027, 1, 'grupos_formacion', 'general', '2027-02-12', '2027-02-12'),
  (2027, 1, 'parciales', 'entre_semana', '2027-03-08', '2027-03-12'),
  (2027, 1, 'parciales', 'fin_de_semana', '2027-03-13', '2027-03-14'),
  (2027, 1, 'notas_parciales', 'general', '2027-03-08', '2027-03-19'),
  (2027, 1, 'asueto', 'general', '2027-03-22', '2027-03-28'),
  (2027, 1, 'finales', 'entre_semana', '2027-04-26', '2027-04-30'),
  (2027, 1, 'finales', 'fin_de_semana', '2027-04-24', '2027-04-25'),
  (2027, 1, 'notas_finales', 'general', '2027-04-24', '2027-05-07'),
  (2027, 1, 'capp', 'general', '2027-05-08', '2027-05-12'),
  (2027, 1, 'extraordinarias', 'general', '2027-05-14', '2027-05-19'),
  (2027, 1, 'notas_extraordinarias', 'general', '2027-05-15', '2027-05-21'),
  (2027, 1, 'capp_extraordinarias', 'general', '2027-05-22', '2027-05-25'),
  (2027, 2, 'inicio_clases', 'entre_semana', '2027-05-17', '2027-05-21'),
  (2027, 2, 'inicio_clases', 'fin_de_semana', '2027-05-22', '2027-05-23'),
  (2027, 2, 'inscripcion', 'general', '2027-05-13', '2027-06-01'),
  (2027, 2, 'pago_matricula', 'general', '2027-05-31', '2027-05-31'),
  (2027, 2, 'cambio_asignaciones', 'general', '2027-06-01', '2027-06-01'),
  (2027, 2, 'asignaciones_especiales', 'general', '2027-06-04', '2027-06-04'),
  (2027, 2, 'asignaciones_internas', 'general', '2027-06-08', '2027-06-08'),
  (2027, 2, 'limpieza_matricula', 'general', '2027-06-02', '2027-06-02'),
  (2027, 2, 'grupos_formacion', 'general', '2027-06-01', '2027-06-01'),
  (2027, 2, 'asueto', 'general', '2027-06-28', '2027-06-28'),
  (2027, 2, 'parciales', 'entre_semana', '2027-07-05', '2027-07-09'),
  (2027, 2, 'parciales', 'fin_de_semana', '2027-07-10', '2027-07-11'),
  (2027, 2, 'notas_parciales', 'general', '2027-07-05', '2027-07-16'),
  (2027, 2, 'finales', 'entre_semana', '2027-08-09', '2027-08-13'),
  (2027, 2, 'finales', 'fin_de_semana', '2027-08-14', '2027-08-15'),
  (2027, 2, 'notas_finales', 'general', '2027-08-09', '2027-08-20'),
  (2027, 2, 'capp', 'general', '2027-08-23', '2027-08-26'),
  (2027, 2, 'extraordinarias', 'general', '2027-08-28', '2027-09-01'),
  (2027, 2, 'notas_extraordinarias', 'general', '2027-08-27', '2027-09-03'),
  (2027, 2, 'capp_extraordinarias', 'general', '2027-09-04', '2027-09-07'),
  (2027, 3, 'inicio_clases', 'entre_semana', '2027-08-30', '2027-08-30'),
  (2027, 3, 'inicio_clases', 'fin_de_semana', '2027-09-04', '2027-09-05'),
  (2027, 3, 'inscripcion', 'general', '2027-08-27', '2027-09-14'),
  (2027, 3, 'pago_matricula', 'general', '2027-09-13', '2027-09-13'),
  (2027, 3, 'cambio_asignaciones', 'general', '2027-09-14', '2027-09-14'),
  (2027, 3, 'asignaciones_especiales', 'general', '2027-09-17', '2027-09-17'),
  (2027, 3, 'asignaciones_internas', 'general', '2027-09-21', '2027-09-21'),
  (2027, 3, 'limpieza_matricula', 'general', '2027-09-16', '2027-09-16'),
  (2027, 3, 'grupos_formacion', 'general', '2027-09-14', '2027-09-14'),
  (2027, 3, 'asueto', 'general', '2027-09-15', '2027-09-15'),
  (2027, 3, 'parciales', 'entre_semana', '2027-10-11', '2027-10-15'),
  (2027, 3, 'parciales', 'fin_de_semana', '2027-10-16', '2027-10-17'),
  (2027, 3, 'notas_parciales', 'general', '2027-10-11', '2027-10-22'),
  (2027, 3, 'asueto', 'general', '2027-10-20', '2027-10-20'),
  (2027, 3, 'asueto', 'general', '2027-11-01', '2027-11-01'),
  (2027, 3, 'finales', 'entre_semana', '2027-11-22', '2027-11-26'),
  (2027, 3, 'finales', 'fin_de_semana', '2027-11-27', '2027-11-28'),
  (2027, 3, 'notas_finales', 'general', '2027-11-22', '2027-12-03'),
  (2027, 3, 'capp', 'general', '2027-12-06', '2027-12-09'),
  (2027, 3, 'extraordinarias', 'general', '2028-01-08', '2028-01-11'),
  (2027, 3, 'notas_extraordinarias', 'general', '2028-01-13', '2028-01-13'),
  (2027, 3, 'capp_extraordinarias', 'general', '2028-01-14', '2028-01-17')
) as v(anio, trimestre, tipo, modalidad, desde, hasta)
where not exists (select 1 from public.gestionesjj_calendario_academico where anio = 2027);
