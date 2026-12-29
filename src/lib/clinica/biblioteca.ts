/** Biblioteca de materiales del terapeuta (migración 088). Al asignar se copia al paciente. */
import { getSupabaseClient } from "@/lib/supabase";
import { BUCKET_PACIENTES, copiarADocumento, esFaltaMigracion, subirArchivo } from "./documentos";
import { asignarMaterial, type TipoAsignacion } from "./espacio";
import { claveDiaLocal } from "./slots";

export const FALTA_MIGRACION_BIBLIOTECA =
  "Para usar la biblioteca falta aplicar la migración 088 en Supabase (está en supabase/PENDIENTES.md). Mientras tanto puedes asignar materiales uno por uno.";
const SIN_SUPABASE = "Faltan las variables de Supabase.";

export type MaterialRow = {
  id: string;
  tipo: TipoAsignacion;
  titulo: string;
  tema: string | null;
  indicaciones: string | null;
  contenido: string | null;
  url: string | null;
  archivo_path: string | null;
  archivo_nombre: string | null;
  mime: string | null;
  tamano: number | null;
};
export type DatosMaterial = { tipo: TipoAsignacion; titulo: string; tema: string; indicaciones: string; contenido: string; url: string | null; archivo: File | null };

const COLUMNAS = "id,tipo,titulo,tema,indicaciones,contenido,url,archivo_path,archivo_nombre,mime,tamano";
const mensajeDe = (error: { code?: string; message: string }) =>
  esFaltaMigracion(error) ? FALTA_MIGRACION_BIBLIOTECA : "No se pudo guardar el cambio. Revisa tu conexión e inténtalo de nuevo.";

export async function fetchMateriales() {
  const supabase = getSupabaseClient();
  if (!supabase) return { data: [] as MaterialRow[], falta: false, error: SIN_SUPABASE };
  const { data, error } = await supabase.from("gestionesjj_materiales").select(COLUMNAS).order("titulo", { ascending: true });
  if (!error) return { data: (data ?? []) as MaterialRow[], falta: false, error: null };
  const falta = esFaltaMigracion(error);
  return { data: [] as MaterialRow[], falta, error: falta ? null : "No se pudo leer la biblioteca. Revisa tu conexión." };
}

/** Crea o corrige (con `actual`). Lo ya asignado a pacientes no cambia. */
export async function guardarMaterial(datos: DatosMaterial, actual?: MaterialRow) {
  const supabase = getSupabaseClient();
  if (!supabase) return { data: null as MaterialRow | null, error: SIN_SUPABASE };
  const quitar = async (ruta: string | null | undefined) => {
    if (ruta) await supabase.storage.from(BUCKET_PACIENTES).remove([ruta]);
  };
  const esArchivo = datos.tipo === "archivo";
  const subida = esArchivo && datos.archivo ? await subirArchivo("biblioteca", datos.archivo) : null;
  if (subida && !subida.data) return { data: null, error: subida.error };
  const conservado: Pick<MaterialRow, "archivo_path" | "archivo_nombre" | "mime" | "tamano"> =
    esArchivo && actual?.archivo_path
      ? { archivo_path: actual.archivo_path, archivo_nombre: actual.archivo_nombre, mime: actual.mime, tamano: actual.tamano }
      : { archivo_path: null, archivo_nombre: null, mime: null, tamano: null };
  const fila: Omit<MaterialRow, "id"> = {
    tipo: datos.tipo,
    titulo: datos.titulo.trim(),
    tema: datos.tema.trim() || null,
    indicaciones: datos.indicaciones.trim() || null,
    contenido: datos.tipo === "lectura" ? datos.contenido.trim() : null,
    url: datos.tipo === "enlace" ? datos.url : null,
    ...(subida?.data ?? conservado),
  };
  const tabla = supabase.from("gestionesjj_materiales");
  const { data, error } = await (actual ? tabla.update(fila).eq("id", actual.id) : tabla.insert(fila)).select(COLUMNAS).single();
  if (error) {
    await quitar(subida?.data?.archivo_path);
    return { data: null, error: mensajeDe(error) };
  }
  // El archivo anterior ya no lo usa nadie: cada paciente tiene su copia.
  if (actual?.archivo_path && actual.archivo_path !== fila.archivo_path) await quitar(actual.archivo_path);
  return { data: data as MaterialRow, error: null };
}

export async function eliminarMaterial(m: MaterialRow) {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: SIN_SUPABASE };
  const { error } = await supabase.from("gestionesjj_materiales").delete().eq("id", m.id);
  if (error) return { error: mensajeDe(error) };
  if (m.archivo_path) await supabase.storage.from(BUCKET_PACIENTES).remove([m.archivo_path]);
  return { error: null };
}

export async function asignarDeBiblioteca(m: MaterialRow, pacienteId: string) {
  let documentoId: string | undefined;
  if (m.tipo === "archivo") {
    if (!m.archivo_path || !m.archivo_nombre) return { error: "Este material ya no tiene su archivo." };
    const copia = await copiarADocumento(
      { pacienteId, categoria: "material", titulo: m.titulo, nota: "", fecha: claveDiaLocal(new Date()), sesionId: null },
      { archivo_path: m.archivo_path, archivo_nombre: m.archivo_nombre, mime: m.mime, tamano: m.tamano }
    );
    if (!copia.data) return { error: copia.error };
    documentoId = copia.data.id;
  }
  return asignarMaterial({
    pacienteId,
    tipo: m.tipo,
    titulo: m.titulo,
    indicaciones: m.indicaciones ?? "",
    contenido: m.contenido ?? undefined,
    url: m.url ?? undefined,
    documentoId,
  });
}

const plano = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Por título, tema o indicaciones, sin importar tildes ni mayúsculas. */
export function filtrarMateriales<T extends { titulo: string; tema: string | null; indicaciones: string | null }>(materiales: T[], busqueda: string, tema = "") {
  const palabras = plano(busqueda).split(/\s+/).filter(Boolean);
  return materiales.filter((m) => {
    const texto = plano(`${m.titulo} ${m.tema ?? ""} ${m.indicaciones ?? ""}`);
    return (!tema || m.tema === tema) && palabras.every((p) => texto.includes(p));
  });
}

export const temasDe = (materiales: { tema: string | null }[]) =>
  [...new Set(materiales.map((m) => m.tema).filter((t): t is string => Boolean(t)))].sort((a, b) => a.localeCompare(b, "es"));
