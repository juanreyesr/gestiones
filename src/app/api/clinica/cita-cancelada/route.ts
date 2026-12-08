import { after, NextResponse } from "next/server";
import { requireOwner } from "@/lib/server/auth";
import { avisarCitaCancelada } from "@/lib/server/telegram-cancelar-cita";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * El panel avisa que canceló una cita: llega a Telegram el aviso con el botón
 * para confirmarle la cancelación al paciente por WhatsApp (con el enlace
 * para reprogramar).
 */
export async function POST(request: Request) {
  const auth = await requireOwner(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const body = (await request.json().catch(() => null)) as { citaId?: string } | null;
  if (!body?.citaId || !UUID_RE.test(body.citaId)) return NextResponse.json({ error: "Cita no válida." }, { status: 400 });
  const citaId = body.citaId;
  after(() => avisarCitaCancelada(citaId).catch(() => undefined));
  return NextResponse.json({ ok: true });
}
