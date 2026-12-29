import type { SupabaseClient } from "@supabase/supabase-js";
import { avisarDatosPendientesDeCitaNueva } from "./datos-pendientes";
import { botonesRechazo, tokenCita, urlConfirmarPorWhatsApp } from "./cita-publica";
import { deshacerReserva, deshacerSolicitud } from "./deshacer-solicitudes";
import { buscarPacienteParaMensaje, enviarTarjetaMensaje, pedidoMensajePaciente } from "./telegram-mensaje-paciente";
import { buscarCitaParaConfirmar, enviarConfirmacionCita, pedidoDeConfirmacion } from "./telegram-confirmar-cita";
import { lineaRegreso, reactivarPacientesDeCita, textoReactivado } from "./pacientes-inactivos";
import { botonAvisoCancelacion, buscarCitaParaCancelar, enviarTarjetaCancelar, pedidoDeCancelacion } from "./telegram-cancelar-cita";
import { buscarCoincidencia, type Coincidencia } from "@/lib/clinica/coincidencias";
import { leerParejasDeSolicitudes, sugerirPareja, type ParejaSolicitud } from "@/lib/clinica/pareja";
import { botonesParejaJuntos, textoParejaSolicitud, identidadParejaPendiente, botonesIdentidadPendiente } from "./telegram-pareja";
import { aplicarZonaDeSolicitud, conZonaSolicitud } from "@/lib/clinica/zona-solicitud";
import { enlaceWhatsApp, textoRecordatorioCita } from "@/lib/clinica/recordatorio";
import { recordatorioConUbicacion, type UbicacionConsultorio } from "@/lib/clinica/ubicacion";
import { mismaHoraQueConsultorio, nombreZona, PAIS_POR_DEFECTO, paisDe, paisPorCodigo, zonaDe } from "@/lib/paises";
import { deleteEvent, type EventoGoogle, getStoredTokens, insertEvent, isGoogleConfigured, listarEventos } from "./google-calendar";
import { bloquePendientesPago, citasSinPagar, contarCitasSinCerrar, marcarPagadaDesdeTelegram } from "./pagos-citas";
import { lineaModalidad, pacientesComparables, pacientesComparablesVerificados, resolverReserva } from "./reservas-google";
import { getSupabaseAdmin } from "./supabase-admin";
import { enviarPruebaWhatsApp } from "./whatsapp-citas";
import { enviarPruebaPagoWhatsApp } from "./whatsapp-pagos";
import { enviarPredicasMes, enviarQuienPredica, pedidoDePredicas } from "./telegram-iglesia";
import {
  anioVigente,
  preguntaCalendarioAcademico,
  responderCalendario,
  textoProximos,
  textoTrimestre,
  type Trimestre,
} from "@/lib/calendario-academico";
import { cargarEventosAcademicos } from "./calendario-academico";
import {
  botonUbicacion,
  buscarPacienteParaDatos,
  enviarEnlaceAgenda,
  enviarEnlacePago,
  enviarEnlaceDatos,
  enviarUbicacion,
  leerUbicacionConsultorio,
  pedidoDeEnlace,
} from "./telegram-enlaces";
import {
  descartarBorrador,
  enviarListaProgramados,
  iniciarProgramacion,
  leerBorrador,
  pideProgramarMensaje,
  procesarCallbackProgramar,
  responderBorrador,
} from "./telegram-mensajes";
import {
  type BotonInline,
  type TelegramConfig,
  comparaSeguro,
  editarMensaje,
  enviarMensaje,
  esc,
  fechaHora,
  fechaLocal,
  hashCodigo,
  hora,
  inicioDiaIso,
  leerConfig,
  recortar,
  telegramApi,
  COMANDOS_BOT,
} from "./telegram";

/**
 * Logica del bot: interpreta cada update que Telegram manda al webhook.
 * Solo el chat privado vinculado puede darle ordenes; cualquier otro chat
 * recibe unicamente la respuesta a /start con un codigo valido.
 */

type Usuario = { id: number; first_name?: string; last_name?: string; username?: string };
type Chat = { id: number; type: string };
type Mensaje = {
  message_id: number;
  chat: Chat;
  from?: Usuario;
  text?: string;
  reply_to_message?: { message_id: number; entities?: { type: string; url?: string }[] };
};
type CallbackQuery = { id: string; from: Usuario; data?: string; message?: { message_id: number; chat: Chat; text?: string } };
export type TelegramUpdate = { update_id: number; message?: Mensaje; callback_query?: CallbackQuery };

export async function procesarUpdate(update: TelegramUpdate) {
  const admin = getSupabaseAdmin();
  if (!admin) return;

  if (update.callback_query) {
    await procesarCallback(admin, update.callback_query);
    return;
  }

  const mensaje = update.message;
  if (!mensaje || mensaje.chat.type !== "private") return;

  const texto = (mensaje.text ?? "").trim();
  const config = await leerConfig();

  // /start <codigo> es lo unico que acepta un chat que todavia no esta vinculado.
  const start = texto.match(/^\/start(?:@\w+)?(?:\s+(\S+))?$/);
  if (start) {
    await procesarStart(admin, config, mensaje, start[1] ?? null);
    return;
  }

  if (!config?.chatId || config.chatId !== mensaje.chat.id) {
    await enviarMensaje(
      mensaje.chat.id,
      "Este bot es privado. Si eres el administrador, vincúlalo desde el panel de GestionesJJ.",
    );
    return;
  }

  const chatId = config.chatId;

  // Programar un mensaje (/programar): mientras hay uno en curso, lo que se
  // escribe es la respuesta al paso. Otro comando lo descarta.
  if (!texto.startsWith("/") && !mensaje.reply_to_message) {
    const borrador = await leerBorrador(admin, chatId);
    if (borrador) {
      await responderBorrador(admin, chatId, borrador, texto);
      return;
    }
    if (pideProgramarMensaje(texto)) {
      // "programa un mensaje a 4000-1234": el numero ya viene.
      await iniciarProgramacion(admin, chatId, texto.match(/\+?\d[\d\s().-]{6,}\d/)?.[0] ?? "");
      return;
    }
  }

  // Responder al pedido de nota de una cita cancelada = guardarla en la bitácora de citas.
  const citaNota = mensaje.reply_to_message ? citaDeNota(mensaje.reply_to_message.entities) : null;
  if (citaNota && texto && !texto.startsWith("/")) {
    await enviarMensaje(chatId, await guardarNotaCancelacion(admin, citaNota, texto), { responderA: mensaje.message_id });
    return;
  }

  // Responder a un aviso de mensaje de estudiante = contestarle.
  if (mensaje.reply_to_message && texto && !texto.startsWith("/")) {
    const respondido = await responderHilo(admin, config, mensaje.reply_to_message.message_id, texto);
    if (respondido !== null) {
      await enviarMensaje(chatId, respondido, { responderA: mensaje.message_id });
      return;
    }
  }

  const comando = texto.match(/^\/(\w+)(?:@\w+)?(?:\s+([\s\S]*))?$/);
  // Predicas primero: "quien predica el martes" no debe caer en la agenda.
  const predicas = comando ? null : pedidoDePredicas(texto);
  if (predicas === "mes") {
    await enviarPredicasMes(admin, chatId, texto);
    return;
  }
  if (predicas === "dia") {
    await enviarQuienPredica(admin, chatId, texto);
    return;
  }
  // "enviar mensaje a Ana", "escríbele a Pedro": boton de WhatsApp con el saludo.
  const mensajeA = comando ? null : pedidoMensajePaciente(texto);
  if (mensajeA !== null) {
    await buscarPacienteParaMensaje(admin, chatId, mensajeA);
    return;
  }
  // Calendario académico antes que la confirmación, los enlaces y la agenda:
  // "confirmar grupos en formación" o "pago de matrícula" no son citas ni PayPal.
  const academico = comando ? null : preguntaCalendarioAcademico(texto);
  if (academico) {
    await enviarMensaje(chatId, responderCalendario(await cargarEventosAcademicos(admin), academico, fechaLocal()));
    return;
  }
  // "cancelar la cita de Ana", "cancela la sesión de Pedro".
  const cancelacion = comando ? null : pedidoDeCancelacion(texto);
  if (cancelacion !== null) {
    await buscarCitaParaCancelar(admin, chatId, cancelacion);
    return;
  }
  // "confirmar Victoria", "confírmale la cita a Ana por WhatsApp".
  const confirmacion = comando ? null : pedidoDeConfirmacion(texto);
  if (confirmacion !== null) {
    await buscarCitaParaConfirmar(admin, chatId, confirmacion);
    return;
  }
  if (!comando && /\b(ubicacion|direccion|como llegar)\b/.test(texto.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""))) {
    await enviarUbicacion(admin, chatId);
    return;
  }
  const pedido = comando ? null : pedidoDeEnlace(texto);
  if (pedido?.tipo === "agenda") {
    await enviarEnlaceAgenda(admin, chatId);
    return;
  }
  if (pedido?.tipo === "pago") {
    await enviarEnlacePago(chatId);
    return;
  }
  if (pedido?.tipo === "datos") {
    await buscarPacienteParaDatos(admin, chatId, pedido.nombre);
    return;
  }
  if (!comando && preguntaPorAgenda(texto)) {
    await enviarMensaje(chatId, await construirAgenda(admin, rangoAgenda(texto)));
    return;
  }
  if (!comando) {
    await enviarMensaje(
      chatId,
      "No entendí ese mensaje. Usa /ayuda para ver lo que puedo hacer, o /nuevo <i>texto</i> para anotarlo como pendiente.",
    );
    return;
  }

  const [, nombre, argumento = ""] = comando;
  const orden = nombre.toLowerCase();
  if (orden === "cancelar") {
    const habia = await descartarBorrador(admin, chatId);
    // Sin programación en curso, /cancelar [nombre] es cancelar una cita.
    if (habia) await enviarMensaje(chatId, "❌ Programación cancelada. Nada se guardó.");
    else await buscarCitaParaCancelar(admin, chatId, argumento);
    return;
  }
  if (orden !== "programar") await descartarBorrador(admin, chatId);
  switch (orden) {
    case "programar":
      await iniciarProgramacion(admin, chatId, argumento);
      return;
    case "programados":
      await enviarListaProgramados(admin, chatId);
      return;
    case "hoy":
    case "resumen":
      {
        const resumen = await construirResumenDiario(admin);
        await enviarMensaje(chatId, resumen.texto, { botones: resumen.botones });
      }
      return;
    case "agenda":
      await enviarMensaje(chatId, await construirAgenda(admin, rangoAgenda(argumento)));
      return;
    case "citas":
      await enviarMensaje(chatId, await textoCitas(admin));
      return;
    case "ubicacion":
    case "direccion":
      await enviarUbicacion(admin, chatId);
      return;
    case "agendar":
    case "enlace":
    case "link":
      await enviarEnlaceAgenda(admin, chatId);
      return;
    case "pago":
    case "pagar":
    case "paypal":
      await enviarEnlacePago(chatId);
      return;
    case "datos":
    case "perfil":
      await buscarPacienteParaDatos(admin, chatId, argumento);
      return;
    case "confirmar":
      await buscarCitaParaConfirmar(admin, chatId, argumento);
      return;
    case "cancelarcita":
      await buscarCitaParaCancelar(admin, chatId, argumento);
      return;
    case "mensaje":
      await buscarPacienteParaMensaje(admin, chatId, argumento);
      return;
    case "solicitudes":
      await enviarSolicitudes(admin, chatId);
      return;
    case "pendientes":
      await enviarPendientes(admin, chatId);
      return;
    case "pagos":
    case "cobros":
      await enviarPendientesPago(admin, chatId);
      return;
    case "nuevo":
      await enviarMensaje(chatId, await crearPendiente(admin, config, argumento.trim()));
      return;
    case "mensajes":
      await enviarMensajesSinLeer(admin, chatId);
      return;
    case "probarwhatsapp":
      await probarWhatsApp(chatId, argumento, config.chatNombre);
      return;
    case "probarpago":
      await probarPagoWhatsApp(chatId, argumento, config.chatNombre);
      return;
    case "calendario":
    case "trimestre":
      await enviarMensaje(chatId, await textoCalendarioComando(admin, argumento));
      return;
    case "predicas":
      await enviarPredicasMes(admin, chatId, argumento);
      return;
    case "quienpredica":
      await enviarQuienPredica(admin, chatId, argumento);
      return;
    case "ayuda":
    case "help":
      // De paso refresca el menu de comandos (asi aparecen los nuevos sin volver a vincular).
      await telegramApi("setMyCommands", { commands: COMANDOS_BOT });
      await enviarMensaje(chatId, textoAyuda());
      return;
    default:
      await enviarMensaje(chatId, "Comando desconocido. Usa /ayuda para ver la lista.");
  }
}

// ============================================================
// Vinculacion
// ============================================================

async function procesarStart(admin: SupabaseClient, config: TelegramConfig | null, mensaje: Mensaje, codigo: string | null) {
  const chatId = mensaje.chat.id;

  if (config?.chatId === chatId) {
    await enviarMensaje(chatId, `¡Hola de nuevo! Este chat ya está vinculado.\n\n${textoAyuda()}`);
    return;
  }

  const valido =
    codigo &&
    config?.codigoHash &&
    config.codigoExpira &&
    new Date(config.codigoExpira).getTime() > Date.now() &&
    comparaSeguro(hashCodigo(codigo), config.codigoHash);

  if (!valido) {
    await enviarMensaje(
      chatId,
      "Este bot es privado. Para vincularlo abre GestionesJJ → <b>Conectar Telegram</b> y usa el enlace que se genera (vence en 15 minutos).",
    );
    return;
  }

  const nombre =
    [mensaje.from?.first_name, mensaje.from?.last_name].filter(Boolean).join(" ") ||
    (mensaje.from?.username ? `@${mensaje.from.username}` : "Telegram");

  const { error } = await admin
    .from("gestionesjj_telegram_config")
    .update({
      chat_id: chatId,
      chat_nombre: nombre,
      vinculado_en: new Date().toISOString(),
      codigo_hash: null,
      codigo_expira: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", 1);

  if (error) {
    await enviarMensaje(chatId, "No se pudo vincular el chat. Intenta generar un enlace nuevo.");
    return;
  }

  await enviarMensaje(
    chatId,
    `✅ <b>Telegram vinculado a GestionesJJ</b>\nHola ${esc(nombre)}, desde ahora te llegarán aquí los avisos de tus apps.\n\n${textoAyuda()}`,
  );
}

async function probarPagoWhatsApp(chatId: number, argumento: string, chatNombre: string | null) {
  const telefono = argumento.trim();
  if (!telefono) {
    await enviarMensaje(
      chatId,
      "🧪 Escribe el número al que mando la confirmación de pago de prueba, por ejemplo:\n/probarpago 5555 1234\n/probarpago +1 305 555 1234\n\n<i>Usa un número distinto al del consultorio: WhatsApp no deja que un número se escriba a sí mismo.</i>",
    );
    return;
  }
  const res = await enviarPruebaPagoWhatsApp(telefono, chatNombre ?? "Hola");
  if (res.ok) {
    await enviarMensaje(
      chatId,
      `✅ <b>Confirmación de pago de prueba enviada</b> a +${esc(res.numero)} (monto y cita de ejemplo). Así la recibirán los pacientes cuando su pago de PayPal se aplique a su cita.`,
    );
    return;
  }
  const pista = /132001|does not exist/i.test(res.error)
    ? "\n\nLa plantilla no se encuentra: revisa que esté <b>aprobada</b> y que el nombre (WHATSAPP_TEMPLATE_PAGO) y el idioma (WHATSAPP_TEMPLATE_IDIOMA, p. ej. es o es_MX) coincidan exactamente."
    : "";
  await enviarMensaje(chatId, `❌ <b>No se pudo enviar la prueba</b>${"numero" in res && res.numero ? ` a +${esc(res.numero)}` : ""}\n<i>${esc(res.error)}</i>${pista}`);
}

async function probarWhatsApp(chatId: number, argumento: string, chatNombre: string | null) {
  const telefono = argumento.trim();
  if (!telefono) {
    await enviarMensaje(
      chatId,
      "🧪 Escribe el número al que mando la prueba, por ejemplo:\n/probarwhatsapp 5555 1234\n/probarwhatsapp +1 305 555 1234\n\n<i>Usa un número distinto al del consultorio: WhatsApp no deja que un número se escriba a sí mismo.</i>",
    );
    return;
  }
  const res = await enviarPruebaWhatsApp(telefono, chatNombre ?? "Hola");
  if (res.ok) {
    await enviarMensaje(
      chatId,
      `✅ <b>Recordatorio de prueba enviado</b> a +${esc(res.numero)}.\nToca <b>Confirmo</b> en ese WhatsApp: si te llega aquí «Respuesta de prueba recibida», las confirmaciones de los pacientes funcionan completas.`,
    );
    return;
  }
  const pista = /132001|does not exist/i.test(res.error)
    ? "\n\nLa plantilla no se encuentra: revisa que esté <b>aprobada</b> y que el nombre (WHATSAPP_TEMPLATE_CITA) y el idioma (WHATSAPP_TEMPLATE_IDIOMA, p. ej. es o es_MX) coincidan exactamente."
    : "";
  await enviarMensaje(chatId, `❌ <b>No se pudo enviar la prueba</b>${res.numero ? ` a +${esc(res.numero)}` : ""}\n<i>${esc(res.error)}</i>${pista}`);
}

/** /calendario [1|2|3 [año]|tema]: trimestre completo, un tema o lo de los próximos 30 días. */
async function textoCalendarioComando(admin: SupabaseClient, argumento: string) {
  const hoy = fechaLocal();
  const eventos = await cargarEventosAcademicos(admin);
  const arg = argumento.trim();
  const numero = arg.match(/^([123])(?:\s+(20\d{2}))?$/);
  if (numero) {
    const anio = numero[2] ? Number(numero[2]) : anioVigente(eventos, hoy);
    return textoTrimestre(eventos, anio, Number(numero[1]) as Trimestre, hoy);
  }
  const pregunta = arg ? preguntaCalendarioAcademico(arg) : null;
  return pregunta ? responderCalendario(eventos, pregunta, hoy) : textoProximos(eventos, hoy);
}

function textoAyuda() {
  return [
    "<b>Lo que puedo hacer</b>",
    "/hoy — resumen del día: agenda, pendientes, solicitudes y mensajes",
    "/agenda — tus citas y compromisos de Google Calendar. Acepta: <i>hoy, mañana, viernes, 15/10, esta semana, próxima semana, 14 días</i>",
    "/citas — citas de los próximos 7 días",
    "/solicitudes — solicitudes de cita con botones para aprobar o rechazar",
    "/pendientes — pendientes vencidos y de los próximos 3 días, con botón ✅ Listo",
    "/nuevo <i>texto</i> — anota un pendiente nuevo",
    "/programar — programa un mensaje de WhatsApp: te pregunto el número, el mensaje y la hora, y a esa hora te llega con el botón para enviarlo",
    "/programados — mensajes programados pendientes, con botón para cancelar",
    "/agendar — enlace de tu página de citas, listo para enviar",
    "/pago — enlace de pago de la consulta (PayPal), listo para enviar",
    "/datos <i>nombre</i> — enlace para que un paciente llene sus datos (con botón de WhatsApp a su número)",
    "/mensaje <i>nombre</i> — botón de WhatsApp para escribirle a un paciente («Buenos días, Ana, te escribo para…»). También: <i>enviar mensaje a Ana</i>",
    "/confirmar <i>nombre</i> — botón para confirmarle por WhatsApp su próxima cita (con enlace para agregarla a su calendario). También: <i>confirmar Victoria</i>; sin nombre te muestro las próximas citas",
    "/cancelarcita <i>nombre</i> — cancela su próxima cita y te doy el botón para avisarle por WhatsApp, con el enlace para reprogramar. También: <i>cancelar la cita de Ana</i>; sin nombre te muestro las próximas citas",
    "/ubicacion — dirección del consultorio con Google Maps y Waze, lista para enviar",
    "/pagos — pacientes con citas sin pagar, con botón para marcarlas pagadas",
    "/mensajes — mensajes de estudiantes sin leer",
    "/probarwhatsapp <i>número</i> — te mando el recordatorio de WhatsApp de prueba a ese número (otro distinto al del consultorio)",
    "/probarpago <i>número</i> — te mando la confirmación de pago por WhatsApp de prueba a ese número",
    "/calendario — calendario académico: lo que viene en 30 días; <i>/calendario 1</i>, <i>2</i> o <i>3</i> para un trimestre completo (<i>/calendario 1 2028</i> para otro año); <i>/calendario parciales</i>",
    "/predicas <i>mes</i> — calendario de prédicas listo para enviar por WhatsApp (ej. /predicas octubre)",
    "/quienpredica <i>cuándo</i> — quién predica y quién cierra: <i>hoy, domingo, martes, fin de semana, 12/10</i>",
    "",
    "💬 Para contestarle a un estudiante, <b>responde</b> (desliza el mensaje) al aviso de su mensaje.",
    "📅 Las reservas de Calendly que lleguen a tu Google Calendar te las mando con botones para vincularlas a un paciente o crearlo.",
    "🗓 También puedes preguntar escribiendo normal: <i>¿qué tengo mañana?</i>, <i>¿tengo compromisos el viernes?</i>",
    "📲 Para confirmarle su cita a un paciente: <i>confirmar Victoria</i> o <i>confírmale la cita a Ana</i>.",
    "❌ Si un paciente cancela: <i>cancelar la cita de Ana</i> (o /cancelarcita Ana).",
    "💬 Para escribirle a un paciente: <i>enviar mensaje a Ana</i> o <i>escríbele a Pedro</i>.",
    "🎓 Calendario académico: <i>¿cuándo comienzan las clases del primer trimestre?</i>, <i>¿cuándo son los parciales?</i>, <i>extraordinarias del tercer trimestre</i>, <i>¿hay clases el 15/09?</i>",
    "⛪ O sobre la iglesia: <i>quiero las prédicas de octubre</i>, <i>¿quién predica este fin de semana?</i>, <i>¿quién predica el martes?</i>",
  ].join("\n");
}

// ============================================================
// Resumen del dia
// ============================================================

type RawCita = {
  id: string;
  paciente_id?: string | null;
  inicio: string;
  estado: string;
  modalidad: string | null;
  motivo: string | null;
  contacto_nombre: string | null;
  contacto_telefono: string | null;
  gestionesjj_pacientes: { nombre: string; telefono: string | null; pais: string | null; zona_horaria: string | null } | null;
};

async function citasEntre(admin: SupabaseClient, desdeIso: string, hastaIso: string) {
  const { data } = await admin
    .from("gestionesjj_citas")
    .select("id,paciente_id,inicio,estado,modalidad,motivo,contacto_nombre,contacto_telefono,gestionesjj_pacientes(nombre,telefono,pais,zona_horaria)")
    .gte("inicio", desdeIso)
    .lt("inicio", hastaIso)
    .in("estado", ["pendiente", "confirmada"])
    .order("inicio")
    .limit(40);
  return (data ?? []) as unknown as RawCita[];
}

function nombreCita(cita: RawCita) {
  return cita.gestionesjj_pacientes?.nombre ?? cita.contacto_nombre ?? "Paciente";
}

/** Boton de Telegram que abre WhatsApp con el recordatorio listo para el paciente. */
function ubicacionPaciente(cita: RawCita) {
  const telefono = cita.gestionesjj_pacientes?.telefono ?? cita.contacto_telefono;
  const datos = { pais: cita.gestionesjj_pacientes?.pais, zonaHoraria: cita.gestionesjj_pacientes?.zona_horaria, telefono };
  return { telefono, pais: paisDe(datos), zona: zonaDe(datos) };
}

/** Boton de Telegram que abre WhatsApp con el recordatorio listo para el paciente (en su hora). */
function botonWhatsAppCita(cita: RawCita, etiqueta: string): BotonInline | null {
  const { telefono, pais, zona } = ubicacionPaciente(cita);
  if (!telefono) return null;
  const mensaje = textoRecordatorioCita(nombreCita(cita), cita.inicio, zona);
  return { text: etiqueta, url: enlaceWhatsApp(telefono, mensaje, pais) };
}

/** Botón de WhatsApp con el recordatorio de la cita y la ubicación del consultorio (null sin teléfono o sin dirección). */
function botonRecordatorioConUbicacion(cita: RawCita, ubicacion: UbicacionConsultorio): BotonInline | null {
  const { telefono, pais, zona } = ubicacionPaciente(cita);
  if (!telefono) return null;
  const mensaje = recordatorioConUbicacion(textoRecordatorioCita(nombreCita(cita), cita.inicio, zona), ubicacion);
  return mensaje ? { text: "📍 Mandarle recordatorio con ubicación", url: enlaceWhatsApp(telefono, mensaje, pais) } : null;
}

/** "🌎 🇪🇸 España · su hora: 11:00 p. m." para pacientes fuera de Guatemala (null si es de Guatemala). */
function lineaPaisCita(cita: RawCita) {
  const { pais, zona } = ubicacionPaciente(cita);
  if (pais === PAIS_POR_DEFECTO) return null;
  const info = paisPorCodigo(pais);
  const suHora = mismaHoraQueConsultorio(zona, cita.inicio)
    ? ""
    : ` · su hora: ${new Intl.DateTimeFormat("es-GT", { timeZone: zona, hour: "numeric", minute: "2-digit" }).format(new Date(cita.inicio))} (${nombreZona(zona)})`;
  return `🌎 ${info.bandera} ${esc(info.nombre)}${esc(suHora)}`;
}

type RawItem = {
  id: string;
  titulo: string;
  estado: string;
  prioridad: string;
  fecha_limite: string | null;
  gestionesjj_pendientes_tableros: { nombre: string; archivado: boolean } | null;
};

async function pendientesProximos(admin: SupabaseClient, hastaYmd: string) {
  const { data } = await admin
    .from("gestionesjj_pendientes_items")
    .select("id,titulo,estado,prioridad,fecha_limite,gestionesjj_pendientes_tableros(nombre,archivado)")
    .is("item_padre_id", null)
    .neq("estado", "listo")
    .not("fecha_limite", "is", null)
    .lte("fecha_limite", hastaYmd)
    .order("fecha_limite")
    .limit(60);
  return ((data ?? []) as unknown as RawItem[]).filter((item) => !item.gestionesjj_pendientes_tableros?.archivado);
}

async function contar(consulta: PromiseLike<{ count: number | null }>) {
  const { count } = await consulta;
  return count ?? 0;
}

export async function construirResumenDiario(admin: SupabaseClient): Promise<{ texto: string; botones: BotonInline[][] }> {
  const hoy = fechaLocal();
  const manana = fechaLocal(1);

  const [citas, pendientes, solicitudesCita, mensajes, solicitudesCurso, sinPagar, sinCerrar] = await Promise.all([
    citasEntre(admin, inicioDiaIso(hoy), inicioDiaIso(manana)),
    pendientesProximos(admin, hoy),
    contar(
      admin
        .from("gestionesjj_solicitudes_cita")
        .select("id", { count: "exact", head: true })
        .eq("estado", "pendiente")
        .gte("inicio", new Date().toISOString()),
    ),
    contar(
      admin
        .from("gestionesjj_estudiante_mensajes")
        .select("id", { count: "exact", head: true })
        .eq("remitente", "estudiante")
        .eq("leido_docente", false),
    ),
    contar(
      admin.from("gestionesjj_curso_solicitudes").select("id", { count: "exact", head: true }).eq("estado", "pendiente"),
    ),
    citasSinPagar(admin),
    contarCitasSinCerrar(admin),
  ]);

  const fechaTexto = new Intl.DateTimeFormat("es-GT", {
    timeZone: "America/Guatemala",
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date());

  const lineas = [`☀️ <b>Resumen de hoy</b> — ${esc(fechaTexto)}`, ""];

  const { eventos: compromisos } = await eventosGoogleSinCitas(inicioDiaIso(hoy), inicioDiaIso(manana));
  lineas.push(`🗓 <b>Agenda de hoy</b> — ${citas.length} cita(s), ${compromisos.length} compromiso(s)`);
  const agendaHoy = [
    ...citas.map((cita) => ({
      orden: Date.parse(cita.inicio),
      texto: `• ${hora(cita.inicio)} 🩺 ${esc(nombreCita(cita))}${cita.modalidad === "virtual" ? " (virtual)" : ""}`,
    })),
    ...compromisos.map((evento) => ({ orden: Date.parse(evento.inicio), texto: `• ${lineaEvento(evento)}` })),
  ].sort((a, b) => a.orden - b.orden);
  if (agendaHoy.length === 0) lineas.push("Día libre: sin citas ni compromisos.");
  for (const item of agendaHoy) lineas.push(item.texto);

  const vencidos = pendientes.filter((item) => item.fecha_limite! < hoy);
  const deHoy = pendientes.filter((item) => item.fecha_limite === hoy);
  lineas.push("", `✅ <b>Pendientes</b>: ${deHoy.length} vencen hoy, ${vencidos.length} vencidos`);
  for (const item of [...vencidos, ...deHoy].slice(0, 8)) {
    lineas.push(`• ${item.fecha_limite! < hoy ? "🔴" : "🟠"} ${esc(item.titulo)}`);
  }

  const pagos = bloquePendientesPago(sinPagar, 4);
  if (pagos.pacientes > 0) {
    lineas.push("", `💵 <b>Pendientes de pago</b> — ${pagos.pacientes} paciente(s), ${sinPagar.length} cita(s), ${esc(pagos.total)} → /pagos`);
    lineas.push(...pagos.lineas.slice(0, 8));
  }

  const avisos: string[] = [];
  if (sinCerrar) avisos.push(`• ${sinCerrar} cita(s) pasadas sin cerrar: márcalas atendidas o no asistió en la Clínica`);
  if (solicitudesCita) avisos.push(`• ${solicitudesCita} solicitud(es) de cita por aprobar → /solicitudes`);
  if (mensajes) avisos.push(`• ${mensajes} mensaje(s) de estudiantes sin leer → /mensajes`);
  if (solicitudesCurso) avisos.push(`• ${solicitudesCurso} solicitud(es) de inscripción a cursos por revisar`);
  if (avisos.length) lineas.push("", "📬 <b>Por atender</b>", ...avisos);

  // Un boton por cita de hoy para mandarle el recordatorio al paciente por WhatsApp.
  const botones = citas
    .slice(0, 8)
    .map((cita) => botonWhatsAppCita(cita, `📲 Recordar a ${nombreCita(cita).split(" ")[0]} (${hora(cita.inicio)})`))
    .filter((boton): boton is BotonInline => boton !== null)
    .map((boton) => [boton]);
  if (botones.length) lineas.push("", "<i>Toca un botón para mandarle el recordatorio por WhatsApp.</i>");

  return { texto: lineas.join("\n"), botones: [...botones, ...pagos.botones] };
}

// ============================================================
// Recordatorio antes de cada cita
// ============================================================

export const ANTICIPACION_RECORDATORIO_MIN = 60;

/**
 * Avisa al owner de las citas que empiezan dentro de la proxima hora. Lo
 * dispara pg_cron cada 10 minutos (migracion 034). Cada cita se avisa una
 * sola vez por horario: si se reprograma, se vuelve a avisar.
 */
export async function enviarRecordatoriosCitas(admin: SupabaseClient, config: TelegramConfig) {
  if (!config.chatId || !config.preferencias.citas_recordatorio) return 0;

  const ahora = Date.now();
  const citas = await citasEntre(
    admin,
    new Date(ahora).toISOString(),
    new Date(ahora + ANTICIPACION_RECORDATORIO_MIN * 60_000).toISOString(),
  );

  // Citas cuya solicitud pidió la ubicación del consultorio (presenciales).
  const pidieronUbicacion = new Set<string>();
  if (citas.some((c) => c.modalidad !== "virtual")) {
    const { data } = await admin
      .from("gestionesjj_solicitudes_cita")
      .select("cita_id")
      .in("cita_id", citas.map((c) => c.id))
      .eq("necesita_ubicacion", true);
    for (const fila of (data ?? []) as { cita_id: string | null }[]) if (fila.cita_id) pidieronUbicacion.add(fila.cita_id);
  }
  let ubicacion: UbicacionConsultorio | undefined;

  let enviados = 0;
  for (const cita of citas) {
    // Se registra antes de enviar: si dos ejecuciones se cruzan, solo una gana.
    const { data: registrado } = await admin
      .from("gestionesjj_telegram_recordatorios")
      .upsert({ cita_id: cita.id, inicio: cita.inicio }, { onConflict: "cita_id,inicio", ignoreDuplicates: true })
      .select("cita_id");
    if (!registrado?.length) continue;

    const minutos = Math.max(1, Math.round((new Date(cita.inicio).getTime() - ahora) / 60_000));
    const texto = [
      `⏰ <b>Cita en ${minutos} min</b> — ${esc(hora(cita.inicio))}`,
      `👤 ${esc(nombreCita(cita))}${cita.modalidad === "virtual" ? " · 💻 virtual" : ""}${cita.estado === "pendiente" ? " · <i>por confirmar</i>" : ""}`,
      lineaPaisCita(cita),
      // Paciente que vuelve después de 3 meses o más sin sesión.
      await lineaRegreso(admin, cita.paciente_id ?? null, cita.inicio).catch(() => null),
      cita.motivo ? `📝 ${esc(recortar(cita.motivo, 300))}` : null,
    ]
      .filter((linea) => linea !== null)
      .join("\n");

    const boton = botonWhatsAppCita(cita, "📲 Mandarle recordatorio por WhatsApp");
    const botones: BotonInline[][] = boton ? [[boton]] : [];
    botones.push([{ text: "❌ Cancelada", callback_data: `cita:ca:${cita.id}` }]);
    // Si al agendar pidió la dirección: también el recordatorio con la ubicación.
    if (pidieronUbicacion.has(cita.id)) {
      ubicacion ??= await leerUbicacionConsultorio(admin);
      const conUbicacion = botonRecordatorioConUbicacion(cita, ubicacion);
      if (conUbicacion) botones.push([conUbicacion]);
    }
    const res = await enviarMensaje(
      config.chatId,
      pidieronUbicacion.has(cita.id) ? `${texto}\n📍 <b>Pidió la ubicación</b> al agendar.` : texto,
      { botones },
    );
    if (res.ok) enviados += 1;
  }
  return enviados;
}

/**
 * Avisa de los compromisos de Google Calendar (de cualquier calendario
 * visible) que empiezan dentro de la proxima hora. Se omiten los de todo el
 * dia y las citas que creo la propia app (esas ya tienen su recordatorio).
 * Cada evento se avisa una vez por horario: si se mueve, se vuelve a avisar.
 */
export async function enviarRecordatoriosGoogle(admin: SupabaseClient, config: TelegramConfig) {
  if (!config.chatId || !config.preferencias.google_recordatorio) return 0;

  const ahora = Date.now();
  const { eventos, conectado } = await eventosGoogleSinCitas(
    new Date(ahora).toISOString(),
    new Date(ahora + ANTICIPACION_RECORDATORIO_MIN * 60_000).toISOString(),
  );
  if (!conectado) return 0;

  let enviados = 0;
  const vistos = new Set<string>();
  for (const evento of eventos) {
    // Solo los que todavia no empiezan (listarEventos tambien trae los que ya estan en curso).
    if (evento.todoElDia || Date.parse(evento.inicio) <= ahora) continue;
    // Una invitacion puede aparecer en dos calendarios con el mismo id: un solo aviso.
    const unico = `${evento.id}|${Date.parse(evento.inicio)}`;
    if (vistos.has(unico)) continue;
    vistos.add(unico);

    const { data: registrado } = await admin
      .from("gestionesjj_telegram_recordatorios_google")
      .upsert(
        { evento_clave: `${evento.calendarioId}:${evento.id}`, inicio: new Date(evento.inicio).toISOString() },
        { onConflict: "evento_clave,inicio", ignoreDuplicates: true },
      )
      .select("evento_clave");
    if (!registrado?.length) continue;

    const minutos = Math.max(1, Math.round((Date.parse(evento.inicio) - ahora) / 60_000));
    const texto = [
      `⏰ <b>Compromiso en ${minutos} min</b> — ${esc(hora(evento.inicio))}–${esc(hora(evento.fin))}`,
      `📅 ${esc(evento.titulo)}${evento.calendarioPrincipal ? "" : ` <i>(${esc(evento.calendario)})</i>`}`,
      evento.ubicacion ? `📍 ${esc(recortar(evento.ubicacion, 200))}` : null,
    ]
      .filter((linea) => linea !== null)
      .join("\n");

    const botones = evento.videollamada ? [[{ text: "🎥 Unirse a la videollamada", url: evento.videollamada }]] : undefined;
    const res = await enviarMensaje(config.chatId, texto, botones ? { botones } : undefined);
    if (res.ok) enviados += 1;
  }
  return enviados;
}

// ============================================================
// Agenda: citas de la clinica + compromisos de Google Calendar
// ============================================================

const ZONA_GT = "America/Guatemala";
const NOMBRES_DIA = ["domingo", "lunes", "martes", "miercoles", "jueves", "viernes", "sabado"];

type RangoAgenda = { desde: string; dias: number; titulo: string };

function normalizar(texto: string) {
  return texto.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

function sumarDias(ymd: string, dias: number) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: ZONA_GT }).format(
    new Date(Date.parse(`${ymd}T12:00:00-06:00`) + dias * 86_400_000),
  );
}

function diaSemana(ymd: string) {
  // Mediodia de Guatemala (18:00 UTC) cae el mismo dia en UTC.
  return new Date(`${ymd}T12:00:00-06:00`).getUTCDay();
}

/** true si un mensaje libre parece una pregunta por la agenda. */
export function preguntaPorAgenda(texto: string) {
  return /\b(agenda|compromisos?|citas?|calendario|eventos?|ocupad[oa]s?|libre|que tengo|tengo algo|reuniones?)\b/.test(
    normalizar(texto),
  );
}

/**
 * Interpreta el periodo pedido: "hoy", "manana", "pasado manana", un dia de
 * la semana, "15/10", "esta semana", "proxima semana", "este mes" o "N dias".
 * Sin nada reconocible: los proximos 7 dias.
 */
export function rangoAgenda(texto: string): RangoAgenda {
  const t = normalizar(texto).trim();
  const hoy = fechaLocal();

  if (/pasado manana/.test(t)) return { desde: sumarDias(hoy, 2), dias: 1, titulo: "pasado mañana" };
  if (/\bhoy\b/.test(t)) return { desde: hoy, dias: 1, titulo: "hoy" };
  if (/\bmanana\b/.test(t)) return { desde: sumarDias(hoy, 1), dias: 1, titulo: "mañana" };

  const dow = diaSemana(hoy);
  if (/(proxima|siguiente) semana|semana (que viene|entrante)/.test(t)) {
    const hastaLunes = ((8 - dow) % 7) || 7;
    return { desde: sumarDias(hoy, hastaLunes), dias: 7, titulo: "la próxima semana" };
  }
  if (/\bsemana\b/.test(t)) return { desde: hoy, dias: dow === 0 ? 1 : 8 - dow, titulo: "esta semana" };
  if (/\bmes\b/.test(t)) return { desde: hoy, dias: 30, titulo: "los próximos 30 días" };

  const fecha = t.match(/\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?\b/);
  if (fecha) {
    const [, d, m, a] = fecha;
    const anioActual = Number(hoy.slice(0, 4));
    let anio = a ? Number(a.length === 2 ? `20${a}` : a) : anioActual;
    let ymd = `${anio}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
    if (!a && ymd < hoy) {
      anio += 1;
      ymd = `${anio}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
    }
    if (!Number.isNaN(Date.parse(`${ymd}T12:00:00-06:00`))) return { desde: ymd, dias: 1, titulo: `el ${d}/${m}` };
  }

  const indiceDia = NOMBRES_DIA.findIndex((nombre) => new RegExp(`\\b${nombre}\\b`).test(t));
  if (indiceDia >= 0) {
    const faltan = (indiceDia - dow + 7) % 7;
    const nombre = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"][indiceDia];
    return { desde: sumarDias(hoy, faltan), dias: 1, titulo: faltan === 0 ? "hoy" : `el ${nombre}` };
  }

  const numero = t.match(/\b(\d{1,2})\s*dias?\b/) ?? t.match(/^(\d{1,2})$/);
  if (numero) {
    const dias = Math.min(Math.max(Number(numero[1]), 1), 60);
    return { desde: hoy, dias, titulo: `los próximos ${dias} días` };
  }

  return { desde: hoy, dias: 7, titulo: "los próximos 7 días" };
}

/** Eventos de Google que NO son citas de la clinica (esas ya salen de la BD). */
async function eventosGoogleSinCitas(desdeIso: string, hastaIso: string) {
  if (!isGoogleConfigured()) return { eventos: [] as EventoGoogle[], conectado: false };
  const tokens = await getStoredTokens();
  if (!tokens || tokens.estado !== "conectado") return { eventos: [] as EventoGoogle[], conectado: false };
  const { eventos, error } = await listarEventos(desdeIso, hastaIso);
  return { eventos: eventos.filter((e) => !e.gestionesId), conectado: !error };
}

function lineaEvento(evento: EventoGoogle) {
  const horario = evento.todoElDia ? "Todo el día" : `${hora(evento.inicio)}–${hora(evento.fin)}`;
  const calendario = evento.calendarioPrincipal ? "" : ` <i>(${esc(evento.calendario)})</i>`;
  const lugar = evento.ubicacion ? ` · 📍 ${esc(recortar(evento.ubicacion, 60))}` : "";
  return `${horario} 📅 ${esc(evento.titulo)}${calendario}${lugar}`;
}

export async function construirAgenda(admin: SupabaseClient, rango: RangoAgenda) {
  const desdeIso = inicioDiaIso(rango.desde);
  const hastaIso = inicioDiaIso(sumarDias(rango.desde, rango.dias));

  const [citas, google] = await Promise.all([citasEntre(admin, desdeIso, hastaIso), eventosGoogleSinCitas(desdeIso, hastaIso)]);

  const items = [
    ...citas.map((cita) => ({
      inicio: cita.inicio,
      texto: `${hora(cita.inicio)} 🩺 ${esc(nombreCita(cita))}${cita.modalidad === "virtual" ? " (virtual)" : ""}${cita.estado === "pendiente" ? " <i>por confirmar</i>" : ""}`,
    })),
    ...google.eventos.map((evento) => ({
      // Un evento de varios dias que empezo antes se muestra desde el primer dia pedido.
      inicio: Date.parse(evento.inicio) < Date.parse(desdeIso) ? desdeIso : evento.inicio,
      texto: lineaEvento(evento),
    })),
  ].sort((a, b) => Date.parse(a.inicio) - Date.parse(b.inicio));

  const avisoGoogle = google.conectado
    ? ""
    : "\n\n<i>Google Calendar no está conectado: solo se muestran las citas de la clínica.</i>";

  if (items.length === 0) {
    return `🗓 No tienes citas ni compromisos ${esc(rango.titulo)}.${avisoGoogle}`;
  }

  const formatoDia = new Intl.DateTimeFormat("es-GT", { timeZone: ZONA_GT, weekday: "long", day: "numeric", month: "long" });
  const lineas = [`🗓 <b>Tu agenda ${esc(rango.titulo)}</b> (${items.length})`];
  let diaActual = "";
  for (const item of items) {
    const dia = formatoDia.format(new Date(item.inicio));
    if (dia !== diaActual) {
      diaActual = dia;
      lineas.push("", `<b>${esc(dia.charAt(0).toUpperCase() + dia.slice(1))}</b>`);
    }
    lineas.push(`• ${item.texto}`);
  }
  return recortar(lineas.join("\n") + avisoGoogle);
}

// ============================================================
// Citas
// ============================================================

async function textoCitas(admin: SupabaseClient) {
  const hoy = fechaLocal();
  const citas = await citasEntre(admin, inicioDiaIso(hoy), inicioDiaIso(fechaLocal(7)));
  if (citas.length === 0) return "🗓 No tienes citas en los próximos 7 días.";
  return [
    `🗓 <b>Citas de los próximos 7 días (${citas.length})</b>`,
    ...citas.map(
      (cita) =>
        `• ${esc(fechaHora(cita.inicio))} — ${esc(nombreCita(cita))}${cita.estado === "pendiente" ? " <i>(por confirmar)</i>" : ""}`,
    ),
    "",
    "<i>¿Alguien canceló? /cancelarcita nombre</i>",
  ].join("\n");
}

type RawSolicitud = {
  id: string;
  nombre: string;
  telefono: string;
  email: string | null;
  motivo: string | null;
  inicio: string;
  estado: string;
  ya_es_paciente: boolean;
  primera_sesion: boolean;
  dar_seguimiento: boolean;
  modalidad?: string | null;
  necesita_ubicacion?: boolean | null;
  /** Zona que eligió en /agendar (migración 082; se lee aparte con conZonaSolicitud). */
  zona_horaria?: string | null;
};

export const COLUMNAS_SOLICITUD =
  "nombre,telefono,email,motivo,inicio,ya_es_paciente,primera_sesion,dar_seguimiento,modalidad,necesita_ubicacion";

/** Fila extra de botones con "Enviarle la ubicacion" si la persona la pidio (vacia si no). */
export async function botonesUbicacionSolicitud(admin: SupabaseClient, sol: { nombre: string; telefono: string; necesita_ubicacion?: boolean | null }) {
  if (!sol.necesita_ubicacion) return [] as BotonInline[][];
  const boton = botonUbicacion(await leerUbicacionConsultorio(admin), { nombre: sol.nombre, telefono: sol.telefono });
  return boton ? [[boton]] : [];
}

/** "🌎 Su hora: 9:00 a. m. (Estados Unidos, Centro…)" si agendó desde otra zona (null si no). */
function lineaZonaSolicitud(inicio: string, zona?: string | null) {
  if (!zona || mismaHoraQueConsultorio(zona, inicio)) return null;
  try {
    const suHora = new Intl.DateTimeFormat("es-GT", { timeZone: zona, weekday: "short", hour: "numeric", minute: "2-digit" }).format(new Date(inicio));
    return `🌎 Su hora: ${esc(suHora)} (${esc(nombreZona(zona))})`;
  } catch {
    return null;
  }
}

export function textoSolicitudCita(sol: Omit<RawSolicitud, "id" | "estado">, coincidencia?: Coincidencia | null) {
  const etiquetas = [
    sol.ya_es_paciente ? "ya es paciente" : null,
    sol.primera_sesion ? "primera sesión" : null,
  ].filter(Boolean);
  return [
    "🩺 <b>Nueva solicitud de cita</b>",
    `<b>${esc(sol.nombre)}</b>${etiquetas.length ? ` (${etiquetas.join(", ")})` : ""}`,
    `📅 ${esc(fechaHora(sol.inicio))}`,
    lineaZonaSolicitud(sol.inicio, sol.zona_horaria),
    lineaModalidad(sol.modalidad),
    `📞 ${esc(sol.telefono)}${sol.email ? ` · ${esc(sol.email)}` : ""}`,
    sol.necesita_ubicacion ? "📍 <b>Solicitó la ubicación</b> — envíasela con el botón de abajo." : null,
    sol.dar_seguimiento ? "🔁 <b>Seguimiento a la sesión anterior</b>" : null,
    sol.motivo
      ? `📝 ${esc(recortar(sol.motivo, 600))}`
      : sol.dar_seguimiento
        ? null
        : "⚠️ <b>No llenó el motivo de consulta</b> (¿Qué te gustaría abordar?)",
    coincidencia === undefined
      ? null
      : coincidencia
        ? `\n🔎 <b>Parece ser ${esc(coincidencia.paciente.nombre)}</b> (mismo ${coincidencia.por})`
        : "\n🔎 No coincide con ningún paciente registrado.",
  ]
    .filter((linea) => linea !== null)
    .join("\n");
}

const botonDeshacerSolicitud = (id: string): BotonInline[] => [{ text: "↩️ Deshacer", callback_data: `sol:dz:${id}` }];

export function botonesSolicitudCita(
  solicitudId: string,
  coincidencia?: Coincidencia | null,
  extra: BotonInline[][] = [],
): BotonInline[][] {
  if (coincidencia) {
    return [
      [{ text: `✅ Aprobar: es ${coincidencia.paciente.nombre.split(" ")[0]}`, callback_data: `sol:vp:${solicitudId}` }],
      [{ text: "➕ Aprobar como paciente nuevo", callback_data: `sol:ap:${solicitudId}` }],
      [{ text: "❌ Rechazar", callback_data: `sol:re:${solicitudId}` }],
      ...extra,
    ];
  }
  return [
    [
      { text: "✅ Aprobar (paciente nuevo)", callback_data: `sol:ap:${solicitudId}` },
      { text: "❌ Rechazar", callback_data: `sol:re:${solicitudId}` },
    ],
    ...extra,
  ];
}

/** Tarjeta de una solicitud (texto y botones), también si es de terapia de pareja. */
export async function tarjetaSolicitud(
  admin: SupabaseClient,
  id: string,
  sol: Omit<RawSolicitud, "id" | "estado">,
  parejaLeida?: ParejaSolicitud | null,
): Promise<{ texto: string; botones: BotonInline[][] }> {
  const parejasLeidas = parejaLeida === undefined ? await leerParejasDeSolicitudes(admin, [id]) : null;
  const pareja = parejasLeidas ? parejasLeidas.get(id) ?? null : parejaLeida;
  const ubicacion = await botonesUbicacionSolicitud(admin, sol);
  if (parejasLeidas?.lecturaIncompleta) {
    return { texto: `${textoSolicitudCita(sol)}\n⚠️ No se pudieron verificar los datos de pareja. Reintenta desde el panel.`, botones: botonesIdentidadPendiente(id, ubicacion) };
  }
  const pacientes = pareja ? await pacientesComparablesVerificados(admin) : await pacientesComparables(admin);
  if (!pacientes) {
    return { texto: `${textoSolicitudCita(sol)}\n⚠️ No se pudieron verificar las identidades. Reintenta desde el panel.`, botones: botonesIdentidadPendiente(id, ubicacion) };
  }
  if (!pareja) {
    const coincidencia = buscarCoincidencia(pacientes, sol);
    return { texto: textoSolicitudCita(sol, coincidencia), botones: botonesSolicitudCita(id, coincidencia, ubicacion) };
  }
  const sugerencia = await sugerirPareja(admin, pacientes, sol, pareja);
  return {
    texto: `${textoSolicitudCita(sol, sugerencia.revisarSolicitante ? undefined : sugerencia.solicitante)}\n${textoParejaSolicitud(sol, pareja, sugerencia)}`,
    botones:
      identidadParejaPendiente(pareja, sugerencia)
        ? botonesIdentidadPendiente(id, ubicacion)
        : pareja.modo === "juntos"
        ? botonesParejaJuntos(id, sol, pareja, sugerencia, ubicacion)
        : botonesSolicitudCita(id, sugerencia.solicitante, ubicacion),
  };
}

async function enviarSolicitudes(admin: SupabaseClient, chatId: number) {
  const { data } = await admin
    .from("gestionesjj_solicitudes_cita")
    .select(`id,estado,${COLUMNAS_SOLICITUD}`)
    .eq("estado", "pendiente")
    .gte("inicio", new Date().toISOString())
    .order("inicio")
    .limit(10);
  const solicitudes = (data ?? []) as RawSolicitud[];

  if (solicitudes.length === 0) {
    await enviarMensaje(chatId, "🩺 No hay solicitudes de cita por aprobar.");
    return;
  }
  const parejas = await leerParejasDeSolicitudes(admin, solicitudes.map((s) => s.id));
  for (const sol of solicitudes) {
    const { texto, botones } = await tarjetaSolicitud(admin, sol.id, sol, parejas.lecturaIncompleta ? undefined : parejas.get(sol.id) ?? null);
    await enviarMensaje(chatId, texto, { botones });
  }
}

/** Crea el evento de Google Calendar de una cita recien aprobada (si esta conectado). */
// ============================================================
// Cita cancelada desde el recordatorio (botón «❌ Cancelada»)
// ============================================================

const URL_NOTA_CITA = "https://www.juanjreyes.org/admin?cita=";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Id de la cita escondido en el enlace del pedido de nota (null si el mensaje respondido no es uno de esos). */
function citaDeNota(entidades: { type: string; url?: string }[] | undefined) {
  for (const e of entidades ?? []) {
    if (e.type !== "text_link" || !e.url?.startsWith(URL_NOTA_CITA)) continue;
    const id = e.url.slice(URL_NOTA_CITA.length);
    if (UUID_RE.test(id)) return id;
  }
  return null;
}

async function procesarCallbackCita(
  admin: SupabaseClient,
  chatId: number,
  messageId: number,
  accion: string,
  id: string,
  textoActual: string,
  responder: (text: string) => Promise<unknown>,
) {
  const { data } = await admin
    .from("gestionesjj_citas")
    .select("id,estado,gcal_event_id,contacto_nombre,gestionesjj_pacientes(nombre)")
    .eq("id", id)
    .maybeSingle();
  const cita = data as unknown as {
    id: string;
    estado: string;
    gcal_event_id: string | null;
    contacto_nombre: string | null;
    gestionesjj_pacientes: { nombre: string } | null;
  } | null;
  if (!cita) {
    await responder("La cita ya no existe.");
    return;
  }
  const nombre = cita.gestionesjj_pacientes?.nombre ?? cita.contacto_nombre ?? "Paciente";
  // El texto original del aviso, sin la marca de un cambio anterior.
  const base = esc(textoActual.split("\n\n❌")[0].split("\n\n↩️")[0].replace(/\n¿La cancelo\?.*$/, ""));

  if (accion === "ca") {
    const { data: cambiadas } = await admin
      .from("gestionesjj_citas")
      .update({ estado: "cancelada" })
      .eq("id", id)
      .in("estado", ["pendiente", "confirmada"])
      .select("id");
    if (!cambiadas?.length) {
      await responder("La cita ya no está activa.");
      return;
    }
    await responder("Cita cancelada.");
    if (cita.gcal_event_id) {
      const { error } = await deleteEvent(cita.gcal_event_id);
      if (!error) await admin.from("gestionesjj_citas").update({ gcal_event_id: null, gcal_sync_status: "pendiente" }).eq("id", id);
    }
    const aviso = botonAvisoCancelacion(id);
    await editarMensaje(
      chatId,
      messageId,
      `${base}\n\n❌ <b>Cancelada</b>${aviso ? "\n📲 Avísale por WhatsApp: el mensaje confirma la cancelación y lleva el enlace para reprogramar." : ""}`,
      [...(aviso ? [[aviso]] : []), [{ text: "↩️ Deshacer", callback_data: `cita:dz:${id}` }]],
    );
    await enviarMensaje(
      chatId,
      `✍️ ¿Quieres anotar algo sobre la cancelación de <a href="${URL_NOTA_CITA}${id}">${esc(nombre)}</a>? Responde a este mensaje y lo guardo en su bitácora de citas (es opcional).`,
      { forzarRespuesta: "Ej. avisó a última hora por WhatsApp" },
    );
    return;
  }

  // Deshacer: vuelve a confirmada y a Google Calendar.
  const { data: cambiadas } = await admin
    .from("gestionesjj_citas")
    .update({ estado: "confirmada", motivo_estado: null })
    .eq("id", id)
    .eq("estado", "cancelada")
    .select("id");
  if (!cambiadas?.length) {
    await responder("La cita ya no está cancelada.");
    return;
  }
  await responder("Cancelación deshecha.");
  await sincronizarCitaGoogle(admin, id).catch(() => undefined);
  await editarMensaje(chatId, messageId, `${base}\n\n↩️ <i>Cancelación deshecha: la cita sigue en tu agenda.</i>`, [
    [{ text: "❌ Cancelada", callback_data: `cita:ca:${id}` }],
  ]);
}

/** «🛑 Cancelar este seguimiento» / «↩️ Deshacer» en el aviso de evaluación pendiente. */
async function procesarCallbackSeguimiento(
  admin: SupabaseClient,
  chatId: number,
  messageId: number,
  activar: boolean,
  id: string,
  textoActual: string,
  responder: (text: string) => Promise<unknown>,
) {
  const { data } = await admin
    .from("gestionesjj_evaluacion_seguimientos")
    .update(activar ? { activo: true, intentos: 0, error: null } : { activo: false, pendiente_evaluacion_id: null, pendiente_tipo: null })
    .eq("id", id)
    .select("id");
  if (!data?.length) {
    await responder("Ese seguimiento ya no existe.");
    return;
  }
  await responder(activar ? "Seguimiento reactivado." : "Seguimiento cancelado.");
  // El texto original del aviso, sin la marca de un cambio anterior.
  const base = esc(textoActual.split("\n\n🛑")[0].split("\n\n↩️")[0]);
  await editarMensaje(
    chatId,
    messageId,
    activar
      ? `${base}\n\n↩️ <i>Deshecho: el seguimiento sigue activo.</i>`
      : `${base}\n\n🛑 <b>Seguimiento cancelado</b>: ya no te llegarán recordatorios de esta evaluación. Puedes reactivarlo en su expediente.`,
    activar
      ? [[{ text: "🛑 Cancelar este seguimiento", callback_data: `seg:no:${id}` }]]
      : [[{ text: "↩️ Deshacer", callback_data: `seg:si:${id}` }]],
  );
}

async function guardarNotaCancelacion(admin: SupabaseClient, citaId: string, texto: string) {
  const { data } = await admin
    .from("gestionesjj_citas")
    .update({ motivo_estado: texto.trim().slice(0, 1000) })
    .eq("id", citaId)
    .in("estado", ["cancelada", "no_asistio"])
    .select("contacto_nombre,gestionesjj_pacientes(nombre)");
  const fila = (data?.[0] ?? null) as unknown as { contacto_nombre: string | null; gestionesjj_pacientes: { nombre: string } | null } | null;
  if (!fila) return "No guardé la nota: esa cita ya no está cancelada.";
  return `📝 Nota guardada en la bitácora de citas de <b>${esc(fila.gestionesjj_pacientes?.nombre ?? fila.contacto_nombre ?? "el paciente")}</b>.`;
}

async function sincronizarCitaGoogle(admin: SupabaseClient, citaId: string) {
  if (!isGoogleConfigured()) return;
  const tokens = await getStoredTokens();
  if (!tokens || tokens.estado !== "conectado") return;

  const { data } = await admin
    .from("gestionesjj_citas")
    .select("id,inicio,fin,motivo,contacto_nombre,gestionesjj_pacientes(nombre)")
    .eq("id", citaId)
    .maybeSingle();
  const cita = data as unknown as {
    id: string;
    inicio: string;
    fin: string;
    motivo: string | null;
    contacto_nombre: string | null;
    gestionesjj_pacientes: { nombre: string } | null;
  } | null;
  if (!cita) return;

  const { eventId, error } = await insertEvent({
    id: cita.id,
    inicio: cita.inicio,
    fin: cita.fin,
    motivo: cita.motivo,
    nombre: cita.gestionesjj_pacientes?.nombre ?? cita.contacto_nombre ?? "Paciente",
  });
  await admin
    .from("gestionesjj_citas")
    .update(error || !eventId ? { gcal_sync_status: "error" } : { gcal_sync_status: "sincronizada", gcal_event_id: eventId })
    .eq("id", cita.id);
}

// ============================================================
// Pendientes
// ============================================================

const PRIORIDAD_ICONO: Record<string, string> = { critica: "‼️", alta: "❗", media: "", baja: "", sin_definir: "" };

async function enviarPendientesPago(admin: SupabaseClient, chatId: number) {
  const citas = await citasSinPagar(admin);
  if (citas.length === 0) {
    await enviarMensaje(chatId, "💵 No hay pendientes de pago: todas las citas atendidas están pagadas.");
    return;
  }
  const pagos = bloquePendientesPago(citas, 10);
  await enviarMensaje(
    chatId,
    [
      `💵 <b>Pendientes de pago</b> — ${pagos.pacientes} paciente(s), ${citas.length} cita(s), total ${esc(pagos.total)}`,
      "",
      ...pagos.lineas,
      "",
      "<i>Toca un botón para marcar la cita como pagada.</i>",
    ].join("\n"),
    { botones: pagos.botones },
  );
}

async function enviarPendientes(admin: SupabaseClient, chatId: number) {
  const hoy = fechaLocal();
  const items = (await pendientesProximos(admin, fechaLocal(3))).slice(0, 15);

  if (items.length === 0) {
    await enviarMensaje(chatId, "✅ No tienes pendientes vencidos ni para los próximos 3 días.");
    return;
  }

  const lineas = [`✅ <b>Pendientes vencidos y próximos (${items.length})</b>`, "Toca un botón para marcarlo como listo."];
  const botones: BotonInline[][] = [];
  items.forEach((item, indice) => {
    const marca = item.fecha_limite! < hoy ? "🔴" : item.fecha_limite === hoy ? "🟠" : "🟢";
    const tablero = item.gestionesjj_pendientes_tableros?.nombre;
    lineas.push(
      `${indice + 1}. ${marca} ${PRIORIDAD_ICONO[item.prioridad] ?? ""}${esc(item.titulo)} — ${esc(item.fecha_limite)}${tablero ? ` · <i>${esc(tablero)}</i>` : ""}`,
    );
    botones.push([{ text: `✅ ${indice + 1}. ${item.titulo.slice(0, 40)}`, callback_data: `pen:ok:${item.id}` }]);
  });

  await enviarMensaje(chatId, lineas.join("\n"), { botones });
}

async function crearPendiente(admin: SupabaseClient, config: TelegramConfig, texto: string) {
  if (!texto) return "Escribe el pendiente después del comando, por ejemplo:\n/nuevo Llamar al proveedor del sonido";
  if (texto.length > 500) return "El pendiente es demasiado largo (máximo 500 caracteres).";

  const { data: tablero } = await admin
    .from("gestionesjj_pendientes_tableros")
    .select("id,nombre")
    .eq("archivado", false)
    .order("orden")
    .order("created_at")
    .limit(1)
    .maybeSingle();
  if (!tablero) return "Primero crea un tablero en el módulo Pendientes de GestionesJJ.";

  const { data: grupo } = await admin
    .from("gestionesjj_pendientes_grupos")
    .select("id,nombre")
    .eq("tablero_id", tablero.id)
    .order("orden")
    .order("created_at")
    .limit(1)
    .maybeSingle();
  if (!grupo) return `El tablero «${esc(tablero.nombre)}» no tiene grupos; crea uno desde la app.`;

  const { error } = await admin.from("gestionesjj_pendientes_items").insert({
    created_by: config.ownerId,
    tablero_id: tablero.id,
    grupo_id: grupo.id,
    titulo: texto,
    orden: -1, // arriba del grupo
  });
  if (error) return "No se pudo crear el pendiente.";

  return `📝 Anotado en <b>${esc(tablero.nombre)}</b> › ${esc(grupo.nombre)}:\n${esc(texto)}`;
}

// ============================================================
// Mensajes de estudiantes
// ============================================================

type RawMensajeEstudiante = {
  id: string;
  estudiante_id: string;
  contenido: string | null;
  archivo_nombre: string | null;
  created_at: string;
  gestionesjj_estudiantes: { nombre: string } | null;
};

export function textoMensajeEstudiante(nombre: string, contenido: string | null, archivoNombre: string | null) {
  return [
    `💬 <b>${esc(nombre)}</b> te escribió:`,
    contenido ? esc(recortar(contenido, 3000)) : null,
    archivoNombre ? `📎 ${esc(archivoNombre)}` : null,
    "",
    "<i>Responde a este mensaje para contestarle.</i>",
  ]
    .filter((linea) => linea !== null)
    .join("\n");
}

async function enviarMensajesSinLeer(admin: SupabaseClient, chatId: number) {
  const { data } = await admin
    .from("gestionesjj_estudiante_mensajes")
    .select("id,estudiante_id,contenido,archivo_nombre,created_at,gestionesjj_estudiantes(nombre)")
    .eq("remitente", "estudiante")
    .eq("leido_docente", false)
    .order("created_at")
    .limit(30);
  const mensajes = (data ?? []) as unknown as RawMensajeEstudiante[];

  if (mensajes.length === 0) {
    await enviarMensaje(chatId, "💬 No hay mensajes de estudiantes sin leer.");
    return;
  }

  // Un aviso por estudiante (con sus mensajes juntos), para poder responderle a cada uno.
  const porEstudiante = new Map<string, RawMensajeEstudiante[]>();
  for (const mensaje of mensajes) {
    porEstudiante.set(mensaje.estudiante_id, [...(porEstudiante.get(mensaje.estudiante_id) ?? []), mensaje]);
  }

  for (const [estudianteId, grupo] of [...porEstudiante].slice(0, 10)) {
    const nombre = grupo[0].gestionesjj_estudiantes?.nombre ?? "Estudiante";
    const cuerpo = grupo
      .map((m) => `<i>${esc(fechaHora(m.created_at))}</i>\n${esc(m.contenido ?? "")}${m.archivo_nombre ? `\n📎 ${esc(m.archivo_nombre)}` : ""}`)
      .join("\n\n");
    const res = await enviarMensaje(
      chatId,
      `💬 <b>${esc(nombre)}</b> (${grupo.length} sin leer)\n\n${recortar(cuerpo, 3500)}\n\n<i>Responde a este mensaje para contestarle.</i>`,
    );
    if (res.ok) {
      await admin
        .from("gestionesjj_telegram_hilos")
        .insert({ chat_id: chatId, message_id: res.result.message_id, tipo: "mensaje_estudiante", ref_id: estudianteId });
    }
  }
}

/**
 * Si el mensaje respondido es un aviso con hilo, ejecuta la accion y devuelve
 * el texto de confirmacion. Devuelve null si no habia hilo (se trata como un
 * mensaje normal).
 */
async function responderHilo(admin: SupabaseClient, config: TelegramConfig, messageId: number, texto: string) {
  const { data: hilo } = await admin
    .from("gestionesjj_telegram_hilos")
    .select("tipo,ref_id")
    .eq("chat_id", config.chatId)
    .eq("message_id", messageId)
    .maybeSingle();
  if (!hilo) return null;

  if (hilo.tipo === "mensaje_estudiante") {
    if (texto.length > 4000) return "El mensaje es demasiado largo (máximo 4000 caracteres).";

    const { data: estudiante } = await admin
      .from("gestionesjj_estudiantes")
      .select("nombre,activo")
      .eq("id", hilo.ref_id)
      .maybeSingle();
    if (!estudiante?.activo) return "La cuenta de ese estudiante ya no está activa; no se envió la respuesta.";

    const { error } = await admin.from("gestionesjj_estudiante_mensajes").insert({
      estudiante_id: hilo.ref_id,
      remitente: "docente",
      contenido: texto,
      leido_docente: true,
      leido_estudiante: false,
    });
    if (error) return "No se pudo enviar la respuesta.";

    // Contestar implica haber leido lo que el estudiante mando.
    await admin
      .from("gestionesjj_estudiante_mensajes")
      .update({ leido_docente: true })
      .eq("estudiante_id", hilo.ref_id)
      .eq("remitente", "estudiante")
      .eq("leido_docente", false);

    return `📤 Respuesta enviada a <b>${esc(estudiante.nombre)}</b>. La verá en su panel de estudiante.`;
  }

  return null;
}

// ============================================================
// Botones (callback_query)
// ============================================================

async function procesarCallback(admin: SupabaseClient, query: CallbackQuery) {
  const config = await leerConfig();
  const chatId = query.message?.chat.id;
  const responder = (text: string) => telegramApi("answerCallbackQuery", { callback_query_id: query.id, text });

  if (!config?.chatId || chatId !== config.chatId || query.from.id !== config.chatId) {
    await responder("No autorizado.");
    return;
  }

  const [ambito, accion, id] = (query.data ?? "").split(":");
  const messageId = query.message!.message_id;

  if (ambito === "calendario" && accion === "proximos") {
    await responder("Calendario académico");
    await enviarMensaje(chatId, textoProximos(await cargarEventosAcademicos(admin), fechaLocal()));
    return;
  }

  if (ambito === "cita" && id && (accion === "ca" || accion === "dz")) {
    await procesarCallbackCita(admin, chatId, messageId, accion, id, query.message?.text ?? "", responder);
    return;
  }

  if (ambito === "mpr") {
    await procesarCallbackProgramar(admin, config, chatId, messageId, accion, id, responder);
    return;
  }

  if (ambito === "sol" && id) {
    const { data: solBase } = await admin
      .from("gestionesjj_solicitudes_cita")
      .select(COLUMNAS_SOLICITUD)
      .eq("id", id)
      .maybeSingle();
    const sol = solBase ? await conZonaSolicitud(admin, id, solBase) : null;
    if (!sol) {
      await responder("La solicitud ya no existe.");
      await editarMensaje(chatId, messageId, "🩺 Esta solicitud ya no existe.");
      return;
    }
    const parejasLeidas = await leerParejasDeSolicitudes(admin, [id]);
    const pareja = parejasLeidas.get(id) ?? null;
    const base = `${textoSolicitudCita(sol as RawSolicitud)}${pareja ? `\n${textoParejaSolicitud(sol as RawSolicitud, pareja)}` : ""}`;
    // El boton de ubicacion se conserva despues de aprobar o rechazar.
    const ubicacion = await botonesUbicacionSolicitud(admin, sol as RawSolicitud);

    // Cita de pareja juntos: «p» + solicitante (v/n) + pareja (v/n/s); ver telegram-pareja.ts.
    const juntos = pareja?.modo === "juntos" ? /^p([vn])([vns])$/.exec(accion) : null;
    if (accion === "ap" || accion === "vp" || juntos) {
      if (parejasLeidas.lecturaIncompleta) {
        await responder("No se pudieron verificar los datos de pareja. Reintenta desde el panel.");
        return;
      }
      // "vp": vincular al paciente que coincide (se recalcula al tocar el boton).
      let paciente: { id: string; nombre: string } | null = null;
      let pacientePareja: { id: string; nombre: string } | null = null;
      const vincular = accion === "vp" || juntos?.[1] === "v";
      if (pareja?.modo === "juntos" && !juntos) {
        await responder("Este botón ya no es válido para una cita conjunta. Apruébala desde el panel.");
        return;
      }
      if (pareja || vincular || juntos?.[2] === "v") {
        const pacientes = pareja ? await pacientesComparablesVerificados(admin) : await pacientesComparables(admin);
        if (!pacientes) {
          await responder("No se pudieron verificar las identidades. Reintenta desde el panel.");
          return;
        }
        const sugerencia = pareja
          ? await sugerirPareja(admin, pacientes, sol as RawSolicitud, pareja)
          : { solicitante: buscarCoincidencia(pacientes, sol as RawSolicitud), pareja: null };
        if (pareja && identidadParejaPendiente(pareja, sugerencia)) {
          await responder("Confirma la identidad de los pacientes y aprueba desde el panel.");
          return;
        }
        paciente = vincular ? (sugerencia.solicitante?.paciente ?? null) : null;
        pacientePareja = juntos?.[2] === "v" ? (sugerencia.pareja?.paciente ?? null) : null;
        if ((vincular && !paciente) || (juntos?.[2] === "v" && !pacientePareja)) {
          await responder("Ya no encuentro al paciente que coincidía. Apruébala desde el panel.");
          return;
        }
      }
      const parametros = { p_solicitud_id: id, p_owner_id: config.ownerId, p_paciente_id: paciente?.id ?? null };
      const { data: citaId, error } = juntos
        ? await admin.rpc("gestionesjj_telegram_aprobar_solicitud_pareja", {
            ...parametros,
            p_pareja_paciente_id: pacientePareja?.id ?? null,
            p_crear_pareja: juntos[2] === "n",
          })
        : await admin.rpc("gestionesjj_telegram_aprobar_solicitud", parametros);
      if (error) {
        await responder(error.message.slice(0, 190));
        return;
      }
      await responder("Cita aprobada.");
      // La zona horaria que eligió al agendar pasa al expediente (si no tenía una).
      await aplicarZonaDeSolicitud(admin, id);
      // Boton para confirmarle la cita al paciente por WhatsApp (el mensaje se
      // arma al tocarlo, con enlace para agregarla a su calendario).
      const token = citaId ? tokenCita(citaId as string) : null;
      const confirmar: BotonInline[][] = token
        ? [[{ text: "📲 Confirmarle la cita por WhatsApp", url: urlConfirmarPorWhatsApp(token) }]]
        : [];
      // Paciente inactivo que vuelve: pasa a activo y se avisa cuánto tiempo pasó.
      const reactivados = citaId ? await reactivarPacientesDeCita(admin, citaId as string).catch(() => []) : [];
      const lineaPareja = !juntos
        ? ""
        : pacientePareja
          ? `\n👥 También en el expediente de ${esc(pacientePareja.nombre)}.`
          : juntos[2] === "n"
            ? `\n👥 Se creó el expediente de ${esc(pareja!.nombre)}: falta su hoja de datos y su consentimiento.`
            : `\n👥 ${esc(pareja!.nombre)} quedó solo con su nombre en la cita.`;
      await editarMensaje(
        chatId,
        messageId,
        `${base}\n\n✅ <b>Aprobada</b>${paciente ? ` en el expediente de ${esc(paciente.nombre)}` : " — paciente nuevo creado"}. Ya está en tu agenda.${lineaPareja}${reactivados.map((r) => `\n\n${textoReactivado(r)}`).join("")}`,
        [...confirmar, ...ubicacion, botonDeshacerSolicitud(id)],
      );
      if (citaId) {
        await sincronizarCitaGoogle(admin, citaId as string).catch(() => undefined);
        // Cita de hoy o de mañana (después de las 7:00 a. m.) sin hoja de datos: aviso inmediato.
        await avisarDatosPendientesDeCitaNueva(citaId as string).catch(() => undefined);
      }
      return;
    }

    if (accion === "re") {
      const { data: actualizadas, error } = await admin
        .from("gestionesjj_solicitudes_cita")
        .update({ estado: "rechazada" })
        .eq("id", id)
        .eq("estado", "pendiente")
        .select("id");
      if (error || !actualizadas?.length) {
        await responder("La solicitud ya no está pendiente.");
        return;
      }
      await responder("Solicitud rechazada.");
      // Un boton de WhatsApp por motivo; el mensaje se puede editar antes de enviarlo.
      await editarMensaje(
        chatId,
        messageId,
        `${base}\n\n❌ <b>Rechazada</b>\n📲 Elige el motivo para avisarle por WhatsApp:`,
        [...botonesRechazo(sol as RawSolicitud), botonDeshacerSolicitud(id)],
      );
      return;
    }

    if (accion === "dz") {
      const resultado = await deshacerSolicitud(admin, id);
      await responder((resultado.ok ? resultado.mensaje : resultado.error).slice(0, 190));
      if (!resultado.ok) return;
      // Vuelve la tarjeta original para aprobar (al paciente correcto) o rechazar.
      const tarjeta = await tarjetaSolicitud(admin, id, sol as RawSolicitud, parejasLeidas.lecturaIncompleta ? undefined : pareja);
      await editarMensaje(chatId, messageId, `${tarjeta.texto}\n\n↩️ <i>Deshecho: elige de nuevo.</i>`, tarjeta.botones);
      return;
    }
  }

  if (ambito === "gr" && id && accion === "dz") {
    const resultado = await deshacerReserva(admin, id, config);
    await responder((resultado.ok ? resultado.mensaje : resultado.error).slice(0, 190));
    return;
  }

  if (ambito === "gr" && id) {
    const accionReserva = accion === "vp" ? "vincular" : accion === "nv" ? "crear" : accion === "ig" ? "ignorar" : null;
    if (!accionReserva) {
      await responder("Acción no reconocida.");
      return;
    }
    const resultado = await resolverReserva(admin, config.ownerId, id, accionReserva, { config });
    await responder((resultado.ok ? resultado.mensaje : resultado.error).slice(0, 190));
    if (!resultado.ok) await enviarMensaje(chatId, `⚠️ ${esc(resultado.error)}`, { responderA: messageId });
    return;
  }

  if (ambito === "seg" && id && (accion === "no" || accion === "si")) {
    await procesarCallbackSeguimiento(admin, chatId, messageId, accion === "si", id, query.message?.text ?? "", responder);
    return;
  }

  if (ambito === "cx" && accion === "ok" && id) {
    await responder("Listo.");
    await enviarTarjetaCancelar(admin, chatId, id);
    return;
  }

  if (ambito === "cc" && accion === "ok" && id) {
    await responder("Enviando...");
    await enviarConfirmacionCita(admin, chatId, id);
    return;
  }

  if (ambito === "pm" && id && accion === "ok") {
    await responder("Listo.");
    await enviarTarjetaMensaje(admin, chatId, id);
    return;
  }

  if (ambito === "dat" && id && (accion === "ve" || accion === "re")) {
    await responder(accion === "re" ? "Enlace reabierto." : "Enviando enlace...");
    await enviarEnlaceDatos(admin, chatId, id, accion === "re");
    return;
  }

  if (ambito === "pag" && (accion === "ok" || accion === "no") && id) {
    const pagada = accion === "ok";
    const cita = await marcarPagadaDesdeTelegram(admin, id, pagada);
    if (!cita) {
      await responder("No se encontró la cita.");
      return;
    }
    await responder((pagada ? `Pagada: ${cita}` : `Sin pagar: ${cita}`).slice(0, 190));
    await enviarMensaje(chatId, pagada ? `✅ Marcada como pagada: <b>${esc(cita)}</b>` : `↩️ Desmarcada, queda sin pagar: <b>${esc(cita)}</b>`);
    return;
  }

  if (ambito === "pen" && accion === "ok" && id) {
    const { data: item, error } = await admin
      .from("gestionesjj_pendientes_items")
      .update({ estado: "listo" })
      .eq("id", id)
      .select("titulo")
      .maybeSingle();
    if (error || !item) {
      await responder("No se encontró el pendiente.");
      return;
    }
    await responder(`Listo: ${item.titulo}`.slice(0, 190));
    await enviarMensaje(chatId, `✅ Marcado como listo: <b>${esc(item.titulo)}</b>`);
    return;
  }

  await responder("Acción no reconocida.");
}
