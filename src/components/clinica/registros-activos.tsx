"use client";

import { useEffect, useState } from "react";
import { FALTA_MIGRACION_REGISTROS, fetchRegistrosActivos, guardarRegistrosActivos, NOMBRE_REGISTRO } from "@/lib/clinica/registros";
import type { PacienteRow } from "@/lib/clinica/types";
import { TIPOS_REGISTRO, type TipoRegistro } from "@/lib/espacio/registros";
import { RecordarAnotar } from "./recordar-anotar";

/** Qué registros llena el paciente en su espacio. Ninguno se activa solo. */
export function RegistrosActivos({ enlace, espacioId, paciente }: { enlace: string; espacioId: string; paciente: PacienteRow }) {
  const [activos, setActivos] = useState<TipoRegistro[] | null>(null);
  const [falta, setFalta] = useState(false);
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    let vigente = true;
    void fetchRegistrosActivos(espacioId).then((r) => {
      if (!vigente) return;
      setFalta(r.falta);
      setError(r.error ?? "");
      if (!r.error) setActivos(r.activos);
    });
    return () => {
      vigente = false;
    };
  }, [espacioId]);

  const alternar = async (tipo: TipoRegistro) => {
    if (!activos) return;
    const nuevos = TIPOS_REGISTRO.filter((t) => (t === tipo ? !activos.includes(t) : activos.includes(t)));
    setOcupado(true);
    setError("");
    const { error: e } = await guardarRegistrosActivos(espacioId, nuevos);
    setOcupado(false);
    if (e) setError(e);
    else setActivos(nuevos);
  };

  if (falta) return <p className="border border-amber-400/30 bg-amber-400/10 p-2.5 text-sm text-amber-100">{FALTA_MIGRACION_REGISTROS}</p>;
  return (
    <div className="grid gap-2" data-testid="registros-activos">
      {error ? <p className="text-sm text-red-200" role="alert">{error}</p> : null}
      <ul className="grid gap-2 sm:grid-cols-3">
        {TIPOS_REGISTRO.map((t) => (
          <li className="border border-white/10 bg-white/4 p-2.5" key={t}>
            <label className="flex cursor-pointer items-start gap-2.5">
              <input checked={activos?.includes(t) ?? false} className="mt-1 h-4 w-4 accent-emerald-300" disabled={ocupado || !activos} onChange={() => void alternar(t)} type="checkbox" />
              <span className="min-w-0 text-sm leading-5 text-slate-200">
                {NOMBRE_REGISTRO[t].nombre}
                <span className="block text-xs text-slate-400">{NOMBRE_REGISTRO[t].detalle}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <p className="text-xs leading-5 text-slate-400">
        Activa solo los que vayan a revisar en sesión. Lo anotado aparece en «Registros del paciente» y se conserva si lo desactivas.
        {paciente.esMenor ? " Es menor: acuerda quién lo llena, porque el enlace lo usan sus padres o tutores." : ""}
      </p>
      {activos?.length ? <RecordarAnotar enlace={enlace} espacioId={espacioId} paciente={paciente} /> : null}
    </div>
  );
}
