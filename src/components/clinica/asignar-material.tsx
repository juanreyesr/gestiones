"use client";

import { useEffect, useState } from "react";
import { asignarDeBiblioteca, FALTA_MIGRACION_BIBLIOTECA, fetchMateriales, filtrarMateriales, guardarMaterial, type DatosMaterial, type MaterialRow } from "@/lib/clinica/biblioteca";
import { fetchDocumentos, subirDocumento, type DocumentoRow } from "@/lib/clinica/documentos";
import { asignarMaterial, type AsignacionRow } from "@/lib/clinica/espacio";
import { claveDiaLocal } from "@/lib/clinica/slots";
import { CamposMaterial, errorMaterial, MATERIAL_VACIO, materialListo, TIPOS_MATERIAL } from "./campos-material";
import { BTN_ACCENT, BTN_GHOST, Field } from "./ui";

const CAJA = "grid gap-3 border border-emerald-300/30 bg-emerald-300/5 p-3";

/** Asigna algo nuevo; si se marca, también queda en la biblioteca para otros pacientes. */
export function FormularioAsignar({ onCerrar, onGuardado, pacienteId }: { onCerrar: () => void; onGuardado: () => void; pacienteId: string }) {
  const [datos, setDatos] = useState<DatosMaterial>(MATERIAL_VACIO);
  const [docs, setDocs] = useState<DocumentoRow[]>([]);
  const [documentoId, setDocumentoId] = useState("");
  const [enBiblioteca, setEnBiblioteca] = useState(false);
  // Si ya entró en la biblioteca y falla el paso siguiente, reintentar lo corrige en vez de repetirlo.
  const [guardado, setGuardado] = useState<MaterialRow>();
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);
  const delExpediente = datos.tipo === "archivo" && Boolean(documentoId);

  useEffect(() => {
    let vigente = true;
    void fetchDocumentos(pacienteId).then((r) => vigente && setDocs(r.data));
    return () => {
      vigente = false;
    };
  }, [pacienteId]);

  const poner = (cambio: Partial<DatosMaterial>) => {
    setDatos((d) => ({ ...d, ...cambio }));
    if (cambio.archivo !== undefined) setDocumentoId("");
  };

  const asignar = async (): Promise<string | null> => {
    const listo = materialListo(datos);
    if (enBiblioteca && !delExpediente) {
      const r = await guardarMaterial(listo, guardado);
      if (!r.data) return r.error;
      setGuardado(r.data);
      return (await asignarDeBiblioteca(r.data, pacienteId)).error;
    }
    let documento = documentoId;
    if (datos.tipo === "archivo" && datos.archivo) {
      const subida = await subirDocumento({ pacienteId, file: datos.archivo, categoria: "material", titulo: datos.titulo, nota: "", fecha: claveDiaLocal(new Date()), sesionId: null });
      if (!subida.data) return subida.error ?? "No se pudo subir el archivo.";
      // Si falla el paso siguiente, reintentar no lo sube otra vez.
      const subido = subida.data;
      documento = subido.id;
      setDocs((d) => [subido, ...d]);
      poner({ archivo: null });
      setDocumentoId(subido.id);
    }
    const { contenido, indicaciones, tipo, titulo, url } = listo;
    return (await asignarMaterial({ pacienteId, tipo, titulo, indicaciones, contenido, url: url ?? undefined, documentoId: documento })).error;
  };

  const guardar = async () => {
    const falta = errorMaterial(datos, delExpediente);
    setError(falta ?? "");
    if (falta) return;
    setGuardando(true);
    const e = await asignar();
    setGuardando(false);
    if (e) setError(e);
    else onGuardado();
  };

  return (
    <div className={CAJA} data-testid="asignar-material">
      <CamposMaterial
        datos={datos}
        etiquetaArchivo="Subir uno nuevo"
        junto={
          docs.length && !datos.archivo ? (
            <Field label="O elegir del expediente">
              <select className="field" onChange={(e) => setDocumentoId(e.target.value)} value={documentoId}>
                <option value="">Elegir…</option>
                {docs.map((d) => <option key={d.id} value={d.id}>{d.titulo}</option>)}
              </select>
            </Field>
          ) : null
        }
        poner={poner}
      />
      {delExpediente ? null : (
        <label className="flex cursor-pointer items-start gap-2.5 text-sm text-slate-200">
          <input checked={enBiblioteca} className="mt-0.5 h-4 w-4 accent-emerald-300" onChange={(e) => setEnBiblioteca(e.target.checked)} type="checkbox" />
          <span>
            Guardar también en la biblioteca
            <span className="block text-xs text-slate-400">Para asignarlo a otros pacientes. No incluyas datos de este paciente.</span>
          </span>
        </label>
      )}
      {error ? <p className="text-sm text-red-200" role="alert">{error}</p> : null}
      <div className="flex flex-wrap gap-2">
        <button className={BTN_ACCENT} disabled={guardando} onClick={() => void guardar()} type="button">{guardando ? "Asignando…" : "Asignar"}</button>
        <button className={BTN_GHOST} disabled={guardando} onClick={onCerrar} type="button">Cancelar</button>
      </div>
    </div>
  );
}

/** Elegir de la biblioteca. Queda abierto para asignar varios seguidos. */
export function SelectorBiblioteca({
  asignaciones,
  onAsignado,
  onCerrar,
  pacienteId,
}: {
  asignaciones: AsignacionRow[];
  onAsignado: () => void;
  onCerrar: () => void;
  pacienteId: string;
}) {
  const [materiales, setMateriales] = useState<MaterialRow[] | null>(null);
  const [busqueda, setBusqueda] = useState("");
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState("");

  useEffect(() => {
    let vigente = true;
    void fetchMateriales().then((r) => {
      if (!vigente) return;
      setMateriales(r.data);
      setError(r.falta ? FALTA_MIGRACION_BIBLIOTECA : (r.error ?? ""));
    });
    return () => {
      vigente = false;
    };
  }, []);

  const asignar = async (m: MaterialRow) => {
    setError("");
    setOcupado(m.id);
    const { error: e } = await asignarDeBiblioteca(m, pacienteId);
    setOcupado("");
    if (e) setError(e);
    else onAsignado();
  };
  const visibles = filtrarMateriales(materiales ?? [], busqueda);

  return (
    <div className={CAJA} data-testid="selector-biblioteca">
      {materiales === null ? <p className="text-sm text-slate-400" role="status">Cargando…</p> : null}
      {error ? <p className="text-sm text-amber-100" role="alert">{error}</p> : null}
      {materiales?.length ? (
        <>
          <input aria-label="Buscar en la biblioteca" className="field" onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar por título o tema" type="search" value={busqueda} />
          <ul className="grid max-h-80 gap-2 overflow-y-auto">
            {visibles.map((m) => {
              // Solo orienta: dos materiales distintos pueden llamarse igual, así que nunca impide asignar.
              const yaLaTiene = asignaciones.some((a) => a.tipo === m.tipo && a.titulo === m.titulo);
              return (
                <li className="flex items-start justify-between gap-3 border border-white/10 bg-white/4 p-2.5" key={m.id}>
                  <span className="min-w-0">
                    <span className="block break-words text-sm font-semibold text-slate-100">{m.titulo}</span>
                    <span className="text-xs text-slate-400">{[m.tema, TIPOS_MATERIAL.find((t) => t.id === m.tipo)?.nombre].filter(Boolean).join(" · ")}</span>
                  </span>
                  <span className="flex shrink-0 flex-wrap items-center justify-end gap-2">
                    {yaLaTiene ? <span className="text-xs font-semibold text-emerald-300">Asignado</span> : null}
                    <button aria-label={`Asignar${yaLaTiene ? " de nuevo" : ""}: ${m.titulo}`} className={`${BTN_GHOST} !px-2.5 !py-1.5 text-xs`} disabled={ocupado !== ""} onClick={() => void asignar(m)} type="button">
                      {ocupado === m.id ? "Asignando…" : yaLaTiene ? "De nuevo" : "Asignar"}
                    </button>
                  </span>
                </li>
              );
            })}
          </ul>
          {visibles.length ? null : <p className="text-sm text-slate-400">Nada coincide con esa búsqueda.</p>}
        </>
      ) : null}
      {materiales && !materiales.length && !error ? (
        <p className="text-sm leading-6 text-slate-300">Tu biblioteca está vacía. En la pestaña «Biblioteca» de Clínica puedes agregar tus materiales o partir de las lecturas sugeridas.</p>
      ) : null}
      <button className={`${BTN_GHOST} w-fit`} disabled={ocupado !== ""} onClick={onCerrar} type="button">Listo</button>
    </div>
  );
}
