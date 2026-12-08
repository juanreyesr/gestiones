import { getAccessToken } from "./ai-client";

/**
 * Tras crear o aprobar una cita en el panel: pide al servidor el aviso
 * inmediato de hoja de datos pendiente (si corresponde). No bloquea ni falla.
 */
export function avisarCitaNueva(citaId: string | null | undefined) {
  avisarServidor("/api/clinica/cita-creada", citaId);
}

/**
 * Tras cancelar una cita en el panel: llega a Telegram el botón para avisarle
 * al paciente por WhatsApp (con el enlace para reprogramar). No bloquea ni falla.
 */
export function avisarCitaCancelada(citaId: string | null | undefined) {
  avisarServidor("/api/clinica/cita-cancelada", citaId);
}

function avisarServidor(ruta: string, citaId: string | null | undefined) {
  if (!citaId) return;
  void (async () => {
    try {
      const token = await getAccessToken();
      if (!token) return;
      await fetch(ruta, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ citaId }),
      });
    } catch {
      // Silencioso: el aviso es complementario.
    }
  })();
}
