/** Metas que el paciente ve en «Mi espacio» y cómo se puntúa él mismo (migración 088). */
import { ordenarValoraciones, ultimaValoracion, type Valoracion } from "@/lib/espacio/metas";
import { getSupabaseClient } from "@/lib/supabase";
import { esFaltaMigracion } from "./documentos";
import { formatoFechaCorta } from "./slots";

export const FALTA_MIGRACION_088 =
  "Falta aplicar la migración 088 en Supabase (está en supabase/PENDIENTES.md). Lo demás funciona igual.";
const SIN_SUPABASE = "Faltan las variables de Supabase.";

export type MetaCompartible = { id: string; meta: string; plazo: string | null; estado: string; compartidaAt: string | null; valoraciones: Valoracion[] };
type FilaMeta = { id: string; meta: string; plazo: string | null; estado: string; compartida_at: string | null };
type FilaValoracion = { meta_id: string; fecha: string; puntuacion: number };

export async function fetchMetasCompartibles(pacienteId: string) {
  const vacio = { data: [] as MetaCompartible[], falta: false };
  const supabase = getSupabaseClient();
  if (!supabase) return { ...vacio, error: SIN_SUPABASE };
  const [metas, valoraciones] = await Promise.all([
    supabase
      .from("gestionesjj_metas")
      .select("id,meta,plazo,estado,compartida_at")
      .eq("paciente_id", pacienteId)
      .in("estado", ["activa", "lograda"])
      .order("orden", { ascending: true }),
    supabase
      .from("gestionesjj_meta_autoevaluaciones")
      .select("meta_id,fecha,puntuacion")
      .eq("paciente_id", pacienteId)
      .order("fecha", { ascending: false })
      .limit(500),
  ]);
  const error = metas.error ?? valoraciones.error;
  if (error) return { ...vacio, falta: esFaltaMigracion(error), error: esFaltaMigracion(error) ? null : "No se pudieron leer las metas compartidas. Revisa tu conexión." };
  const filas = (valoraciones.data ?? []) as FilaValoracion[];
  const data = ((metas.data ?? []) as FilaMeta[]).map((m) => ({
    id: m.id,
    meta: m.meta,
    plazo: m.plazo,
    estado: m.estado,
    compartidaAt: m.compartida_at,
    valoraciones: ordenarValoraciones(filas.filter((v) => v.meta_id === m.id)),
  }));
  return { data, falta: false, error: null };
}

export async function compartirMeta(id: string, mostrar: boolean) {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: SIN_SUPABASE };
  const { error } = await supabase.from("gestionesjj_metas").update({ compartida_at: mostrar ? new Date().toISOString() : null }).eq("id", id);
  return { error: error ? (esFaltaMigracion(error) ? FALTA_MIGRACION_088 : "No se pudo guardar el cambio. Revisa tu conexión e inténtalo de nuevo.") : null };
}

/** «6/10 el 12 dic (antes 4)»; null si aún no se ha puntuado. */
export function textoValoracion(v: Valoracion[]) {
  const u = ultimaValoracion(v);
  return u ? `${u.puntuacion}/10 el ${formatoFechaCorta(`${u.fecha}T12:00:00`)}${u.antes === null ? "" : ` (antes ${u.antes})`}` : null;
}
