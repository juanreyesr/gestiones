/**
 * Lo que ve el paciente en «Mi espacio». Función pura: arma la respuesta campo
 * por campo para que nunca salgan notas, puntuaciones ni nada no compartido.
 */
import { instrumentoPorId } from "@/lib/evaluaciones/instrumentos";
import { ordenarValoraciones, type Valoracion } from "./metas";
import { esTipoRegistro, validarRegistro, type Registro, type TipoRegistro } from "./registros";

export type TareaEspacio = { id: string; texto: string; hecha: boolean };
export type EvaluacionEspacio = { token: string; titulo: string; para: string | null; empezada: boolean };
export type AsignacionEspacio = {
  id: string;
  tipo: "lectura" | "enlace" | "archivo";
  titulo: string;
  indicaciones: string | null;
  contenido: string | null;
  url: string | null;
  vista: boolean;
  completada: boolean;
};
/** Las valoraciones son las del propio paciente: las del terapeuta no salen. */
export type MetaEspacio = { id: string; texto: string; plazo: string | null; lograda: boolean; valoraciones: Valoracion[] };
export type CitaEspacio = { fecha: string; hora: string; modalidad: string | null; direccion: string | null; mapsUrl: string | null; enlace: string | null };
export type Espacio = {
  nombre: string;
  cita: CitaEspacio | null;
  /** No se pudo verificar la agenda; no equivale a no tener citas. */
  citaNoDisponible?: boolean;
  tareas: TareaEspacio[];
  metas: MetaEspacio[];
  evaluaciones: EvaluacionEspacio[];
  asignaciones: AsignacionEspacio[];
  /** Los que activó el terapeuta y lo que el propio paciente anotó hace poco (sin las alertas). */
  registros: { activos: TipoRegistro[]; recientes: Registro[] };
};

export type FilaRegistro = { id: string; tipo: string; fecha: string; datos: unknown };
export type FilaMeta = { id: string; meta: string; plazo: string | null; estado: string; compartida_at: string | null };
export type FilaValoracion = Valoracion & { meta_id: string };
export type FilaCompromiso = {
  id: string;
  descripcion: string;
  cumplido: boolean;
  no_aplica_at: string | null;
  compartido_at: string | null;
  paciente_hecho_at: string | null;
};
export type FilaEvaluacion = { token: string; instrumento: string; estado: string; etiqueta: string | null; borrador: unknown };
export type FilaAsignacion = {
  id: string;
  tipo: AsignacionEspacio["tipo"];
  titulo: string;
  indicaciones: string | null;
  contenido: string | null;
  url: string | null;
  documento_id: string | null;
  visto_at: string | null;
  completado_at: string | null;
};

/** El paciente solo ve y marca lo que el terapeuta compartió y sigue pendiente. */
export const tareaVisible = (c: Pick<FilaCompromiso, "compartido_at" | "cumplido" | "no_aplica_at">) =>
  Boolean(c.compartido_at) && !c.cumplido && !c.no_aplica_at;

/** Pausadas y descartadas dejan de verse, aunque se hubieran compartido. */
export const metaVisible = (m: Pick<FilaMeta, "compartida_at" | "estado">) => Boolean(m.compartida_at) && (m.estado === "activa" || m.estado === "lograda");

/** Las de cuidadores solo aparecen si el paciente es menor: ahí el espacio lo usan sus padres. */
export function evaluacionVisible(e: Pick<FilaEvaluacion, "instrumento" | "estado">, esMenor: boolean) {
  const instrumento = instrumentoPorId(e.instrumento);
  return e.estado === "abierta" && Boolean(instrumento) && !instrumento?.soloTerapeuta && (instrumento?.responde === "paciente" || esMenor);
}

export const enlaceSeguro = (url: string | null) => (url && /^https?:\/\//i.test(url) ? url : null);

export function armarEspacio(datos: {
  nombre: string;
  esMenor: boolean;
  cita: CitaEspacio | null;
  /** No se pudo verificar la agenda; no equivale a no tener citas. */
  citaNoDisponible?: boolean;
  compromisos: FilaCompromiso[];
  evaluaciones: FilaEvaluacion[];
  asignaciones: FilaAsignacion[];
  metas?: FilaMeta[];
  valoraciones?: FilaValoracion[];
  registrosActivos?: string[];
  registros?: FilaRegistro[];
}): Espacio {
  const activos = (datos.registrosActivos ?? []).filter(esTipoRegistro);
  return {
    nombre: datos.nombre.trim().split(/\s+/)[0] ?? "",
    cita: datos.citaNoDisponible ? null : datos.cita,
    ...(datos.citaNoDisponible ? { citaNoDisponible: true } : {}),
    tareas: datos.compromisos.filter(tareaVisible).map((c) => ({ id: c.id, texto: c.descripcion, hecha: Boolean(c.paciente_hecho_at) })),
    metas: (datos.metas ?? []).filter(metaVisible).map((m) => ({
      id: m.id,
      texto: m.meta,
      plazo: m.plazo,
      lograda: m.estado === "lograda",
      valoraciones: ordenarValoraciones((datos.valoraciones ?? []).filter((v) => v.meta_id === m.id).map((v) => ({ fecha: v.fecha, puntuacion: v.puntuacion }))).slice(-10),
    })),
    evaluaciones: datos.evaluaciones
      .filter((e) => evaluacionVisible(e, datos.esMenor))
      .map((e) => ({
        token: e.token,
        titulo: instrumentoPorId(e.instrumento)?.tituloPublico ?? "Cuestionario",
        // La etiqueta suele ser el propio paciente: solo aclara si es para alguien más.
        para: e.etiqueta && e.etiqueta.trim() !== datos.nombre.trim() ? e.etiqueta : null,
        empezada: Boolean(e.borrador),
      })),
    asignaciones: datos.asignaciones
      // Si se borró el archivo del expediente, ya no hay nada que abrir.
      .filter((a) => (a.tipo === "archivo" ? a.documento_id : a.tipo === "enlace" ? enlaceSeguro(a.url) : a.contenido))
      .map((a) => ({
        id: a.id,
        tipo: a.tipo,
        titulo: a.titulo,
        indicaciones: a.indicaciones,
        contenido: a.tipo === "lectura" ? a.contenido : null,
        url: a.tipo === "enlace" ? enlaceSeguro(a.url) : null,
        vista: Boolean(a.visto_at),
        completada: Boolean(a.completado_at),
      })),
    registros: {
      activos,
      recientes: (datos.registros ?? []).flatMap((r) => {
        if (!esTipoRegistro(r.tipo) || !activos.includes(r.tipo)) return [];
        // Validar otra vez deja solo los campos conocidos.
        const v = validarRegistro(r.tipo, r.datos);
        return v.registro ? [{ id: r.id, fecha: r.fecha, ...v.registro }] : [];
      }),
    },
  };
}
