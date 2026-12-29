import { after, NextResponse } from "next/server";
import { accesoEspacio, leerEspacio } from "@/lib/server/espacio-paciente";
import { COOKIE_ESPACIO, crearSesionEspacio } from "@/lib/server/espacio-sesion";
import { valorarMeta } from "@/lib/server/metas-paciente";
import { rateLimit, rateLimitResponse } from "@/lib/server/rate-limit";
import { esUuid, guardarRegistro } from "@/lib/server/registros-paciente";
import { avisarRiesgoEnRegistro } from "@/lib/server/telegram-avisos";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const responder = (cuerpo: object, status = 200) => NextResponse.json(cuerpo, { status, headers: { "Cache-Control": "no-store" } });
const opcionesCookie = (token: string) => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: `/api/espacio/${token}`,
});
type Contexto = { params: Promise<{ token: string }> };

/** Estado del enlace y, si ya se escribió el código, el contenido del espacio. */
export async function GET(request: Request, { params }: Contexto) {
  if (!rateLimit(request, { key: "espacio-leer", limit: 60, windowMs: 60_000 })) return rateLimitResponse();
  const acceso = await accesoEspacio((await params).token);
  if (acceso.estado !== "ok") return responder({ estado: acceso.estado });
  const espacio = await leerEspacio(acceso.admin, acceso.espacio);
  return espacio ? responder({ estado: "ok", espacio }) : responder({ estado: "error" }, 503);
}

type Cuerpo = { accion?: string; codigo?: unknown; recordar?: unknown; id?: unknown; valor?: unknown; tipo?: unknown; fecha?: unknown; datos?: unknown };

export async function POST(request: Request, { params }: Contexto) {
  if (!rateLimit(request, { key: "espacio-accion", limit: 60, windowMs: 60_000 })) return rateLimitResponse();
  const { token } = await params;
  const cuerpo = (await request.json().catch(() => null)) as Cuerpo | null;
  if (!cuerpo) return responder({ error: "Solicitud no válida." }, 400);
  const acceso = await accesoEspacio(token);

  if (cuerpo.accion === "salir") {
    const res = responder({ estado: "codigo" });
    res.cookies.set(COOKIE_ESPACIO, "", { ...opcionesCookie(token), maxAge: 0 });
    return res;
  }

  if (cuerpo.accion === "entrar") {
    if (!acceso.espacio) return responder({ estado: acceso.estado });
    const codigo = typeof cuerpo.codigo === "string" ? cuerpo.codigo.replace(/\D/g, "") : "";
    if (codigo.length !== 6) return responder({ estado: "codigo", error: "El código tiene 6 números." });
    const sesion = crearSesionEspacio(acceso.espacio, cuerpo.recordar === true);
    if (!sesion) return responder({ estado: "no_disponible" });
    const { data, error } = await acceso.admin.rpc("gestionesjj_espacio_entrar", { p_token: token, p_codigo: codigo });
    if (error) return responder({ estado: "error" }, 503);
    if (data === "bloqueado") return responder({ estado: "codigo", error: "Demasiados intentos. Espera 15 minutos y vuelve a probar." });
    if (data === "codigo") return responder({ estado: "codigo", error: "El código no es correcto. Revísalo e inténtalo de nuevo." });
    if (data !== "ok") return responder({ estado: data });
    const res = responder({ estado: "ok" });
    res.cookies.set(COOKIE_ESPACIO, sesion.valor, { ...opcionesCookie(token), ...(cuerpo.recordar === true ? { maxAge: sesion.segundos } : {}) });
    return res;
  }

  if (acceso.estado !== "ok") return responder({ estado: acceso.estado }, 401);
  if (!esUuid(cuerpo.id)) return responder({ error: "Solicitud no válida." }, 400);
  const { admin, espacio } = acceso;
  const ahora = new Date().toISOString();

  // Siempre con el paciente del enlace: un id de otro expediente no cambia nada.
  if (cuerpo.accion === "tarea") {
    const { data, error } = await admin
      .from("gestionesjj_compromisos")
      .update({ paciente_hecho_at: cuerpo.valor === true ? ahora : null })
      .eq("id", cuerpo.id)
      .eq("paciente_id", espacio.paciente_id)
      .eq("cumplido", false)
      .is("no_aplica_at", null)
      .not("compartido_at", "is", null)
      .select("id");
    return error || !data?.length ? responder({ error: "No se pudo guardar." }, error ? 503 : 404) : responder({ ok: true });
  }
  if (cuerpo.accion === "registro") {
    const r = await guardarRegistro(admin, espacio, { id: cuerpo.id, tipo: cuerpo.tipo, fecha: cuerpo.fecha, datos: cuerpo.datos });
    if (r.error !== undefined) return responder({ error: r.error }, r.status);
    if (r.alertaNueva) after(() => avisarRiesgoEnRegistro(espacio.paciente_id));
    return responder({ ok: true, riesgo: r.riesgo });
  }
  if (cuerpo.accion === "meta") {
    const r = await valorarMeta(admin, espacio, { id: cuerpo.id, fecha: cuerpo.fecha, valor: cuerpo.valor });
    return r.error ? responder({ error: r.error }, r.status) : responder({ ok: true });
  }
  if (cuerpo.accion === "vista") {
    const { error } = await admin
      .from("gestionesjj_paciente_asignaciones")
      .update({ visto_at: ahora })
      .eq("id", cuerpo.id)
      .eq("paciente_id", espacio.paciente_id)
      .is("visto_at", null);
    return error ? responder({ error: "No se pudo guardar." }, 503) : responder({ ok: true });
  }
  if (cuerpo.accion === "completada") {
    const { data, error } = await admin
      .from("gestionesjj_paciente_asignaciones")
      .update({ completado_at: cuerpo.valor === true ? ahora : null })
      .eq("id", cuerpo.id)
      .eq("paciente_id", espacio.paciente_id)
      .select("id");
    return error || !data?.length ? responder({ error: "No se pudo guardar." }, error ? 503 : 404) : responder({ ok: true });
  }
  return responder({ error: "Solicitud no válida." }, 400);
}
