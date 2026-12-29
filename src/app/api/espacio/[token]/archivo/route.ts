import { NextResponse } from "next/server";
import { BUCKET_PACIENTES } from "@/lib/clinica/documentos";
import { accesoEspacio } from "@/lib/server/espacio-paciente";
import { rateLimit, rateLimitResponse } from "@/lib/server/rate-limit";
import { esUuid } from "@/lib/server/registros-paciente";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const aviso = (texto: string, status: number) =>
  new NextResponse(texto, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });

/** Abre un archivo asignado: comprueba que sea de este paciente y redirige a una URL firmada de 5 minutos. */
export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  if (!rateLimit(request, { key: "espacio-archivo", limit: 30, windowMs: 60_000 })) return rateLimitResponse();
  const acceso = await accesoEspacio((await params).token);
  if (acceso.estado !== "ok") return aviso("Vuelve a entrar a tu espacio con tu código para abrir este archivo.", 401);
  const id = new URL(request.url).searchParams.get("id");
  if (!esUuid(id)) return aviso("Archivo no válido.", 400);
  const { admin, espacio } = acceso;
  const { data: asignacion } = await admin
    .from("gestionesjj_paciente_asignaciones")
    .select("documento_id")
    .eq("id", id)
    .eq("paciente_id", espacio.paciente_id)
    .eq("tipo", "archivo")
    .maybeSingle();
  const documentoId = (asignacion as { documento_id: string | null } | null)?.documento_id;
  if (!documentoId) return aviso("Este archivo ya no está disponible.", 404);
  const { data: documento } = await admin
    .from("gestionesjj_paciente_documentos")
    .select("archivo_path")
    .eq("id", documentoId)
    .eq("paciente_id", espacio.paciente_id)
    .maybeSingle();
  const ruta = (documento as { archivo_path: string } | null)?.archivo_path;
  const { data: firmada } = ruta ? await admin.storage.from(BUCKET_PACIENTES).createSignedUrl(ruta, 300) : { data: null };
  if (!firmada?.signedUrl) return aviso("Este archivo ya no está disponible.", 404);
  await admin.from("gestionesjj_paciente_asignaciones").update({ visto_at: new Date().toISOString() }).eq("id", id).is("visto_at", null);
  return NextResponse.redirect(firmada.signedUrl, { status: 302, headers: { "Cache-Control": "no-store" } });
}
