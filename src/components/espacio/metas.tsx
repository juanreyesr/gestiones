"use client";

import { Trophy } from "lucide-react";
import { useState } from "react";
import { fechaISO } from "@/lib/espacio/registros";
import type { MetaEspacio } from "@/lib/espacio/vista";
import { Escala } from "./registros";

const BOTON = "inline-flex min-h-11 items-center justify-center rounded-xl px-4 text-sm font-semibold transition disabled:opacity-60";
const VERDE = `${BOTON} bg-emerald-700 text-white hover:bg-emerald-800`;
const CLARO = `${BOTON} border border-slate-300 bg-white text-slate-800 hover:border-slate-400`;
const dia = (fecha: string) => new Intl.DateTimeFormat("es-GT", { day: "numeric", month: "short" }).format(new Date(`${fecha}T12:00:00`));

type Valorar = (cuerpo: { id: string; fecha: string; valor: number }) => Promise<string | null>;

function Meta({ meta, valorar }: { meta: MetaEspacio; valorar: Valorar }) {
  const [abierta, setAbierta] = useState(false);
  const [valor, setValor] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);
  const ultima = meta.valoraciones.at(-1);
  const deHoy = ultima?.fecha === fechaISO(new Date());

  const guardar = async () => {
    if (valor === null) return setError("Elige un número.");
    setError("");
    setGuardando(true);
    const e = await valorar({ id: meta.id, fecha: fechaISO(new Date()), valor });
    setGuardando(false);
    if (e) return setError(e);
    setAbierta(false);
  };

  return (
    <li className="grid gap-3 border-t border-slate-200 py-4 first:border-0 first:pt-0 last:pb-0" data-testid="meta">
      <div>
        <p className="break-words font-semibold text-slate-900">{meta.texto}</p>
        {meta.lograda ? (
          <p className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-emerald-700"><Trophy aria-hidden className="h-4 w-4" /> ¡Meta lograda!</p>
        ) : meta.plazo ? (
          <p className="mt-1 text-sm text-slate-600">Plazo: {meta.plazo}</p>
        ) : null}
      </div>
      {meta.valoraciones.length ? (
        <ol aria-label="Cómo te has sentido con esta meta" className="flex flex-wrap items-end gap-x-3 gap-y-2">
          {meta.valoraciones.slice(-6).map((v) => (
            <li className="grid justify-items-center gap-1 text-xs text-slate-500" key={v.fecha}>
              <span className={`flex h-9 min-w-9 items-center justify-center rounded-lg px-1 text-sm font-semibold ${v === ultima ? "bg-emerald-700 text-white" : "bg-slate-100 text-slate-700"}`}>{v.puntuacion}</span>
              {dia(v.fecha)}
            </li>
          ))}
        </ol>
      ) : null}
      {meta.lograda ? null : abierta ? (
        <div className="grid gap-3">
          <Escala etiqueta="¿Qué tan cerca te sientes hoy de esta meta?" extremos={["muy lejos", "ya la logré"]} onChange={(n) => (setError(""), setValor(n))} valor={valor} />
          {error ? <p className="text-sm text-red-700" role="alert">{error}</p> : null}
          <div className="flex flex-wrap gap-2">
            <button className={VERDE} disabled={guardando} onClick={() => void guardar()} type="button">{guardando ? "Guardando…" : "Guardar"}</button>
            <button className={CLARO} disabled={guardando} onClick={() => setAbierta(false)} type="button">Cancelar</button>
          </div>
        </div>
      ) : (
        <button
          className={`${CLARO} w-fit`}
          onClick={() => {
            // Lo ya anotado hoy se corrige; si no, sin valor sugerido.
            setValor(deHoy ? ultima.puntuacion : null);
            setError("");
            setAbierta(true);
          }}
          type="button"
        >
          {deHoy ? "Corregir lo de hoy" : "¿Qué tan cerca me siento?"}
        </button>
      )}
    </li>
  );
}

/** Metas que compartió el terapeuta. Solo se ven las puntuaciones del propio paciente. */
export function MetasEspacio({ metas, valorar }: { metas: MetaEspacio[]; valorar: Valorar }) {
  return (
    <>
      <ul>{metas.map((m) => <Meta key={m.id} meta={m} valorar={valorar} />)}</ul>
      <p className="mt-3 text-xs text-slate-500">Con una vez por semana basta. Si un día el número baja, no es un fracaso: es algo para conversar en la sesión.</p>
    </>
  );
}
