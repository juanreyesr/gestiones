import type { SupabaseClient } from "@supabase/supabase-js";
import { puntuacionValida } from "@/lib/espacio/metas";
import { fechaPermitida } from "@/lib/espacio/registros";
import { metaVisible, type FilaMeta, type FilaValoracion } from "@/lib/espacio/vista";
import { esUuid, faltaRegistros as faltaMigracion, type FilaEspacio } from "./registros-paciente";

const COLUMNAS = "id,meta,plazo,estado,compartida_at";

/** Metas compartidas y cómo se ha puntuado el paciente; null si no se pudo leer. Sin la migración 088, vacío. */
export async function leerMetas(admin: SupabaseClient, pacienteId: string) {
  const vacio = { metas: [] as FilaMeta[], valoraciones: [] as FilaValoracion[] };
  const { data, error } = await admin
    .from("gestionesjj_metas")
    .select(COLUMNAS)
    .eq("paciente_id", pacienteId)
    .not("compartida_at", "is", null)
    .order("orden", { ascending: true });
  if (error) return faltaMigracion(error) ? vacio : null;
  const metas = ((data ?? []) as FilaMeta[]).filter(metaVisible);
  if (!metas.length) return vacio;
  const v = await admin
    .from("gestionesjj_meta_autoevaluaciones")
    .select("meta_id,fecha,puntuacion")
    .eq("paciente_id", pacienteId)
    .in("meta_id", metas.map((m) => m.id))
    .order("fecha", { ascending: false })
    .limit(500);
  return v.error ? null : { metas, valoraciones: (v.data ?? []) as FilaValoracion[] };
}

/** Una por día: repetir la corrige. Solo sobre una meta activa y compartida de este paciente. */
export async function valorarMeta(admin: SupabaseClient, espacio: FilaEspacio, entrada: { id: unknown; fecha: unknown; valor: unknown }) {
  const { fecha, id, valor } = entrada;
  if (!esUuid(id) || !puntuacionValida(valor) || !fechaPermitida(fecha)) return { error: "Solicitud no válida.", status: 400 };
  const { data, error } = await admin.from("gestionesjj_metas").select(COLUMNAS).eq("id", id).eq("paciente_id", espacio.paciente_id).maybeSingle();
  if (error) return { error: "No se pudo guardar. Inténtalo de nuevo.", status: 503 };
  const meta = data as FilaMeta | null;
  if (!meta || !metaVisible(meta) || meta.estado !== "activa") return { error: "Esta meta ya no está disponible. Actualiza la página.", status: 404 };
  const { error: e } = await admin
    .from("gestionesjj_meta_autoevaluaciones")
    .upsert({ created_by: espacio.created_by, paciente_id: espacio.paciente_id, meta_id: id, fecha, puntuacion: valor }, { onConflict: "meta_id,fecha" });
  return e ? { error: "No se pudo guardar. Inténtalo de nuevo.", status: 503 } : { status: 200 };
}
