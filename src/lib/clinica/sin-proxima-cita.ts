import type { PacienteRow } from "./types";

const DIAS_RECIENTE = 60;

/**
 * Pacientes activos en tratamiento reciente que se quedaron sin cita: los que
 * llevan más tiempo esperando van primero. Si no se pudo leer la agenda
 * (`proximas` null) no se señala a nadie.
 */
export function pacientesSinProximaCita<P extends Pick<PacienteRow, "id" | "estado">>(
  pacientes: P[],
  ultimasSesiones: Record<string, string>,
  proximas: Record<string, string> | null,
  ahora: Date = new Date()
) {
  if (!proximas) return [];
  const limite = ahora.getTime() - DIAS_RECIENTE * 86_400_000;
  return pacientes
    .filter((p) => p.estado === "activo" && !proximas[p.id] && ultimasSesiones[p.id] && new Date(ultimasSesiones[p.id]).getTime() >= limite)
    .map((paciente) => ({ paciente, ultimaSesion: ultimasSesiones[paciente.id] }))
    .sort((a, b) => a.ultimaSesion.localeCompare(b.ultimaSesion));
}
