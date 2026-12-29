import type { SupabaseClient } from "@supabase/supabase-js";
import { mensajeRecordarEspacio } from "@/lib/clinica/mensaje-paciente";
import { enlaceWhatsApp } from "@/lib/clinica/recordatorio";
import { appUrl, esc, type BotonInline } from "./telegram";

type Espacio = { id: string; paciente_id: string; token: string; registros: string[] | null; recordar_dias: number; recordado_at: string | null };
type Paciente = { id: string; nombre: string; telefono: string | null; pais: string | null; es_menor: boolean | null; whatsapp_recordatorios: boolean | null };

const diaGuatemala = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Guatemala" }).format(new Date(iso));
const diasEntre = (desde: string, hasta: string) => Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86_400_000);

/** Cabe en un mensaje de Telegram (4096). Los demás no se marcan: salen en el aviso de mañana. */
const MAX_POR_AVISO = 15;

/**
 * Pacientes activos que llevan sin anotar los días que eligió el terapeuta. La
 * cuenta empieza en lo último que anotó o en el último aviso, lo más reciente:
 * así el aviso no se repite cada mañana. El recordatorio lo envía el terapeuta.
 * `marcar` se llama cuando el aviso ya salió. Sin la migración 088, null.
 */
export async function avisoSinAnotar(admin: SupabaseClient, hoy: string) {
  const { data, error } = await admin
    .from("gestionesjj_paciente_espacios")
    .select("id,paciente_id,token,registros,recordar_dias,recordado_at")
    .eq("activo", true)
    .not("recordar_dias", "is", null);
  if (error) return null;
  const espacios = ((data ?? []) as Espacio[]).filter((e) => e.registros?.length);
  if (!espacios.length) return null;
  const { data: filas, error: errorPacientes } = await admin
    .from("gestionesjj_pacientes")
    .select("id,nombre,telefono,pais,es_menor,whatsapp_recordatorios")
    .in("id", espacios.map((e) => e.paciente_id))
    .eq("estado", "activo");
  if (errorPacientes) return null;
  const pacientes = new Map(((filas ?? []) as Paciente[]).map((p) => [p.id, p]));

  const pendientes = await Promise.all(
    espacios.map(async (e) => {
      const paciente = pacientes.get(e.paciente_id);
      if (!paciente) return null;
      const ultimo = await admin
        .from("gestionesjj_paciente_registros")
        .select("fecha")
        .eq("paciente_id", e.paciente_id)
        .order("fecha", { ascending: false })
        .limit(1)
        .maybeSingle();
      // Si no se pudo leer, mejor callar que decir que no ha anotado.
      if (ultimo.error) return null;
      const fecha = (ultimo.data as { fecha: string } | null)?.fecha ?? null;
      const base = [fecha, e.recordado_at && diaGuatemala(e.recordado_at)].filter((f): f is string => Boolean(f)).sort().at(-1);
      return base && diasEntre(base, hoy) < e.recordar_dias ? null : { espacio: e, paciente, fecha };
    })
  );
  const todos = pendientes.filter((p) => p !== null);
  const lista = todos.slice(0, MAX_POR_AVISO);
  if (!lista.length) return null;

  const lineas = lista.map(({ fecha, paciente }) => {
    const dias = fecha ? diasEntre(fecha, hoy) : 0;
    const cuando = fecha ? `${dias} ${dias === 1 ? "día" : "días"} sin anotar` : "aún no ha anotado nada";
    return `• <b>${esc(paciente.nombre.slice(0, 80))}</b>: ${cuando}${paciente.whatsapp_recordatorios === false ? " (prefiere no recibir recordatorios)" : ""}`;
  });
  const botones = lista.flatMap(({ espacio, paciente }): BotonInline[][] => {
    const url = appUrl(`/mi-espacio/${espacio.token}`);
    if (!url || paciente.whatsapp_recordatorios === false) return [];
    return [[{ text: `📲 Recordar a ${paciente.nombre}`.slice(0, 60), url: enlaceWhatsApp(paciente.telefono, mensajeRecordarEspacio(paciente.nombre, url, paciente.es_menor === true), paciente.pais) }]];
  });
  return {
    texto: ["📝 <b>Sin anotar en «Mi espacio»</b>", ...lineas, ...(todos.length > lista.length ? [`Y ${todos.length - lista.length} más, que verás mañana.`] : [])].join("\n"),
    botones,
    marcar: async () => {
      await admin
        .from("gestionesjj_paciente_espacios")
        .update({ recordado_at: new Date().toISOString() })
        .in("id", lista.map((p) => p.espacio.id));
    },
  };
}
