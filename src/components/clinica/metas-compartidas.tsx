"use client";

import { useCallback, useEffect, useState } from "react";
import { compartirMeta, FALTA_MIGRACION_088, fetchMetasCompartibles, textoValoracion, type MetaCompartible } from "@/lib/clinica/metas-compartidas";
import { EVENTO_METAS_CAMBIO } from "@/lib/clinica/metas";

/** Qué metas ve el paciente en su espacio. Ninguna se comparte sola. */
export function MetasCompartidas({ pacienteId }: { pacienteId: string }) {
  const [metas, setMetas] = useState<MetaCompartible[] | null>(null);
  const [falta, setFalta] = useState(false);
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);

  const cargar = useCallback(async () => {
    const r = await fetchMetasCompartibles(pacienteId);
    setFalta(r.falta);
    setError(r.error ?? "");
    if (!r.error) setMetas(r.data);
  }, [pacienteId]);

  useEffect(() => {
    const alCambiar = () => void cargar();
    alCambiar();
    window.addEventListener(EVENTO_METAS_CAMBIO, alCambiar);
    return () => window.removeEventListener(EVENTO_METAS_CAMBIO, alCambiar);
  }, [cargar]);

  const alternar = async (m: MetaCompartible) => {
    setOcupado(true);
    const { error: e } = await compartirMeta(m.id, !m.compartidaAt);
    setOcupado(false);
    if (e) setError(e);
    else await cargar();
  };

  if (falta) return <p className="border border-amber-400/30 bg-amber-400/10 p-2.5 text-sm text-amber-100">{FALTA_MIGRACION_088}</p>;
  return (
    <div className="grid gap-2" data-testid="metas-compartidas">
      {error ? <p className="text-sm text-red-200" role="alert">{error}</p> : null}
      {metas?.length ? (
        <ul className="grid gap-2">
          {metas.map((m) => {
            const texto = textoValoracion(m.valoraciones);
            return (
              <li className="border border-white/10 bg-white/4 p-2.5" key={m.id}>
                <label className="flex cursor-pointer items-start gap-2.5">
                  <input checked={Boolean(m.compartidaAt)} className="mt-1 h-4 w-4 accent-emerald-300" disabled={ocupado} onChange={() => void alternar(m)} type="checkbox" />
                  <span className="min-w-0 break-words text-sm leading-5 text-slate-200">
                    {m.meta}
                    {m.plazo || m.estado === "lograda" ? <span className="block text-xs text-slate-400">{[m.estado === "lograda" ? "Lograda" : null, m.plazo && `Plazo: ${m.plazo}`].filter(Boolean).join(" · ")}</span> : null}
                  </span>
                </label>
                {texto ? <p className="mt-1 pl-[26px] text-xs font-semibold text-sky-200">Se puntuó {texto}</p> : null}
              </li>
            );
          })}
        </ul>
      ) : metas ? (
        <p className="text-sm text-slate-400">No hay metas activas. Agrégalas en «Metas terapéuticas».</p>
      ) : null}
      <p className="text-xs leading-5 text-slate-400">Ve el texto de la meta y su plazo, y puntúa de 0 a 10 qué tan cerca se siente. No ve el indicador, tus puntuaciones ni tus notas.</p>
    </div>
  );
}
