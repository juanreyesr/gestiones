import { NextResponse } from "next/server";
import { appUrl, comparaSeguro, enviarMensaje, fechaLocal, isTelegramConfigured, leerConfig } from "@/lib/server/telegram";
import { avisoCumpleanosDocentes } from "@/lib/server/cumpleanos-docentes";
import { avisoCumpleanosEstudiantesSemana, diaSemana } from "@/lib/server/cumpleanos-estudiantes";
import { avisoCumpleanosPacientes } from "@/lib/server/cumpleanos-pacientes";
import { avisosDatosPendientesManana } from "@/lib/server/datos-pendientes";
import { construirResumenDiario } from "@/lib/server/telegram-bot";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { avisoCalendarioAcademico, resumenSemanalCalendario } from "@/lib/calendario-academico";
import { cargarEventosAcademicos } from "@/lib/server/calendario-academico";
import { avisoSinAnotar } from "@/lib/server/recordatorios-registros";
import { marcarPacientesInactivos, textoInactivados } from "@/lib/server/pacientes-inactivos";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Resumen diario y cumpleaños de pacientes y docentes por Telegram (y los
 * lunes, los cumpleaños de estudiantes de toda la semana), y los pacientes con
 * cita mañana que aún no llenaron sus datos generales ni el consentimiento. Lo dispara Vercel
 * Cron (ver vercel.json), que envia Authorization: Bearer <CRON_SECRET>. Solo
 * manda los avisos una vez por dia aunque el cron se ejecute mas de una vez.
 */
export async function GET(request: Request) {
  const secreto = process.env.CRON_SECRET;
  const header = request.headers.get("authorization") ?? "";
  if (!secreto || !comparaSeguro(header, `Bearer ${secreto}`)) {
    return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  }

  const admin = getSupabaseAdmin();
  if (!isTelegramConfigured() || !admin) return NextResponse.json({ status: "no_configurado" });

  const config = await leerConfig();
  const hoy = fechaLocal();

  // Limpieza de hilos viejos (avisos de hace mas de 90 dias ya no se responden).
  await admin
    .from("gestionesjj_telegram_hilos")
    .delete()
    .lt("created_at", new Date(Date.now() - 90 * 86_400_000).toISOString());

  // 3 meses sin sesión ni cita próxima: paciente inactivo (aunque Telegram no esté vinculado).
  const inactivos = await marcarPacientesInactivos(admin).catch(() => ({ inactivados: [], seguimientos: 0 }));

  if (!config?.chatId) return NextResponse.json({ status: "sin_vincular" });
  if (config.ultimoResumen === hoy) return NextResponse.json({ status: "ya_enviado" });

  const enviados: string[] = [];
  if (config.preferencias.cumpleanos_pacientes) {
    const cumpleanos = await avisoCumpleanosPacientes(admin);
    if (cumpleanos) {
      const res = await enviarMensaje(config.chatId, cumpleanos.texto, { botones: cumpleanos.botones });
      if (!res.ok) return NextResponse.json({ status: "error", error: res.error }, { status: 502 });
      enviados.push("cumpleanos");
    }
  }

  if (config.preferencias.cumpleanos_docentes) {
    const cumpleanos = await avisoCumpleanosDocentes(admin);
    if (cumpleanos) {
      const res = await enviarMensaje(config.chatId, cumpleanos.texto, { botones: cumpleanos.botones });
      if (!res.ok) {
        if (enviados.length) await admin.from("gestionesjj_telegram_config").update({ ultimo_resumen: hoy }).eq("id", 1);
        return NextResponse.json({ status: "error", error: res.error }, { status: 502 });
      }
      enviados.push("cumpleanos_docentes");
    }
  }

  if (config.preferencias.cumpleanos_estudiantes && diaSemana(hoy) === 1) {
    const cumpleanos = await avisoCumpleanosEstudiantesSemana(admin);
    if (cumpleanos) {
      const res = await enviarMensaje(config.chatId, cumpleanos.texto);
      if (!res.ok) {
        if (enviados.length) await admin.from("gestionesjj_telegram_config").update({ ultimo_resumen: hoy }).eq("id", 1);
        return NextResponse.json({ status: "error", error: res.error }, { status: 502 });
      }
      enviados.push("cumpleanos_estudiantes");
    }
  }

  if (config.preferencias.resumen_diario) {
    const resumen = await construirResumenDiario(admin);
    const res = await enviarMensaje(config.chatId, resumen.texto, { botones: resumen.botones });
    if (!res.ok) {
      // Si los cumpleaños ya salieron se marca el dia para no repetirlos.
      if (enviados.length) await admin.from("gestionesjj_telegram_config").update({ ultimo_resumen: hoy }).eq("id", 1);
      return NextResponse.json({ status: "error", error: res.error }, { status: 502 });
    }
    enviados.push("resumen");
  }

  // Calendario académico: los lunes, resumen de esta semana y la próxima; todos los días, lo que
  // empieza en 7 días ("la próxima semana") y las fechas clave que empiezan hoy.
  if (config.preferencias.calendario_academico) {
    const eventos = await cargarEventosAcademicos(admin);
    const semanal = diaSemana(hoy) === 1 ? resumenSemanalCalendario(eventos, hoy) : null;
    const aviso = avisoCalendarioAcademico(eventos, hoy);
    for (const texto of [semanal, aviso]) {
      if (!texto) continue;
      const res = await enviarMensaje(config.chatId, texto, {
        botones: [[{ text: "Ver lo que viene", callback_data: "calendario:proximos" }]],
      });
      if (res.ok && !enviados.includes("calendario_academico")) enviados.push("calendario_academico");
    }
  }

  // Un día antes de la cita: pacientes sin hoja de datos o sin consentimiento firmado,
  // con el recordatorio de WhatsApp listo (un mensaje por paciente).
  if (config.preferencias.datos_pendientes) {
    for (const aviso of await avisosDatosPendientesManana(admin)) {
      const res = await enviarMensaje(config.chatId, aviso.texto, { botones: aviso.botones });
      if (res.ok && !enviados.includes("datos_pendientes")) enviados.push("datos_pendientes");
    }
  }

  // Pacientes que llevan varios días sin anotar en «Mi espacio», donde el terapeuta lo activó.
  if (config.preferencias.registros_sin_anotar) {
    const aviso = await avisoSinAnotar(admin, hoy);
    if (aviso) {
      const res = await enviarMensaje(config.chatId, aviso.texto, { botones: aviso.botones });
      if (res.ok) {
        await aviso.marcar();
        enviados.push("registros_sin_anotar");
      }
    }
  }

  // Día 1 de cada mes: recordatorio para descargar el respaldo completo de datos.
  if (config.preferencias.pacientes_inactivos && inactivos.inactivados.length) {
    const res = await enviarMensaje(config.chatId, textoInactivados(inactivos.inactivados, inactivos.seguimientos));
    if (res.ok) enviados.push("pacientes_inactivos");
  }

  if (config.preferencias.respaldo_mensual && hoy.endsWith("-01")) {
    const res = await enviarMensaje(
      config.chatId,
      [
        "🗄️ <b>Respaldo mensual de datos</b>",
        "Es buen momento para descargar el respaldo completo (pacientes, sesiones, consentimientos, evaluaciones, aula virtual y demás).",
        "Clínica → Configuración → <b>Descargar respaldo completo</b>. Guárdalo en un lugar cifrado.",
      ].join("\n"),
      { botones: [[{ text: "Abrir GestionesJJ", url: appUrl("/admin") ?? "https://www.juanjreyes.org/admin" }]] }
    );
    if (res.ok) enviados.push("respaldo_mensual");
  }

  // ultimo_resumen marca que los avisos de las 7:00 a. m. de hoy ya salieron.
  await admin.from("gestionesjj_telegram_config").update({ ultimo_resumen: hoy }).eq("id", 1);
  return NextResponse.json({ status: enviados.length ? "enviado" : "sin_avisos", enviados });
}
