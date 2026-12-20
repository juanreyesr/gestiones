import { getAccessToken } from "./ai-client";

/**
 * Tras crear o aprobar una cita en el panel: pide al servidor el aviso
 * inmediato de hoja de datos pendiente (si corresponde) y, si el paciente
 * estaba inactivo, lo reactiva. Devuelve ese aviso de reactivación (o null).
 * No falla.
 */
export function avisarCitaNueva(citaId: string | null | undefined) {
  return avisarServidor("/api/clinica/cita-creada", citaId);
}

/**
 * Tras cancelar una cita en el panel: llega a Telegram el botón para avisarle
 * al paciente por WhatsApp (con el enlace para reprogramar). No bloquea ni falla.
 */
export function avisarCitaCancelada(citaId: string | null | undefined) {
  void avisarServidor("/api/clinica/cita-cancelada", citaId);
}

async function avisarServidor(ruta: string, citaId: string | null | undefined): Promise<string | null> {
  if (!citaId) return null;
  try {
      const token = await getAccessToken();
      if (!token) return null;
      const res = await fetch(ruta, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ citaId }),
      });
      const data = (await res.json().catch(() => null)) as { reactivado?: string | null } | null;
      return data?.reactivado ?? null;
  } catch {
    // Silencioso: el aviso es complementario.
    return null;
  }
}
