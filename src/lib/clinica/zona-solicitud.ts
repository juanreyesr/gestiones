import type { SupabaseClient } from "@supabase/supabase-js";
import { zonaDe } from "@/lib/paises";

/**
 * Zona horaria que el paciente eligió al agendar en /agendar.
 *
 * Se guarda en gestionesjj_solicitudes_cita.zona_horaria (migración 082).
 * Mientras esa migración no esté aplicada la columna no existe: la consulta
 * falla y se devuelve null, así todo sigue funcionando como antes.
 */
export async function leerZonaSolicitud(client: SupabaseClient, solicitudId: string): Promise<string | null> {
  const { data, error } = await client
    .from("gestionesjj_solicitudes_cita")
    .select("zona_horaria")
    .eq("id", solicitudId)
    .maybeSingle();
  if (error || !data) return null;
  return ((data as { zona_horaria?: string | null }).zona_horaria ?? null) || null;
}

/** Agrega zona_horaria a una solicitud ya leída (para el texto de Telegram). */
export async function conZonaSolicitud<T extends object>(client: SupabaseClient, solicitudId: string, sol: T) {
  return { ...sol, zona_horaria: await leerZonaSolicitud(client, solicitudId) };
}

/**
 * Al aprobar una solicitud: si el expediente no tiene zona horaria, toma la
 * que el paciente eligió al agendar (el país no se toca: sale del teléfono). Así la
 * confirmación y los recordatorios salen en su hora real, aunque su país
 * tenga varias zonas (p. ej. Alabama → hora del Centro, no de Nueva York).
 * Nunca reemplaza una zona que ya esté en el expediente. Nunca lanza error.
 */
export async function aplicarZonaDeSolicitud(client: SupabaseClient, solicitudId: string) {
  try {
    const zona = await leerZonaSolicitud(client, solicitudId);
    if (!zona) return;
    const { data: sol } = await client
      .from("gestionesjj_solicitudes_cita")
      .select("paciente_id")
      .eq("id", solicitudId)
      .maybeSingle();
    const pacienteId = (sol as { paciente_id?: string | null } | null)?.paciente_id;
    if (!pacienteId) return;

    const { data: paciente } = await client
      .from("gestionesjj_pacientes")
      .select("pais,zona_horaria,telefono")
      .eq("id", pacienteId)
      .maybeSingle();
    const p = paciente as { pais: string | null; zona_horaria: string | null; telefono: string | null } | null;
    if (!p || p.zona_horaria) return;
    // Si la zona coincide con la que ya se deduce del país o del teléfono, no hace falta guardarla.
    if (zonaDe({ pais: p.pais, telefono: p.telefono }) === zona) return;

    await client.from("gestionesjj_pacientes").update({ zona_horaria: zona }).eq("id", pacienteId).is("zona_horaria", null);
  } catch {
    // La zona es un dato de apoyo: si falla, la aprobación ya quedó hecha.
  }
}
