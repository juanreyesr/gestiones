import type { SupabaseClient } from "@supabase/supabase-js";
import { buscarCoincidencia } from "@/lib/clinica/coincidencias";
import { deleteEvent, marcarEventoGestiones } from "./google-calendar";
import { botonesReserva, pacientesComparables, type ReservaRow, textoReserva } from "./reservas-google";
import { type TelegramConfig, editarMensaje } from "./telegram";

/**
 * "Deshacer" de una solicitud de /agendar (aprobada o rechazada) o de una
 * reserva de Calendly (vinculada, creada o ignorada), por si se eligio el
 * paciente equivocado. Quita la cita que se creo (y el paciente, si se creo
 * en ese momento y no tiene nada mas; nunca los expedientes de una solicitud de pareja) y deja la solicitud otra vez pendiente.
 * Lo usan el boton "↩️ Deshacer" de Telegram y el panel de Clinica.
 */

export type ResultadoDeshacer = { ok: true; mensaje: string } | { ok: false; error: string };

/** Borra la cita creada al aprobar; el paciente solo si se creo con ella y quedo vacio. */
async function quitarCita(
  admin: SupabaseClient,
  citaId: string | null,
  pacienteId: string | null,
  opciones: { borrarEventoGoogle: boolean; pacienteCreado: boolean },
): Promise<string | null> {
  if (citaId) {
    const { data: cita, error: errorCita } = await admin.from("gestionesjj_citas").select("id,estado,gcal_event_id").eq("id", citaId).maybeSingle();
    if (errorCita) return "No se pudo verificar la cita; inténtalo de nuevo.";
    if (cita) {
      if (cita.estado === "completada") return "La cita ya se marcó como atendida; corrígela desde la agenda.";
      const { count, error: errorSesiones } = await admin.from("gestionesjj_sesiones").select("id", { count: "exact", head: true }).eq("cita_id", citaId);
      if (errorSesiones || count === null) return "No se pudo verificar si la cita tiene sesiones; inténtalo de nuevo.";
      if (count) return "La cita ya tiene una sesión registrada; corrígela desde el expediente.";
      // El evento de Calendly no se borra (es del paciente); el que creo la app, si.
      if (opciones.borrarEventoGoogle && cita.gcal_event_id) await deleteEvent(cita.gcal_event_id as string).catch(() => undefined);
      const { error } = await admin.from("gestionesjj_citas").delete().eq("id", citaId);
      if (error) return "No se pudo quitar la cita de la agenda.";
    }
  }

  if (pacienteId && opciones.pacienteCreado) {
    const [citas, sesiones] = await Promise.all([
      admin.from("gestionesjj_citas").select("id", { count: "exact", head: true }).eq("paciente_id", pacienteId),
      admin.from("gestionesjj_sesiones").select("id", { count: "exact", head: true }).eq("paciente_id", pacienteId),
    ]);
    if (!citas.error && citas.count === 0 && !sesiones.error && sesiones.count === 0) await admin.from("gestionesjj_pacientes").delete().eq("id", pacienteId);
  }
  return null;
}

type RawSolicitud = {
  id: string;
  estado: string;
  nombre: string;
  telefono: string;
  created_at: string;
  paciente_id: string | null;
  cita_id: string | null;
};

type ParejaAprobada = {
  pareja_paciente_id: string | null;
  pareja_vinculada: boolean;
  /** Atención independiente: la solicitud de la otra persona. */
  otra: { id: string; paciente_id: string | null; pareja_vinculada: boolean } | null;
};

type LecturaPareja = { pareja: ParejaAprobada | null; error: null } | { pareja: null; error: string };

/** No confundir un fallo de lectura con una solicitud individual: esa ruta podría borrar un expediente. */
async function leerParejaAprobada(admin: SupabaseClient, solicitudId: string): Promise<LecturaPareja> {
  const { data, error } = await admin
    .from("gestionesjj_solicitudes_cita")
    .select("pareja_modo,pareja_paciente_id,pareja_vinculada,pareja_solicitud_id")
    .eq("id", solicitudId)
    .maybeSingle();
  const fila = data as (Omit<ParejaAprobada, "otra"> & { pareja_modo: string | null; pareja_solicitud_id: string | null }) | null;
  const errorTipo = { pareja: null, error: "No se pudo verificar el tipo de solicitud; no se deshizo nada." } as const;
  const errorVinculo = { pareja: null, error: "No se pudo verificar la solicitud de pareja; no se deshizo nada." } as const;
  const idValido = (id: unknown) => typeof id === "string" && id.length > 0;
  const idONulo = (id: unknown) => id === null || idValido(id);
  if (error || !fila || !idONulo(fila.pareja_paciente_id) || !idONulo(fila.pareja_solicitud_id)
      || typeof fila.pareja_vinculada !== "boolean") return errorTipo;
  if (fila.pareja_modo === null) {
    // Un registro individual tiene explícitamente el modo y las referencias de pareja en null.
    if (fila.pareja_paciente_id !== null || fila.pareja_solicitud_id !== null || fila.pareja_vinculada) return errorTipo;
    return { pareja: null, error: null };
  }
  if (fila.pareja_modo !== "juntos" && fila.pareja_modo !== "independiente") return errorTipo;
  if (fila.pareja_modo === "juntos") {
    if (fila.pareja_solicitud_id !== null || (fila.pareja_vinculada && !idValido(fila.pareja_paciente_id))) return errorVinculo;
  } else {
    // La migración 084 crea las dos solicitudes enlazadas en la misma transacción.
    // Si falta la referencia de una, no se puede verificar qué aprobación creó el vínculo.
    if (!idValido(fila.pareja_solicitud_id) || fila.pareja_solicitud_id === solicitudId || fila.pareja_paciente_id !== null) return errorVinculo;
  }
  const { data: otra, error: errorOtra } = fila.pareja_solicitud_id
    ? await admin
        .from("gestionesjj_solicitudes_cita")
        .select("id,paciente_id,pareja_vinculada,pareja_modo,pareja_solicitud_id")
        .eq("id", fila.pareja_solicitud_id)
        .maybeSingle()
    : { data: null, error: null };
  if (errorOtra || (fila.pareja_solicitud_id && (
    !otra || otra.id !== fila.pareja_solicitud_id || otra.pareja_modo !== "independiente" ||
    otra.pareja_solicitud_id !== solicitudId || !idONulo(otra.paciente_id) ||
    typeof otra.pareja_vinculada !== "boolean" ||
    ((otra.pareja_vinculada || fila.pareja_vinculada) && !idValido(otra.paciente_id))
  ))) return errorVinculo;
  return { pareja: { ...fila, otra: otra as ParejaAprobada["otra"] }, error: null };
}

/** Quita solo el vínculo creado por estas aprobaciones; ambos expedientes se conservan. */
async function quitarPareja(admin: SupabaseClient, sol: RawSolicitud, pareja: ParejaAprobada): Promise<string | null> {
  const parejaId = pareja.pareja_paciente_id ?? pareja.otra?.paciente_id ?? null;
  const pacienteId = sol.paciente_id;
  if (pacienteId && parejaId && pacienteId !== parejaId && (pareja.pareja_vinculada || pareja.otra?.pareja_vinculada)) {
    // Condiciones direccionales: no tocar un vínculo nuevo con otra persona.
    const { error } = await admin.from("gestionesjj_pacientes").update({ pareja_id: null })
      .or(`and(id.eq.${pacienteId},pareja_id.eq.${parejaId}),and(id.eq.${parejaId},pareja_id.eq.${pacienteId})`);
    if (error) return "No se pudo quitar el vínculo creado al aprobar; revisa el panel e inténtalo de nuevo.";
  }

  const ids = [sol.id, pareja.otra?.id].filter((id): id is string => Boolean(id));
  const { error: errorVinculos } = await admin.from("gestionesjj_solicitudes_cita").update({ pareja_vinculada: false }).in("id", ids);
  if (errorVinculos) return "No se pudo quitar la referencia del vínculo; revisa el panel e inténtalo de nuevo.";
  const { error: errorPareja } = await admin.from("gestionesjj_solicitudes_cita").update({ pareja_paciente_id: null }).eq("id", sol.id);
  return errorPareja ? "No se pudo quitar la referencia de la pareja; revisa el panel e inténtalo de nuevo." : null;
}

export async function deshacerSolicitud(admin: SupabaseClient, solicitudId: string): Promise<ResultadoDeshacer> {
  const { data } = await admin
    .from("gestionesjj_solicitudes_cita")
    .select("id,estado,nombre,telefono,created_at,paciente_id,cita_id")
    .eq("id", solicitudId)
    .maybeSingle();
  const sol = data as RawSolicitud | null;
  if (!sol) return { ok: false, error: "La solicitud ya no existe." };
  if (sol.estado !== "aprobada" && sol.estado !== "rechazada") {
    return { ok: false, error: "Esta solicitud no está aprobada ni rechazada." };
  }

  if (sol.estado === "aprobada") {
    const { pareja, error: errorPareja } = await leerParejaAprobada(admin, solicitudId);
    if (errorPareja) return { ok: false, error: errorPareja };
    // Paciente creado al aprobar: registrado despues de la solicitud y con sus mismos datos.
    let pacienteCreado = false;
    // Incluso un expediente recién creado puede contener consentimientos, evaluaciones o documentos.
    // Nunca inferir que está vacío para una solicitud de pareja, ni tratar al solicitante como individual.
    if (!pareja && sol.paciente_id) {
      const { data: paciente } = await admin
        .from("gestionesjj_pacientes")
        .select("nombre,telefono,created_at")
        .eq("id", sol.paciente_id)
        .maybeSingle();
      pacienteCreado = Boolean(
        paciente &&
          paciente.created_at >= sol.created_at &&
          paciente.nombre === sol.nombre &&
          paciente.telefono === sol.telefono,
      );
    }
    const error = await quitarCita(admin, sol.cita_id, sol.paciente_id, { borrarEventoGoogle: true, pacienteCreado });
    if (error) return { ok: false, error };
    if (pareja) {
      const errorVinculo = await quitarPareja(admin, sol, pareja);
      if (errorVinculo) return { ok: false, error: errorVinculo };
    }
  }

  const { data: actualizada } = await admin
    .from("gestionesjj_solicitudes_cita")
    .update({ estado: "pendiente", paciente_id: null, cita_id: null })
    .eq("id", solicitudId)
    .eq("estado", sol.estado)
    .select("id");
  if (!actualizada?.length) return { ok: false, error: "La solicitud cambió mientras tanto; revisa el panel." };
  return {
    ok: true,
    mensaje: sol.estado === "aprobada" ? "Aprobación deshecha: la solicitud vuelve a estar pendiente." : "Rechazo deshecho: la solicitud vuelve a estar pendiente.",
  };
}

export async function deshacerReserva(
  admin: SupabaseClient,
  reservaId: string,
  config?: TelegramConfig | null,
): Promise<ResultadoDeshacer> {
  const { data } = await admin.from("gestionesjj_google_reservas").select("*").eq("id", reservaId).maybeSingle();
  const reserva = data as ReservaRow | null;
  if (!reserva) return { ok: false, error: "La reserva ya no existe." };
  const anterior = reserva.estado;
  if (anterior !== "vinculada" && anterior !== "creada" && anterior !== "ignorada") {
    return { ok: false, error: "Esta reserva no está resuelta." };
  }

  // Se "toma" la reserva para que Telegram y el panel no deshagan a la vez.
  const { data: tomada } = await admin
    .from("gestionesjj_google_reservas")
    .update({ estado: "procesando" })
    .eq("id", reservaId)
    .eq("estado", anterior)
    .select("id");
  if (!tomada?.length) return { ok: false, error: "La reserva cambió mientras tanto; revisa el panel." };

  if (anterior !== "ignorada") {
    const error = await quitarCita(admin, reserva.cita_id, reserva.paciente_id, {
      borrarEventoGoogle: false,
      pacienteCreado: anterior === "creada",
    });
    if (error) {
      await admin.from("gestionesjj_google_reservas").update({ estado: anterior }).eq("id", reservaId);
      return { ok: false, error };
    }
    await marcarEventoGestiones(reserva.calendario_id, reserva.evento_id, null).catch(() => undefined);
  }

  await admin
    .from("gestionesjj_google_reservas")
    .update({ estado: "pendiente", paciente_id: null, cita_id: null, resuelto_en: null })
    .eq("id", reservaId);

  // El mensaje de Telegram vuelve a mostrar los botones para elegir de nuevo.
  if (config?.chatId && reserva.telegram_message_id) {
    const coincidencia = buscarCoincidencia(await pacientesComparables(admin), reserva);
    await editarMensaje(
      config.chatId,
      Number(reserva.telegram_message_id),
      `${textoReserva(reserva, coincidencia)}\n\n↩️ <i>Deshecho: elige de nuevo.</i>`,
      botonesReserva(reserva, coincidencia),
    );
  }
  return { ok: true, mensaje: "Listo: la reserva vuelve a estar por revisar." };
}
