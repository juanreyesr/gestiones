/** Registros de «Mi espacio» desde el panel del terapeuta (migración 087; RLS solo del propietario). */
import { esTipoRegistro, fechaISO, sumarDias, validarRegistro, type Registro, type TipoRegistro } from "@/lib/espacio/registros";
import { getSupabaseClient } from "@/lib/supabase";
import { faltaMigracion } from "./documentos";

export const FALTA_MIGRACION_REGISTROS =
  "Para los registros de ánimo, sueño y pensamientos falta aplicar la migración 087 en Supabase (está en supabase/PENDIENTES.md). Lo demás funciona igual.";
const SIN_SUPABASE = "Faltan las variables de Supabase.";
const NO_GUARDADO = "No se pudo guardar el cambio. Revisa tu conexión e inténtalo de nuevo.";

export const NOMBRE_REGISTRO: Record<TipoRegistro, { nombre: string; detalle: string }> = {
  animo: { nombre: "Ánimo y ansiedad", detalle: "Una vez al día, dos escalas de 0 a 10." },
  sueno: { nombre: "Sueño", detalle: "Cada mañana. Calcula horas dormidas y eficiencia." },
  pensamiento: { nombre: "Pensamientos", detalle: "Situación, pensamiento, emoción, evidencia y alternativa." },
};

export type RegistroRow = Registro & { alertas: string[]; atendidoAt: string | null; version: string };
type Fila = { id: string; tipo: string; fecha: string; datos: unknown; alertas: string[] | null; atendido_at: string | null; updated_at: string };

const esFalta = (error: { code?: string; message: string }) => error.code === "42703" || error.code === "PGRST204" || faltaMigracion(`${error.code} ${error.message}`);
const mensajeDe = (error: { code?: string; message: string }) => (esFalta(error) ? FALTA_MIGRACION_REGISTROS : NO_GUARDADO);

export async function fetchRegistrosActivos(espacioId: string) {
  const supabase = getSupabaseClient();
  if (!supabase) return { activos: [] as TipoRegistro[], falta: false, error: SIN_SUPABASE };
  const { data, error } = await supabase.from("gestionesjj_paciente_espacios").select("registros").eq("id", espacioId).maybeSingle();
  const activos = ((data as { registros: string[] | null } | null)?.registros ?? []).filter(esTipoRegistro);
  if (!error) return { activos, falta: false, error: null };
  return { activos, falta: esFalta(error), error: esFalta(error) ? null : "No se pudo leer qué registros están activos. Revisa tu conexión." };
}

export async function guardarRegistrosActivos(espacioId: string, registros: TipoRegistro[]) {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: SIN_SUPABASE };
  const { error } = await supabase.from("gestionesjj_paciente_espacios").update({ registros }).eq("id", espacioId);
  return { error: error ? mensajeDe(error) : null };
}

/** Los de los últimos `dias` y, sin importar la fecha, los que tengan una alerta sin atender. */
export async function fetchRegistros(pacienteId: string, dias: number) {
  const supabase = getSupabaseClient();
  if (!supabase) return { data: [] as RegistroRow[], error: SIN_SUPABASE };
  const consulta = () => supabase.from("gestionesjj_paciente_registros").select("id,tipo,fecha,datos,alertas,atendido_at,updated_at").eq("paciente_id", pacienteId);
  const [recientes, alertas] = await Promise.all([
    consulta().gte("fecha", sumarDias(fechaISO(new Date()), -dias)).order("fecha", { ascending: false }).limit(1000),
    consulta().neq("alertas", "{}").is("atendido_at", null).order("fecha", { ascending: false }).limit(50),
  ]);
  const error = recientes.error ?? alertas.error;
  // Sin la migración no hay registros: no es un fallo.
  if (error) return { data: [] as RegistroRow[], error: esFalta(error) ? null : "No se pudieron leer los registros del paciente. Revisa tu conexión." };
  const filas = new Map([...((recientes.data ?? []) as Fila[]), ...((alertas.data ?? []) as Fila[])].map((f) => [f.id, f]));
  const data = [...filas.values()].flatMap((f): RegistroRow[] => {
    if (!esTipoRegistro(f.tipo)) return [];
    const { registro } = validarRegistro(f.tipo, f.datos);
    return registro ? [{ id: f.id, fecha: f.fecha, ...registro, alertas: f.alertas ?? [], atendidoAt: f.atendido_at, version: f.updated_at }] : [];
  });
  return { data: data.sort((a, b) => b.fecha.localeCompare(a.fecha)), error: null };
}

export const sinAtender = (r: Pick<RegistroRow, "alertas" | "atendidoAt">) => r.alertas.length > 0 && !r.atendidoAt;

/** Solo atiende la versión que se leyó: si el paciente escribió algo después, primero hay que verlo. */
export async function marcarRegistroAtendido({ id, version }: Pick<RegistroRow, "id" | "version">) {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: SIN_SUPABASE };
  const { data, error } = await supabase
    .from("gestionesjj_paciente_registros")
    .update({ atendido_at: new Date().toISOString() })
    .eq("id", id)
    .eq("updated_at", version)
    .select("id");
  if (error) return { error: mensajeDe(error) };
  return { error: data?.length ? null : "El paciente cambió este registro después de que lo abriste. Lee la versión nueva antes de marcarla." };
}
