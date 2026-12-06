import Anthropic from "@anthropic-ai/sdk";
import { NextResponse } from "next/server";
import { MODALIDADES, TIPOS_EVENTO, TIPOS_ORDEN, type EventoAcademico } from "@/lib/calendario-academico";
import { requireOwner } from "@/lib/server/auth";
import { modeloIA, registrarError, registrarLlamada } from "@/lib/server/ia-log";

export const runtime = "nodejs";
export const maxDuration = 120;

const TIPOS_IMAGEN = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;
type TipoImagen = (typeof TIPOS_IMAGEN)[number];

const ESQUEMA = {
  type: "object",
  properties: {
    eventos: {
      type: "array",
      items: {
        type: "object",
        properties: {
          trimestre: { type: "integer", enum: [1, 2, 3] },
          tipo: { type: "string", enum: TIPOS_ORDEN },
          modalidad: { type: "string", enum: MODALIDADES },
          desde: { type: "string", description: "Fecha de inicio YYYY-MM-DD." },
          hasta: { type: "string", description: "Fecha de fin YYYY-MM-DD (igual a desde si es un solo día)." },
          nombre: { type: "string", description: "Solo para tipo «otro»: el nombre de la fila tal como aparece. Vacío en los demás." },
        },
        required: ["trimestre", "tipo", "modalidad", "desde", "hasta", "nombre"],
        additionalProperties: false,
      },
    },
    observaciones: {
      type: "array",
      items: { type: "string" },
      description: "Celdas dudosas, ilegibles o posibles errores del documento, en una frase cada una.",
    },
  },
  required: ["eventos", "observaciones"],
  additionalProperties: false,
} as const;

function instrucciones(anio: number) {
  const tipos = TIPOS_ORDEN.filter((t) => t !== "otro")
    .map((t) => `- ${t}: ${TIPOS_EVENTO[t].nombre}`)
    .join("\n");
  return `Lees la imagen del calendario académico ${anio} de la Universidad Panamericana de Guatemala (UPANA) y devuelves cada fecha como un evento estructurado.

La tabla tiene una fila por evento y columnas por trimestre (primer, segundo y tercer trimestre). Algunas filas separan cada trimestre en «Entre semana» y «Fin de semana»; si una celda abarca las dos columnas, la modalidad es «general».

Tipos de evento (usa el que corresponda a cada fila):
${tipos}
- otro: cualquier fila que no encaje en los anteriores (escribe su nombre en «nombre»).

Reglas:
- Una celda = un evento. Si una celda trae varias fechas sueltas (p. ej. tres asuetos), crea un evento por fecha.
- Rangos «8 - 12 de marzo» → desde 8 de marzo, hasta 12 de marzo. «13 y 14 de marzo» → desde 13, hasta 14. Un solo día → desde = hasta.
- Rango que cruza meses («24 de abril - 7 de mayo»): toma cada mes como está escrito.
- Año: ${anio}, salvo que la celda diga otro año (p. ej. «8 - 11 de enero 2028»).
- Corrige errores evidentes de ortografía del documento («septiebre» = septiembre) pero NO cambies fechas: si algo parece inconsistente, transcríbelo tal cual y explícalo en «observaciones».
- No inventes eventos ni fechas que no estén en la imagen. Si una celda está vacía, no generes evento.
- Si no puedes leer una celda, omítela y menciónala en «observaciones».`;
}

const fechaValida = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T12:00:00Z`));

export async function POST(request: Request) {
  const auth = await requireOwner(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "Falta configurar ANTHROPIC_API_KEY: captura las fechas a mano." }, { status: 503 });
  }

  const body = (await request.json().catch(() => null)) as { imagen?: string; anio?: number } | null;
  const anio = Number(body?.anio);
  const partes = body?.imagen?.match(/^data:(image\/[a-z]+);base64,([A-Za-z0-9+/=]+)$/);
  if (!partes || !Number.isInteger(anio) || anio < 2020 || anio > 2100) {
    return NextResponse.json({ error: "Envía una imagen (JPG, PNG o WebP) y el año del calendario." }, { status: 422 });
  }
  const mediaType = partes[1] as TipoImagen;
  if (!TIPOS_IMAGEN.includes(mediaType)) {
    return NextResponse.json({ error: "Formato de imagen no admitido. Usa JPG, PNG o WebP." }, { status: 422 });
  }

  const modelo = modeloIA();
  const inicio = Date.now();
  try {
    const client = new Anthropic({ apiKey });
    const response = await client.messages.parse({
      model: modelo,
      max_tokens: 16000,
      system: instrucciones(anio),
      messages: [
        {
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: mediaType, data: partes[2] } },
            { type: "text", text: `Extrae todos los eventos del calendario académico ${anio}.` },
          ],
        },
      ],
      output_config: { format: { type: "json_schema", schema: ESQUEMA as unknown as Record<string, unknown> } },
    });
    registrarLlamada("calendario_academico", inicio, response, Boolean(response.parsed_output));

    const salida = response.parsed_output as {
      eventos: (Omit<EventoAcademico, "anio">)[];
      observaciones: string[];
    } | null;
    if (!salida) return NextResponse.json({ error: "La IA no devolvió un calendario válido. Intenta con una foto más nítida." }, { status: 502 });

    const observaciones = [...salida.observaciones];
    const eventos: EventoAcademico[] = [];
    for (const e of salida.eventos) {
      if (!fechaValida(e.desde) || !fechaValida(e.hasta)) {
        observaciones.push(`Se omitió «${TIPOS_EVENTO[e.tipo]?.nombre ?? e.tipo}» (trimestre ${e.trimestre}): fecha no válida.`);
        continue;
      }
      const [desde, hasta] = e.desde <= e.hasta ? [e.desde, e.hasta] : [e.hasta, e.desde];
      eventos.push({
        anio,
        trimestre: e.trimestre,
        tipo: e.tipo,
        modalidad: e.modalidad,
        desde,
        hasta,
        nombre: e.tipo === "otro" ? e.nombre?.trim() || "Otro evento" : null,
      });
    }
    return NextResponse.json({ eventos, observaciones });
  } catch (error) {
    registrarError("calendario_academico", modelo, inicio, error);
    return NextResponse.json({ error: "No se pudo leer la imagen con IA. Intenta de nuevo o captura las fechas a mano." }, { status: 502 });
  }
}
