/**
 * Perfil rápido: quién es el paciente y en qué va, para tener contexto en
 * segundos desde la cita. «Repaso» cubre lo que toca en la sesión de hoy.
 * SOLO panel del psicólogo.
 */
import { atencionDe, type EvaluacionRespuestaRow, type InformeRow } from "@/lib/evaluaciones/evaluaciones";
import { resumenRespuesta } from "@/lib/evaluaciones/resumen-respuesta";
import { edadHoy } from "./edad";
import type { RegistroRow } from "./registros";
import { separarCompromisos } from "./repaso";
import type { CitaRow, CompromisoRow, PacienteRow, SesionRow } from "./types";

type DatosPersonales = Pick<
  PacienteRow,
  "fechaNacimiento" | "estadoCivil" | "ocupacion" | "escolaridad" | "tieneHijos" | "hijos" | "viveSolo" | "conviveCon" | "conviveOtros"
>;

/** «2 hijos (8 y 5 años)»; `null` si no se ha respondido. */
export function textoHijos({ hijos, tieneHijos }: Pick<PacienteRow, "tieneHijos" | "hijos">) {
  if (tieneHijos === null) return null;
  if (!tieneHijos) return "Sin hijos";
  if (!hijos.length) return "Tiene hijos";
  const edades = hijos.map((h) => String(h.edad ?? "").trim()).filter(Boolean);
  const total = `${hijos.length} ${hijos.length === 1 ? "hijo" : "hijos"}`;
  if (!edades.length) return total;
  // Lo escribe el paciente: puede venir «8» o «8 meses». Solo se agrega «años» si todo son números.
  const unidad = edades.every((e) => /^\d+$/.test(e)) ? (edades.length === 1 && edades[0] === "1" ? " año" : " años") : "";
  const lista = edades.length > 1 ? `${edades.slice(0, -1).join(", ")} y ${edades[edades.length - 1]}` : edades[0];
  return `${total} (${lista}${unidad})`;
}

export function textoConvivencia({ conviveCon, conviveOtros, viveSolo }: Pick<PacienteRow, "viveSolo" | "conviveCon" | "conviveOtros">) {
  if (viveSolo === null) return null;
  if (viveSolo) return "Vive solo/a";
  const personas = [...conviveCon.filter((c) => c !== "Otros"), ...(conviveOtros?.trim() ? [conviveOtros.trim()] : [])];
  return personas.length ? `Vive con: ${personas.join(", ")}` : "Vive acompañado/a";
}

/** Datos generales en dos renglones; solo lo que se sabe. */
export function lineasPersonales(p: DatosPersonales, hoy = new Date()) {
  const edad = edadHoy(p.fechaNacimiento, hoy);
  const limpia = (t: string | null) => t?.trim() || null;
  return [
    [edad === null ? null : `${edad} ${edad === 1 ? "año" : "años"}`, limpia(p.estadoCivil), limpia(p.ocupacion), limpia(p.escolaridad)],
    [textoHijos(p), textoConvivencia(p)],
  ]
    .map((linea) => linea.filter(Boolean).join(" · "))
    .filter(Boolean);
}

export type AlertaPasada = { id: string; fecha: string; origen: string; texto: string; atendida: boolean | null };

/** Alertas del paciente, de la más reciente a la más antigua. `atendida` null: no se pudo comprobar. */
export function alertasDelPaciente(
  respuestas: EvaluacionRespuestaRow[],
  informes: Record<string, InformeRow>,
  registros: Pick<RegistroRow, "id" | "fecha" | "alertas" | "atendidoAt">[],
  informesLeidos = true
): AlertaPasada[] {
  return [
    ...respuestas.flatMap((r) => {
      const { alertas, instrumento } = resumenRespuesta(r);
      if (!alertas.length) return [];
      return [{ id: r.id, fecha: r.fecha ?? r.createdAt.slice(0, 10), origen: instrumento, texto: alertas.join(" · "), atendida: informesLeidos ? Boolean(atencionDe(informes[r.id])) : null }];
    }),
    ...registros
      .filter((r) => r.alertas.length > 0)
      .map((r) => ({ id: r.id, fecha: r.fecha, origen: "Registro en «Mi espacio»", texto: `«${r.alertas.join("» · «")}»`, atendida: Boolean(r.atendidoAt) })),
  ].sort((a, b) => b.fecha.localeCompare(a.fecha));
}

export type ProcesoPaciente = {
  total: number;
  primera: SesionRow | null;
  ultima: SesionRow | null;
  /** Lo acordado en la última sesión, cumplido o no. */
  tareas: CompromisoRow[];
  /** Pendientes que vienen de sesiones más antiguas. */
  anteriores: number;
};

export function procesoDelPaciente(sesiones: SesionRow[], sinCumplir: CompromisoRow[]): ProcesoPaciente {
  const finalizadas = sesiones.filter((s) => s.estado === "finalizada").sort((a, b) => Date.parse(b.iniciadaAt) - Date.parse(a.iniciadaAt));
  const ultima = finalizadas[0] ?? null;
  return {
    total: finalizadas.length,
    primera: finalizadas[finalizadas.length - 1] ?? null,
    ultima,
    tareas: ultima ? separarCompromisos(ultima.compromisos, ultima).recientes : [],
    anteriores: separarCompromisos(sinCumplir, ultima).anteriores.length,
  };
}

/** La cita activa que sigue después de la que se está viendo (y nunca una pasada). */
export function citaSiguiente(citas: CitaRow[], actual: Pick<CitaRow, "id" | "inicio">, ahora = new Date()) {
  const desde = Math.max(Date.parse(actual.inicio), ahora.getTime());
  return (
    citas
      .filter((c) => c.id !== actual.id && (c.estado === "pendiente" || c.estado === "confirmada") && Date.parse(c.inicio) > desde)
      .sort((a, b) => Date.parse(a.inicio) - Date.parse(b.inicio))[0] ?? null
  );
}
