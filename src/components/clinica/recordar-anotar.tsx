"use client";

import { useEffect, useState } from "react";
import { fetchRecordatorio, guardarRecordatorio } from "@/lib/clinica/espacio";
import { mensajeRecordarEspacio } from "@/lib/clinica/mensaje-paciente";
import { FALTA_MIGRACION_088 } from "@/lib/clinica/metas-compartidas";
import { enlaceWhatsApp } from "@/lib/clinica/recordatorio";
import { formatoFechaCorta } from "@/lib/clinica/slots";
import type { PacienteRow } from "@/lib/clinica/types";
import { IconoWhatsApp } from "./boton-whatsapp-paciente";

const OPCIONES = [2, 3, 5, 7, 14];

/** Aviso al terapeuta cuando el paciente deja de anotar; el mensaje lo envía el terapeuta. */
export function RecordarAnotar({ enlace, espacioId, paciente }: { enlace: string; espacioId: string; paciente: PacienteRow }) {
  const [datos, setDatos] = useState<{ dias: number | null; ultimo: string | null; falta: boolean } | null>(null);
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    let vigente = true;
    void fetchRecordatorio(espacioId, paciente.id).then((r) => {
      if (!vigente) return;
      setError(r.error ?? "");
      if (!r.error) setDatos(r);
    });
    return () => {
      vigente = false;
    };
  }, [espacioId, paciente.id]);

  const cambiar = async (dias: number | null) => {
    setError("");
    setOcupado(true);
    const { error: e } = await guardarRecordatorio(espacioId, { recordar_dias: dias });
    setOcupado(false);
    if (e) setError(e);
    else setDatos((d) => d && { ...d, dias });
  };

  if (datos?.falta) return <p className="border border-amber-400/30 bg-amber-400/10 p-2.5 text-sm text-amber-100">Para avisarte si deja de anotar: {FALTA_MIGRACION_088}</p>;
  return (
    <div className="grid gap-2 border border-white/10 bg-white/4 p-2.5" data-testid="recordar-anotar">
      {error ? <p className="text-sm text-red-200" role="alert">{error}</p> : null}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-slate-200">
        <label className="flex flex-wrap items-center gap-2">
          Avisarme por Telegram si pasa
          <select className="field !w-auto !py-1.5 text-sm" disabled={ocupado || !datos} onChange={(e) => void cambiar(Number(e.target.value) || null)} value={datos?.dias ?? ""}>
            <option value="">no avisar</option>
            {OPCIONES.map((d) => <option key={d} value={d}>{d} días sin anotar</option>)}
          </select>
        </label>
        <a
          className="inline-flex items-center gap-2 border border-emerald-400/40 bg-emerald-400/10 px-2.5 py-1.5 text-xs font-semibold text-emerald-200 transition hover:border-emerald-300"
          href={enlaceWhatsApp(paciente.telefono, mensajeRecordarEspacio(paciente.nombre, enlace, paciente.esMenor), paciente.pais)}
          // Lo que se recuerda a mano también cuenta: el aviso no llega al día siguiente.
          onClick={() => void guardarRecordatorio(espacioId, {})}
          rel="noopener noreferrer"
          target="_blank"
        >
          <IconoWhatsApp />
          Recordárselo ahora
        </a>
      </div>
      <p className="text-xs leading-5 text-slate-400">
        {datos ? (datos.ultimo ? `Anotó por última vez el ${formatoFechaCorta(datos.ultimo)}. ` : "Aún no ha anotado nada. ") : ""}
        El aviso llega a las 7:00 a. m. con el mensaje listo; tú decides si lo envías.
        {paciente.whatsappRecordatorios ? "" : " Este paciente prefiere no recibir recordatorios por WhatsApp."}
      </p>
    </div>
  );
}
