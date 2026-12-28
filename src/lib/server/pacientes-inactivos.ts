import type { SupabaseClient } from "@supabase/supabase-js";
import { esc } from "./telegram";

// Pacientes inactivos:
// - Cada mañana (resumen de las 7:00 a. m.) pasan a «inactivo» los pacientes
//   activos que llevan 3 meses sin sesión y no tienen cita próxima; sus
//   seguimientos de evaluaciones se pausan (ya no llegan recordatorios).
// - Al aprobar o crear una cita para un paciente inactivo, vuelve a «activo»
//   y se avisa cuánto tiempo pasó desde su última sesión.

export const DIAS_INACTIVIDAD = 90;
const ZONA = "America/Guatemala";
const DIA_MS = 86_400_000;

/** «12 de agosto de 2026» (hora de Guatemala). */
export const fechaCorta = (iso: string) =>
  new Intl.DateTimeFormat("es-GT", { timeZone: ZONA, day: "numeric", month: "long", year: "numeric" }).format(new Date(iso));

/** «4 meses y 10 días», «1 año y 2 meses», «25 días» entre una fecha y ahora. */
export function tiempoDesde(iso: string, ahora = new Date()) {
  const desde = new Date(iso);
  const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
  // Meses de calendario completos y los días que sobran.
  let meses = (ahora.getUTCFullYear() - desde.getUTCFullYear()) * 12 + (ahora.getUTCMonth() - desde.getUTCMonth());
  const sumarMeses = (n: number) => {
    const f = new Date(desde);
    f.setUTCMonth(f.getUTCMonth() + n);
    return f;
  };
  if (sumarMeses(meses).getTime() > ahora.getTime()) meses -= 1;
  meses = Math.max(0, meses);
  const dias = Math.max(0, Math.floor((ahora.getTime() - sumarMeses(meses).getTime()) / DIA_MS));
  if (meses === 0) return plural(dias, "día", "días");
  if (meses < 12) return dias > 0 ? `${plural(meses, "mes", "meses")} y ${plural(dias, "día", "días")}` : plural(meses, "mes", "meses");
  const anios = Math.floor(meses / 12);
  const m = meses % 12;
  return m > 0 ? `${plural(anios, "año", "años")} y ${plural(m, "mes", "meses")}` : plural(anios, "año", "años");
}

/** Fecha (ISO) de la última sesión del paciente antes de `antesDe`: cita atendida o sesión registrada. */
export async function ultimaSesion(admin: SupabaseClient, pacienteId: string, antesDe = new Date().toISOString()) {
  const [{ data: cita }, { data: sesion }] = await Promise.all([
    admin
      .from("gestionesjj_citas")
      .select("inicio")
      .eq("paciente_id", pacienteId)
      .eq("estado", "completada")
      .lt("inicio", antesDe)
      .order("inicio", { ascending: false })
      .limit(1)
      .maybeSingle(),
    admin
      .from("gestionesjj_sesiones")
      .select("iniciada_at")
      .eq("paciente_id", pacienteId)
      .lt("iniciada_at", antesDe)
      .order("iniciada_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  const fechas = [(cita as { inicio: string } | null)?.inicio, (sesion as { iniciada_at: string } | null)?.iniciada_at].filter(
    (f): f is string => Boolean(f),
  );
  return fechas.length ? fechas.reduce((a, b) => (Date.parse(a) > Date.parse(b) ? a : b)) : null;
}

export type Reactivado = { pacienteId: string; nombre: string; ultima: string | null; seguimientosPausados: number };

/** Texto del aviso (HTML de Telegram o texto plano para el panel). */
export function textoReactivado(r: Reactivado, html = true) {
  const b = (t: string) => (html ? `<b>${esc(t)}</b>` : t);
  const ultima = r.ultima
    ? `Su última sesión fue el ${fechaCorta(r.ultima)} (hace ${tiempoDesde(r.ultima)}).`
    : "No tiene sesiones registradas.";
  const seguimientos = r.seguimientosPausados
    ? r.seguimientosPausados === 1
      ? " Tiene 1 seguimiento de evaluación pausado: reactívalo en su expediente si lo necesitas."
      : ` Tiene ${r.seguimientosPausados} seguimientos de evaluación pausados: reactívalos en su expediente si los necesitas.`
    : "";
  return `♻️ ${b(r.nombre)} estaba como paciente ${b("inactivo")}. ${ultima} Ya quedó otra vez como activo.${seguimientos}`;
}

/** Si la cita es de pacientes inactivos (quien la pidió o su pareja), los pasa a activos y devuelve los datos para el aviso. */
export async function reactivarPacientesDeCita(admin: SupabaseClient, citaId: string): Promise<Reactivado[]> {
  const { data } = await admin.from("gestionesjj_citas").select("paciente_id,inicio").eq("id", citaId).maybeSingle();
  const cita = data as { paciente_id: string | null; inicio: string } | null;
  if (!cita) return [];
  // Aparte: la columna llega con la migración 084.
  const { data: extra } = await admin.from("gestionesjj_citas").select("pareja_paciente_id").eq("id", citaId).maybeSingle();
  const parejaId = (extra as { pareja_paciente_id?: string | null } | null)?.pareja_paciente_id;
  const hechos: Reactivado[] = [];
  for (const id of [cita.paciente_id, parejaId]) {
    const reactivado = id ? await reactivarPaciente(admin, id, cita.inicio) : null;
    if (reactivado) hechos.push(reactivado);
  }
  return hechos;
}

async function reactivarPaciente(admin: SupabaseClient, pacienteId: string, inicio: string): Promise<Reactivado | null> {
  const { data: cambiado } = await admin
    .from("gestionesjj_pacientes")
    .update({ estado: "activo" })
    .eq("id", pacienteId)
    .eq("estado", "inactivo")
    .select("nombre");
  const nombre = (cambiado?.[0] as { nombre: string } | undefined)?.nombre;
  if (!nombre) return null;
  const [ultima, { count }] = await Promise.all([
    ultimaSesion(admin, pacienteId, inicio),
    admin
      .from("gestionesjj_evaluacion_seguimientos")
      .select("id", { count: "exact", head: true })
      .eq("paciente_id", pacienteId)
      .eq("activo", false),
  ]);
  return { pacienteId, nombre, ultima, seguimientosPausados: count ?? 0 };
}

/** Línea para el recordatorio de la cita: «Regresa después de 4 meses sin sesión» (null si no aplica). */
export async function lineaRegreso(admin: SupabaseClient, pacienteId: string | null, inicioCita: string) {
  if (!pacienteId) return null;
  const ultima = await ultimaSesion(admin, pacienteId, inicioCita);
  if (!ultima || Date.parse(inicioCita) - Date.parse(ultima) < DIAS_INACTIVIDAD * DIA_MS) return null;
  return `♻️ Regresa después de ${esc(tiempoDesde(ultima, new Date(inicioCita)))} sin sesión (la última fue el ${esc(fechaCorta(ultima))}).`;
}

export type Inactivado = { id: string; nombre: string; ultima: string | null };

type Lectura = { data: unknown; error: unknown; count: number | null };
const sinInactivaciones = () => ({ inactivados: [] as Inactivado[], seguimientos: 0 });

function lecturaCompleta(resultado: Lectura, origen: string): resultado is Lectura & { data: unknown[] } {
  if (!resultado.error && Array.isArray(resultado.data) && resultado.count === resultado.data.length) return true;
  // El origen es una etiqueta fija: no registrar datos o errores de pacientes.
  console.warn(`[pacientes-inactivos] Revisión omitida: lectura incompleta (${origen}).`);
  return false;
}

/**
 * Pasa a «inactivo» a los pacientes activos sin sesión en los últimos 3 meses
 * (ni cita próxima, ni expediente creado en ese tiempo) y pausa sus
 * seguimientos de evaluaciones. Idempotente: se puede llamar varias veces.
 */
export async function marcarPacientesInactivos(admin: SupabaseClient, ahora = new Date()) {
  const limite = new Date(ahora.getTime() - DIAS_INACTIVIDAD * DIA_MS).toISOString();
  const activos = await admin
    .from("gestionesjj_pacientes")
    .select("id,nombre,created_at", { count: "exact" })
    .eq("estado", "activo")
    .lt("created_at", limite)
    .limit(5000);
  if (!lecturaCompleta(activos, "pacientes_activos")) return sinInactivaciones();
  const candidatos = activos.data as { id: string; nombre: string; created_at: string }[];
  if (!candidatos.length) return { inactivados: [] as Inactivado[], seguimientos: 0 };

  const ids = candidatos.map((p) => p.id);
  const ultima = new Map<string, string>();
  const anotar = (id: string | null, fecha: string | null) => {
    if (!id || !fecha) return;
    const actual = ultima.get(id);
    if (!actual || Date.parse(fecha) > Date.parse(actual)) ultima.set(id, fecha);
  };
  const recientes = new Set<string>();
  // Quien asiste como pareja a una cita reciente o próxima tampoco está inactivo (columna de la migración 084).
  const comoPareja = await admin
    .from("gestionesjj_citas")
    .select("pareja_paciente_id", { count: "exact" })
    .not("pareja_paciente_id", "is", null)
    .in("estado", ["pendiente", "confirmada"])
    .gte("inicio", limite)
    .limit(5000);
  if ((comoPareja.error as { code?: string } | null)?.code !== "42703") {
    if (!lecturaCompleta(comoPareja, "citas_pareja")) return sinInactivaciones();
    for (const c of comoPareja.data as { pareja_paciente_id: string }[]) recientes.add(c.pareja_paciente_id);
  }
  // Por lotes, para no pasar el límite de longitud de la URL.
  for (let i = 0; i < ids.length; i += 150) {
    const lote = ids.slice(i, i + 150);
    const [citas, proximas, sesiones] = await Promise.all([
      admin.from("gestionesjj_citas").select("paciente_id,inicio", { count: "exact" }).in("paciente_id", lote).eq("estado", "completada").limit(20000),
      admin
        .from("gestionesjj_citas")
        .select("paciente_id", { count: "exact" })
        .in("paciente_id", lote)
        .in("estado", ["pendiente", "confirmada"])
        .gte("inicio", limite)
        .limit(5000),
      admin.from("gestionesjj_sesiones").select("paciente_id,iniciada_at", { count: "exact" }).in("paciente_id", lote).limit(20000),
    ]);
    // Validar todos los lotes antes de la primera escritura. Un fallo o un
    // límite de filas no equivale a ausencia de actividad.
    if (!lecturaCompleta(citas, "citas_completadas") ||
        !lecturaCompleta(proximas, "citas_proximas") ||
        !lecturaCompleta(sesiones, "sesiones")) return sinInactivaciones();
    for (const c of citas.data as { paciente_id: string; inicio: string }[]) anotar(c.paciente_id, c.inicio);
    for (const s of sesiones.data as { paciente_id: string; iniciada_at: string }[]) anotar(s.paciente_id, s.iniciada_at);
    for (const c of proximas.data as { paciente_id: string }[]) recientes.add(c.paciente_id);
  }

  const inactivar = candidatos.filter((p) => {
    if (recientes.has(p.id)) return false;
    const fecha = ultima.get(p.id);
    return !fecha || Date.parse(fecha) < Date.parse(limite);
  });
  if (!inactivar.length) return { inactivados: [] as Inactivado[], seguimientos: 0 };

  const inactivados: Inactivado[] = [];
  let seguimientos = 0;
  for (let i = 0; i < inactivar.length; i += 150) {
    const lote = inactivar.slice(i, i + 150).map((p) => p.id);
    const { data: cambiados } = await admin
      .from("gestionesjj_pacientes")
      .update({ estado: "inactivo" })
      .in("id", lote)
      .eq("estado", "activo")
      .select("id");
    const hechos = new Set(((cambiados ?? []) as { id: string }[]).map((p) => p.id));
    if (!hechos.size) continue;
    const { data: pausados } = await admin
      .from("gestionesjj_evaluacion_seguimientos")
      .update({ activo: false })
      .in("paciente_id", [...hechos])
      .eq("activo", true)
      .select("id");
    seguimientos += pausados?.length ?? 0;
    for (const p of inactivar) if (hechos.has(p.id)) inactivados.push({ id: p.id, nombre: p.nombre, ultima: ultima.get(p.id) ?? null });
  }
  return { inactivados, seguimientos };
}

/** Aviso de Telegram con los pacientes que pasaron a inactivos. */
export function textoInactivados(inactivados: Inactivado[], seguimientos: number) {
  const lista = inactivados
    .slice(0, 40)
    .map((p) => `• ${esc(p.nombre)} — ${p.ultima ? `última sesión: ${esc(fechaCorta(p.ultima))}` : "sin sesiones registradas"}`);
  return [
    `💤 <b>Pacientes que pasaron a inactivos (${inactivados.length})</b>`,
    `Llevan ${DIAS_INACTIVIDAD / 30} meses sin sesión y no tienen cita próxima:`,
    ...lista,
    inactivados.length > 40 ? `… y ${inactivados.length - 40} más.` : null,
    seguimientos ? `\n🛑 Pausé ${seguimientos === 1 ? "1 seguimiento de evaluación" : `${seguimientos} seguimientos de evaluación`}: ya no te llegarán sus recordatorios.` : null,
    "\nSi alguno vuelve a pedir cita, al aprobarla regresa a activo y te digo cuánto tiempo pasó.",
  ]
    .filter((l) => l !== null)
    .join("\n");
}
