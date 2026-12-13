import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { URL_LEADS_UPANA } from "@/lib/leads-upana";
import { requireOwner } from "@/lib/server/auth";
import { rateLimit, rateLimitResponse } from "@/lib/server/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Entrada directa al panel de UPANA Leads desde GestionesJJ. Leads-Upana usa
 * otro proyecto de Supabase, así que la sesión de aquí no le sirve: con la
 * clave secreta de ese proyecto se genera un enlace mágico de un solo uso para
 * la cuenta administradora (sin enviar correo) y el navegador lo abre. Solo
 * el owner de GestionesJJ puede pedirlo.
 *
 * Variables en Vercel (GestionesJJ):
 * - LEADS_UPANA_SUPABASE_SECRET_KEY (obligatoria): service_role o sb_secret_… del
 *   proyecto de Supabase de Leads-Upana.
 * - LEADS_UPANA_SUPABASE_URL (opcional): por defecto el proyecto actual.
 * - LEADS_UPANA_ADMIN_EMAIL (opcional): por defecto, el correo de la sesión.
 */

const SUPABASE_LEADS_POR_DEFECTO = "https://lphyhqkqubgrnazvilgi.supabase.co";

export async function POST(request: Request) {
  if (!rateLimit(request, { key: "leads-upana-entrar", limit: 20, windowMs: 10 * 60_000 })) {
    return rateLimitResponse();
  }
  const owner = await requireOwner(request);
  if (!owner.ok) return NextResponse.json({ error: owner.error }, { status: owner.status });

  const clave = process.env.LEADS_UPANA_SUPABASE_SECRET_KEY;
  const login = `${URL_LEADS_UPANA}/admin/login`;
  if (!clave) {
    return NextResponse.json({ estado: "sin_configurar", url: login }, { headers: { "Cache-Control": "no-store" } });
  }

  const url = process.env.LEADS_UPANA_SUPABASE_URL || SUPABASE_LEADS_POR_DEFECTO;
  const correo = (process.env.LEADS_UPANA_ADMIN_EMAIL || owner.email).trim().toLowerCase();
  const leads = createClient(url, clave, { auth: { persistSession: false, autoRefreshToken: false } });

  const { data, error } = await leads.auth.admin.generateLink({
    type: "magiclink",
    email: correo,
    options: { redirectTo: `${URL_LEADS_UPANA}/admin/dashboard` },
  });
  const enlace = data?.properties?.action_link;
  if (error || !enlace) {
    console.error("[leads-upana/entrar] generateLink", error?.message ?? "sin enlace");
    return NextResponse.json({ estado: "error", url: login }, { headers: { "Cache-Control": "no-store" } });
  }
  return NextResponse.json({ estado: "ok", url: enlace }, { headers: { "Cache-Control": "no-store" } });
}
