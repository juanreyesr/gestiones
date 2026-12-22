import { getSupabaseClient } from "@/lib/supabase";
import type { CompromisoRow } from "./types";
import { faltaColumnaNoAplica, mapCompromiso, type RawCompromiso } from "./sesiones";

type RawCompromisoConPaciente = RawCompromiso & { gestionesjj_pacientes?: { nombre: string } | null };

export type CompromisoPendiente = CompromisoRow & { pacienteNombre: string | null };

/** Sigue pendiente: ni cumplido ni marcado como «ya no aplica». */
export const estaPendiente = (item: Pick<CompromisoRow, "cumplido" | "noAplicaAt">) => !item.cumplido && !item.noAplicaAt;

/** Los no cumplidos. Incluye los que «ya no aplican» (para poder reactivarlos): filtrar con `estaPendiente`. */
export async function fetchCompromisosSinCumplir(pacienteId?: string) {
  const supabase = getSupabaseClient();
  if (!supabase) return { data: [] as CompromisoPendiente[], error: "Faltan las variables de Supabase." };

  let query = supabase
    .from("gestionesjj_compromisos")
    // «*» para funcionar con y sin la columna no_aplica_at (migración 083).
    .select("*,gestionesjj_pacientes!gestionesjj_compromisos_paciente_id_fkey(nombre)")
    .eq("cumplido", false)
    .order("created_at", { ascending: false });

  if (pacienteId) {
    query = query.eq("paciente_id", pacienteId);
  }

  const { data, error } = await query;
  if (error) return { data: [] as CompromisoPendiente[], error: error.message };

  const rows = ((data ?? []) as unknown as RawCompromisoConPaciente[]).map((row) => ({
    ...mapCompromiso(row),
    pacienteNombre: row.gestionesjj_pacientes?.nombre ?? null,
  }));

  return { data: rows, error: null };
}

export async function toggleCompromisoCumplido(id: string, cumplido: boolean, sesionId?: string | null) {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Faltan las variables de Supabase." };

  const { error } = await supabase
    .from("gestionesjj_compromisos")
    .update({ cumplido, cumplido_en_sesion_id: cumplido ? (sesionId ?? null) : null })
    .eq("id", id);

  return { error: error?.message ?? null };
}

export const FALTA_MIGRACION_NO_APLICA =
  "Para usar «Ya no aplica» falta aplicar la migración 083 en Supabase (está en supabase/PENDIENTES.md). Lo demás funciona igual.";

/** Marca un compromiso como «ya no aplica» o lo reactiva (`noAplicaAt` = null). No borra nada. */
export async function marcarNoAplica(id: string, noAplicaAt: string | null) {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Faltan las variables de Supabase." };

  const { error } = await supabase.from("gestionesjj_compromisos").update({ no_aplica_at: noAplicaAt }).eq("id", id);
  if (!error) return { error: null };
  return { error: faltaColumnaNoAplica(error) ? FALTA_MIGRACION_NO_APLICA : "No se pudo guardar el cambio. Revisa tu conexión e inténtalo de nuevo." };
}
