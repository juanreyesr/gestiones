-- Migraciones pendientes (ver supabase/PENDIENTES.md). Pegar todo en Supabase → SQL Editor → Run.

-- ===== 080_limpieza_historial_cron.sql =====
-- Limpieza del historial de pg_cron (cron.job_run_details).
-- pg_cron guarda una fila por CADA ejecución y nunca la borra (documentación de Supabase:
-- «The records in the cron.job_run_details table are not cleaned up automatically»).
-- GestionesJJ tiene 3 tareas cada minuto (supervisiones, mensajes programados, avisos a
-- estudiantes), una cada 10 minutos (recordatorios), una cada hora y dos diarias:
-- unas 4,500 filas por día, ~1.6 millones al año. Ese historial solo sirve para depurar;
-- no contiene datos de pacientes, estudiantes ni de ningún otro proyecto.

-- 1) Vaciar el historial acumulado. TRUNCATE libera el espacio de inmediato (un DELETE
--    dejaría el espacio ocupado hasta un VACUUM FULL). Las tareas programadas NO se tocan:
--    viven en cron.job y siguen ejecutándose igual.
truncate table cron.job_run_details;

-- 2) De aquí en adelante, conservar solo los últimos 3 días (todos los días a las 3:17 a. m. UTC).
select cron.schedule(
  'gestionesjj_limpieza_historial_cron',
  '17 3 * * *',
  $$ delete from cron.job_run_details where end_time < now() - interval '3 days' $$
);
