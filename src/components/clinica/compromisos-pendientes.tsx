"use client";

import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { separarCompromisos } from "@/lib/clinica/repaso";
import type { CompromisoRow } from "@/lib/clinica/types";

/** Pendientes para marcar: los de la última sesión a la vista y los anteriores plegados. */
export function CompromisosPendientes({
  cumplidos,
  items,
  onToggle,
  ultimaSesionId,
}: {
  cumplidos: Set<string>;
  items: CompromisoRow[];
  onToggle: (id: string) => void;
  ultimaSesionId: string | null;
}) {
  const [verAnteriores, setVerAnteriores] = useState(false);
  const { recientes, anteriores } = separarCompromisos(items, ultimaSesionId);

  const lista = (grupo: CompromisoRow[]) => (
    <ul className="grid gap-2">
      {grupo.map((item) => (
        <li key={item.id}>
          <label className="flex cursor-pointer items-start gap-2.5 border border-white/10 bg-white/4 p-2.5 transition hover:border-emerald-300/40">
            <input checked={cumplidos.has(item.id)} className="mt-1 h-4 w-4 accent-emerald-300" onChange={() => onToggle(item.id)} type="checkbox" />
            <span className="min-w-0">
              <span className={`block break-words text-sm leading-5 ${cumplidos.has(item.id) ? "text-slate-500 line-through" : "text-slate-200"}`}>
                {item.descripcion}
              </span>
              <span className="mt-0.5 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                {item.tipo === "compromiso" ? "Compromiso" : "Tarea"}
              </span>
            </span>
          </label>
        </li>
      ))}
    </ul>
  );

  if (!items.length) return <p className="text-sm text-slate-400">No hay compromisos ni tareas pendientes.</p>;
  return (
    <div className="grid gap-2">
      {recientes.length ? lista(recientes) : <p className="text-sm text-slate-400">Nada pendiente de la última sesión.</p>}
      {anteriores.length ? (
        <>
          <button
            aria-expanded={verAnteriores}
            className="flex w-fit items-center gap-1 py-1 text-xs font-semibold text-emerald-300 hover:underline"
            onClick={() => setVerAnteriores(!verAnteriores)}
            type="button"
          >
            <ChevronDown className={`h-3.5 w-3.5 transition-transform ${verAnteriores ? "rotate-180" : ""}`} />
            {anteriores.length} de sesiones anteriores
          </button>
          {verAnteriores ? lista(anteriores) : null}
        </>
      ) : null}
    </div>
  );
}
