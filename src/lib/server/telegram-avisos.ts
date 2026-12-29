import { conZonaSolicitud } from "@/lib/clinica/zona-solicitud";
import { instrumentoPorId } from "@/lib/evaluaciones/instrumentos";
import { getSupabaseAdmin } from "./supabase-admin";
import { appUrl, esc, isTelegramConfigured, notificar, recortar } from "./telegram";
import type { ResultadoPago } from "./pagos-citas";
import type { AvisoPago } from "./paypal";
import {
  COLUMNAS_SOLICITUD,
  textoMensajeEstudiante,
  tarjetaSolicitud,
} from "./telegram-bot";

/**
 * Avisos al owner por Telegram desde las rutas de la app. Se llaman dentro
 * de after() (despues de responder al usuario) y nunca lanzan: si Telegram
 * no esta configurado o falla, la accion original no se entera.
 */

export async function avisarSolicitudCita(solicitudId: string) {
  const admin = getSupabaseAdmin();
  if (!isTelegramConfigured() || !admin) return;
  const { data: solBase } = await admin
    .from("gestionesjj_solicitudes_cita")
    .select(COLUMNAS_SOLICITUD)
    .eq("id", solicitudId)
    .maybeSingle();
  if (!solBase) return;
  // Con la zona que eligió al agendar, el aviso muestra también su hora.
  const sol = await conZonaSolicitud(admin, solicitudId, solBase);
  const { texto, botones } = await tarjetaSolicitud(admin, solicitudId, sol);
  await notificar("citas_solicitudes", texto, { botones });
}

export async function avisarMensajeEstudiante(estudianteId: string, contenido: string | null, archivoNombre: string | null) {
  const admin = getSupabaseAdmin();
  if (!isTelegramConfigured() || !admin) return;
  const { data: estudiante } = await admin.from("gestionesjj_estudiantes").select("nombre").eq("id", estudianteId).maybeSingle();
  await notificar("estudiantes_mensajes", textoMensajeEstudiante(estudiante?.nombre ?? "Estudiante", contenido, archivoNombre), {
    hilo: { tipo: "mensaje_estudiante", refId: estudianteId },
  });
}

export async function avisarEntrega(input: {
  actividadId: string;
  estudianteId: string;
  cursoId: string;
  archivoNombre: string;
  tardia: boolean;
}) {
  const admin = getSupabaseAdmin();
  if (!isTelegramConfigured() || !admin) return;
  const [{ data: actividad }, { data: estudiante }, { data: curso }] = await Promise.all([
    admin.from("gestionesjj_curso_actividades").select("titulo").eq("id", input.actividadId).maybeSingle(),
    admin.from("gestionesjj_estudiantes").select("nombre").eq("id", input.estudianteId).maybeSingle(),
    admin.from("gestionesjj_cursos_impartidos").select("nombre").eq("id", input.cursoId).maybeSingle(),
  ]);
  // Abre GestionesJJ directo en la bandeja "Tareas por calificar" de ese curso.
  const enlace = appUrl(`/?entregas=${encodeURIComponent(input.cursoId)}`);
  await notificar(
    "estudiantes_entregas",
    [
      `📥 <b>Entrega${input.tardia ? " tardía" : ""}</b>`,
      `${esc(estudiante?.nombre ?? "Estudiante")} entregó <b>${esc(actividad?.titulo ?? "una tarea")}</b>`,
      curso?.nombre ? `📚 ${esc(curso.nombre)}` : null,
      `📎 ${esc(input.archivoNombre)}`,
    ]
      .filter((linea) => linea !== null)
      .join("\n"),
    enlace ? { botones: [[{ text: "📝 Revisar y calificar", url: enlace }]] } : undefined,
  );
}

export async function avisarSolicitudCurso(input: { cursoId: string; nombre: string; correo: string }) {
  const admin = getSupabaseAdmin();
  if (!isTelegramConfigured() || !admin) return;
  const { data: curso } = await admin.from("gestionesjj_cursos_impartidos").select("nombre").eq("id", input.cursoId).maybeSingle();
  await notificar(
    "cursos_solicitudes",
    [
      "🎓 <b>Nueva solicitud de inscripción</b>",
      `${esc(input.nombre)} (${esc(input.correo)})`,
      curso?.nombre ? `📚 ${esc(curso.nombre)}` : null,
      "",
      "<i>Apruébala desde Cursos → Estudiantes en GestionesJJ.</i>",
    ]
      .filter((linea) => linea !== null)
      .join("\n"),
  );
}

export async function avisarRespuestaEncuesta(token: string, expectativa: string | null) {
  const admin = getSupabaseAdmin();
  if (!isTelegramConfigured() || !admin) return;
  const { data: campana } = await admin
    .from("gestionesjj_encuestas_campanas")
    .select("id,titulo,anio")
    .eq("token", token)
    .maybeSingle();
  if (!campana) return;
  const { count } = await admin
    .from("gestionesjj_encuestas_respuestas")
    .select("id", { count: "exact", head: true })
    .eq("campana_id", campana.id);
  await notificar(
    "encuestas_respuestas",
    [
      `📊 <b>Nueva respuesta</b> en «${esc(campana.titulo)}» (${campana.anio})`,
      `Van ${count ?? "?"} respuestas.`,
      expectativa ? `💭 “${esc(recortar(expectativa, 500))}”` : null,
    ]
      .filter((linea) => linea !== null)
      .join("\n"),
  );
}

export async function avisarPago(aviso: AvisoPago, resultado: ResultadoPago | null = null, lineaWhatsApp: string | null = null) {
  const lineas =
    aviso.tipo === "completado"
      ? [
          "💳 <b>Pago recibido por PayPal</b>",
          aviso.monto ? `Monto: <b>${esc(aviso.monto)}</b>${aviso.neto ? ` (neto ${esc(aviso.neto)})` : ""}` : null,
          aviso.pagador ? `De: ${esc(aviso.pagador)}` : null,
          aviso.correo ? `Correo: ${esc(aviso.correo)}` : null,
          aviso.concepto ? `Concepto: ${esc(aviso.concepto)}` : null,
          aviso.captureId ? `<i>Transacción ${esc(aviso.captureId)}</i>` : null,
        ]
      : [
          "↩️ <b>Reembolso de PayPal</b>",
          aviso.monto ? `Monto reembolsado: <b>${esc(aviso.monto)}</b>` : null,
          aviso.captureId ? `<i>Transacción ${esc(aviso.captureId)}</i>` : null,
        ];
  if (resultado) lineas.push("", resultado.linea);
  if (lineaWhatsApp) lineas.push(lineaWhatsApp);
  await notificar("pagos_paypal", lineas.filter((linea) => linea !== null).join("\n"), {
    botones: [...(resultado?.botones ?? []), [{ text: "Ver en PayPal", url: "https://www.paypal.com/activities" }]],
  });
}

/**
 * Un paciente (o su padre o madre) terminó una evaluación enviada por enlace.
 * Si marcó ≥ 1 en la pregunta de seguridad (pensamientos de muerte o de
 * hacerse daño), el aviso lo destaca para un contacto prioritario. No incluye
 * puntuaciones: el informe se revisa en el expediente.
 */
export async function avisarEvaluacionRespondida(token: string, seguridad: number) {
  const admin = getSupabaseAdmin();
  if (!isTelegramConfigured() || !admin) return;
  const { data } = await admin
    .from("gestionesjj_evaluaciones")
    .select("instrumento,etiqueta,gestionesjj_pacientes(nombre)")
    .eq("token", token)
    .maybeSingle();
  const ev = data as { instrumento: string; etiqueta: string | null; gestionesjj_pacientes: { nombre: string } | null } | null;
  if (!ev) return;
  const nombre = ev.gestionesjj_pacientes?.nombre ?? "Un paciente";
  // Nombre del registro de instrumentos (sin el detalle tras « · » ni la sigla entre paréntesis).
  const instrumento = (instrumentoPorId(ev.instrumento)?.nombre ?? ev.instrumento).split(" · ")[0];
  await notificar(
    "evaluaciones_respuestas",
    [
      seguridad >= 1
        ? `🚨 <b>${esc(nombre)}</b> respondió la ${esc(instrumento)} y <b>marcó la pregunta de seguridad</b> (pensamientos de muerte o de hacerse daño). Contacto prioritario y evaluación de riesgo.`
        : `📋 <b>${esc(nombre)}</b>${ev.etiqueta ? ` (${esc(ev.etiqueta)})` : ""} respondió la evaluación ${esc(instrumento)}.`,
      "El informe ya está en su expediente (Clínica → Pacientes).",
    ].join("\n"),
  );
}

/** El paciente escribió en «Mi espacio» algo con posible señal de riesgo. Sin citar el texto: se lee en el expediente. */
export async function avisarRiesgoEnRegistro(pacienteId: string) {
  const admin = getSupabaseAdmin();
  if (!isTelegramConfigured() || !admin) return;
  const { data } = await admin.from("gestionesjj_pacientes").select("nombre").eq("id", pacienteId).maybeSingle();
  const nombre = (data as { nombre: string } | null)?.nombre ?? "Un paciente";
  await notificar(
    "evaluaciones_respuestas",
    [
      `🚨 <b>${esc(nombre)}</b> escribió en su registro de «Mi espacio» algo con <b>posible señal de riesgo</b>. Lee el texto completo y valora contactarle.`,
      "Está en su expediente (Clínica → Pacientes → Registros del paciente). Detección por palabras: puede ser una falsa alarma.",
    ].join("\n"),
  );
}
