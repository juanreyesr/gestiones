import type { SupabaseClient } from "@supabase/supabase-js";
import { esTipoRegistro, fechaPermitida, textosDeRegistro, validarRegistro } from "@/lib/espacio/registros";
import { detectarRiesgo } from "@/lib/evaluaciones/fichas/riesgo";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const esUuid = (v: unknown): v is string => typeof v === "string" && UUID_RE.test(v);

export type FilaEspacio = { id: string; paciente_id: string; created_by: string; codigo: string; activo: boolean };

/** Sin la migración 087 no existen la columna ni la tabla: el espacio funciona sin registros. */
export const faltaRegistros = (error: { code?: string } | null) => Boolean(error && ["42703", "42P01", "PGRST204", "PGRST205"].includes(error.code ?? ""));

export async function registrosActivos(admin: SupabaseClient, espacioId: string) {
  const { data, error } = await admin.from("gestionesjj_paciente_espacios").select("registros").eq("id", espacioId).maybeSingle();
  return { activos: ((data as { registros: string[] | null } | null)?.registros ?? []) as string[], error };
}

type Resultado = { error?: undefined; riesgo: boolean; alertaNueva: boolean } | { error: string; status: number };
const NO_GUARDADO: Resultado = { error: "No se pudo guardar. Inténtalo de nuevo.", status: 503 };
const NO_VALIDO: Resultado = { error: "Solicitud no válida.", status: 400 };

/**
 * Guarda lo que anotó el paciente. Ánimo y sueño: uno por día, repetir lo
 * corrige. Pensamientos: el id lo pone la página, para que reintentar no lo
 * duplique. Corregir el texto no borra una alerta de riesgo ya detectada.
 */
export async function guardarRegistro(
  admin: SupabaseClient,
  espacio: FilaEspacio,
  entrada: { id: unknown; tipo: unknown; fecha: unknown; datos: unknown },
): Promise<Resultado> {
  const { fecha, id, tipo } = entrada;
  if (!esTipoRegistro(tipo) || !esUuid(id)) return NO_VALIDO;
  if (!fechaPermitida(fecha)) return { error: "Solo se puede anotar lo de hoy o lo de ayer.", status: 400 };
  const v = validarRegistro(tipo, entrada.datos);
  if (!v.registro) return { error: v.error, status: 400 };

  const { activos, error: errorActivos } = await registrosActivos(admin, espacio.id);
  if (errorActivos) return NO_GUARDADO;
  if (!activos.includes(tipo)) return { error: "Tu psicólogo ya no tiene activo este registro. Actualiza la página.", status: 409 };

  const alertas = [...new Set(textosDeRegistro(v.registro).flatMap(detectarRiesgo))].slice(0, 20);
  const riesgo = alertas.length > 0;
  const tabla = () => admin.from("gestionesjj_paciente_registros");
  const { error } = await tabla().insert({
    id,
    created_by: espacio.created_by,
    paciente_id: espacio.paciente_id,
    tipo,
    fecha,
    datos: v.registro.datos,
    alertas,
  });
  if (!error) return { riesgo, alertaNueva: riesgo };
  if (error.code !== "23505") return NO_GUARDADO;

  // Ya existía: se corrige. Siempre dentro del paciente del enlace. Solo se escribe sobre la
  // versión leída (updated_at): si otra pestaña guardó en medio, se vuelve a leer para no pisar su alerta.
  for (let intento = 0; intento < 4; intento++) {
    const consulta = tabla().select("id,alertas,updated_at").eq("paciente_id", espacio.paciente_id).eq("tipo", tipo);
    const previo = await (tipo === "pensamiento" ? consulta.eq("id", id) : consulta.eq("fecha", fecha)).maybeSingle();
    if (previo.error) return NO_GUARDADO;
    const fila = previo.data as { id: string; alertas: string[] | null; updated_at: string } | null;
    if (!fila) return NO_VALIDO;
    const anteriores = fila.alertas ?? [];
    const alertaNueva = alertas.some((a) => !anteriores.includes(a));
    const { data, error: e } = await tabla()
      .update({
        fecha,
        datos: v.registro.datos,
        alertas: [...new Set([...anteriores, ...alertas])],
        ...(alertaNueva ? { atendido_at: null } : {}),
      })
      .eq("id", fila.id)
      .eq("paciente_id", espacio.paciente_id)
      .eq("updated_at", fila.updated_at)
      .select("id");
    if (e) return NO_GUARDADO;
    if (data?.length) return { riesgo, alertaNueva };
  }
  return NO_GUARDADO;
}
