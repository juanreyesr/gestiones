import { NextResponse } from "next/server";
import { rateLimit, rateLimitResponse } from "@/lib/server/rate-limit";
import { getSupabaseClient } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!rateLimit(request, { key: "booking-info", limit: 20, windowMs: 60_000 })) {
    return rateLimitResponse();
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ activo: false, duracionMin: 50, zonaHoraria: "America/Guatemala" });
  }

  const [{ data, error }, pareja] = await Promise.all([
    supabase.rpc("gestionesjj_public_booking_info"),
    // Existe desde la migración 084: sin ella la página no ofrece terapia de pareja.
    supabase.rpc("gestionesjj_public_pareja_disponible"),
  ]);
  if (error || !data || (Array.isArray(data) && data.length === 0)) {
    return NextResponse.json({ activo: false, duracionMin: 50, zonaHoraria: "America/Guatemala" });
  }

  const row = (Array.isArray(data) ? data[0] : data) as {
    activo: boolean;
    duracion_min: number;
    zona_horaria: string;
    consentimiento_texto: string | null;
  };

  return NextResponse.json(
    {
      activo: row.activo,
      duracionMin: row.duracion_min,
      zonaHoraria: row.zona_horaria,
      consentimientoTexto: row.consentimiento_texto,
      parejaDisponible: pareja.data === true,
      // País de la conexión (lo agrega Vercel): decide en qué moneda se muestra el costo.
      pais: request.headers.get("x-vercel-ip-country"),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
