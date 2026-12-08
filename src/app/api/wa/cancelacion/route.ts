import { NextResponse } from "next/server";
import { citaDeToken, enlaceCancelacion, leerCitaPublica } from "@/lib/server/cita-publica";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Botón «Avisarle de la cancelación por WhatsApp» (Telegram, al cancelar una
 * cita desde el bot o desde el panel): arma el mensaje con el saludo de la
 * hora en que se toca y el enlace para reprogramar, y redirige a WhatsApp.
 */
export async function GET(request: Request) {
  const citaId = citaDeToken(new URL(request.url).searchParams.get("t"));
  const admin = getSupabaseAdmin();
  const cita = citaId && admin ? await leerCitaPublica(admin, citaId) : null;
  if (!cita) {
    return new NextResponse("Enlace no válido o la cita ya no existe.", {
      status: 404,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }
  return NextResponse.redirect(enlaceCancelacion(cita), { status: 302, headers: { "Cache-Control": "no-store" } });
}
