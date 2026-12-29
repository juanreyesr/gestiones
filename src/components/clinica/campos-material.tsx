"use client";

import type { ReactNode } from "react";
import type { DatosMaterial } from "@/lib/clinica/biblioteca";
import { ACEPTA_ARCHIVOS, validarArchivo } from "@/lib/clinica/documentos";
import { normalizarUrl, type TipoAsignacion } from "@/lib/clinica/espacio";
import { Field } from "./ui";

export const TIPOS_MATERIAL: { id: TipoAsignacion; nombre: string }[] = [
  { id: "lectura", nombre: "Texto para leer" },
  { id: "enlace", nombre: "Enlace (artículo, video…)" },
  { id: "archivo", nombre: "Archivo (PDF, Word, imagen)" },
];

export const MATERIAL_VACIO: DatosMaterial = { tipo: "lectura", titulo: "", tema: "", indicaciones: "", contenido: "", url: "", archivo: null };

/** Lo que falta corregir, o null. `tieneArchivo`: ya hay uno guardado o elegido del expediente. */
export function errorMaterial(d: DatosMaterial, tieneArchivo: boolean) {
  if (!d.titulo.trim()) return "Escribe un título.";
  if (d.tipo === "lectura" && !d.contenido.trim()) return "Escribe o pega el texto.";
  if (d.tipo === "enlace" && !normalizarUrl(d.url ?? "")) return "Escribe una dirección web válida, por ejemplo https://www.sitio.com/articulo.";
  if (d.tipo === "archivo") return d.archivo ? validarArchivo(d.archivo) : tieneArchivo ? null : "Elige un archivo.";
  return null;
}
export const materialListo = (d: DatosMaterial): DatosMaterial => ({ ...d, url: d.tipo === "enlace" ? normalizarUrl(d.url ?? "") : null });

/** Campos comunes para asignar un material o guardarlo en la biblioteca. */
export function CamposMaterial({
  datos,
  etiquetaArchivo = "Subir archivo",
  junto,
  poner,
  children,
}: {
  datos: DatosMaterial;
  etiquetaArchivo?: string;
  /** Junto al campo de archivo (p. ej. elegir uno del expediente). */
  junto?: ReactNode;
  poner: (cambio: Partial<DatosMaterial>) => void;
  children?: ReactNode;
}) {
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Tipo de material">
          <select className="field" onChange={(e) => poner({ tipo: e.target.value as TipoAsignacion })} value={datos.tipo}>
            {TIPOS_MATERIAL.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}
          </select>
        </Field>
        <Field label="Título (lo ve el paciente)">
          <input className="field" maxLength={160} onChange={(e) => poner({ titulo: e.target.value })} value={datos.titulo} />
        </Field>
      </div>
      {datos.tipo === "lectura" ? (
        <Field label="Texto">
          <textarea className="field" maxLength={30000} onChange={(e) => poner({ contenido: e.target.value })} rows={8} value={datos.contenido} />
        </Field>
      ) : null}
      {datos.tipo === "enlace" ? (
        <Field label="Dirección web">
          <input className="field" inputMode="url" maxLength={2000} onChange={(e) => poner({ url: e.target.value })} placeholder="https://" value={datos.url ?? ""} />
        </Field>
      ) : null}
      {datos.tipo === "archivo" ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={etiquetaArchivo}>
            <input accept={ACEPTA_ARCHIVOS} className="field" onChange={(e) => poner({ archivo: e.target.files?.[0] ?? null })} type="file" />
          </Field>
          {junto}
        </div>
      ) : null}
      <Field label="Indicaciones para el paciente (opcional)">
        <textarea className="field" maxLength={2000} onChange={(e) => poner({ indicaciones: e.target.value })} placeholder="Léelo antes de la próxima sesión y anota una idea que te haya servido." rows={2} value={datos.indicaciones} />
      </Field>
      {children}
    </>
  );
}
