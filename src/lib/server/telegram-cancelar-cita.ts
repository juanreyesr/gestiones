import type { SupabaseClient } from "@supabase/supabase-js";
import { normalizarNombre } from "@/lib/clinica/coincidencias";
import { tokenCita, urlCancelacionPorWhatsApp } from "./cita-publica";
import { type BotonInline, enviarMensaje, esc, fechaHora, notificar, recortar } from "./telegram";
import { getSupabaseAdmin } from "./supabase-admin";

// Cancelar citas desde Telegram y avisarle al paciente:
// - /cancelarcita <nombre> (o «cancelar la cita de Ana»): tarjeta de la cita
//   con el botón «❌ Sí, cancelar la cita» (callback cita:ca, en telegram-bot).
// - Al cancelar (desde el bot o desde el panel) llega el botón
//   «📲 Avisarle de la cancelación por WhatsApp»: mensaje que confirma la
//   cancelación con el enlace para reprogramar (/api/wa/cancelacion).

type RawCita = {
  id: string;
  inicio: string;
  estado: string;
  modalidad: string | null;
  motivo_estado?: string | null;
  contacto_nombre: string | null;
  gestionesjj_pacientes: { nombre: string } | null;
};

const COLUMNAS = "id,inicio,estado,modalidad,contacto_nombre,gestionesjj_pacientes(nombre)";
const nombreDe = (c: RawCita) => c.gestionesjj_pacientes?.nombre ?? c.contacto_nombre ?? "Sin nombre";
const sinTildes = (texto: string) => texto.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Botón que abre WhatsApp con la confirmación de la cancelación (null si falta CRON_SECRET). */
export function botonAvisoCancelacion(citaId: string): BotonInline | null {
  const token = tokenCita(citaId);
  return token ? { text: "📲 Avisarle de la cancelación por WhatsApp", url: urlCancelacionPorWhatsApp(token) } : null;
}

/** Aviso a Telegram cuando se cancela una cita desde el panel. */
export async function avisarCitaCancelada(citaId: string) {
  const admin = getSupabaseAdmin();
  if (!admin) return;
  const { data } = await admin
    .from("gestionesjj_citas")
    .select(`${COLUMNAS},motivo_estado`)
    .eq("id", citaId)
    .maybeSingle();
  const cita = data as unknown as RawCita | null;
  if (!cita || cita.estado !== "cancelada") return;
  const boton = botonAvisoCancelacion(cita.id);
  const texto = [
    `❌ <b>Cita cancelada</b> — ${esc(nombreDe(cita))}`,
    `📅 ${esc(fechaHora(cita.inicio))}`,
    cita.motivo_estado ? `📝 ${esc(recortar(cita.motivo_estado, 300))}` : null,
    boton ? "\nToca el botón para confirmarle la cancelación y enviarle el enlace para reprogramar." : null,
  ]
    .filter((linea) => linea !== null)
    .join("\n");
  await notificar("citas_canceladas", texto, { botones: boton ? [[boton]] : [] });
}

/** Tarjeta de una cita con el botón para cancelarla (el aviso por WhatsApp llega al tocarlo). */
export async function enviarTarjetaCancelar(admin: SupabaseClient, chatId: number, citaId: string) {
  const { data } = await admin.from("gestionesjj_citas").select(COLUMNAS).eq("id", citaId).maybeSingle();
  const cita = data as unknown as RawCita | null;
  if (!cita) {
    await enviarMensaje(chatId, "No encontré esa cita.");
    return;
  }
  const activa = cita.estado === "pendiente" || cita.estado === "confirmada";
  const texto = [
    `🗓 Cita de <b>${esc(nombreDe(cita))}</b>`,
    `📅 ${esc(fechaHora(cita.inicio))}`,
    cita.modalidad === "virtual" ? "💻 Virtual" : cita.modalidad === "presencial" ? "🏢 Presencial" : null,
    activa ? "¿La cancelo? Después te doy el botón para avisarle por WhatsApp." : "⚠️ Esta cita ya no está activa.",
  ]
    .filter(Boolean)
    .join("\n");
  const aviso = cita.estado === "cancelada" ? botonAvisoCancelacion(cita.id) : null;
  await enviarMensaje(chatId, texto, {
    botones: activa ? [[{ text: "❌ Sí, cancelar la cita", callback_data: `cita:ca:${cita.id}` }]] : aviso ? [[aviso]] : [],
  });
}

/**
 * Lenguaje natural: «cancelar la cita de Ana», «cancela la sesión de Pedro»,
 * «cancélale la cita a Victoria». Exige «cita» o «sesión» para no chocar con
 * /cancelar (la programación de mensajes). Devuelve el nombre ("" si no lo
 * trae) o null si el mensaje no es un pedido de cancelación.
 */
export function pedidoDeCancelacion(texto: string): string | null {
  const limpio = texto.replace(/[¿?¡!.,]/g, " ").replace(/\s+/g, " ").trim();
  const inicio = sinTildes(limpio).match(
    /^(?:por favor\s+)?(?:cancelar(?:le)?|cancela(?:le)?|anular(?:le)?|anula(?:le)?)\s+(?:(?:la|las|su|sus)\s+)?(?:cita|citas|sesion|sesiones)\b/,
  );
  if (!inicio) return null;
  return limpio
    .slice(inicio[0].length)
    .replace(/^(?:\s*\b(?:de|del|a|al|el|la|paciente|para|proxima|próxima)\b)+/i, "")
    .trim();
}

/** Sin nombre: próximas citas activas para elegir con un toque. */
async function listarProximasCitas(admin: SupabaseClient, chatId: number) {
  const { data } = await admin
    .from("gestionesjj_citas")
    .select(COLUMNAS)
    .gte("inicio", new Date(Date.now() - 2 * 3_600_000).toISOString())
    .in("estado", ["pendiente", "confirmada"])
    .order("inicio", { ascending: true })
    .limit(8);
  const citas = (data ?? []) as unknown as RawCita[];
  if (!citas.length) {
    await enviarMensaje(chatId, "No tienes citas próximas pendientes ni confirmadas.");
    return;
  }
  await enviarMensaje(chatId, "¿Qué cita se canceló? Elige una (o escribe: cancelar la cita de <i>nombre</i>).", {
    botones: citas.map((c) => [
      { text: `${nombreDe(c).split(" ").slice(0, 2).join(" ")} · ${fechaHora(c.inicio)}`.slice(0, 60), callback_data: `cx:ok:${c.id}` },
    ]),
  });
}

/** «/cancelarcita <nombre>»: próximas citas activas del paciente. */
export async function buscarCitaParaCancelar(admin: SupabaseClient, chatId: number, busqueda: string) {
  const termino = normalizarNombre(busqueda);
  if (!termino) {
    await listarProximasCitas(admin, chatId);
    return;
  }
  const { data } = await admin
    .from("gestionesjj_citas")
    .select(COLUMNAS)
    .gte("inicio", new Date(Date.now() - 2 * 3_600_000).toISOString())
    .in("estado", ["pendiente", "confirmada"])
    .order("inicio", { ascending: true })
    .limit(500);
  const palabras = termino.split(" ");
  const candidatas = ((data ?? []) as unknown as RawCita[]).filter((c) => {
    const nombre = normalizarNombre(nombreDe(c));
    return palabras.every((palabra) => nombre.includes(palabra));
  });
  if (!candidatas.length) {
    await enviarMensaje(chatId, `No encontré citas próximas de «${esc(busqueda)}».`);
    return;
  }
  if (candidatas.length === 1) {
    await enviarTarjetaCancelar(admin, chatId, candidatas[0].id);
    return;
  }
  await enviarMensaje(chatId, `Encontré ${candidatas.length} citas próximas. ¿Cuál se canceló?`, {
    botones: candidatas.slice(0, 8).map((c) => [
      { text: `${nombreDe(c).split(" ")[0]} · ${fechaHora(c.inicio)}`.slice(0, 60), callback_data: `cx:ok:${c.id}` },
    ]),
  });
}
