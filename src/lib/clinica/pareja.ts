import type { SupabaseClient } from "@supabase/supabase-js";
import { telefonoInternacional } from "@/lib/paises";
import { buscarCoincidencia, normalizarNombre, type Coincidencia, type PacienteComparable } from "./coincidencias";

/**
 * Terapia de pareja (migración 084). Las columnas nuevas se leen siempre en
 * consultas aparte: sin la migración fallan, se devuelve vacío y todo sigue
 * funcionando como antes.
 */

export type ParejaModo = "juntos" | "independiente";

export type ParejaSolicitud = {
  modo: ParejaModo;
  nombre: string;
  telefono: string | null;
  /** Atención independiente: la solicitud de la otra persona. */
  otraSolicitudId: string | null;
  otraInicio: string | null;
  otraEstado: string | null;
  /** La solicitud la llenó su pareja: aún no acepta el consentimiento. */
  consentimientoPendiente: boolean;
};

type RawPareja = {
  id: string;
  pareja_modo: ParejaModo;
  pareja_nombre: string;
  pareja_telefono: string | null;
  pareja_solicitud_id: string | null;
  consentimiento_pendiente: boolean;
};

export async function leerParejasDeSolicitudes(client: SupabaseClient, ids: string[]) {
  const parejas = new Map<string, ParejaSolicitud>();
  if (!ids.length) return parejas;
  const { data, error } = await client
    .from("gestionesjj_solicitudes_cita")
    .select("id,pareja_modo,pareja_nombre,pareja_telefono,pareja_solicitud_id,consentimiento_pendiente")
    .in("id", ids)
    .not("pareja_modo", "is", null);
  if (error || !Array.isArray(data)) return parejas;
  const filas = data as RawPareja[];
  const otras = filas.map((f) => f.pareja_solicitud_id).filter((id): id is string => Boolean(id));
  const { data: dataOtras } = otras.length
    ? await client.from("gestionesjj_solicitudes_cita").select("id,inicio,estado").in("id", otras)
    : { data: [] };
  const porId = new Map(((dataOtras ?? []) as { id: string; inicio: string; estado: string }[]).map((o) => [o.id, o]));
  for (const f of filas) {
    const otra = f.pareja_solicitud_id ? porId.get(f.pareja_solicitud_id) : undefined;
    parejas.set(f.id, {
      modo: f.pareja_modo,
      nombre: f.pareja_nombre,
      telefono: f.pareja_telefono,
      otraSolicitudId: f.pareja_solicitud_id,
      otraInicio: otra?.inicio ?? null,
      otraEstado: otra?.estado ?? null,
      consentimientoPendiente: f.consentimiento_pendiente,
    });
  }
  return parejas;
}

/**
 * Quién es cada persona de una cita de pareja. Las parejas a veces comparten
 * teléfono: el expediente que se llama como uno nunca se propone para el otro.
 */
export function coincidenciasPareja<P extends PacienteComparable>(
  pacientes: P[],
  sol: { nombre: string; telefono: string; email?: string | null },
  pareja: { nombre: string; telefono?: string | null },
): { solicitante: Coincidencia<P> | null; pareja: Coincidencia<P> | null } {
  const nombreSol = normalizarNombre(sol.nombre);
  const nombrePareja = normalizarNombre(pareja.nombre);
  const distintos = nombreSol !== nombrePareja;
  const solicitante = buscarCoincidencia(
    distintos ? pacientes.filter((p) => normalizarNombre(p.nombre) !== nombrePareja) : pacientes,
    sol,
  );
  const candidatos = pacientes.filter(
    (p) => p.id !== solicitante?.paciente.id && !(distintos && normalizarNombre(p.nombre) === nombreSol),
  );
  const mismoTelefono = telefonoInternacional(pareja.telefono) === telefonoInternacional(sol.telefono);
  const directa = buscarCoincidencia(candidatos, { nombre: pareja.nombre, telefono: mismoTelefono ? null : pareja.telefono });
  if (directa) return { solicitante, pareja: directa };
  // «Luis Pérez» frente a «Luis Alberto Pérez Gómez»: solo si hay un único expediente posible.
  const palabras = nombrePareja.split(" ").filter(Boolean);
  const parecidos =
    palabras.length >= 2
      ? candidatos.filter((p) => {
          const suyas = new Set(normalizarNombre(p.nombre).split(" "));
          return palabras.every((palabra) => suyas.has(palabra));
        })
      : [];
  return { solicitante, pareja: parecidos.length === 1 ? { paciente: parecidos[0], por: "nombre" } : null };
}

/** ¿El nombre escrito puede ser el de este expediente? (mismo primer nombre) */
export function mismoPrimerNombre(a: string, b: string) {
  const [x] = normalizarNombre(a).split(" ");
  return Boolean(x) && x === normalizarNombre(b).split(" ")[0];
}

/** Pareja ya enlazada a un expediente (null si no hay o falta la migración). */
export async function leerParejaVinculada(client: SupabaseClient, pacienteId: string) {
  const { data, error } = await client.from("gestionesjj_pacientes").select("pareja_id").eq("id", pacienteId).maybeSingle();
  const id = error ? null : (data as { pareja_id?: string | null } | null)?.pareja_id;
  if (!id) return null;
  const { data: pareja } = await client.from("gestionesjj_pacientes").select("id,nombre").eq("id", id).maybeSingle();
  return (pareja as { id: string; nombre: string } | null) ?? null;
}

/** Igual que coincidenciasPareja, dando prioridad a la pareja ya enlazada en el expediente. */
export async function sugerirPareja<P extends PacienteComparable>(
  client: SupabaseClient,
  pacientes: P[],
  sol: { nombre: string; telefono: string; email?: string | null },
  pareja: { nombre: string; telefono?: string | null },
) {
  const sugerencia = coincidenciasPareja(pacientes, sol, pareja);
  if (!sugerencia.solicitante) return sugerencia;
  const vinculada = await leerParejaVinculada(client, sugerencia.solicitante.paciente.id);
  const paciente = vinculada && mismoPrimerNombre(vinculada.nombre, pareja.nombre) ? pacientes.find((p) => p.id === vinculada.id) : null;
  return paciente ? { ...sugerencia, pareja: { paciente, por: "vínculo" as const } } : sugerencia;
}
