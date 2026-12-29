"use client";

import { useState } from "react";
import { DIAS_RECORDATORIO, enlaceGoogleCalendar, primerDia } from "@/lib/espacio/recordatorio";

const BOTON = "inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 transition hover:border-slate-400";

/** El paciente pone el recordatorio en su propio calendario: no se guarda aquí ni lo ve nadie más. */
export function RecordatorioDiario({ base }: { base: string }) {
  const [hora, setHora] = useState("20:00");
  const [ahora, setAhora] = useState(() => new Date());
  // Una página que quedó abierta desde ayer usaría un día que ya pasó.
  const actualizar = () => setAhora(new Date());
  const dia = hora ? primerDia(hora, ahora) : "";
  return (
    <details className="mt-4 border-t border-slate-200 pt-3" onToggle={actualizar}>
      <summary className="min-h-8 cursor-pointer text-sm font-semibold text-slate-700">Ponerme un recordatorio diario</summary>
      <div className="mt-2 grid gap-3 text-sm text-slate-700" onFocus={actualizar} onPointerDown={actualizar}>
        <label className="flex flex-wrap items-center gap-2">
          ¿A qué hora te queda bien?
          <input className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-base text-slate-900" onChange={(e) => setHora(e.target.value)} type="time" value={hora} />
        </label>
        {hora ? (
          <div className="flex flex-wrap gap-2">
            <a className={BOTON} href={enlaceGoogleCalendar(dia, hora)} rel="noopener noreferrer" target="_blank">Google Calendar</a>
            <a className={BOTON} href={`${base}/recordatorio?${new URLSearchParams({ dia, hora })}`}>iPhone u otro calendario</a>
          </div>
        ) : null}
        <p className="text-xs text-slate-500">Aparece como «Un momento para mí» durante {DIAS_RECORDATORIO} días, sin decir de qué se trata. Puedes borrarlo de tu calendario cuando quieras.</p>
      </div>
    </details>
  );
}
