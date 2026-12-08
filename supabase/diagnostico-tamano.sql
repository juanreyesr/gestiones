-- Diagnóstico del tamaño de la base (SOLO LECTURA: no cambia nada).
-- Supabase → SQL Editor → pegar todo → Run. Copiar el resultado y pasárselo a Claude.
-- Plan Free: la base pasa a solo lectura al superar 500 MB; Storage (archivos) tiene 1 GB aparte.

select 'base de datos (total)' as que, pg_size_pretty(pg_database_size(current_database())) as tamano, null::bigint as filas
union all
select 'historial de pg_cron (cron.job_run_details)',
       pg_size_pretty(pg_total_relation_size('cron.job_run_details')),
       (select count(*) from cron.job_run_details)
union all
select 'respuestas de pg_net (net._http_response)',
       pg_size_pretty(pg_total_relation_size('net._http_response')),
       (select count(*) from net._http_response)
union all
select 'archivos de Storage (todos los buckets)',
       pg_size_pretty(coalesce(sum((metadata->>'size')::bigint), 0)),
       count(*)
from storage.objects
union all
(select 'tabla: ' || n.nspname || '.' || c.relname,
        pg_size_pretty(pg_total_relation_size(c.oid)),
        c.reltuples::bigint
 from pg_class c
 join pg_namespace n on n.oid = c.relnamespace
 where c.relkind in ('r', 'm')
 order by pg_total_relation_size(c.oid) desc
 limit 15);
