"use client";

import { CheckCheck, Lightbulb, Plus, Send, Sparkles, X } from "lucide-react";
import { useEffect, useState } from "react";
import { enviarTareasAlPaciente, generarResumenIA, generarSugerenciasIA } from "@/lib/clinica/ai-client";
import { guardarBorrador, leerBorrador, resumenInicial } from "@/lib/clinica/borrador-sesion";
import { formatoFechaCorta } from "@/lib/clinica/slots";
import type { CompromisoRow, PropuestaClinica, ResumenOrigen, SesionModalidad } from "@/lib/clinica/types";
import { BTN_ACCENT, BTN_GHOST, BTN_PRIMARY, Field } from "./ui";

export type CierreValues = {
  resumen: string;
  seguimiento: string;
  compromisos: string[];
  tareas: string[];
  resumenOrigen: ResumenOrigen;
  seguimientoIds: string[];
  /** Pendientes que se desmarcaron: ya no se seguirán trabajando. */
  noAplicaIds: string[];
  propuestasIa: PropuestaClinica[];
};

function ListaEditable({
  items,
  label,
  onChange,
  placeholder,
}: {
  items: string[];
  label: string;
  onChange: (items: string[]) => void;
  placeholder: string;
}) {
  return (
    <div className="grid gap-1.5">
      <span className="text-xs font-semibold uppercase text-slate-400">{label}</span>
      <div className="grid gap-2">
        {items.map((item, index) => (
          <div key={index} className="flex items-center gap-2">
            <input
              className="field"
              onChange={(event) => onChange(items.map((value, i) => (i === index ? event.target.value : value)))}
              placeholder={placeholder}
              value={item}
            />
            <button
              aria-label="Quitar"
              className="shrink-0 border border-white/10 bg-white/8 p-2 text-slate-400 transition hover:border-red-400/50 hover:text-red-300"
              onClick={() => onChange(items.filter((_, i) => i !== index))}
              type="button"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ))}
        <button
          className="inline-flex w-fit items-center gap-1.5 text-xs font-semibold text-emerald-300 transition hover:text-emerald-200"
          onClick={() => onChange([...items, ""])}
          type="button"
        >
          <Plus className="h-3.5 w-3.5" />
          Agregar
        </button>
      </div>
    </div>
  );
}

const TIPO_PROPUESTA: Record<"tecnica" | "terapia" | "evaluacion", string> = {
  tecnica: "Técnica",
  terapia: "Terapia",
  evaluacion: "Evaluación",
};

export function CierreForm({
  modalidad,
  notas,
  pacienteId,
  onGuardar,
  onVolver,
  pendientes,
  resumenAnterior,
  saving,
  sesionId,
  tema,
  pareja,
}: {
  /** Sesión de pareja con expediente: ofrece copiar el resumen y los acuerdos. */
  pareja: { nombre: string; copiar: boolean; onCopiar: (copiar: boolean) => void } | null;
  modalidad: SesionModalidad | null;
  notas: string;
  pacienteId: string;
  onGuardar: (values: CierreValues) => void;
  onVolver: () => void;
  pendientes: CompromisoRow[];
  resumenAnterior: string | null;
  saving: boolean;
  sesionId: string;
  tema: string | null;
}) {
  // Lo ya escrito en este cierre, si se volvió a las notas o se cambió de pestaña.
  const [borrador] = useState(() => leerBorrador(sesionId).cierre);
  const [{ resumen: resumenPrecargado, notasCambiaron }] = useState(() => resumenInicial(notas, borrador));
  // El resumen arranca con las notas de la sesión: es más rápido borrar lo innecesario que reescribir.
  const [resumen, setResumen] = useState(resumenPrecargado);
  const [seguimiento, setSeguimiento] = useState(borrador?.seguimiento ?? "");
  const [compromisos, setCompromisos] = useState<string[]>(borrador?.compromisos ?? []);
  const [tareas, setTareas] = useState<string[]>(borrador?.tareas ?? []);
  const [origen, setOrigen] = useState<ResumenOrigen>(borrador?.origen ?? "manual");
  // Lo pendiente arranca marcado: solo se desmarca lo que ya no se seguirá trabajando.
  const [seguimientoIds, setSeguimientoIds] = useState<Set<string>>(
    () => new Set(pendientes.map((item) => item.id).filter((id) => !borrador?.descartados.includes(id)))
  );
  const [sugiriendo, setSugiriendo] = useState(false);
  // Propuestas de la IA: llegan marcadas y las marcadas se guardan en el historial de la sesión.
  const [propuestas, setPropuestas] = useState<Array<PropuestaClinica & { guardar: boolean }>>(
    borrador?.propuestas ?? []
  );
  const [sugerenciasMsg, setSugerenciasMsg] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [envioMsg, setEnvioMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [generando, setGenerando] = useState(false);
  const [iaNoConfigurada, setIaNoConfigurada] = useState(false);
  const [iaError, setIaError] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    guardarBorrador(sesionId, {
      cierre: {
        // Si el resumen ya se había editado, se conserva la referencia a las notas de entonces.
        notasBase: notasCambiaron && borrador ? borrador.notasBase : notas,
        resumen,
        seguimiento,
        compromisos,
        tareas,
        origen,
        descartados: pendientes.map((item) => item.id).filter((id) => !seguimientoIds.has(id)),
        propuestas,
      },
    });
  }, [borrador, compromisos, notas, notasCambiaron, origen, pendientes, propuestas, resumen, seguimiento, seguimientoIds, sesionId, tareas]);

  const toggleSeguimiento = (id: string) =>
    setSeguimientoIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const handleGenerar = async () => {
    if (generando) return;
    setGenerando(true);
    setIaError("");
    const { data, noConfigurado, error: genError } = await generarResumenIA({
      notas,
      tema,
      modalidad,
      resumenAnterior,
    });
    setGenerando(false);

    if (noConfigurado) {
      setIaNoConfigurada(true);
      return;
    }
    if (genError || !data) {
      setIaError(genError ?? "No se pudo generar el resumen.");
      return;
    }

    setResumen(data.resumen);
    setSeguimiento(data.seguimiento);
    setCompromisos(data.compromisos.length > 0 ? data.compromisos : []);
    setTareas(data.tareas.length > 0 ? data.tareas : []);
    setOrigen("ia");
  };

  const handleSugerencias = async () => {
    if (sugiriendo) return;
    setSugiriendo(true);
    setSugerenciasMsg("");
    const { data, noConfigurado, error: sugError } = await generarSugerenciasIA({
      notas,
      resumen,
      tema,
      modalidad,
      resumenAnterior,
    });
    setSugiriendo(false);
    if (noConfigurado) {
      setIaNoConfigurada(true);
      return;
    }
    if (sugError || !data) {
      setSugerenciasMsg(sugError ?? "No se pudieron generar sugerencias.");
      return;
    }
    const bloque = data.seguimiento.trim();
    if (bloque) setSeguimiento((prev) => (prev.trim() ? `${prev.trim()}\n\n${bloque}` : bloque));
    setPropuestas((prev) => [...prev, ...data.propuestas.map((p) => ({ ...p, guardar: true }))]);
    setSugerenciasMsg(
      "Seguimiento agregado al campo y propuestas listadas abajo: desmarca las que no quieras guardar en el historial.",
    );
  };

  // Compromisos y tareas nuevos + los pendientes que siguen marcados.
  const listaParaPaciente = () => {
    const vigentes = pendientes.filter((item) => seguimientoIds.has(item.id));
    return {
      compromisos: [
        ...compromisos.map((item) => item.trim()).filter(Boolean),
        ...vigentes.filter((item) => item.tipo === "compromiso").map((item) => item.descripcion),
      ],
      tareas: [
        ...tareas.map((item) => item.trim()).filter(Boolean),
        ...vigentes.filter((item) => item.tipo === "tarea").map((item) => item.descripcion),
      ],
    };
  };

  const handleEnviarPaciente = async () => {
    const lista = listaParaPaciente();
    if (lista.compromisos.length === 0 && lista.tareas.length === 0) {
      setEnvioMsg({ ok: false, texto: "Agrega al menos un compromiso o una tarea." });
      return;
    }
    setEnviando(true);
    setEnvioMsg(null);
    const { error: envError } = await enviarTareasAlPaciente(pacienteId, lista.compromisos, lista.tareas);
    setEnviando(false);
    setEnvioMsg(
      envError
        ? { ok: false, texto: envError }
        : { ok: true, texto: "Enviado a tu Telegram: toca el botón de WhatsApp para reenviárselo al paciente." },
    );
  };

  const handleGuardar = () => {
    if (resumen.trim().length === 0) {
      setError("El resumen es obligatorio para finalizar la sesión.");
      return;
    }
    setError("");
    onGuardar({
      resumen: resumen.trim(),
      seguimiento: seguimiento.trim(),
      compromisos: compromisos.map((item) => item.trim()).filter(Boolean),
      tareas: tareas.map((item) => item.trim()).filter(Boolean),
      resumenOrigen: origen,
      seguimientoIds: Array.from(seguimientoIds),
      noAplicaIds: pendientes.map((item) => item.id).filter((id) => !seguimientoIds.has(id)),
      propuestasIa: propuestas.filter((p) => p.guardar).map((p) => ({ tipo: p.tipo, nombre: p.nombre, justificacion: p.justificacion })),
    });
  };

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-lg font-semibold text-white">Cierre de la sesión</h3>
        {!iaNoConfigurada ? (
          <button className={BTN_ACCENT} disabled={generando || notas.trim().length === 0} onClick={handleGenerar} type="button">
            <Sparkles className="h-4 w-4" />
            {generando ? "Generando..." : "Generar resumen con IA"}
          </button>
        ) : (
          <span className="text-xs text-slate-400">
            La IA no está configurada (falta ANTHROPIC_API_KEY). Completa el cierre manualmente.
          </span>
        )}
      </div>

      {notas.trim().length === 0 && !iaNoConfigurada ? (
        <p className="text-xs text-slate-500">Escribe notas durante la sesión para poder generar el resumen con IA.</p>
      ) : null}
      {iaError ? <div className="border border-amber-300/40 bg-amber-300/10 p-3 text-sm text-amber-200">{iaError}</div> : null}
      {origen === "ia" ? (
        <p className="text-xs text-emerald-300">
          Resumen generado con IA. Revísalo y ajústalo antes de guardar: tú tienes la última palabra.
        </p>
      ) : null}

      {notasCambiaron ? (
        <p className="text-xs text-amber-200">
          Cambiaste las notas después de escribir este resumen: revisa si falta agregar algo o genera el resumen de nuevo.
        </p>
      ) : null}
      <Field label="Resumen de la sesión *">
        <textarea
          className="field resize-y"
          onChange={(event) => {
            setResumen(event.target.value);
          }}
          placeholder="¿Qué se trabajó hoy? Principales temas, avances y observaciones."
          rows={Math.min(16, Math.max(6, resumen.split("\n").length + 2))}
          value={resumen}
        />
      </Field>
      {origen === "manual" && notas.trim() && !notasCambiaron ? (
        <p className="-mt-2 text-xs text-slate-500">
          Precargado con tus notas de la sesión: borra lo innecesario y deja lo relevante.
        </p>
      ) : null}

      <div className="grid gap-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase text-slate-400">Aspectos a dar seguimiento</span>
          {!iaNoConfigurada ? (
            <button
              className="inline-flex items-center gap-1.5 border border-sky-300/40 bg-sky-300/10 px-3 py-1.5 text-xs font-semibold text-sky-200 transition hover:bg-sky-300/20 disabled:opacity-50"
              disabled={sugiriendo || (notas.trim().length === 0 && resumen.trim().length === 0)}
              onClick={() => void handleSugerencias()}
              type="button"
            >
              <Lightbulb className="h-3.5 w-3.5" />
              {sugiriendo ? "Pensando..." : "Sugerir seguimiento y técnicas (IA)"}
            </button>
          ) : null}
        </div>
        <textarea
          className="field resize-y"
          onChange={(event) => setSeguimiento(event.target.value)}
          placeholder="Puntos que conviene retomar o vigilar en próximas sesiones."
          rows={seguimiento.length > 200 ? 8 : 3}
          value={seguimiento}
        />
        {sugerenciasMsg ? <p className="text-xs text-sky-200">{sugerenciasMsg}</p> : null}
      </div>

      {propuestas.length > 0 ? (
        <div className="grid gap-2 border border-sky-300/30 bg-sky-300/6 p-4">
          <div>
            <span className="text-xs font-semibold uppercase text-slate-300">Propuestas de la IA</span>
            <p className="mt-0.5 text-xs leading-5 text-slate-400">
              Las marcadas se guardan en el historial de esta sesión. Son sugerencias para tu criterio clínico.
            </p>
          </div>
          <ul className="grid gap-2">
            {propuestas.map((propuesta, index) => (
              <li key={`${propuesta.nombre}-${index}`}>
                <label className="flex cursor-pointer items-start gap-2.5 border border-white/10 bg-white/4 p-2.5 transition hover:border-sky-300/40">
                  <input
                    checked={propuesta.guardar}
                    className="mt-1 h-4 w-4 accent-sky-300"
                    onChange={() =>
                      setPropuestas((prev) => prev.map((p, i) => (i === index ? { ...p, guardar: !p.guardar } : p)))
                    }
                    type="checkbox"
                  />
                  <span>
                    <span className="block text-sm font-semibold leading-5 text-slate-100">
                      <span className="mr-1.5 text-[11px] font-semibold uppercase tracking-wide text-sky-300">
                        {TIPO_PROPUESTA[propuesta.tipo] ?? "Propuesta"}
                      </span>
                      {propuesta.nombre}
                    </span>
                    <span className="mt-0.5 block text-xs leading-5 text-slate-400">{propuesta.justificacion}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <ListaEditable
          items={compromisos}
          label="Compromisos del paciente"
          onChange={setCompromisos}
          placeholder="Ej. Practicar la técnica de respiración a diario"
        />
        <ListaEditable
          items={tareas}
          label="Tareas para la próxima sesión"
          onChange={setTareas}
          placeholder="Ej. Llevar registro de pensamientos"
        />
      </div>

      {pendientes.length > 0 ? (
        <div className="grid gap-2 border border-white/10 bg-white/4 p-4">
          <div>
            <span className="text-xs font-semibold uppercase text-slate-400">
              Dar seguimiento a lo pendiente
            </span>
            <p className="mt-0.5 text-xs leading-5 text-slate-500">
              Vienen marcados: desmarca solo lo que ya no quieras seguir trabajando. Lo marcado pasa a esta
              sesión para continuar dándole seguimiento, sin volver a escribirlo; lo que desmarques deja de arrastrarse.
            </p>
          </div>
          <ul className="grid gap-2">
            {pendientes.map((item) => (
              <li key={item.id}>
                <label className="flex cursor-pointer items-start gap-2.5 border border-white/10 bg-white/4 p-2.5 transition hover:border-emerald-300/40">
                  <input
                    checked={seguimientoIds.has(item.id)}
                    className="mt-1 h-4 w-4 accent-emerald-300"
                    onChange={() => toggleSeguimiento(item.id)}
                    type="checkbox"
                  />
                  <span>
                    <span className="block text-sm leading-5 text-slate-200">{item.descripcion}</span>
                    <span className="mt-0.5 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      {item.tipo === "compromiso" ? "Compromiso" : "Tarea"} · desde el {formatoFechaCorta(item.creadoAt)}
                    </span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="grid gap-2 border border-emerald-300/30 bg-emerald-300/6 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase text-slate-300">Enviar al paciente</span>
          <button
            className="inline-flex items-center gap-1.5 border border-emerald-300/50 bg-emerald-300/10 px-3 py-1.5 text-sm font-semibold text-emerald-200 transition hover:bg-emerald-300/20 disabled:opacity-50"
            disabled={enviando}
            onClick={() => void handleEnviarPaciente()}
            type="button"
          >
            <Send className="h-4 w-4" />
            {enviando ? "Enviando..." : "Enviar compromisos y tareas"}
          </button>
        </div>
        <p className="text-xs leading-5 text-slate-400">
          Te llega a Telegram el mensaje listo, con un botón para reenviarlo al paciente por WhatsApp. Incluye los
          compromisos y tareas nuevos y los pendientes que sigan marcados.
        </p>
        {envioMsg ? (
          <p className={`text-xs ${envioMsg.ok ? "text-emerald-300" : "text-red-300"}`}>{envioMsg.texto}</p>
        ) : null}
      </div>

      {pareja ? (
        <label
          className="flex cursor-pointer items-start gap-2.5 border border-violet-300/40 bg-violet-300/10 p-4"
          data-testid="copiar-a-pareja"
        >
          <input
            checked={pareja.copiar}
            className="mt-1 h-4 w-4 accent-violet-300"
            onChange={(event) => pareja.onCopiar(event.target.checked)}
            type="checkbox"
          />
          <span>
            <span className="block text-sm font-semibold text-white">👥 Guardar también en el expediente de {pareja.nombre}</span>
            <span className="mt-0.5 block text-xs leading-5 text-violet-100/80">
              Se copian el resumen y los compromisos y tareas nuevos. Tus notas, el seguimiento y los pendientes anteriores no se
              copian. Revisa que el resumen no incluya algo que te hayan dicho en privado.
            </span>
          </span>
        </label>
      ) : null}

      {error ? <div className="border border-red-400/40 bg-red-400/10 p-3 text-sm text-red-200">{error}</div> : null}

      <div className="flex flex-wrap justify-end gap-3">
        <button className={BTN_GHOST} disabled={saving} onClick={onVolver} type="button">
          Volver a la sesión
        </button>
        <button className={BTN_PRIMARY} disabled={saving} onClick={handleGuardar} type="button">
          <CheckCheck className="h-4 w-4" />
          {saving ? "Guardando..." : "Guardar y finalizar"}
        </button>
      </div>
    </div>
  );
}
