import type { Coincidencia } from "@/lib/clinica/coincidencias";
import type { ParejaSolicitud } from "@/lib/clinica/pareja";
import { esc, fechaHora, type BotonInline } from "./telegram";

/** Texto y botones de Telegram para las solicitudes de terapia de pareja. */

export type SugerenciaPareja = { solicitante: Coincidencia | null; pareja: Coincidencia | null; revisarSolicitante?: boolean; revisarPareja?: boolean };

/** Una solicitud independiente solo vincula a quien la hizo. */
export function identidadParejaPendiente(pareja: Pick<ParejaSolicitud, "modo">, sugerencia: SugerenciaPareja) {
  return Boolean(sugerencia.revisarSolicitante || (pareja.modo === "juntos" && sugerencia.revisarPareja));
}

export function botonesIdentidadPendiente(solicitudId: string, extra: BotonInline[][] = []): BotonInline[][] {
  return [[{ text: "❌ Rechazar", callback_data: `sol:re:${solicitudId}` }], ...extra];
}

const primerNombre = (nombre: string) => nombre.trim().split(/\s+/)[0];
const recortado = (nombre: string) => (nombre.length > 24 ? `${nombre.slice(0, 23)}…` : nombre);

/** `sugerencia` undefined: sin la línea de coincidencia (mensaje ya resuelto). */
export function textoParejaSolicitud(sol: { nombre: string }, pareja: ParejaSolicitud, sugerencia?: SugerenciaPareja) {
  if (pareja.modo === "independiente") {
    return [
      `\n👥 <b>Terapia de pareja: por separado</b>, con ${esc(pareja.nombre)}`,
      pareja.otraInicio
        ? `Su pareja tiene su propia solicitud: ${esc(fechaHora(pareja.otraInicio))}${pareja.otraEstado === "aprobada" ? " (ya aprobada)" : pareja.otraEstado === "rechazada" ? " (rechazada)" : ""}. Cada quien paga su sesión.`
        : null,
      sugerencia && identidadParejaPendiente(pareja, sugerencia) ? "⚠️ Confirma la identidad y aprueba desde el panel de Clínica." : null,
      pareja.consentimientoPendiente ? "✍️ La llenó su pareja: falta que acepte el consentimiento en su hoja de datos." : null,
    ]
      .filter((l) => l !== null)
      .join("\n");
  }
  const encontrada = sugerencia?.pareja;
  return [
    `\n👥 <b>Terapia de pareja: juntos</b>, con <b>${esc(pareja.nombre)}</b>${pareja.telefono ? ` · 📞 ${esc(pareja.telefono)}` : ""}`,
    `Una sola sesión, que se cobra a ${esc(primerNombre(sol.nombre))}.`,
    sugerencia === undefined
      ? null
      : identidadParejaPendiente(pareja, sugerencia)
        ? "⚠️ Confirma ambas identidades y aprueba desde el panel de Clínica."
      : encontrada
        ? `🔎 <b>Su pareja parece ser ${esc(encontrada.paciente.nombre)}</b> (${encontrada.por === "vínculo" ? "ya está enlazada en su expediente" : `mismo ${encontrada.por}`})`
        : "🔎 Su pareja no coincide con ningún paciente registrado.",
    sugerencia === undefined ? null : "<i>Si alguna coincidencia no es correcta, apruébala desde el panel.</i>",
  ]
    .filter((l) => l !== null)
    .join("\n");
}

/**
 * Botones de una cita «juntos». Acción «p» + solicitante (v: el expediente que
 * coincide, n: nuevo) + pareja (v: el que coincide, n: nuevo, s: solo el nombre).
 */
export function botonesParejaJuntos(
  solicitudId: string,
  sol: { nombre: string },
  pareja: ParejaSolicitud,
  sugerencia: SugerenciaPareja,
  extra: BotonInline[][] = [],
): BotonInline[][] {
  if (identidadParejaPendiente(pareja, sugerencia)) return botonesIdentidadPendiente(solicitudId, extra);
  const s = sugerencia.solicitante ? "v" : "n";
  const boton = (text: string, accion: string) => [{ text, callback_data: `sol:${accion}:${solicitudId}` }];
  const uno = recortado(primerNombre(sugerencia.solicitante?.paciente.nombre ?? sol.nombre));
  const dos = recortado(primerNombre(sugerencia.pareja?.paciente.nombre ?? pareja.nombre));
  return [
    ...(sugerencia.pareja ? [boton(`✅ Aprobar para ambos: ${uno} y ${dos}`, `p${s}v`)] : []),
    boton(sugerencia.pareja ? `➕ Aprobar, ${dos} es otra persona (nueva)` : `✅ Aprobar para ambos (crear a ${dos})`, `p${s}n`),
    boton(`☑️ Aprobar solo para ${uno}`, `p${s}s`),
    boton("❌ Rechazar", "re"),
    ...extra,
  ];
}
