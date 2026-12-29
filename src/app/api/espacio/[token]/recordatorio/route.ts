import { NextResponse } from "next/server";
import { horaValida, icsRecordatorio } from "@/lib/espacio/recordatorio";
import { fechaPermitida } from "@/lib/espacio/registros";
import { accesoEspacio } from "@/lib/server/espacio-paciente";
import { rateLimit, rateLimitResponse } from "@/lib/server/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Archivo .ics del recordatorio diario del paciente. No lleva datos suyos ni el enlace del espacio. */
export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  if (!rateLimit(request, { key: "espacio-recordatorio", limit: 30, windowMs: 60_000 })) return rateLimitResponse();
  const acceso = await accesoEspacio((await params).token);
  const texto = (t: string, status: number) => new NextResponse(t, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
  if (acceso.estado !== "ok") return texto("Vuelve a entrar a tu espacio con tu código para descargar el recordatorio.", 401);
  const q = new URL(request.url).searchParams;
  const dia = q.get("dia");
  const hora = q.get("hora");
  // `dia` es hoy o mañana en la zona de quien lo pide.
  if (!horaValida(hora) || !(fechaPermitida(dia) || fechaPermitida(dia, Date.now() + 86_400_000))) return texto("Hora no válida.", 400);
  return new NextResponse(icsRecordatorio(dia as string, hora, `${crypto.randomUUID()}@recordatorio`), {
    headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'attachment; filename="recordatorio.ics"', "Cache-Control": "no-store" },
  });
}
