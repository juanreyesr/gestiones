"use client";

import { ChevronDown } from "lucide-react";
import type React from "react";
import { useState } from "react";
import { marcarNoAplica, toggleCompromisoCumplido } from "@/lib/clinica/compromisos";
import { separarCompromisos } from "@/lib/clinica/repaso";
import { formatoFechaCorta } from "@/lib/clinica/slots";
import type { CompromisoRow, SesionRow } from "@/lib/clinica/types";

export type CambioCompromiso = Partial<Pick<CompromisoRow, "cumplido" | "noAplicaAt" | "compartidoAt" | "pacienteHechoAt">>;

const ENLACE = "text-xs font-semibold text-slate-400 underline-offset-2 hover:text-slate-200 hover:underline disabled:opacity-50";

function Plegado({ children, texto }: { children: React.ReactNode; texto: string }) {
  const [abierto, setAbierto] = useState(false);
  return (
    <>
      <button
        aria-expanded={abierto}
        className="flex w-fit items-center gap-1 py-1 text-xs font-semibold text-emerald-300 hover:underline"
        onClick={() => setAbierto(!abierto)}
        type="button"
      >
        <ChevronDown className={`h-3.5 w-3.5 transition-transform ${abierto ? "rotate-180" : ""}`} />
        {texto}
      </button>
      {abierto ? children : null}
    </>
  );
}

/**
 * Pendientes para marcar: los de la última sesión a la vista; los anteriores y los
 * que «ya no aplican», plegados. Quien lo usa guarda la lista y aplica `onCambio`.
 */
export function CompromisosPendientes({
  cumplidos,
  items,
  onCambio,
  onToggle,
  ultima,
}: {
  /** Solo en la sesión activa: lo cumplido se registra al finalizar, no al marcarlo. */
  cumplidos?: Set<string>;
  items: CompromisoRow[];
  onCambio: (id: string, cambio: CambioCompromiso) => void;
  onToggle?: (id: string) => void;
  ultima: Pick<SesionRow, "id" | "iniciadaAt"> | null;
}) {
  const [guardando, setGuardando] = useState<string | null>(null);
  const [error, setError] = useState("");
  const { recientes, anteriores, noAplican } = separarCompromisos(items, ultima);

  const cambiarCumplido = async (item: CompromisoRow) => {
    if (onToggle) {
      onToggle(item.id);
      return;
    }
    setError("");
    onCambio(item.id, { cumplido: !item.cumplido });
    const { error: err } = await toggleCompromisoCumplido(item.id, !item.cumplido);
    if (err) {
      onCambio(item.id, { cumplido: item.cumplido });
      setError("No se pudo guardar el cambio. Revisa tu conexión e inténtalo de nuevo.");
    }
  };

  const cambiarNoAplica = async (item: CompromisoRow) => {
    const noAplicaAt = item.noAplicaAt ? null : new Date().toISOString();
    setError("");
    setGuardando(item.id);
    const { error: err } = await marcarNoAplica(item.id, noAplicaAt);
    setGuardando(null);
    if (err) setError(err);
    else onCambio(item.id, { noAplicaAt });
  };

  const detalle = (item: CompromisoRow) => (
    <span className="text-[11px] text-slate-500">
      <span className="font-semibold uppercase tracking-wide">{item.tipo === "compromiso" ? "Compromiso" : "Tarea"}</span> · desde el{" "}
      {formatoFechaCorta(item.creadoAt)}
    </span>
  );

  const lista = (grupo: CompromisoRow[]) => (
    <ul className="grid gap-2">
      {grupo.map((item) => {
        const cumplido = cumplidos ? cumplidos.has(item.id) : item.cumplido;
        return (
          <li className="border border-white/10 bg-white/4 p-2.5 transition hover:border-emerald-300/40" key={item.id}>
            <label className="flex cursor-pointer items-start gap-2.5">
              <input checked={cumplido} className="mt-1 h-4 w-4 accent-emerald-300" onChange={() => void cambiarCumplido(item)} type="checkbox" />
              <span className={`min-w-0 break-words text-sm leading-5 ${cumplido ? "text-slate-500 line-through" : "text-slate-200"}`}>{item.descripcion}</span>
            </label>
            {item.pacienteHechoAt && !cumplido ? (
              <p className="mt-1 pl-[26px] text-xs font-semibold text-sky-200">El paciente la marcó como hecha el {formatoFechaCorta(item.pacienteHechoAt)}</p>
            ) : null}
            <div className="mt-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 pl-[26px]">
              {detalle(item)}
              {cumplido ? null : (
                <button
                  aria-label={`Ya no aplica: ${item.descripcion}`}
                  className={ENLACE}
                  disabled={guardando === item.id}
                  onClick={() => void cambiarNoAplica(item)}
                  title="Sale de pendientes sin contar como cumplido. Se conserva en el historial."
                  type="button"
                >
                  Ya no aplica
                </button>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );

  return (
    <div className="grid gap-2">
      {recientes.length ? (
        lista(recientes)
      ) : (
        <p className="text-sm text-slate-400">{anteriores.length ? "Nada pendiente de la última sesión." : "No hay compromisos ni tareas pendientes."}</p>
      )}
      {anteriores.length ? <Plegado texto={`${anteriores.length} de sesiones anteriores`}>{lista(anteriores)}</Plegado> : null}
      {noAplican.length ? (
        <Plegado texto={noAplican.length === 1 ? "1 ya no aplica" : `${noAplican.length} ya no aplican`}>
          <ul className="grid gap-2">
            {noAplican.map((item) => (
              <li className="border border-white/10 bg-white/4 p-2.5" key={item.id}>
                <p className="break-words text-sm leading-5 text-slate-400">{item.descripcion}</p>
                <div className="mt-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                  {detalle(item)}
                  <button
                    aria-label={`Reactivar: ${item.descripcion}`}
                    className={ENLACE}
                    disabled={guardando === item.id}
                    onClick={() => void cambiarNoAplica(item)}
                    type="button"
                  >
                    Reactivar
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </Plegado>
      ) : null}
      {error ? <p className="text-xs text-red-200" role="alert">{error}</p> : null}
    </div>
  );
}
