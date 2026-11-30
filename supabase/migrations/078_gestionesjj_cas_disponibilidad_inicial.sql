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
