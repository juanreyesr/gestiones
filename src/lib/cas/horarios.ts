import { getSupabaseClient } from "@/lib/supabase";
import type { Aspirante } from "./aspirantes";

/**
 * Horarios de práctica del CAS UPANA (módulo interno, migración 076).
 *
 * - Turnos (medias jornadas): lunes a viernes mañana (8:00–12:00) y tarde
 *   (13:00–17:00; de 12:00 a 13:00 es el almuerzo) y sábado mañana (8:00–12:00).
 * - Cada turno tiene 4 sesiones de 50 minutos (4 horas).
 * - Cada estudiante cumple 8 horas semanales = 2 turnos: un día completo
 *   (mañana y tarde del mismo día) o dos medias jornadas en días distintos.
 * - 6 clínicas: en cada turno, cada clínica la ocupa un solo practicante.
 *   Capacidad: 11 turnos × 6 clínicas = 66 espacios = 33 practicantes.
 * - Prioridad: el número de inscripción menor elige primero.
 */

export const TURNOS = [
  { id: "lun_m", dia: "lun", diaNombre: "Lunes", jornada: "m" },
  { id: "lun_t", dia: "lun", diaNombre: "Lunes", jornada: "t" },
  { id: "mar_m", dia: "mar", diaNombre: "Martes", jornada: "m" },
  { id: "mar_t", dia: "mar", diaNombre: "Martes", jornada: "t" },
  { id: "mie_m", dia: "mie", diaNombre: "Miércoles", jornada: "m" },
  { id: "mie_t", dia: "mie", diaNombre: "Miércoles", jornada: "t" },
  { id: "jue_m", dia: "jue", diaNombre: "Jueves", jornada: "m" },
  { id: "jue_t", dia: "jue", diaNombre: "Jueves", jornada: "t" },
  { id: "vie_m", dia: "vie", diaNombre: "Viernes", jornada: "m" },
  { id: "vie_t", dia: "vie", diaNombre: "Viernes", jornada: "t" },
  { id: "sab_m", dia: "sab", diaNombre: "Sábado", jornada: "m" },
] as const;

export type TurnoId = (typeof TURNOS)[number]["id"];
export type Turno = (typeof TURNOS)[number];

export const CLINICAS = [1, 2, 3, 4, 5, 6] as const;

export const JORNADAS = {
  m: {
    nombre: "Mañana",
    horario: "8:00–12:00",
    sesiones: ["8:00–8:50", "9:00–9:50", "10:00–10:50", "11:00–11:50"],
  },
  t: {
    nombre: "Tarde",
    horario: "13:00–17:00",
    sesiones: ["13:00–13:50", "14:00–14:50", "15:00–15:50", "16:00–16:50"],
  },
} as const;

export const HORAS_POR_TURNO = 4;
export const TURNOS_POR_SEMANA = 2; // 8 horas
export const CAPACIDAD_ESPACIOS = TURNOS.length * CLINICAS.length; // 66
export const CAPACIDAD_PRACTICANTES = CAPACIDAD_ESPACIOS / TURNOS_POR_SEMANA; // 33

export const MODALIDADES = [
  { id: "indistinto", nombre: "Indistinto" },
  { id: "dia_completo", nombre: "Un día completo" },
  { id: "dos_medios", nombre: "Dos medias jornadas" },
] as const;
export type ModalidadId = (typeof MODALIDADES)[number]["id"];

export const turnoDe = (id: string) =>
  TURNOS.find((t) => t.id === id) ?? TURNOS[0];
export const etiquetaTurno = (id: string) => {
  const t = turnoDe(id);
  return `${t.diaNombre} · ${JORNADAS[t.jornada].nombre.toLowerCase()}`;
};
const indiceTurno = (id: string) => TURNOS.findIndex((t) => t.id === id);

export type Asignacion = {
  id?: string;
  aspirante_id: string;
  turno: TurnoId;
  clinica: number;
  fijo: boolean;
};

/** Datos de preferencia del aspirante (columnas de la migración 076). */
export type PreferenciasHorario = {
  turnos_disponibles?: string[] | null;
  modalidad?: ModalidadId | null;
};

export type AspiranteHorario = Aspirante & PreferenciasHorario;

// ============================================================
// Organización automática
// ============================================================

export type ResultadoOrganizacion = {
  /** Asignaciones nuevas (no fijas) que propone el algoritmo. */
  nuevas: Asignacion[];
  /** Aspirantes que no cupieron, con el motivo. */
  sinEspacio: { aspiranteId: string; motivo: string }[];
};

/**
 * Reparte a los aspirantes en turnos y clínicas, en orden de prioridad
 * (`ordenados` ya viene por número de inscripción). Respeta las asignaciones
 * fijas, la disponibilidad marcada y la modalidad preferida. Entre las
 * opciones válidas elige la de turnos menos ocupados (reparte la semana) y,
 * si puede, la misma clínica en los dos turnos.
 */
export function organizarHorarios(
  ordenados: AspiranteHorario[],
  fijas: Asignacion[],
): ResultadoOrganizacion {
  const ocupadas = new Map<string, Set<number>>(
    TURNOS.map((t) => [t.id, new Set<number>()]),
  );
  const porAspirante = new Map<string, Asignacion[]>();
  for (const f of fijas) {
    ocupadas.get(f.turno)?.add(f.clinica);
    porAspirante.set(f.aspirante_id, [
      ...(porAspirante.get(f.aspirante_id) ?? []),
      f,
    ]);
  }

  const libres = (turno: string) =>
    CLINICAS.filter((c) => !ocupadas.get(turno)?.has(c));
  const nuevas: Asignacion[] = [];
  const sinEspacio: ResultadoOrganizacion["sinEspacio"] = [];

  // Demanda de los que vienen después: cuánto «necesita» cada turno el resto.
  // Quien solo puede un turno pesa 1; quien puede en 6, pesa 1/6 en cada uno.
  // Así, quien tiene varias opciones igual de buenas toma la menos pedida y
  // no le quita su único espacio a alguien con número mayor.
  const demanda = new Map<string, number>(TURNOS.map((t) => [t.id, 0]));
  const disponiblesDe = (x: AspiranteHorario) =>
    x.turnos_disponibles && x.turnos_disponibles.length > 0
      ? x.turnos_disponibles
      : TURNOS.map((t) => t.id);
  const sumarDemanda = (x: AspiranteHorario, signo: 1 | -1) => {
    const lista = disponiblesDe(x);
    for (const t of lista) demanda.set(t, (demanda.get(t) ?? 0) + signo / lista.length);
  };
  ordenados.forEach((x) => sumarDemanda(x, 1));

  for (const a of ordenados) {
    sumarDemanda(a, -1); // su propia demanda no cuenta contra sí mismo
    const propias = porAspirante.get(a.id) ?? [];
    if (propias.length >= TURNOS_POR_SEMANA) continue;

    const disponibles = new Set<string>(
      a.turnos_disponibles && a.turnos_disponibles.length > 0
        ? a.turnos_disponibles
        : TURNOS.map((t) => t.id),
    );
    const modalidad: ModalidadId = a.modalidad ?? "indistinto";
    const yaTiene = propias.map((p) => p.turno);
    const diasOcupados = new Set(yaTiene.map((t) => turnoDe(t).dia));

    // Combinaciones posibles de turnos (pares si no tiene ninguno; uno si ya tiene uno fijo).
    type Opcion = { turnos: string[]; clinicas: number[]; puntaje: number };
    const opciones: Opcion[] = [];

    const elegirClinicas = (
      turnos: string[],
      preferida?: number,
    ): number[] | null => {
      // Misma clínica en todos los turnos si se puede (o la que ya tiene fija).
      const comunes = CLINICAS.filter((c) =>
        turnos.every((t) => !ocupadas.get(t)?.has(c)),
      );
      if (preferida && comunes.includes(preferida as (typeof CLINICAS)[number]))
        return turnos.map(() => preferida);
      if (comunes.length > 0) return turnos.map(() => comunes[0]);
      const sueltas = turnos.map((t) => libres(t)[0]);
      return sueltas.every((c) => c !== undefined) ? sueltas : null;
    };

    const puntuar = (turnos: string[], clinicas: number[]) => {
      const carga = turnos.reduce(
        (s, t) => s + (ocupadas.get(t)?.size ?? 0),
        0,
      );
      const mismaClinica =
        new Set([...clinicas, ...propias.map((p) => p.clinica)]).size === 1
          ? 0
          : 0.5;
      const presion = turnos.reduce((s, t) => s + (demanda.get(t) ?? 0), 0);
      const orden = turnos.reduce((s, t) => s + indiceTurno(t), 0) / 100; // desempate estable
      return carga + 3 * presion + mismaClinica + orden;
    };

    if (propias.length === 0) {
      for (let i = 0; i < TURNOS.length; i++) {
        for (let j = i + 1; j < TURNOS.length; j++) {
          const t1 = TURNOS[i];
          const t2 = TURNOS[j];
          if (!disponibles.has(t1.id) || !disponibles.has(t2.id)) continue;
          const mismoDia = t1.dia === t2.dia;
          if (modalidad === "dia_completo" && !mismoDia) continue;
          if (modalidad === "dos_medios" && mismoDia) continue;
          const clinicas = elegirClinicas([t1.id, t2.id]);
          if (!clinicas) continue;
          opciones.push({
            turnos: [t1.id, t2.id],
            clinicas,
            puntaje: puntuar([t1.id, t2.id], clinicas),
          });
        }
      }
    } else {
      // Ya tiene un turno fijo: completar con uno compatible.
      const fijo = turnoDe(yaTiene[0]);
      for (const t of TURNOS) {
        if (!disponibles.has(t.id) || yaTiene.includes(t.id)) continue;
        const mismoDia = t.dia === fijo.dia;
        if (modalidad === "dia_completo" && !mismoDia) continue;
        if (modalidad === "dos_medios" && mismoDia) continue;
        if (!mismoDia && diasOcupados.has(t.dia)) continue;
        const clinicas = elegirClinicas([t.id], propias[0].clinica);
        if (!clinicas) continue;
        opciones.push({
          turnos: [t.id],
          clinicas,
          puntaje: puntuar([t.id], clinicas),
        });
      }
    }

    if (opciones.length === 0) {
      sinEspacio.push({
        aspiranteId: a.id,
        motivo:
          a.turnos_disponibles && a.turnos_disponibles.length > 0
            ? "No quedan clínicas libres en los turnos que marcó como disponibles."
            : "No quedan clínicas libres en la semana.",
      });
      continue;
    }

    opciones.sort((x, y) => x.puntaje - y.puntaje);
    const mejor = opciones[0];
    mejor.turnos.forEach((turno, k) => {
      const nueva: Asignacion = {
        aspirante_id: a.id,
        turno: turno as TurnoId,
        clinica: mejor.clinicas[k],
        fijo: false,
      };
      nuevas.push(nueva);
      ocupadas.get(turno)?.add(mejor.clinicas[k]);
    });
  }

  return { nuevas, sinEspacio };
}

/** Estado de la semana de un aspirante según sus asignaciones. */
export function estadoSemana(asignaciones: Asignacion[]): {
  horas: number;
  texto: string;
  completo: boolean;
  aviso: string | null;
} {
  const ordenadas = [...asignaciones].sort(
    (x, y) => indiceTurno(x.turno) - indiceTurno(y.turno),
  );
  const horas = ordenadas.length * HORAS_POR_TURNO;
  if (ordenadas.length === 0)
    return { horas, texto: "Sin asignar", completo: false, aviso: null };
  const [a, b] = ordenadas;
  let texto: string;
  if (ordenadas.length === 2 && turnoDe(a.turno).dia === turnoDe(b.turno).dia) {
    const clin =
      a.clinica === b.clinica
        ? `Clínica ${a.clinica}`
        : `Clínicas ${a.clinica} y ${b.clinica}`;
    texto = `${turnoDe(a.turno).diaNombre} completo · ${clin}`;
  } else {
    texto = ordenadas
      .map((x) => `${etiquetaTurno(x.turno)} (C${x.clinica})`)
      .join(" + ");
  }
  const aviso =
    ordenadas.length < TURNOS_POR_SEMANA
      ? `Le faltan ${(TURNOS_POR_SEMANA - ordenadas.length) * HORAS_POR_TURNO} horas para las 8 semanales.`
      : ordenadas.length > TURNOS_POR_SEMANA
        ? `Tiene ${horas} horas: más de las 8 semanales.`
        : null;
  return {
    horas,
    texto,
    completo: ordenadas.length === TURNOS_POR_SEMANA,
    aviso,
  };
}

// ============================================================
// Base de datos
// ============================================================

const TABLA = "gestionesjj_cas_asignaciones";
const SIN_SUPABASE = "Faltan las variables de Supabase.";
export const MIGRACION_HORARIOS_PENDIENTE =
  "Los horarios necesitan la migración 076 (ver supabase/PENDIENTES.md). Hasta aplicarla puedes ver la propuesta, pero no guardarla.";

const esFaltante = (e: { code?: string; message: string }) =>
  e.code === "42P01" ||
  e.code === "PGRST205" ||
  e.code === "PGRST204" ||
  e.code === "42703" ||
  /does not exist|schema cache/i.test(e.message);

const mensaje = (e: { code?: string; message: string }) => {
  if (esFaltante(e)) return MIGRACION_HORARIOS_PENDIENTE;
  if (e.code === "23505")
    return "Esa clínica ya está ocupada en ese turno, o el estudiante ya tiene ese turno.";
  return e.message;
};

export async function fetchAsignaciones() {
  const supabase = getSupabaseClient();
  if (!supabase)
    return { data: [] as Asignacion[], error: SIN_SUPABASE, faltaTabla: false };
  const { data, error } = await supabase
    .from(TABLA)
    .select("id, aspirante_id, turno, clinica, fijo");
  if (error)
    return {
      data: [] as Asignacion[],
      error: mensaje(error),
      faltaTabla: esFaltante(error),
    };
  return { data: (data ?? []) as Asignacion[], error: null, faltaTabla: false };
}

/** Reemplaza las asignaciones no fijas por las nuevas (las fijas no se tocan). */
export async function guardarOrganizacion(nuevas: Asignacion[]) {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: SIN_SUPABASE };
  const borrado = await supabase.from(TABLA).delete().eq("fijo", false);
  if (borrado.error) return { error: mensaje(borrado.error) };
  if (nuevas.length === 0) return { error: null };
  const { error } = await supabase
    .from(TABLA)
    .insert(
      nuevas.map(({ aspirante_id, turno, clinica }) => ({
        aspirante_id,
        turno,
        clinica,
        fijo: false,
      })),
    );
  return { error: error ? mensaje(error) : null };
}

export async function borrarNoFijas() {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: SIN_SUPABASE };
  const { error } = await supabase.from(TABLA).delete().eq("fijo", false);
  return { error: error ? mensaje(error) : null };
}

/** Asignación a mano: queda fija para que la organización automática la respete. */
export async function asignarManual(
  aspiranteId: string,
  turno: TurnoId,
  clinica: number,
) {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: SIN_SUPABASE };
  const { error } = await supabase
    .from(TABLA)
    .insert({ aspirante_id: aspiranteId, turno, clinica, fijo: true });
  return { error: error ? mensaje(error) : null };
}

export async function quitarAsignacion(id: string) {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: SIN_SUPABASE };
  const { error } = await supabase.from(TABLA).delete().eq("id", id);
  return { error: error ? mensaje(error) : null };
}

export async function cambiarFijo(id: string, fijo: boolean) {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: SIN_SUPABASE };
  const { error } = await supabase.from(TABLA).update({ fijo }).eq("id", id);
  return { error: error ? mensaje(error) : null };
}

export async function guardarPreferencias(
  aspiranteId: string,
  turnos: string[] | null,
  modalidad: ModalidadId,
) {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: SIN_SUPABASE };
  const { error } = await supabase
    .from("gestionesjj_cas_aspirantes")
    .update({
      turnos_disponibles: turnos && turnos.length > 0 ? turnos : null,
      modalidad,
    })
    .eq("id", aspiranteId);
  return { error: error ? mensaje(error) : null };
}

// ============================================================
// Excel
// ============================================================

export async function exportarHorarioExcel(
  asignaciones: Asignacion[],
  aspirantes: Map<string, Aspirante>,
  orden: Map<string, number>,
) {
  const ExcelJS = (await import("exceljs")).default;
  const libro = new ExcelJS.Workbook();
  const azul = {
    type: "pattern" as const,
    pattern: "solid" as const,
    fgColor: { argb: "FF00247B" },
  };
  const blanco = { bold: true, color: { argb: "FFFFFFFF" } };
  const nombre = (id: string) => {
    const a = aspirantes.get(id);
    return a ? `#${orden.get(id) ?? ""} ${a.nombre_completo}` : "";
  };

  // Hoja 1: cuadrícula clínicas × turnos.
  const hoja = libro.addWorksheet("Horario semanal");
  hoja.columns = [
    { header: "Clínica", key: "c", width: 10 },
    ...TURNOS.map((t) => ({ header: "", key: t.id, width: 24 })),
  ];
  const fila1 = hoja.getRow(1);
  fila1.values = [
    "Clínica",
    ...TURNOS.map(
      (t) =>
        `${t.diaNombre}\n${JORNADAS[t.jornada].nombre} ${JORNADAS[t.jornada].horario}`,
    ),
  ];
  fila1.height = 32;
  fila1.font = blanco;
  fila1.fill = azul;
  fila1.alignment = {
    wrapText: true,
    vertical: "middle",
    horizontal: "center",
  };
  for (const c of CLINICAS) {
    const fila: Record<string, string> = { c: `Clínica ${c}` };
    for (const t of TURNOS) {
      const asig = asignaciones.find(
        (x) => x.turno === t.id && x.clinica === c,
      );
      fila[t.id] = asig ? nombre(asig.aspirante_id) : "";
    }
    hoja.addRow(fila).alignment = { wrapText: true, vertical: "middle" };
  }
  hoja.views = [{ state: "frozen", xSplit: 1, ySplit: 1 }];

  // Hoja 2: por estudiante.
  const hoja2 = libro.addWorksheet("Por estudiante");
  hoja2.columns = [
    { header: "Orden", key: "n", width: 8 },
    { header: "Nombre", key: "nombre", width: 34 },
    { header: "ID (carné)", key: "carne", width: 14 },
    { header: "Horario", key: "horario", width: 60 },
    { header: "Horas", key: "horas", width: 8 },
  ];
  hoja2.getRow(1).font = blanco;
  hoja2.getRow(1).fill = azul;
  const ids = [...new Set(asignaciones.map((a) => a.aspirante_id))].sort(
    (x, y) => (orden.get(x) ?? 0) - (orden.get(y) ?? 0),
  );
  for (const id of ids) {
    const propias = asignaciones.filter((a) => a.aspirante_id === id);
    const estado = estadoSemana(propias);
    hoja2.addRow({
      n: orden.get(id) ?? "",
      nombre: aspirantes.get(id)?.nombre_completo ?? "",
      carne: aspirantes.get(id)?.carne ?? "",
      horario: estado.texto,
      horas: estado.horas,
    });
  }

  const buffer = await libro.xlsx.writeBuffer();
  const blob = new Blob([buffer as BlobPart], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement("a");
  enlace.href = url;
  enlace.download = `cas-horario-${new Date().toISOString().slice(0, 10)}.xlsx`;
  enlace.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

// ============================================================
// Turnos que elige el estudiante (formulario público y «mis datos»)
// ============================================================

const IDS_TURNOS = new Set<string>(TURNOS.map((t) => t.id));

/** Deja solo turnos válidos, sin repetir y en el orden de la semana. */
export function limpiarTurnos(valor: unknown): TurnoId[] {
  if (!Array.isArray(valor)) return [];
  const elegidos = new Set(valor.filter((v): v is string => typeof v === "string" && IDS_TURNOS.has(v)));
  return TURNOS.map((t) => t.id).filter((id) => elegidos.has(id));
}

/**
 * Comprueba que los turnos alcancen para las 8 horas semanales y sean
 * coherentes con la modalidad. Devuelve el problema o null.
 */
export function validarTurnos(turnos: string[], modalidad: ModalidadId): string | null {
  if (turnos.length < TURNOS_POR_SEMANA)
    return "Selecciona al menos un día con jornada completa o dos medias jornadas (8 horas por semana).";
  const dias = new Map<string, Set<string>>();
  for (const id of turnos) {
    const t = turnoDe(id);
    dias.set(t.dia, new Set([...(dias.get(t.dia) ?? []), t.jornada]));
  }
  const hayDiaCompleto = [...dias.values()].some((j) => j.has("m") && j.has("t"));
  if (modalidad === "dia_completo" && !hayDiaCompleto)
    return "Elegiste «un día completo»: marca al menos un día con jornada completa (mañana y tarde).";
  if (modalidad === "dos_medios" && dias.size < 2)
    return "Elegiste «dos medias jornadas»: marca jornadas en al menos dos días distintos.";
  return null;
}

/** «Lunes (completo), Miércoles (tarde), Sábado (mañana)». */
export function resumenTurnos(turnos: string[] | null | undefined): string {
  if (!turnos || turnos.length === 0) return "";
  const dias: { nombre: string; jornadas: Set<string> }[] = [];
  for (const t of TURNOS) {
    if (!turnos.includes(t.id)) continue;
    const ultimo = dias[dias.length - 1];
    if (ultimo && ultimo.nombre === t.diaNombre) ultimo.jornadas.add(t.jornada);
    else dias.push({ nombre: t.diaNombre, jornadas: new Set([t.jornada]) });
  }
  return dias
    .map((d) => `${d.nombre} (${d.jornadas.size === 2 ? "completo" : d.jornadas.has("m") ? "mañana" : "tarde"})`)
    .join(", ");
}
