import { after, NextResponse } from "next/server";
import { CARRERAS_LEADS_UPANA, URL_LEADS_UPANA } from "@/lib/leads-upana";
import { getClientIp, rateLimit } from "@/lib/server/rate-limit";
import { esc, notificar } from "@/lib/server/telegram";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Aviso por Telegram de un nuevo interesado de UPANA Leads. El formulario
 * público de Leads-Upana guarda el registro en su propio Supabase y, si se
 * guardó, llama a esta ruta (sin esperar la respuesta). Aquí solo se avisa: no
 * se guarda nada. Se acepta solo desde el dominio de Leads-Upana (CORS), con
 * límite por IP y los mismos filtros que el formulario.
 */

const ORIGENES = new Set(
  [URL_LEADS_UPANA, "https://leads-upana.vercel.app", process.env.NODE_ENV !== "production" ? "http://localhost:3000" : ""]
    .filter(Boolean)
    .map((url) => {
      try {
        return new URL(url).origin;
      } catch {
        return "";
      }
    }),
);

function cabeceras(request: Request): Record<string, string> {
  const origen = request.headers.get("origin") ?? "";
  if (!ORIGENES.has(origen)) return { Vary: "Origin" };
  return {
    "Access-Control-Allow-Origin": origen,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

const texto = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** Número para wa.me: solo dígitos; 8 dígitos se toman como Guatemala (+502). */
function numeroWhatsApp(telefono: string) {
  const digitos = telefono.replace(/\D/g, "");
  if (digitos.length === 8) return `502${digitos}`;
  return digitos.length >= 10 && digitos.length <= 15 ? digitos : "";
}

export function OPTIONS(request: Request) {
  return new NextResponse(null, { status: 204, headers: cabeceras(request) });
}

export async function POST(request: Request) {
  const headers = cabeceras(request);
  if (!headers["Access-Control-Allow-Origin"]) {
    return NextResponse.json({ estado: "origen no permitido" }, { status: 403, headers });
  }
  if (!rateLimit(request, { key: "leads-upana-aviso", limit: 5, windowMs: 10 * 60_000 })) {
    return NextResponse.json({ estado: "limite" }, { status: 429, headers });
  }

  let cuerpo: Record<string, unknown>;
  try {
    cuerpo = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ estado: "invalido" }, { status: 400, headers });
  }

  const lead = {
    id: texto(cuerpo.id, 64),
    nombre: texto(cuerpo.name, 160),
    correo: texto(cuerpo.email, 254),
    telefono: texto(cuerpo.phone, 32),
    carrera: texto(cuerpo.career_interest, 40),
  };
  const valido =
    lead.nombre !== "" &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lead.correo) &&
    lead.telefono.length >= 6 &&
    /[0-9]/.test(lead.telefono) &&
    lead.carrera in CARRERAS_LEADS_UPANA;
  if (!valido) {
    console.warn("[leads-upana/aviso] datos inválidos", { ip: getClientIp(request) });
    return NextResponse.json({ estado: "invalido" }, { status: 400, headers });
  }

  after(async () => {
    const idValido = /^[0-9a-f-]{36}$/i.test(lead.id);
    const ficha = `${URL_LEADS_UPANA}/admin/leads${idValido ? `/${lead.id}` : ""}`;
    const wa = numeroWhatsApp(lead.telefono);
    const saludo = `Hola ${lead.nombre.split(/\s+/)[0]}, gracias por tu interés en ${CARRERAS_LEADS_UPANA[lead.carrera]} de UPANA.`;
    await notificar(
      "leads_upana",
      [
        "🎯 <b>UPANA Leads: nuevo interesado</b>",
        `👤 ${esc(lead.nombre)}`,
        `🎓 ${esc(CARRERAS_LEADS_UPANA[lead.carrera])}`,
        `📞 ${esc(lead.telefono)}`,
        `✉️ ${esc(lead.correo)}`,
      ].join("\n"),
      {
        botones: [
          [{ text: "Ver ficha en UPANA Leads", url: ficha }],
          ...(wa ? [[{ text: "Escribir por WhatsApp", url: `https://wa.me/${wa}?text=${encodeURIComponent(saludo)}` }]] : []),
        ],
      },
    );
  });

  return NextResponse.json({ estado: "ok" }, { headers: { ...headers, "Cache-Control": "no-store" } });
}
