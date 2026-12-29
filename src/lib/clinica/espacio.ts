/** «Mi espacio» desde el panel del terapeuta (migración 086; RLS solo del propietario). */
import { getSupabaseClient } from "@/lib/supabase";
import { esFaltaMigracion } from "./documentos";
import { FALTA_MIGRACION_088 } from "./metas-compartidas";

export const FALTA_MIGRACION_ESPACIO =
  "Para activar el espacio del paciente falta aplicar la migración 086 en Supabase (está en supabase/PENDIENTES.md). Lo demás funciona igual.";
const SIN_SUPABASE = "Faltan las variables de Supabase.";
const NO_GUARDADO = "No se pudo guardar el cambio. Revisa tu conexión e inténtalo de nuevo.";

export type EspacioRow = { id: string; token: string; codigo: string; activo: boolean; ultimo_acceso_at: string | null };
export type TipoAsignacion = "lectura" | "enlace" | "archivo";
export type AsignacionRow = {
  id: string;
  tipo: TipoAsignacion;
  titulo: string;
  documento_id: string | null;
  visto_at: string | null;
  completado_at: string | null;
  created_at: string;
};

const COLUMNAS_ESPACIO = "id,token,codigo,activo,ultimo_acceso_at";
const COLUMNAS_ASIGNACION = "id,tipo,titulo,documento_id,visto_at,completado_at,created_at";

/** Las columnas nuevas de compromisos también dependen de la migración. */
const mensajeDe = (error: { code?: string; message: string }) => (esFaltaMigracion(error) ? FALTA_MIGRACION_ESPACIO : NO_GUARDADO);

export function codigoNuevo() {
  // Se descartan los valores del final para que todos los códigos sean igual de probables.
  const limite = Math.floor(2 ** 32 / 1_000_000) * 1_000_000;
  const n = new Uint32Array(1);
  do crypto.getRandomValues(n);
  while (n[0] >= limite);
  return String(n[0] % 1_000_000).padStart(6, "0");
}

export async function fetchEspacio(pacienteId: string) {
  const vacio = { espacio: null as EspacioRow | null, asignaciones: [] as AsignacionRow[] };
  const supabase = getSupabaseClient();
  if (!supabase) return { ...vacio, falta: false, error: SIN_SUPABASE };
  const [espacio, asignaciones] = await Promise.all([
    supabase.from("gestionesjj_paciente_espacios").select(COLUMNAS_ESPACIO).eq("paciente_id", pacienteId).maybeSingle(),
    supabase.from("gestionesjj_paciente_asignaciones").select(COLUMNAS_ASIGNACION).eq("paciente_id", pacienteId).order("created_at", { ascending: false }),
  ]);
  const error = espacio.error ?? asignaciones.error;
  if (error) {
    const falta = mensajeDe(error) === FALTA_MIGRACION_ESPACIO;
    return { ...vacio, falta, error: falta ? null : "No se pudo leer el espacio del paciente. Revisa tu conexión." };
  }
  return { espacio: espacio.data as EspacioRow | null, asignaciones: (asignaciones.data ?? []) as AsignacionRow[], falta: false, error: null };
}

export async function activarEspacio(pacienteId: string) {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: SIN_SUPABASE };
  const { error } = await supabase.from("gestionesjj_paciente_espacios").insert({ paciente_id: pacienteId, codigo: codigoNuevo() });
  // 23505: ya se había activado en otra pestaña.
  return { error: error && error.code !== "23505" ? mensajeDe(error) : null };
}

export async function actualizarEspacio(id: string, cambios: { activo?: boolean; codigo?: string }) {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: SIN_SUPABASE };
  const { error } = await supabase
    .from("gestionesjj_paciente_espacios")
    .update({ ...cambios, ...(cambios.codigo ? { intentos_fallidos: 0, bloqueado_hasta: null } : {}) })
    .eq("id", id);
  return { error: error ? mensajeDe(error) : null };
}

/** Muestra u oculta tareas en el espacio. Al compartir (o volver a pedir) se borra lo que el paciente había marcado. */
export async function compartirCompromisos(ids: string[], compartidoAt: string | null) {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: SIN_SUPABASE };
  const { error } = await supabase
    .from("gestionesjj_compromisos")
    .update(compartidoAt ? { compartido_at: compartidoAt, paciente_hecho_at: null } : { compartido_at: null })
    .in("id", ids);
  return { error: error ? mensajeDe(error) : null };
}

export async function asignarMaterial(input: {
  pacienteId: string;
  tipo: TipoAsignacion;
  titulo: string;
  indicaciones: string;
  contenido?: string;
  url?: string;
  documentoId?: string;
}) {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: SIN_SUPABASE };
  const { error } = await supabase.from("gestionesjj_paciente_asignaciones").insert({
    paciente_id: input.pacienteId,
    tipo: input.tipo,
    titulo: input.titulo.trim(),
    indicaciones: input.indicaciones.trim() || null,
    contenido: input.tipo === "lectura" ? (input.contenido?.trim() ?? null) : null,
    url: input.tipo === "enlace" ? (input.url ?? null) : null,
    documento_id: input.tipo === "archivo" ? (input.documentoId ?? null) : null,
  });
  return { error: error ? mensajeDe(error) : null };
}

export async function quitarAsignacion(id: string) {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: SIN_SUPABASE };
  const { error } = await supabase.from("gestionesjj_paciente_asignaciones").delete().eq("id", id);
  return { error: error ? mensajeDe(error) : null };
}

/** «www.sitio.com» → «https://www.sitio.com»; null si no es una dirección web. */
export function normalizarUrl(texto: string) {
  const t = texto.trim();
  if (!t || /\s/.test(t)) return null;
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(t) ? t : `https://${t}`);
    return /^https?:$/.test(url.protocol) && url.hostname.includes(".") ? url.href : null;
  } catch {
    return null;
  }
}

/** Cada cuántos días sin anotar avisar al terapeuta y qué fue lo último que anotó el paciente (migración 088). */
export async function fetchRecordatorio(espacioId: string, pacienteId: string) {
  const supabase = getSupabaseClient();
  if (!supabase) return { dias: null as number | null, ultimo: null as string | null, falta: false, error: SIN_SUPABASE };
  const [espacio, registro] = await Promise.all([
    supabase.from("gestionesjj_paciente_espacios").select("recordar_dias").eq("id", espacioId).maybeSingle(),
    supabase.from("gestionesjj_paciente_registros").select("fecha").eq("paciente_id", pacienteId).order("fecha", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const error = espacio.error ?? registro.error;
  return {
    dias: (espacio.data as { recordar_dias: number | null } | null)?.recordar_dias ?? null,
    ultimo: (registro.data as { fecha: string } | null)?.fecha ?? null,
    falta: Boolean(error && esFaltaMigracion(error)),
    error: error && !esFaltaMigracion(error) ? "No se pudo leer el recordatorio. Revisa tu conexión." : null,
  };
}

/** Cambiar los días (o enviar un recordatorio a mano) reinicia la cuenta. */
export async function guardarRecordatorio(espacioId: string, cambios: { recordar_dias?: number | null }) {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: SIN_SUPABASE };
  const { error } = await supabase
    .from("gestionesjj_paciente_espacios")
    .update({ ...cambios, recordado_at: new Date().toISOString() })
    .eq("id", espacioId);
  return { error: error ? (esFaltaMigracion(error) ? FALTA_MIGRACION_088 : NO_GUARDADO) : null };
}
