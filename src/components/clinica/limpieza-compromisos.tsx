"use client";

import { Check, ChevronRight, CircleMinus } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  estaPendiente,
  fetchCompromisosSinCumplir,
  marcarNoAplica,
  toggleCompromisoCumplido,
  type CompromisoPendiente,
} from "@/lib/clinica/compromisos";
import { agruparPendientes } from "@/lib/clinica/repaso";
import { claveDiaLocal, formatoFechaCorta } from "@/lib/clinica/slots";
import type { PacienteRow } from "@/lib/clinica/types";
import { diasDesde } from "@/lib/evaluaciones/evolucion-paciente";
import { BTN_GHOST, EmptyState, SectionCard } from "./ui";

const BOTON = "inline-flex items-center gap-1 border px-2.5 py-1.5 text-xs font-semibold transition disabled:opacity-50";

/**
 * Limpieza de compromisos: todos los pendientes por paciente en una sola pantalla.
 * Cada toque se guarda al instante y lo resuelto queda a la vista para deshacerlo.
 */
export function LimpiezaCompromisos({
  onOpenPaciente,
  onVolver,
  pacientes,
}: {
  onOpenPaciente: (pacienteId: string) => void;
  onVolver: () => void;
  pacientes: PacienteRow[];
}) {
  const [items, setItems] = useState<CompromisoPendiente[] | null>(null);
  const [errorCarga, setErrorCarga] = useState("");
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [guardando, setGuardando] = useState<Set<string>>(new Set());

  const cargar = useCallback(async () => {
    const { data, error } = await fetchCompromisosSinCumplir();
    setErrorCarga(error ? "No se pudieron leer los compromisos. Revisa tu conexión e inténtalo de nuevo." : "");
    if (!error) setItems(data.filter(estaPendiente));
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial
    void cargar();
  }, [cargar]);

  // Los grupos salen de la carga inicial: resolver un pendiente no reordena la pantalla.
  const grupos = useMemo(() => agruparPendientes(items ?? []), [items]);
  const pendientes = (items ?? []).filter(estaPendiente).length;
  const total = items?.length ?? 0;

  const guardar = async (item: CompromisoPendiente, accion: "cumplido" | "no-aplica" | "deshacer") => {
    setGuardando((actual) => new Set(actual).add(item.id));
    setErrores((actual) => ({ ...actual, [item.id]: "" }));
    const noAplicaAt = accion === "no-aplica" ? new Date().toISOString() : null;
    const sobreCumplido = accion === "cumplido" || (accion === "deshacer" && item.cumplido);
    const { error } = sobreCumplido
      ? await toggleCompromisoCumplido(item.id, accion === "cumplido")
      : await marcarNoAplica(item.id, noAplicaAt);
    setGuardando((actual) => {
      const siguiente = new Set(actual);
      siguiente.delete(item.id);
      return siguiente;
    });
    if (error) {
      const texto = sobreCumplido ? "No se pudo guardar el cambio. Revisa tu conexión e inténtalo de nuevo." : error;
      setErrores((actual) => ({ ...actual, [item.id]: texto }));
      return;
    }
    const cambio = sobreCumplido ? { cumplido: accion === "cumplido" } : { noAplicaAt };
    setItems((actual) => actual && actual.map((c) => (c.id === item.id ? { ...c, ...cambio } : c)));
  };

  const fila = (item: CompromisoPendiente) => {
    const ocupado = guardando.has(item.id);
    const dias = Math.max(0, diasDesde(claveDiaLocal(new Date(item.creadoAt))));
    return (
      <li className="grid gap-2 border border-white/10 bg-white/4 p-3 sm:flex sm:items-center sm:justify-between sm:gap-4" key={item.id}>
        <div className="min-w-0">
          <p className={`break-words text-sm leading-5 ${estaPendiente(item) ? "text-slate-100" : "text-slate-500"} ${item.cumplido ? "line-through" : ""}`}>
            {item.descripcion}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            {item.tipo === "compromiso" ? "Compromiso" : "Tarea"} · {formatoFechaCorta(item.creadoAt)} · {dias === 0 ? "hoy" : dias === 1 ? "hace 1 día" : `hace ${dias} días`}
          </p>
          {errores[item.id] ? <p className="mt-1 text-xs text-red-200" role="alert">{errores[item.id]}</p> : null}
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {estaPendiente(item) ? (
            <>
              <button
                aria-label={`Cumplido: ${item.descripcion}`}
                className={`${BOTON} border-emerald-300/50 bg-emerald-300/10 text-emerald-200 hover:bg-emerald-300/20`}
                disabled={ocupado}
                onClick={() => void guardar(item, "cumplido")}
                type="button"
              >
                <Check className="h-3.5 w-3.5" />
                Cumplido
              </button>
              <button
                aria-label={`Ya no aplica: ${item.descripcion}`}
                className={`${BOTON} border-white/15 bg-white/8 text-slate-300 hover:border-white/30`}
                disabled={ocupado}
                onClick={() => void guardar(item, "no-aplica")}
                type="button"
              >
                <CircleMinus className="h-3.5 w-3.5" />
                Ya no aplica
              </button>
            </>
          ) : (
            <>
              <span className="text-xs font-semibold text-slate-400">{item.cumplido ? "Cumplido" : "Ya no aplica"}</span>
              <button
                aria-label={`Deshacer: ${item.descripcion}`}
                className="py-1.5 text-xs font-semibold text-emerald-300 hover:underline disabled:opacity-50"
                disabled={ocupado}
                onClick={() => void guardar(item, "deshacer")}
                type="button"
              >
                Deshacer
              </button>
            </>
          )}
        </div>
      </li>
    );
  };

  return (
    <div className="grid gap-4" data-testid="limpieza-compromisos">
      <button className={`${BTN_GHOST} w-fit`} onClick={onVolver} type="button">
        ← Volver al inicio de la clínica
      </button>
      <header>
        <h2 className="text-xl font-semibold text-white">Limpieza de compromisos y tareas</h2>
        <p className="mt-1 text-sm leading-6 text-slate-300">
          Marca lo que ya se cumplió o ya no aplica. Lo que no toques sigue pendiente. Cada cambio se guarda al instante.
        </p>
        {total ? (
          <p className="mt-2 text-sm font-semibold text-emerald-200" role="status">
            {pendientes === 0 ? "Todo resuelto." : `${pendientes} ${pendientes === 1 ? "pendiente" : "pendientes"}`}
            {total > pendientes ? ` · ${total - pendientes} ${total - pendientes === 1 ? "resuelto" : "resueltos"} ahora` : ""}
          </p>
        ) : null}
      </header>

      {errorCarga ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border border-red-400/40 bg-red-400/10 p-3 text-sm text-red-200">
          {errorCarga}
          <button className="text-xs font-semibold underline" onClick={() => void cargar()} type="button">
            Reintentar
          </button>
        </div>
      ) : items === null ? (
        <p className="text-sm text-slate-400" role="status">Cargando…</p>
      ) : total === 0 ? (
        <EmptyState>No hay compromisos ni tareas pendientes.</EmptyState>
      ) : null}

      {grupos.map((grupo) => {
        const estado = pacientes.find((p) => p.id === grupo.pacienteId)?.estado;
        const quedan = grupo.items.filter(estaPendiente).length;
        return (
          <SectionCard
            action={
              <button
                className="inline-flex items-center gap-0.5 text-xs font-semibold text-emerald-300 hover:underline"
                onClick={() => onOpenPaciente(grupo.pacienteId)}
                type="button"
              >
                Expediente
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            }
            key={grupo.pacienteId}
            title={`${grupo.nombre} · ${quedan ? `${quedan} ${quedan === 1 ? "pendiente" : "pendientes"}` : "al día"}${estado && estado !== "activo" ? ` · ${estado === "alta" ? "de alta" : "inactivo"}` : ""}`}
          >
            <ul className="grid gap-2">{grupo.items.map(fila)}</ul>
          </SectionCard>
        );
      })}
    </div>
  );
}
