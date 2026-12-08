-- Migraciones pendientes (ver supabase/PENDIENTES.md). Pegar todo en Supabase → SQL Editor → Run.

-- ===== 081_compactar_respuestas_pg_net.sql =====
-- pg_net borra sus respuestas viejas (net._http_response), pero el espacio no se recuperaba:
-- el 2026-12-08 la tabla ocupaba 296 MB con solo 2,911 filas (más de la mitad de la base).
-- Un VACUUM FULL manual la dejó en 1.7 MB. Esta tarea la compacta a diario para que no vuelva
-- a crecer (tabla pequeña: el bloqueo dura milisegundos; no borra ninguna respuesta).
select cron.schedule(
  'gestionesjj_compactar_pg_net',
  '27 3 * * *',
  $$ vacuum full net._http_response $$
);
