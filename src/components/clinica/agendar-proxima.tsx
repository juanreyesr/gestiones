"use client";

import { CalendarPlus, Check } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { crearCita, fetchCitas } from "@/lib/clinica/citas";
import { fetchGoogleBusy, syncCitaConGoogle } from "@/lib/clinica/google-client";
import { opcionesProximaCita, type BaseProximaCita } from "@/lib/clinica/proxima-cita";
import { enlaceWhatsApp, textoCitaAgendada } from "@/lib/clinica/recordatorio";
import { formatoHora } from "@/lib/clinica/slots";
import type { PacienteRow, ParejaCita } from "@/lib/clinica/types";
import { paisDe, zonaDe } from "@/lib/paises";
import { IconoWhatsApp } from "./boton-whatsapp-paciente";
import { CitaForm } from "./cita-form";
import { BTN_ACCENT, BTN_GHOST } from "./ui";

const diaCorto = (iso: string) =>
  new Intl.DateTimeFormat("es-GT", { weekday: "short", day: "numeric", month: "short" }).format(new Date(iso));

/** Confirmación tras agendar, con el mensaje de WhatsApp listo en la hora local del paciente. */
export function CitaRecienAgendada({ inicio, paciente }: { inicio: string; paciente: PacienteRow }) {
  const mensaje = textoCitaAgendada(paciente.nombre, inicio, zonaDe(paciente));
  return (
    <div
      className="flex flex-wrap items-center justify-between gap-3 border border-emerald-300/40 bg-emerald-300/10 p-4"
      data-testid="cita-agendada"
    >
      <span className="flex items-center gap-2 text-sm font-semibold text-emerald-100">
        <Check className="h-4 w-4 shrink-0" />
        Cita agendada: {diaCorto(inicio)}, {formatoHora(inicio)}
      </span>
      <a className={BTN_ACCENT} href={enlaceWhatsApp(paciente.telefono, mensaje, paisDe(paciente))} rel="noreferrer" target="_blank">
        <IconoWhatsApp />
        Avisarle por WhatsApp
      </a>
    </div>
  );
}

/**
 * Paciente sin próxima cita: propone el mismo día y hora en las siguientes
 * semanas, sin salir del expediente. Las fechas ocupadas (otra cita o Google
 * Calendar) salen deshabilitadas.
 */
export function AgendarProxima({
  base,
  onAgendada,
  paciente,
  pareja,
  sesionGuardada,
}: {
  /** Última cita o sesión; null si todavía no hay ninguna. */
  base: BaseProximaCita | null;
  onAgendada: (inicio: string) => void;
  paciente: PacienteRow;
  /** La última cita fue de pareja (juntos): se propone que la próxima también lo sea. */
  pareja: ParejaCita | null;
  /** Se acaba de finalizar la sesión: el título lo confirma. */
  sesionGuardada: boolean;
}) {
  const [ocupados, setOcupados] = useState<{ inicio: string; fin: string }[] | null>(null);
  const [elegida, setElegida] = useState<string | null>(null);
  const [formAbierto, setFormAbierto] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [conPareja, setConPareja] = useState(true);
  const [error, setError] = useState("");
  const parejaCita = conPareja ? pareja : null;

  const baseInicio = base?.inicio ?? null;
  const duracionMin = base?.duracionMin ?? 50;
  const modalidad = base?.modalidad ?? "presencial";
  const opciones = useMemo(
    () => (baseInicio ? opcionesProximaCita({ inicio: baseInicio, duracionMin, modalidad }, ocupados ?? []) : []),
    [baseInicio, duracionMin, modalidad, ocupados]
  );
  const desde = opciones[0]?.inicio;
  const hasta = opciones.at(-1)?.fin;

  useEffect(() => {
    if (!desde || !hasta) return;
    let vigente = true;
    // Un día antes: una cita que empezó antes de la primera opción también puede ocuparla.
    const inicioRango = new Date(new Date(desde).getTime() - 86_400_000).toISOString();
    void Promise.all([fetchCitas(inicioRango, hasta), fetchGoogleBusy(inicioRango, hasta)]).then(([citas, google]) => {
      if (!vigente) return;
      setOcupados([...citas.data.filter((c) => c.estado === "pendiente" || c.estado === "confirmada"), ...google.busy]);
    });
    return () => {
      vigente = false;
    };
  }, [desde, hasta]);

  const opcion = opciones.find((o) => o.inicio === elegida && !o.ocupada) ?? null;

  const agendar = async () => {
    if (!opcion || guardando) return;
    setGuardando(true);
    setError("");
    const { id, error: err } = await crearCita({
      paciente_id: paciente.id,
      contacto_nombre: null,
      contacto_telefono: null,
      contacto_email: null,
      inicio: opcion.inicio,
      fin: opcion.fin,
      estado: "confirmada",
      modalidad,
      motivo: null,
      notas: null,
    }, parejaCita);
    setGuardando(false);
    if (err || !id) {
      setError(err ?? "No se pudo crear la cita.");
      return;
    }
    void syncCitaConGoogle(id, "create");
    onAgendada(opcion.inicio);
  };

  return (
    <section className="grid gap-3 border border-emerald-300/30 bg-emerald-300/6 p-4" data-testid="agendar-proxima">
      <div>
        <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
          {sesionGuardada ? <Check className="h-4 w-4 text-emerald-300" /> : <CalendarPlus className="h-4 w-4 text-emerald-300" />}
          {sesionGuardada ? "Sesión guardada. ¿Agendamos la próxima cita?" : "Sin próxima cita agendada"}
        </h3>
        {opciones.length ? (
          <p className="mt-1 text-xs text-slate-400">
            Mismo día y hora que la última vez · {duracionMin} min · {modalidad}
          </p>
        ) : null}
      </div>

      <div className="flex flex-wrap gap-2">
        {opciones.map((o) => (
          <button
            aria-pressed={opcion?.inicio === o.inicio}
            className={`border px-3 py-2 text-left text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-45 ${
              opcion?.inicio === o.inicio
                ? "border-emerald-300 bg-emerald-300/25 text-white"
                : "border-white/15 bg-white/8 text-slate-200 hover:border-emerald-300/50"
            }`}
            disabled={o.ocupada || ocupados === null}
            key={o.inicio}
            onClick={() => setElegida(o.inicio)}
            type="button"
          >
            {diaCorto(o.inicio)}
            <span className="block text-xs font-normal text-slate-400">{o.ocupada ? "ocupado" : formatoHora(o.inicio)}</span>
          </button>
        ))}
        <button className={BTN_GHOST} onClick={() => setFormAbierto(true)} type="button">
          {opciones.length ? "Otra fecha" : "Agendar cita"}
        </button>
      </div>

      {pareja ? (
        <label className="flex w-fit cursor-pointer items-center gap-2 text-sm text-violet-100">
          <input checked={conPareja} className="h-4 w-4 accent-violet-300" onChange={(event) => setConPareja(event.target.checked)} type="checkbox" />
          👥 Cita de pareja con {pareja.nombre}
        </label>
      ) : null}

      {opcion ? (
        <button className={`${BTN_ACCENT} w-fit`} disabled={guardando} onClick={() => void agendar()} type="button">
          <CalendarPlus className="h-4 w-4" />
          {guardando ? "Agendando..." : `Agendar ${diaCorto(opcion.inicio)}, ${formatoHora(opcion.inicio)}`}
        </button>
      ) : null}
      {error ? <p className="text-sm text-red-200">{error}</p> : null}

      {formAbierto ? (
        <CitaForm
          cita={null}
          citasExistentes={[]}
          duracionSugerida={duracionMin}
          inicioSugerido={opcion || opciones[0] ? new Date((opcion ?? opciones[0]).inicio) : null}
          modalidadSugerida={modalidad}
          onClose={() => setFormAbierto(false)}
          onSaved={(inicio) => {
            setFormAbierto(false);
            onAgendada(inicio);
          }}
          pacienteInicialId={paciente.id}
          pareja={parejaCita}
          pacientes={[paciente]}
        />
      ) : null}
    </section>
  );
}
