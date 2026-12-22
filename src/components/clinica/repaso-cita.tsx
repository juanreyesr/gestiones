"use client";

import { AlertTriangle, ChevronDown, ClipboardList } from "lucide-react";
import type React from "react";
import { useCallback, useEffect, useState } from "react";
import { fetchCompromisosPendientes, toggleCompromisoCumplido } from "@/lib/clinica/compromisos";
import { armarRepaso, recortar, type RepasoCita } from "@/lib/clinica/repaso";
import { fetchSesionesDePaciente } from "@/lib/clinica/sesiones";
import { claveDiaLocal, formatoFechaCorta } from "@/lib/clinica/slots";
import type { CompromisoRow } from "@/lib/clinica/types";
import { fetchEvaluacionesDePaciente, fetchInformesDeRespuestas } from "@/lib/evaluaciones/evaluaciones";
import { diasDesde } from "@/lib/evaluaciones/evolucion-paciente";
import { CompromisosPendientes } from "./compromisos-pendientes";

const TENDENCIA = {
  mejora: { texto: "mejoró", clase: "text-emerald-300" },
  igual: { texto: "sin cambio", clase: "text-slate-400" },
  empeora: { texto: "empeoró", clase: "text-red-300" },
} as const;

const hace = (iso: string) => {
  const dias = diasDesde(iso.length > 10 ? claveDiaLocal(new Date(iso)) : iso);
  return dias <= 0 ? "hoy" : dias === 1 ? "ayer" : `hace ${dias} días`;
};

function Texto({ children }: { children: string }) {
  const [completo, setCompleto] = useState(false);
  const corto = recortar(children);
  return (
    <>
      <p className="whitespace-pre-wrap break-words text-sm leading-6 text-slate-200">{corto && !completo ? corto : children}</p>
      {corto ? (
        <button className="mt-1 text-xs font-semibold text-emerald-300 hover:underline" onClick={() => setCompleto(!completo)} type="button">
          {completo ? "Ver menos" : "Ver completo"}
        </button>
      ) : null}
    </>
  );
}

function Bloque({ children, titulo }: { children: React.ReactNode; titulo: string }) {
  return (
    <section className="min-w-0">
      <h4 className="mb-1 text-xs font-semibold uppercase text-slate-400">{titulo}</h4>
      {children}
    </section>
  );
}

/** Botón que muestra u oculta el repaso. Nunca se abre solo: el paciente puede estar viendo la pantalla. */
export function BotonRepaso({ abierto, onClick }: { abierto: boolean; onClick: () => void }) {
  return (
    <button
      aria-expanded={abierto}
      className="flex items-center gap-1 border border-white/15 bg-white/8 px-2.5 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-emerald-300/50"
      data-testid="boton-repaso"
      onClick={onClick}
      title="Última sesión, pendientes y evaluación más reciente"
      type="button"
    >
      <ClipboardList className="h-3.5 w-3.5" />
      Repaso
      <ChevronDown className={`h-3.5 w-3.5 transition-transform ${abierto ? "rotate-180" : ""}`} />
    </button>
  );
}

type Datos = { repaso: RepasoCita; pendientes: CompromisoRow[]; fallos: string[] };

export function RepasoDeCita({ pacienteId }: { pacienteId: string }) {
  const [datos, setDatos] = useState<Datos | null>(null);
  const [cumplidos, setCumplidos] = useState<Set<string>>(new Set());
  const [errorMarcar, setErrorMarcar] = useState("");

  const cargar = useCallback(async () => {
    const [sesiones, compromisos, evaluaciones] = await Promise.all([
      fetchSesionesDePaciente(pacienteId),
      fetchCompromisosPendientes(pacienteId),
      fetchEvaluacionesDePaciente(pacienteId),
    ]);
    const informes = await fetchInformesDeRespuestas(evaluaciones.respuestas.map((r) => r.id));
    return {
      repaso: armarRepaso(sesiones.data, evaluaciones.respuestas, informes),
      pendientes: compromisos.data,
      fallos: [sesiones.error && "sesiones", compromisos.error && "compromisos", evaluaciones.error && "evaluaciones"].filter(Boolean) as string[],
    };
  }, [pacienteId]);

  useEffect(() => {
    let vigente = true;
    void cargar().then((resultado) => {
      if (vigente) setDatos(resultado);
    });
    return () => {
      vigente = false;
    };
  }, [cargar]);

  const marcar = async (id: string) => {
    const cumplido = !cumplidos.has(id);
    const aplicar = (valor: boolean) =>
      setCumplidos((actual) => {
        const siguiente = new Set(actual);
        if (valor) siguiente.add(id);
        else siguiente.delete(id);
        return siguiente;
      });
    setErrorMarcar("");
    aplicar(cumplido);
    const { error } = await toggleCompromisoCumplido(id, cumplido);
    if (error) {
      aplicar(!cumplido);
      setErrorMarcar("No se pudo guardar el cambio. Revisa tu conexión e inténtalo de nuevo.");
    }
  };

  if (!datos) return <p className="text-xs text-slate-400" role="status">Preparando el repaso…</p>;
  const { fallos, pendientes, repaso } = datos;
  const { alarmas, deterioros, evaluacion, sinFinalizar, ultima } = repaso;
  const falloSesiones = fallos.includes("sesiones");

  return (
    <div className="grid min-w-0 gap-4 border-l-2 border-emerald-300/50 pl-3" data-testid="repaso-cita">
      {fallos.length ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border border-amber-300/40 bg-amber-300/10 p-2.5 text-sm text-amber-100">
          No se pudo leer: {fallos.join(", ")}. El repaso está incompleto.
          <button className="text-xs font-semibold underline" onClick={() => void cargar().then(setDatos)} type="button">
            Reintentar
          </button>
        </div>
      ) : null}

      {alarmas.length || deterioros.length ? (
        <ul className="grid gap-1.5 border border-red-400/40 bg-red-400/10 p-2.5 text-sm text-red-100">
          {alarmas.map((a) => (
            <li className="flex items-start gap-2" key={a.id}>
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="min-w-0 break-words">
                {a.textos.join(" · ")}
                <span className="block text-xs opacity-75">{a.instrumento} · {formatoFechaCorta(`${a.fecha}T12:00:00`)} · sin marcar como atendida</span>
              </span>
            </li>
          ))}
          {deterioros.map((d) => (
            <li className="flex items-start gap-2" key={d.id}>
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              {d.sigla} empeoró claramente: {d.antes} → {d.ahora} ({d.banda.toLowerCase()})
            </li>
          ))}
        </ul>
      ) : null}

      {falloSesiones ? null : (
        <Bloque titulo={ultima ? `Última sesión · ${formatoFechaCorta(ultima.iniciadaAt)} · ${hace(ultima.iniciadaAt)}` : "Primera sesión"}>
          {ultima ? (
            <>
              {ultima.tema ? <p className="mb-1 text-sm font-semibold text-white">{ultima.tema}</p> : null}
              {ultima.resumen || ultima.notas ? (
                <Texto>{(ultima.resumen || ultima.notas) as string}</Texto>
              ) : (
                <p className="text-sm text-slate-400">Se cerró sin resumen ni notas.</p>
              )}
            </>
          ) : (
            <p className="text-sm text-slate-400">Aún no hay sesiones finalizadas.</p>
          )}
          {sinFinalizar ? (
            <p className="mt-1 text-xs text-amber-200">Hay una sesión sin finalizar del {formatoFechaCorta(sinFinalizar.iniciadaAt)}: sus notas no están en este repaso.</p>
          ) : null}
        </Bloque>
      )}

      {ultima?.seguimiento ? (
        <Bloque titulo="Para retomar hoy">
          <Texto>{ultima.seguimiento}</Texto>
        </Bloque>
      ) : null}

      <div className="grid min-w-0 gap-4 lg:grid-cols-2">
        {fallos.includes("compromisos") ? null : (
          <Bloque titulo="Compromisos y tareas · marca lo cumplido">
            <CompromisosPendientes cumplidos={cumplidos} items={pendientes} onToggle={(id) => void marcar(id)} ultimaSesionId={ultima?.id ?? null} />
            {errorMarcar ? <p className="mt-2 text-xs text-red-200" role="alert">{errorMarcar}</p> : null}
          </Bloque>
        )}
        {fallos.includes("evaluaciones") ? null : (
          <Bloque titulo="Evaluación más reciente">
            {evaluacion ? (
              <div className="grid gap-1 text-sm text-slate-200">
                <p className="font-semibold text-white">
                  {evaluacion.instrumento} <span className="font-normal text-slate-400">· {hace(evaluacion.fecha)}</span>
                </p>
                <ul className="grid gap-0.5 break-words">
                  {evaluacion.puntuaciones.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
                {evaluacion.cambios.length ? (
                  <p className="text-xs text-slate-400">
                    Frente a la anterior:{" "}
                    {evaluacion.cambios.map((c, i) => (
                      <span key={c.id}>
                        {i ? " · " : ""}
                        {c.sigla} <span className={c.tendencia ? TENDENCIA[c.tendencia].clase : ""}>{c.tendencia ? TENDENCIA[c.tendencia].texto : ""}</span>
                      </span>
                    ))}
                  </p>
                ) : null}
              </div>
            ) : (
              <p className="text-sm text-slate-400">Sin evaluaciones respondidas.</p>
            )}
          </Bloque>
        )}
      </div>
    </div>
  );
}
