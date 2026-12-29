import type { SupabaseClient } from "@supabase/supabase-js";
import { telefonoInternacional } from "@/lib/paises";
import { normalizarNombre, ultimos8, type Coincidencia, type PacienteComparable } from "./coincidencias";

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
  const parejas = Object.assign(new Map<string, ParejaSolicitud>(), { lecturaIncompleta: false });
  if (!ids.length) return parejas;
  const { data, error, count } = await client
    .from("gestionesjj_solicitudes_cita")
    .select("id,pareja_modo,pareja_nombre,pareja_telefono,pareja_solicitud_id,consentimiento_pendiente", { count: "exact" })
    .in("id", ids)
    .not("pareja_modo", "is", null).then((r) => r, () => ({ data: null, error: null, count: null }));
  if (error || !Array.isArray(data) || count !== data.length) {
    // Compatibilidad con instalaciones anteriores a la migración 084. Cualquier
    // otro fallo no demuestra que todas las solicitudes sean individuales.
    parejas.lecturaIncompleta = !error || !["42703", "PGRST204"].includes(error.code);
    return parejas;
  }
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

export type PacienteIdentidad = PacienteComparable & { estado: string };

/** Solo campos de identidad. Orden estable y conteo exacto por página: ni un
 * límite de respuesta ni un error de lectura se confunden con expedientes ausentes. */
export async function leerIdentidadesPaginadas<T extends PacienteComparable>(
  client: SupabaseClient, columnas: "id,nombre,telefono,email,pais" | "id,nombre,telefono,email,pais,estado",
): Promise<T[] | null> {
  const tamaño = 500;
  const filas: T[] = [];
  const ids = new Set<string>();
  let total: number | null = null;
  try {
    do {
      const { data, count, error } = await client.from("gestionesjj_pacientes")
        .select(columnas, { count: "exact" }).order("id").range(filas.length, filas.length + tamaño - 1);
      if (error || !Array.isArray(data) || count === null || !Number.isSafeInteger(count) || count < 0 ||
          (total !== null && count !== total)) return null;
      total = count;
      if (data.length > tamaño || filas.length + data.length > total || (!data.length && filas.length < total)) return null;
      for (const fila of data as unknown as T[]) {
        if (!fila || typeof fila.id !== "string" || !fila.id || ids.has(fila.id)) return null;
        filas.push(fila);
        ids.add(fila.id);
      }
    } while (filas.length < total);
    return filas;
  } catch {
    return null;
  }
}

export async function leerIdentidadesPareja(client: SupabaseClient): Promise<PacienteIdentidad[] | null> {
  const filas = await leerIdentidadesPaginadas<PacienteIdentidad>(client, "id,nombre,telefono,email,pais,estado");
  return filas?.sort((a, b) => a.nombre.localeCompare(b.nombre, "es")) ?? null;
}

/** En pareja el teléfono o correo pueden pertenecer a la otra persona.
 * Solo se propone un expediente con evidencia del nombre de esa persona. */
export type SugerenciaIdentidades<P extends PacienteComparable = PacienteComparable> = {
  solicitante: Coincidencia<P> | null;
  pareja: Coincidencia<P> | null;
  revisarSolicitante: boolean;
  revisarPareja: boolean;
};

function nombreCompatible(escrito: string, expediente: string) {
  const nombre = normalizarNombre(escrito);
  const palabras = nombre.split(" ").filter(Boolean);
  const completo = normalizarNombre(expediente);
  if (palabras.length < 2 || !mismoPrimerNombre(nombre, completo)) return false;
  const suyas = new Set(completo.split(" "));
  return palabras.every((palabra) => suyas.has(palabra));
}

type DatosIdentidad = { nombre: string; telefono?: string | null; email?: string | null };
function telefonoCoincide(p: PacienteComparable, datos: DatosIdentidad) {
  const internacional = telefonoInternacional(datos.telefono);
  const corto = ultimos8(datos.telefono);
  // El respaldo de los ocho dígitos solo detecta posibles ambigüedades.
  return Boolean(internacional && telefonoInternacional(p.telefono, p.pais) === internacional) ||
    Boolean(corto && ultimos8(p.telefono) === corto);
}

function correoCoincide(p: PacienteComparable, datos: DatosIdentidad) {
  const email = datos.email?.trim().toLowerCase();
  return Boolean(email && p.email?.trim().toLowerCase() === email);
}

function identidad<P extends PacienteComparable>(pacientes: P[], datos: DatosIdentidad, otra: DatosIdentidad) {
  const candidatos = pacientes.filter((p) =>
    !nombreCompatible(otra.nombre, p.nombre) || nombreCompatible(datos.nombre, p.nombre));
  const nombres = candidatos.filter((p) => nombreCompatible(datos.nombre, p.nombre));
  const mismoTelefono = Boolean(ultimos8(datos.telefono) && ultimos8(datos.telefono) === ultimos8(otra.telefono));
  const mismoCorreo = Boolean(datos.email?.trim().toLowerCase() && datos.email.trim().toLowerCase() === otra.email?.trim().toLowerCase());
  const contactos = candidatos.filter((p) => telefonoCoincide(p, datos) || correoCoincide(p, datos));
  const telPropio = (p: PacienteComparable) => !mismoTelefono && Boolean(telefonoInternacional(datos.telefono)) &&
    telefonoInternacional(p.telefono, p.pais) === telefonoInternacional(datos.telefono);
  const corroborados = contactos.filter((p) => mismoPrimerNombre(datos.nombre, p.nombre) &&
    (telPropio(p) || (!mismoCorreo && correoCoincide(p, datos))));
  const coincide = (paciente: P, por: Coincidencia<P>["por"]) => ({ coincidencia: { paciente, por }, revisar: false });
  const sin = (revisar: boolean) => ({ coincidencia: null, revisar });
  if (nombres.length > 1) return sin(true);
  if (nombres.length === 1) {
    const p = nombres[0];
    if (corroborados.some((c) => c.id !== p.id)) return sin(true);
    return coincide(p, "nombre");
  }
  // Un solo nombre necesita corroboración por un contacto propio, no común.
  if (normalizarNombre(datos.nombre).split(" ").length === 1 && corroborados.length === 1) {
    const p = corroborados[0];
    return coincide(p, telPropio(p) ? "teléfono" : "correo");
  }
  return sin(contactos.length > 0 || candidatos.some((p) => mismoPrimerNombre(datos.nombre, p.nombre)));
}

export function coincidenciasPareja<P extends PacienteComparable>(
  pacientes: P[],
  sol: { nombre: string; telefono: string; email?: string | null },
  pareja: { nombre: string; telefono?: string | null },
): SugerenciaIdentidades<P> {
  const a = identidad(pacientes, sol, pareja);
  const b = identidad(pacientes, pareja, sol);
  const solId = a.coincidencia?.paciente.id;
  const parejaId = b.coincidencia?.paciente.id;
  if (normalizarNombre(sol.nombre) === normalizarNombre(pareja.nombre) || (solId && solId === parejaId)) {
    return { solicitante: null, pareja: null, revisarSolicitante: true, revisarPareja: true };
  }
  return { solicitante: a.coincidencia, pareja: b.coincidencia, revisarSolicitante: a.revisar, revisarPareja: b.revisar };
}

/** Un vínculo existente solo resuelve un nombre corto si no hay otra identidad plausible. */
export function enlaceParejaCompatible<P extends PacienteComparable>(
  pacientes: P[], vinculada: { id: string; nombre: string }, nombre: string, solicitanteId: string,
) {
  const otros = pacientes.filter((p) => p.id !== solicitanteId && mismoPrimerNombre(p.nombre, nombre));
  if (vinculada.id === solicitanteId || !mismoPrimerNombre(vinculada.nombre, nombre)) return false;
  if (nombreCompatible(nombre, vinculada.nombre)) {
    return !otros.some((p) => p.id !== vinculada.id && nombreCompatible(nombre, p.nombre));
  }
  return normalizarNombre(nombre).split(" ").length === 1 && otros.length === 1 && otros[0].id === vinculada.id;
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
  const paciente = vinculada && enlaceParejaCompatible(pacientes, vinculada, pareja.nombre, sugerencia.solicitante.paciente.id)
    ? pacientes.find((p) => p.id === vinculada.id) : null;
  return paciente && (sugerencia.pareja?.paciente.id === paciente.id ||
      (!sugerencia.pareja && normalizarNombre(pareja.nombre).split(" ").length === 1))
    ? { ...sugerencia, pareja: { paciente, por: "vínculo" as const }, revisarPareja: false } : sugerencia;
}
