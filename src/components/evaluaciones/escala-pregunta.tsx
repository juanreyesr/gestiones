"use client";

import type { OpcionEscala } from "@/lib/evaluaciones/escalas/catalogo";

/**
 * Pregunta de una escala publicada (página pública y panel). Si todas las opciones tienen texto se
 * muestran con su texto, sin el valor; si solo lo tienen los extremos (1 a 5, 1 a 7), se muestran
 * los números en una fila con el significado de cada extremo.
 */
export function EscalaPregunta({
  falta,
  id,
  numero,
  onElegir,
  opciones,
  texto,
  valor,
}: {
  falta: boolean;
  id: string;
  numero: number;
  onElegir: (v: number) => void;
  opciones: readonly OpcionEscala[];
  texto: string;
  valor: number | null;
}) {
  const conTexto = opciones.every((o) => o.t);
  const columnas = !conTexto
    ? ""
    : opciones.some((o) => o.t.length > 28)
      ? "grid-cols-1 sm:grid-cols-2"
      : opciones.length === 5
        ? "grid-cols-2 sm:grid-cols-5"
        : opciones.length === 2
          ? "grid-cols-2"
          : "grid-cols-2 sm:grid-cols-4";
  return (
    <fieldset className={`min-w-0 rounded-xl border p-3 ${falta ? "border-red-300 bg-red-50/60" : "border-transparent"}`} data-falta={falta ? "si" : undefined} id={id}>
      <legend className="sr-only">
        Pregunta {numero}: {texto}
      </legend>
      <div className="mb-3 flex gap-3">
        <span
          className={`flex h-8 min-w-8 shrink-0 items-center justify-center rounded-full px-1 text-xs font-bold ${
            falta ? "bg-red-100 text-red-700" : "bg-slate-100 text-slate-600"
          }`}
        >
          {numero}
        </span>
        <p className="pt-1 text-[15px] leading-6 text-slate-800">{texto}</p>
      </div>
      <div className={`grid gap-2 ${columnas}`} style={conTexto ? undefined : { gridTemplateColumns: `repeat(${opciones.length}, minmax(0, 1fr))` }}>
        {opciones.map((o) => {
          const activo = valor === o.v;
          return (
            <label
              className={`relative flex min-h-12 cursor-pointer items-center rounded-xl border-2 text-sm leading-tight transition focus-within:ring-2 focus-within:ring-teal-600 focus-within:ring-offset-1 ${
                conTexto ? "px-3 py-2 text-left" : "justify-center px-1 text-base font-bold"
              } ${
                activo
                  ? "border-teal-600 bg-teal-50 font-semibold text-teal-900"
                  : falta
                    ? "border-red-300 bg-white text-slate-600"
                    : "border-slate-200 bg-white text-slate-600 hover:border-slate-400"
              }`}
              key={o.v}
            >
              <input
                aria-label={conTexto ? undefined : `${o.v}${o.t ? `: ${o.t}` : ""}`}
                checked={activo}
                className="sr-only"
                name={id}
                onChange={() => onElegir(o.v)}
                type="radio"
              />
              {conTexto ? o.t : o.v}
            </label>
          );
        })}
      </div>
      {conTexto ? null : (
        <div aria-hidden className="mt-1 flex justify-between gap-4 text-xs text-slate-500">
          <span>{opciones[0].t}</span>
          <span className="text-right">{opciones[opciones.length - 1].t}</span>
        </div>
      )}
    </fieldset>
  );
}
