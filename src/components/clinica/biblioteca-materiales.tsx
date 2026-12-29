"use client";

import { ExternalLink, Pencil, Plus, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
  eliminarMaterial,
  FALTA_MIGRACION_BIBLIOTECA,
  fetchMateriales,
  filtrarMateriales,
  guardarMaterial,
  temasDe,
  type DatosMaterial,
  type MaterialRow,
} from "@/lib/clinica/biblioteca";
import { urlDocumento } from "@/lib/clinica/documentos";
import { MATERIALES_SUGERIDOS, type MaterialSugerido } from "@/lib/clinica/materiales-sugeridos";
import { ConfirmDialog } from "../confirm-dialog";
import { CamposMaterial, errorMaterial, MATERIAL_VACIO, materialListo, TIPOS_MATERIAL } from "./campos-material";
import { BTN_ACCENT, BTN_GHOST, EmptyState, Field, SectionCard } from "./ui";

const MINI = `${BTN_GHOST} !px-2.5 !py-1.5 text-xs`;

function FormularioMaterial({ actual, onCerrar, onGuardado, temas }: { actual?: MaterialRow; onCerrar: () => void; onGuardado: () => void; temas: string[] }) {
  const [datos, setDatos] = useState<DatosMaterial>(() =>
    actual
      ? { tipo: actual.tipo, titulo: actual.titulo, tema: actual.tema ?? "", indicaciones: actual.indicaciones ?? "", contenido: actual.contenido ?? "", url: actual.url, archivo: null }
      : MATERIAL_VACIO
  );
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);
  const poner = (cambio: Partial<DatosMaterial>) => setDatos((d) => ({ ...d, ...cambio }));

  const guardar = async () => {
    const falta = errorMaterial(datos, Boolean(actual?.archivo_path));
    setError(falta ?? "");
    if (falta) return;
    setGuardando(true);
    const { error: e } = await guardarMaterial(materialListo(datos), actual);
    setGuardando(false);
    if (e) setError(e);
    else onGuardado();
  };

  return (
    <div className="grid gap-3 border border-emerald-300/30 bg-emerald-300/5 p-3" data-testid="form-material">
      <CamposMaterial datos={datos} etiquetaArchivo={actual?.archivo_nombre ? `Cambiar archivo (ahora: ${actual.archivo_nombre})` : "Subir archivo"} poner={poner}>
        <Field label="Tema (opcional, para encontrarlo)">
          <input className="field" list="temas-material" maxLength={60} onChange={(e) => poner({ tema: e.target.value })} placeholder="Ansiedad, sueño, crianza…" value={datos.tema} />
          <datalist id="temas-material">{temas.map((t) => <option key={t} value={t} />)}</datalist>
        </Field>
      </CamposMaterial>
      {actual ? <p className="text-xs text-slate-400">Los pacientes que ya lo tienen conservan la versión anterior.</p> : null}
      {error ? <p className="text-sm text-red-200" role="alert">{error}</p> : null}
      <div className="flex flex-wrap gap-2">
        <button className={BTN_ACCENT} disabled={guardando} onClick={() => void guardar()} type="button">{guardando ? "Guardando…" : "Guardar"}</button>
        <button className={BTN_GHOST} disabled={guardando} onClick={onCerrar} type="button">Cancelar</button>
      </div>
    </div>
  );
}

function VerMaterial({ m, onError }: { m: MaterialRow; onError: (e: string) => void }) {
  const [abierto, setAbierto] = useState(false);
  if (m.tipo === "enlace" && m.url)
    return <a aria-label={`Abrir: ${m.titulo}`} className={MINI} href={m.url} rel="noopener noreferrer" target="_blank"><ExternalLink className="h-3.5 w-3.5" /> Abrir</a>;
  if (m.tipo === "archivo")
    return (
      <button
        aria-label={`Abrir: ${m.titulo}`}
        className={MINI}
        onClick={async () => {
          // La pestaña se abre antes de esperar: si no, el navegador la bloquea.
          const pestana = window.open("", "_blank");
          const { url } = await urlDocumento({ archivoPath: m.archivo_path ?? "", archivoNombre: m.archivo_nombre ?? "" });
          if (url && pestana) {
            pestana.opener = null;
            pestana.location.href = url;
          } else {
            pestana?.close();
            onError(url ? "El navegador bloqueó la pestaña. Permite las ventanas emergentes e inténtalo de nuevo." : "No se pudo abrir el archivo. Revisa tu conexión.");
          }
        }}
        type="button"
      >
        <ExternalLink className="h-3.5 w-3.5" /> Abrir
      </button>
    );
  return (
    <>
      <button aria-expanded={abierto} aria-label={`${abierto ? "Ocultar" : "Leer"}: ${m.titulo}`} className={MINI} onClick={() => setAbierto(!abierto)} type="button">{abierto ? "Ocultar" : "Leer"}</button>
      {abierto ? <div className="order-last max-h-72 basis-full overflow-y-auto whitespace-pre-wrap break-words bg-white/4 p-3 text-sm leading-6 text-slate-200">{m.contenido}</div> : null}
    </>
  );
}

/** Pestaña «Biblioteca»: materiales que se reutilizan entre pacientes. */
export function BibliotecaMateriales() {
  const [materiales, setMateriales] = useState<MaterialRow[]>([]);
  const [estado, setEstado] = useState<"cargando" | "falta" | "listo" | "error">("cargando");
  const [error, setError] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const [tema, setTema] = useState("");
  const [editando, setEditando] = useState<"nuevo" | MaterialRow | null>(null);
  const [borrar, setBorrar] = useState<MaterialRow | null>(null);
  const [ocupado, setOcupado] = useState("");

  const cargar = useCallback(async () => {
    const r = await fetchMateriales();
    setError(r.error ?? "");
    if (r.error) return setEstado((e) => (e === "listo" ? e : "error"));
    setMateriales(r.data);
    setEstado(r.falta ? "falta" : "listo");
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial
    void cargar();
  }, [cargar]);

  const agregarSugerido = async (s: MaterialSugerido) => {
    setError("");
    setOcupado(s.url);
    const { error: e } = await guardarMaterial({ tipo: "enlace", titulo: s.titulo, tema: s.tema, indicaciones: s.indicaciones, contenido: "", url: s.url, archivo: null });
    setOcupado("");
    if (e) setError(e);
    else await cargar();
  };

  const temas = temasDe(materiales);
  // Al borrar el último de un tema, el filtro no deja la lista vacía.
  const temaActivo = temas.includes(tema) ? tema : "";
  const visibles = filtrarMateriales(materiales, busqueda, temaActivo);
  const sugeridos = MATERIALES_SUGERIDOS.filter((s) => !materiales.some((m) => m.url === s.url));

  return (
    <div className="grid gap-5" data-testid="biblioteca">
      <SectionCard
        action={
          estado === "listo" && !editando ? (
            <button className={BTN_ACCENT} onClick={() => setEditando("nuevo")} type="button"><Plus className="h-4 w-4" /> Agregar material</button>
          ) : null
        }
        title="Biblioteca de materiales"
      >
        <div className="grid gap-3">
          <p className="text-sm leading-6 text-slate-300">Tus lecturas, enlaces y archivos para asignar desde el expediente, en «Espacio del paciente». Nadie los ve hasta que los asignas.</p>
          {error ? <p className="border border-red-400/40 bg-red-400/10 p-2.5 text-sm text-red-200" role="alert">{error}</p> : null}
          {estado === "cargando" ? <p className="text-sm text-slate-400" role="status">Cargando…</p> : null}
          {estado === "error" ? <button className={`${BTN_GHOST} w-fit`} onClick={() => void cargar()} type="button">Reintentar</button> : null}
          {estado === "falta" ? <p className="border border-amber-400/30 bg-amber-400/10 p-3 text-sm text-amber-100">{FALTA_MIGRACION_BIBLIOTECA}</p> : null}
          {editando ? (
            <FormularioMaterial
              actual={editando === "nuevo" ? undefined : editando}
              key={editando === "nuevo" ? "nuevo" : editando.id}
              onCerrar={() => setEditando(null)}
              onGuardado={() => {
                setEditando(null);
                void cargar();
              }}
              temas={temas}
            />
          ) : null}
          {materiales.length ? (
            <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
              <input aria-label="Buscar en la biblioteca" className="field" onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar por título, tema o indicaciones" type="search" value={busqueda} />
              {temas.length > 1 ? (
                <select aria-label="Filtrar por tema" className="field" onChange={(e) => setTema(e.target.value)} value={temaActivo}>
                  <option value="">Todos los temas</option>
                  {temas.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              ) : null}
            </div>
          ) : null}
          {estado === "listo" && !materiales.length && !editando ? <EmptyState>Aún no hay materiales. Agrega el primero o parte de las lecturas sugeridas.</EmptyState> : null}
          {materiales.length && !visibles.length ? <p className="text-sm text-slate-400">Nada coincide con esa búsqueda.</p> : null}
          <ul className="grid gap-2">
            {visibles.map((m) => (
              <li className="flex flex-wrap items-start justify-between gap-3 border border-white/10 bg-white/4 p-3" data-testid="material" key={m.id}>
                <span className="min-w-0 flex-1 basis-56">
                  <span className="block break-words text-sm font-semibold text-slate-100">{m.titulo}</span>
                  <span className="text-xs text-slate-400">{[m.tema, TIPOS_MATERIAL.find((t) => t.id === m.tipo)?.nombre].filter(Boolean).join(" · ")}</span>
                  {m.indicaciones ? <span className="mt-1 block break-words text-sm leading-5 text-slate-300">{m.indicaciones}</span> : null}
                </span>
                <span className="contents">
                  <VerMaterial m={m} onError={setError} />
                  <button aria-label={`Editar: ${m.titulo}`} className={MINI} disabled={editando !== null} onClick={() => setEditando(m)} type="button"><Pencil className="h-3.5 w-3.5" /></button>
                  <button aria-label={`Eliminar: ${m.titulo}`} className={MINI} disabled={ocupado !== ""} onClick={() => setBorrar(m)} type="button"><Trash2 className="h-3.5 w-3.5" /></button>
                </span>
              </li>
            ))}
          </ul>
        </div>
      </SectionCard>

      {estado === "listo" && sugeridos.length ? (
        <SectionCard title="Lecturas sugeridas">
          <p className="mb-3 text-sm leading-6 text-slate-300">Gratuitas, en español y de fuentes oficiales. Léelas antes de asignarlas: se agregan como enlace a la página original.</p>
          <ul className="grid gap-2">
            {sugeridos.map((s) => (
              <li className="flex flex-wrap items-center justify-between gap-3 border border-white/10 bg-white/4 p-2.5" key={s.url}>
                <span className="min-w-0 flex-1 basis-56">
                  <a className="break-words text-sm font-semibold text-slate-100 underline-offset-2 hover:underline" href={s.url} rel="noopener noreferrer" target="_blank">{s.titulo}</a>
                  <span className="block text-xs text-slate-400">{s.fuente} · {s.tema}</span>
                </span>
                <button aria-label={`Agregar: ${s.titulo}`} className={MINI} disabled={ocupado !== ""} onClick={() => void agregarSugerido(s)} type="button">
                  <Plus className="h-3.5 w-3.5" /> {ocupado === s.url ? "Agregando…" : "Agregar"}
                </button>
              </li>
            ))}
          </ul>
        </SectionCard>
      ) : null}

      <ConfirmDialog
        confirmLabel="Sí, eliminar"
        message="Se quita de la biblioteca. Los pacientes que ya lo tienen asignado lo conservan."
        onCancel={() => setBorrar(null)}
        onConfirm={async () => {
          const m = borrar;
          setBorrar(null);
          if (!m) return;
          setOcupado(m.id);
          const { error: e } = await eliminarMaterial(m);
          setOcupado("");
          if (e) setError(e);
          else await cargar();
        }}
        open={borrar !== null}
        title="Eliminar material"
      />
    </div>
  );
}
