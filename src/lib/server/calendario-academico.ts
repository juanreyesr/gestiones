import type { SupabaseClient } from "@supabase/supabase-js";
import { EVENTOS_2027, ordenarEventos, type EventoAcademico } from "@/lib/calendario-academico";

export const TABLA_CALENDARIO = "gestionesjj_calendario_academico";
export const COLUMNAS_CALENDARIO = "id,anio,trimestre,tipo,modalidad,desde,hasta,nombre";

const faltaTabla = (e: { code?: string; message: string } | null) =>
  !!e && (e.code === "42P01" || e.code === "PGRST205" || /does not exist|schema cache/i.test(e.message));

/**
 * Eventos del calendario académico para el bot y los avisos. Mientras la
 * migración 079 no esté aplicada (o la tabla esté vacía) se usa la copia de
 * 2027 que vive en el código, para que Telegram no se quede sin respuestas.
 */
export async function cargarEventosAcademicos(admin: SupabaseClient): Promise<EventoAcademico[]> {
  const { data, error } = await admin.from(TABLA_CALENDARIO).select(COLUMNAS_CALENDARIO).order("desde");
  if (error) {
    if (!faltaTabla(error)) console.error(`[calendario] no se pudo leer la tabla: ${error.message}`);
    return EVENTOS_2027;
  }
  const filas = (data ?? []) as EventoAcademico[];
  return filas.length ? [...filas].sort(ordenarEventos) : EVENTOS_2027;
}
