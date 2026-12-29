"use client";

import {
  AlertTriangle,
  ChevronLeft,
  ClipboardPen,
  Copy,
  FileJson,
  Lock,
  Plus,
  RefreshCw,
  Trash2,
  Unlock,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { mensajeEvaluacion } from "@/lib/clinica/mensaje-paciente";
import { enlaceWhatsApp } from "@/lib/clinica/recordatorio";
import { formatoFechaCorta } from "@/lib/clinica/slots";
import type { PacienteRow } from "@/lib/clinica/types";
import {
  actualizarSeguimiento,
  asignarEvaluacion,
  crearSeguimiento,
  eliminarSeguimiento,
  fechaEnDias,
  fetchSeguimientos,
  atencionDe,
  fetchInformesDeRespuestas,
  type InformeRow,
  type SeguimientoRow,
  cambiarEstadoEvaluacion,
  eliminarEvaluacion,
  eliminarRespuesta,
  fetchEvaluacionesDePaciente,
  type EvaluacionRespuestaRow,
  type EvaluacionRow,
} from "@/lib/evaluaciones/evaluaciones";
import { INSTRUMENTOS, instrumentoPorId } from "@/lib/evaluaciones/instrumentos";
import { definicion, DIAS_SOLAPE, nombreConOpciones, solapesAlAsignar } from "@/lib/evaluaciones/registro";
import { agregarTareaASesionReciente } from "@/lib/clinica/sesiones";
import { fichaDeOpciones, esFichaDelTerapeuta } from "@/lib/evaluaciones/fichas/codigo";
import { tareaDeFicha } from "@/lib/evaluaciones/fichas/intervencion";
import { urlPublica } from "@/lib/url-publica";
import { IconoWhatsApp } from "./boton-whatsapp-paciente";
import { edadEn } from "./informe-jjr";
import { AplicarEscala } from "./aplicar-escala";
import { AlarmaAtencion } from "./alarma-atencion";
import { abrirSeccion, EVENTO_ABRIR_RESPUESTA, EVENTO_EVALUACIONES_CAMBIO, EVENTO_USAR_INSTRUMENTO, type UsarInstrumento } from "./seccion-plegable";
import { INFORMES, OPCIONES_ASIGNAR } from "./registro-informes";
import { BTN_ACCENT, BTN_DANGER, BTN_GHOST, Field, SectionCard } from "./ui";
import { esEscala, ESCALAS, type EscalaId } from "@/lib/evaluaciones/escalas/catalogo";
import { opcionesFicha } from "@/lib/evaluaciones/fichas/codigo";
import { enlaceFicha } from "@/lib/evaluaciones/fichas/intervencion";
import { baseMotivo } from "@/lib/evaluaciones/fichas/motivo";

type Vista = { tipo: "lista" } | { tipo: "aplicar"; id: EscalaId; alGuardar?: () => void } | { tipo: "informe"; respuestaId: string };

/** "hace 5 min", "hace 2 h", o la fecha. */
function haceCuanto(iso: string) {
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (min < 1) return "hace un momento";
  if (min < 60) return `hace ${min} min`;
  if (min < 24 * 60) return `hace ${Math.round(min / 60)} h`;
  return formatoFechaCorta(iso);
}

/**
 * Etiquetas sugeridas para N personas. Si responde el paciente, su nombre; si
 * responden cuidadores, los padres o tutores del expediente y luego "Cuidador n".
 */
function etiquetasSugeridas(paciente: PacienteRow, n: number, responde: "paciente" | "cuidador" = "cuidador") {
  if (responde === "paciente") return Array.from({ length: n }, (_, i) => (i === 0 ? paciente.nombre : `Persona ${i + 1}`));
  const nombres = paciente.responsables
    .map((r) => [r.nombre.trim().split(/\s+/)[0], r.parentesco ? `(${r.parentesco})` : ""].filter(Boolean).join(" "))
    .filter(Boolean);
  return Array.from({ length: n }, (_, i) => nombres[i] ?? (n === 1 && !paciente.esMenor ? paciente.nombre : `Cuidador ${i + 1}`));
}

/** Frecuencias ofrecidas para el seguimiento programado (días). */
const FRECUENCIAS = [14, 21, 28, 42, 56, 84];
const textoCada = (dias: number) => (dias % 7 === 0 ? `cada ${dias / 7 === 1 ? "semana" : `${dias / 7} semanas`}` : `cada ${dias} días`);

const fechaDe = (r: EvaluacionRespuestaRow) => r.fecha ?? r.createdAt.slice(0, 10);

export function EvaluacionesPaciente({ paciente }: { paciente: PacienteRow }) {
  const [evaluaciones, setEvaluaciones] = useState<EvaluacionRow[]>([]);
  const [respuestas, setRespuestas] = useState<EvaluacionRespuestaRow[]>([]);
  const [error, setError] = useState("");
  const [cargando, setCargando] = useState(true);
  const [vista, setVista] = useState<Vista>({ tipo: "lista" });
  const [asignando, setAsignando] = useState(false);
  const [instrumento, setInstrumento] = useState<string>(INSTRUMENTOS[0].id);
  const [etiquetas, setEtiquetas] = useState<string[]>(() =>
    etiquetasSugeridas(paciente, paciente.esMenor ? INSTRUMENTOS[0].respuestasPorDefecto : 1)
  );
  // Opciones propias del instrumento al asignar (escalas del EAPI, forma A/B…).
  const [opcionesAsignar, setOpcionesAsignar] = useState<Record<string, unknown>>(() => OPCIONES_ASIGNAR[INSTRUMENTOS[0].id]?.inicial() ?? {});
  const [nota, setNota] = useState("");
  const [aviso, setAviso] = useState("");
  // Seguimiento programado: 0 = no repetir.
  const [repetirDias, setRepetirDias] = useState(0);
  const [seguimientos, setSeguimientos] = useState<SeguimientoRow[]>([]);
  // Informes por respuesta (para saber si su alarma ya se atendió).
  const [informes, setInformes] = useState<Record<string, InformeRow>>({});

  const cargar = useCallback(async () => {
    setCargando(true);
    const [r, segs] = await Promise.all([fetchEvaluacionesDePaciente(paciente.id), fetchSeguimientos(paciente.id)]);
    setCargando(false);
    setSeguimientos(segs);
    setInformes(await fetchInformesDeRespuestas(r.respuestas.map((x) => x.id)));
    window.dispatchEvent(new CustomEvent(EVENTO_EVALUACIONES_CAMBIO));
    setEvaluaciones(r.evaluaciones);
    setRespuestas(r.respuestas);
    setError(r.error ?? "");
  }, [paciente.id]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial data load on mount
    void cargar();
  }, [cargar]);

  // Si se atiende una alarma desde «Antes de la próxima sesión», se actualizan los distintivos.
  useEffect(() => {
    const alCambiar = (e: Event) => {
      const detalle = (e as CustomEvent<string | undefined>).detail;
      // «Intervención guiada» guardó una ficha o creó un enlace: se recarga la lista.
      if (detalle === "intervencion") void cargar();
      if (detalle !== "alarma") return;
      void fetchInformesDeRespuestas(respuestas.map((x) => x.id)).then(setInformes);
    };
    window.addEventListener(EVENTO_EVALUACIONES_CAMBIO, alCambiar);
    return () => window.removeEventListener(EVENTO_EVALUACIONES_CAMBIO, alCambiar);
  }, [respuestas, cargar]);

  // «Antes de la próxima sesión» puede abrir directamente el informe de una respuesta.
  useEffect(() => {
    const abrir = (e: Event) => setVista({ tipo: "informe", respuestaId: (e as CustomEvent<string>).detail });
    window.addEventListener(EVENTO_ABRIR_RESPUESTA, abrir);
    return () => window.removeEventListener(EVENTO_ABRIR_RESPUESTA, abrir);
  }, []);

  const elegirInstrumento = useCallback(
    (id: string, opciones?: Record<string, unknown>) => {
      const i = instrumentoPorId(id);
      const responde = i?.responde ?? "cuidador";
      setInstrumento(id);
      setOpcionesAsignar(opciones ?? OPCIONES_ASIGNAR[id]?.inicial() ?? {});
      setEtiquetas(etiquetasSugeridas(paciente, responde === "cuidador" && paciente.esMenor ? (i?.respuestasPorDefecto ?? 1) : 1, responde));
    },
    [paciente]
  );

  // El plan de tratamiento pide enviar o aplicar una prueba sugerida.
  useEffect(() => {
    const usar = (e: Event) => {
      const d = (e as CustomEvent<UsarInstrumento>).detail;
      if (d.accion === "aplicar" && esEscala(d.instrumento)) return setVista({ tipo: "aplicar", id: d.instrumento, alGuardar: d.alGuardar });
      elegirInstrumento(d.instrumento, d.opciones);
      setAsignando(true);
      setVista({ tipo: "lista" });
    };
    window.addEventListener(EVENTO_USAR_INSTRUMENTO, usar);
    return () => window.removeEventListener(EVENTO_USAR_INSTRUMENTO, usar);
  }, [elegirInstrumento]);

  const urlDe = (ev: EvaluacionRow) => urlPublica(`/evaluacion/${ev.token}`);
  const usadasDe = (ev: EvaluacionRow) => respuestas.filter((r) => r.evaluacionId === ev.id).length;

  const copiar = async (texto: string, mensaje: string) => {
    try {
      await navigator.clipboard.writeText(texto);
      setAviso(mensaje);
    } catch {
      setAviso(texto);
    }
    setTimeout(() => setAviso(""), 3000);
  };

  // WhatsApp al teléfono del padre o tutor del enlace (si está en el expediente); si no, al del paciente.
  const whatsapp = (ev: EvaluacionRow) => {
    const primer = (ev.etiqueta ?? "").trim().split(/\s+/)[0]?.toLowerCase() ?? "";
    const responsable = primer
      ? paciente.responsables.find((r) => r.telefono.trim() && r.nombre.trim().toLowerCase().startsWith(primer))
      : undefined;
    window.open(
      enlaceWhatsApp(
        responsable?.telefono ?? paciente.telefono,
        mensajeEvaluacion(paciente.nombre, urlDe(ev), { esMenor: paciente.esMenor, respuestas: 1 }),
        paciente.pais
      ),
      "_blank",
      "noopener,noreferrer"
    );
  };

  const handleAsignar = async () => {
    setError("");
    const extra = OPCIONES_ASIGNAR[instrumento];
    const errOpciones = extra?.error?.(opcionesAsignar) ?? null;
    if (errOpciones) {
      setError(errOpciones);
      return;
    }
    let opciones: Record<string, unknown> = extra ? (extra.preparar?.(opcionesAsignar) ?? opcionesAsignar) : {};
    let borrador: Record<string, unknown> | null = null;
    // Ficha 1.1: parte del motivo de consulta del expediente (copia fija para la comparativa).
    if (instrumento === "ficha" && opcionesFicha(opciones).ficha === "1.1") {
      const e = enlaceFicha("1.1", null, baseMotivo(paciente));
      if (e.ok) {
        opciones = e.opciones;
        borrador = e.borrador;
      }
    }
    const { error: err, creadas } = await asignarEvaluacion(paciente.id, instrumento, etiquetas, nota, opciones, borrador);
    if (err) {
      setError(err);
      return;
    }
    // Ficha terapéutica: se agrega como tarea a la sesión en curso o a la última (si no hay o falla, no pasa nada).
    let tareaAgregada = false;
    if (instrumento === "ficha") {
      try {
        const f = fichaDeOpciones(opciones);
        tareaAgregada = (await agregarTareaASesionReciente(paciente.id, tareaDeFicha(f.id))).agregada;
      } catch {
        tareaAgregada = false;
      }
    }
    // Seguimiento programado: uno por cada persona que responde.
    let errSeg: string | null = null;
    if (repetirDias > 0) {
      for (const c of creadas ?? []) {
        const r = await crearSeguimiento({
          pacienteId: paciente.id,
          instrumento,
          opciones,
          etiqueta: c.etiqueta,
          cadaDias: repetirDias,
          ultimaEvaluacionId: c.id,
        });
        errSeg ??= r.error;
      }
    }
    setAsignando(false);
    setNota("");
    setRepetirDias(0);
    await cargar();
    if (errSeg) setError(`El enlace se creó, pero no se pudo programar el seguimiento: ${errSeg}`);
    setAviso(
      (etiquetas.length > 1
        ? `Se crearon ${etiquetas.length} enlaces, uno por persona. Envía a cada quien el suyo con su botón de WhatsApp.`
        : "Enlace creado. Envíalo con el botón de WhatsApp o cópialo.") +
        (tareaAgregada ? " Se agregó la tarea a la sesión del paciente." : "") +
        (repetirDias > 0 && !errSeg ? ` Seguimiento programado ${textoCada(repetirDias)}: te avisaré por Telegram con el mensaje listo.` : "")
    );
    setTimeout(() => setAviso(""), 8000);
  };

  /** Nueva aplicación del mismo instrumento (y mismas escalas) para comparar la evolución. */
  const nuevaAplicacion = async (instrumentoId: string, opciones: Record<string, unknown>, etiqueta: string) => {
    setError("");
    const solapes = solapesAlAsignar(instrumentoId, opciones, evaluaciones.filter((ev) => ev.estado === "abierta"), respuestas);
    if (
      solapes.length &&
      !window.confirm(
        `Posible doble aplicación:\n${solapes.map((x) => `• El paciente ${x.motivo}: se repetiría ${x.escalas.join(", ")}.`).join("\n")}\n\nRepetir estas escalas antes de ${DIAS_SOLAPE} días puede sesgar las respuestas. ¿Crear la nueva aplicación de todos modos?`
      )
    )
      return;
    const { error: err } = await asignarEvaluacion(paciente.id, instrumentoId, [etiqueta], "Seguimiento", opciones);
    if (err) {
      setError(err);
      return;
    }
    setVista({ tipo: "lista" });
    await cargar();
    setAviso("Nueva aplicación creada (seguimiento). Envíala con su botón de WhatsApp; al responderla verás la evolución en el informe.");
    setTimeout(() => setAviso(""), 8000);
  };

  /** Programa (o reprograma) un seguimiento a partir de una respuesta ya recibida. */
  const programarSeguimiento = async (instrumentoId: string, opciones: Record<string, unknown>, etiqueta: string, cadaDias: number, ultimaId: string | null) => {
    setError("");
    const { error: err } = await crearSeguimiento({
      pacienteId: paciente.id,
      instrumento: instrumentoId,
      opciones,
      etiqueta,
      cadaDias,
      ultimaEvaluacionId: ultimaId,
    });
    if (err) {
      setError(err);
      return;
    }
    setVista({ tipo: "lista" });
    await cargar();
    setAviso(`Seguimiento programado ${textoCada(cadaDias)} (primer envío el ${formatoFechaCorta(fechaEnDias(cadaDias))}). Te avisaré por Telegram con el mensaje de WhatsApp listo.`);
    setTimeout(() => setAviso(""), 8000);
  };

  const enlacesAbiertos = evaluaciones.filter((ev) => ev.estado === "abierta").length;

  if (vista.tipo === "aplicar") {
    return (
      <div id="seccion-evaluaciones">
        <AplicarEscala
          id={vista.id}
          key={vista.id}
          onCancelar={() => setVista({ tipo: "lista" })}
          onGuardada={(respuestaId) => {
            const { alGuardar } = vista;
            setAsignando(false);
            void cargar().then(() => {
              setVista(respuestaId ? { tipo: "informe", respuestaId } : { tipo: "lista" });
              alGuardar?.();
              abrirSeccion("evaluaciones");
            });
          }}
          paciente={paciente}
        />
      </div>
    );
  }

  if (vista.tipo === "informe") {
    const actual = respuestas.find((r) => r.id === vista.respuestaId);
    const original = actual ? evaluaciones.find((ev) => ev.id === actual.evaluacionId) : undefined;
    // Una entrevista (C-SSRS) no se manda por enlace: tampoco sus seguimientos.
    const porEnlace = Boolean(actual) && !(actual!.instrumento === "ficha" && esFichaDelTerapeuta(actual!.datos)) && !instrumentoPorId(actual!.instrumento)?.soloTerapeuta;
    return (
      <InformeRespuesta
        informe={actual ? informes[actual.id] : undefined}
        onAlarma={(inf) => {
          if (actual && inf) setInformes((prev) => ({ ...prev, [actual.id]: inf }));
          window.dispatchEvent(new CustomEvent(EVENTO_EVALUACIONES_CAMBIO, { detail: "informe" }));
        }}
        onProgramar={
          actual && porEnlace
            ? (cadaDias: number) =>
                void programarSeguimiento(
                  actual.instrumento,
                  definicion(actual.instrumento)?.opcionesNueva(actual, original?.opciones) ?? (original?.opciones ?? {}),
                  original?.etiqueta ?? "",
                  cadaDias,
                  original?.id ?? null
                )
            : undefined
        }
        onNuevaAplicacion={
          actual && porEnlace
            ? () =>
                void nuevaAplicacion(
                  actual.instrumento,
                  definicion(actual.instrumento)?.opcionesNueva(actual, original?.opciones) ?? (original?.opciones ?? {}),
                  original?.etiqueta ?? ""
                )
            : undefined
        }
        onEliminada={() => {
          setVista({ tipo: "lista" });
          void cargar();
        }}
        onVolver={() => setVista({ tipo: "lista" })}
        paciente={paciente}
        respuestaId={vista.respuestaId}
        respuestas={respuestas}
      />
    );
  }

  return (
    <SectionCard
      action={
        <button className={BTN_ACCENT} onClick={() => setAsignando((v) => !v)} type="button">
          <Plus className="h-4 w-4" />
          Asignar evaluación
        </button>
      }
      plegable={{
        id: "evaluaciones",
        resumen: [
          `${respuestas.length} respuesta${respuestas.length === 1 ? "" : "s"}`,
          enlacesAbiertos ? `${enlacesAbiertos} enlace${enlacesAbiertos === 1 ? "" : "s"} sin responder` : "",
          seguimientos.filter((sg) => sg.activo).length ? `${seguimientos.filter((sg) => sg.activo).length} seguimiento(s)` : "",
        ]
          .filter(Boolean)
          .join(" · "),
      }}
      title="Evaluaciones y formularios"
    >
      {error ? <div className="mb-3 border border-red-400/40 bg-red-400/10 p-3 text-sm text-red-200">{error}</div> : null}
      {aviso ? <div className="mb-3 break-all border border-emerald-300/30 bg-emerald-300/10 p-3 text-sm text-emerald-200">{aviso}</div> : null}

      {asignando ? (
        <div className="mb-4 grid gap-3 border border-white/10 bg-white/4 p-3">
          <Field label="Instrumento">
            <select
              className="field"
              onChange={(e) => elegirInstrumento(e.target.value)}
              value={instrumento}
            >
              {[
                { grupo: "Evaluaciones y fichas", lista: INSTRUMENTOS.filter((i) => !esEscala(i.id)) },
                { grupo: "Escalas breves", lista: INSTRUMENTOS.filter((i) => esEscala(i.id)) },
              ].map((g) => (
                <optgroup key={g.grupo} label={g.grupo}>
                  {g.lista.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.nombre}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </Field>
          <p className="text-xs leading-5 text-slate-400">{instrumentoPorId(instrumento)?.descripcion}</p>
          {esEscala(instrumento) ? <p className="-mt-2 text-[11px] leading-4 text-slate-500">Uso: {ESCALAS[instrumento].uso}</p> : null}
          {instrumentoPorId(instrumento)?.soloTerapeuta ? null : (
          <>
          <Field label="¿Cuántas personas lo responderán? (un enlace para cada una)">
            <select
              className="field"
              onChange={(e) => {
                const n = Number(e.target.value);
                setEtiquetas((prev) => {
                  const sugeridas = etiquetasSugeridas(paciente, n, instrumentoPorId(instrumento)?.responde);
                  return sugeridas.map((s, i) => prev[i] ?? s);
                });
              }}
              value={etiquetas.length}
            >
              {[1, 2, 3, 4].map((n) => (
                <option key={n} value={n}>
                  {n} {n === 1 ? "persona" : "personas (cada una con su enlace)"}
                </option>
              ))}
            </select>
          </Field>
          <div className="grid gap-2 sm:grid-cols-2">
            {etiquetas.map((et, i) => (
              <Field key={i} label={`Enlace ${i + 1}: para quién`}>
                <input
                  className="field"
                  maxLength={60}
                  onChange={(e) => setEtiquetas((prev) => prev.map((x, j) => (j === i ? e.target.value : x)))}
                  value={et}
                />
              </Field>
            ))}
          </div>
          {(() => {
            const Opciones = OPCIONES_ASIGNAR[instrumento]?.Componente;
            return Opciones ? <Opciones onCambio={setOpcionesAsignar} respuestas={respuestas} valor={opcionesAsignar} /> : null;
          })()}
          <Field label="Seguimiento programado">
            <select className="field" onChange={(e) => setRepetirDias(Number(e.target.value))} value={repetirDias}>
              <option value={0}>No repetir</option>
              {FRECUENCIAS.map((d) => (
                <option key={d} value={d}>
                  Repetir {textoCada(d)}
                </option>
              ))}
            </select>
          </Field>
          {repetirDias > 0 ? (
            <p className="-mt-1 text-xs text-slate-400">
              Cada {repetirDias} días se creará un enlace nuevo con el mismo test y te llegará un aviso por Telegram con el mensaje de WhatsApp
              y el enlace ya escritos. Si el anterior sigue sin responder, en lugar de otro enlace te llega un recordatorio.
            </p>
          ) : null}
          <Field label="Nota privada (opcional)">
            <input className="field" maxLength={500} onChange={(e) => setNota(e.target.value)} placeholder="Ej. aplicación inicial, seguimiento semana 4" value={nota} />
          </Field>
          {(() => {
            // Doble aplicación: escalas que este enlace repetiría frente a enlaces abiertos o respuestas recientes.
            const solapes = solapesAlAsignar(
              instrumento,
              OPCIONES_ASIGNAR[instrumento] ? opcionesAsignar : {},
              evaluaciones.filter((ev) => ev.estado === "abierta"),
              respuestas
            );
            return solapes.length ? (
              <div className="grid gap-1 border border-amber-300/40 bg-amber-400/10 p-3 text-xs leading-5 text-amber-100" data-testid="aviso-solape">
                <strong>Posible doble aplicación</strong>
                {solapes.map((x) => (
                  <span key={x.motivo}>
                    • El paciente {x.motivo}: se repetiría {x.escalas.join(", ")}
                    {x.posibles ? " (si se abren según sus respuestas)" : ""}.
                  </span>
                ))}
                <span className="text-amber-200/80">
                  Repetir la misma escala antes de {DIAS_SOLAPE} días puede sesgar las respuestas y no aporta un cambio interpretable (PHQ-9 y GAD-7
                  preguntan por las últimas 2 semanas). Considera esperar, cerrar el enlace anterior o elegir otras escalas.
                </span>
              </div>
            ) : null;
          })()}
          {(() => {
            const i = instrumentoPorId(instrumento);
            const edad = edadEn(paciente.fechaNacimiento, new Date().toISOString().slice(0, 10));
            return i?.edadMinima && edad !== null && edad < i.edadMinima ? (
              <p className="text-xs text-amber-300">
                La población propuesta para este instrumento es de {i.edadMinima} años o más; el paciente tiene {edad}. Si lo aplicas, el informe lo
                señalará.
              </p>
            ) : null;
          })()}
          {instrumentoPorId(instrumento)?.responde === "cuidador" && !paciente.esMenor ? (
            <p className="text-xs text-amber-300">
              Este instrumento lo responden los padres o cuidadores. El paciente no está marcado como menor de edad.
            </p>
          ) : null}
          </>
          )}
          <div className="flex flex-wrap gap-2">
            {instrumentoPorId(instrumento)?.soloTerapeuta ? null : (
              <button className={BTN_ACCENT} onClick={() => void handleAsignar()} type="button">
                {etiquetas.length > 1 ? `Crear ${etiquetas.length} enlaces` : "Crear enlace"}
              </button>
            )}
            {esEscala(instrumento) ? (
              <button className={BTN_GHOST} onClick={() => setVista({ tipo: "aplicar", id: instrumento })} type="button">
                <ClipboardPen className="h-4 w-4" />
                Aplicarla yo ahora
              </button>
            ) : null}
            <button className={BTN_GHOST} onClick={() => setAsignando(false)} type="button">
              Cancelar
            </button>
          </div>
        </div>
      ) : null}

      {cargando && evaluaciones.length === 0 ? <p className="text-sm text-slate-400">Cargando...</p> : null}

      {!cargando && evaluaciones.length === 0 && respuestas.length === 0 ? (
        <p className="text-sm leading-6 text-slate-400">
          Aún no hay evaluaciones. Con «Asignar evaluación» se crea un enlace para el paciente (o sus padres); al responderlo, la
          respuesta queda aquí con su calificación. Mientras responden ves su avance; ellos no ven puntuaciones.
        </p>
      ) : null}

      {seguimientos.length > 0 ? (
        <div className="mb-4 grid gap-2" data-testid="seguimientos">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Seguimientos programados</div>
          {seguimientos.map((sg) => (
            <div className="flex flex-wrap items-center justify-between gap-2 border border-white/10 bg-white/4 p-3" key={sg.id}>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-white">
                  <RefreshCw className="mr-1 inline h-3.5 w-3.5 text-indigo-300" />
                  {sg.etiqueta ? `${sg.etiqueta} · ` : ""}
                  {nombreConOpciones(sg.instrumento, sg.opciones)}
                </div>
                <div className="text-xs text-slate-400">
                  {sg.activo ? (
                    <>
                      {textoCada(sg.cadaDias)[0].toUpperCase() + textoCada(sg.cadaDias).slice(1)} · próximo aviso:{" "}
                      <span className="text-indigo-200">{formatoFechaCorta(sg.proximaFecha)}</span>
                    </>
                  ) : (
                    <span className="text-amber-300">En pausa</span>
                  )}
                  {sg.avisos ? ` · ${sg.avisos} aviso${sg.avisos === 1 ? "" : "s"} enviado${sg.avisos === 1 ? "" : "s"}` : ""}
                  {sg.error ? <span className="block text-red-300">No se pudo avisar: {sg.error}</span> : null}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <select
                  aria-label="Frecuencia"
                  className="field !w-auto !py-1 text-xs"
                  onChange={async (e) => {
                    await actualizarSeguimiento(sg.id, { cadaDias: Number(e.target.value) });
                    void cargar();
                  }}
                  value={sg.cadaDias}
                >
                  {[...new Set([...FRECUENCIAS, sg.cadaDias])].sort((a, b) => a - b).map((d) => (
                    <option key={d} value={d}>
                      {textoCada(d)}
                    </option>
                  ))}
                </select>
                {sg.activo ? (
                  <button
                    className={BTN_GHOST}
                    onClick={async () => {
                      await actualizarSeguimiento(sg.id, { proximaFecha: fechaEnDias(0) });
                      await cargar();
                      setAviso("Listo: en la próxima hora (de 8:00 a 20:00) te llegará el aviso por Telegram con el mensaje de WhatsApp.");
                      setTimeout(() => setAviso(""), 8000);
                    }}
                    title="Adelantar el envío a hoy"
                    type="button"
                  >
                    Enviar hoy
                  </button>
                ) : null}
                <button
                  className={BTN_GHOST}
                  onClick={async () => {
                    await actualizarSeguimiento(
                      sg.id,
                      sg.activo ? { activo: false } : { activo: true, proximaFecha: sg.proximaFecha < fechaEnDias(0) ? fechaEnDias(0) : sg.proximaFecha }
                    );
                    void cargar();
                  }}
                  type="button"
                >
                  {sg.activo ? "Pausar" : "Reanudar"}
                </button>
                <button
                  className={BTN_DANGER}
                  onClick={async () => {
                    if (!window.confirm("¿Eliminar este seguimiento programado? Los enlaces y respuestas ya creados se conservan.")) return;
                    await eliminarSeguimiento(sg.id);
                    void cargar();
                  }}
                  title="Eliminar seguimiento"
                  type="button"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {evaluaciones.length > 0 ? (
        <div className="mb-4 grid gap-2">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Enlaces enviados</div>
          {evaluaciones.map((ev) => {
            const usadas = usadasDe(ev);
            const abierta = ev.estado === "abierta";
            const avance = ev.borrador ? (definicion(ev.instrumento)?.avance(ev.borrador, ev.opciones) ?? null) : null;
            const estadoTexto = !abierta
              ? ev.estado === "completa"
                ? "✓ Enviado"
                : "Cerrado"
              : avance
                ? `En progreso: ${avance.respondidas} de ${avance.total} respondidas${ev.borradorAt ? ` · ${haceCuanto(ev.borradorAt)}` : ""}`
                : "Sin abrir todavía";
            return (
              <div className="flex flex-wrap items-center justify-between gap-2 border border-white/10 bg-white/4 p-3" key={ev.id}>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-white">
                    {ev.etiqueta ? `${ev.etiqueta} · ` : ""}
                    {nombreConOpciones(ev.instrumento, ev.opciones)}
                  </div>
                  <div className="text-xs text-slate-400">
                    Creado {formatoFechaCorta(ev.createdAt)} ·{" "}
                    <span className={ev.estado === "completa" ? "text-emerald-300" : avance ? "text-amber-300" : "text-slate-400"}>
                      {estadoTexto}
                    </span>
                    {ev.nota ? ` · ${ev.nota}` : ""}
                  </div>
                  {avance ? (
                    <div className="mt-1.5 h-1.5 w-48 max-w-full overflow-hidden rounded-full bg-white/10">
                      <div className="h-full bg-amber-300" style={{ width: `${Math.round((avance.respondidas / avance.total) * 100)}%` }} />
                    </div>
                  ) : null}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {abierta ? (
                    <>
                      <button className={BTN_GHOST} onClick={() => void copiar(urlDe(ev), "¡Enlace copiado!")} title="Copiar enlace" type="button">
                        <Copy className="h-4 w-4" />
                      </button>
                      <button className={BTN_GHOST} onClick={() => whatsapp(ev)} title="Enviar por WhatsApp" type="button">
                        <IconoWhatsApp />
                      </button>
                      <button
                        className={BTN_GHOST}
                        onClick={async () => {
                          await cambiarEstadoEvaluacion(ev, "cerrar", usadas);
                          void cargar();
                        }}
                        title="Cerrar enlace (no acepta más respuestas)"
                        type="button"
                      >
                        <Lock className="h-4 w-4" />
                      </button>
                    </>
                  ) : (
                    <>
                    {usadas > 0 ? (
                      <button
                        className={BTN_GHOST}
                        onClick={() => void nuevaAplicacion(ev.instrumento, ev.opciones ?? {}, ev.etiqueta ?? "")}
                        title="Nueva aplicación con las mismas escalas, para comparar la evolución"
                        type="button"
                      >
                        <Plus className="h-4 w-4" />
                        Nueva aplicación
                      </button>
                    ) : null}
                    <button
                      className={BTN_GHOST}
                      onClick={async () => {
                        await cambiarEstadoEvaluacion(ev, "reabrir", usadas);
                        void cargar();
                      }}
                      title="Habilitar de nuevo (para que lo vuelva a responder)"
                      type="button"
                    >
                      <Unlock className="h-4 w-4" />
                    </button>
                    </>
                  )}
                  {usadas === 0 ? (
                    <button
                      className={BTN_DANGER}
                      onClick={async () => {
                        if (!window.confirm(avance ? "Esta persona ya empezó a responder. ¿Eliminar el enlace y su avance?" : "¿Eliminar este enlace? Dejará de funcionar.")) return;
                        await eliminarEvaluacion(ev.id);
                        void cargar();
                      }}
                      title="Eliminar enlace"
                      type="button"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      ) : null}

      {respuestas.length > 0 ? (
        <div className="grid gap-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Respuestas recibidas</span>
            <button className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-slate-200" onClick={() => void cargar()} type="button">
              <RefreshCw className="h-3.5 w-3.5" />
              Actualizar
            </button>
          </div>
          {respuestas.map((r) => {
            const resumen = definicion(r.instrumento)?.resumen(r) ?? null;
            const alarma = resumen?.alarma ?? false;
            return (
              <button
                className="flex flex-wrap items-center justify-between gap-2 border border-white/10 bg-white/4 p-3 text-left transition hover:border-emerald-300/50"
                key={r.id}
                onClick={() => setVista({ tipo: "informe", respuestaId: r.id })}
                type="button"
              >
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-white">
                    {instrumentoPorId(r.instrumento)?.nombre.split(" · ")[0] ?? r.instrumento} · {formatoFechaCorta(fechaDe(r))}
                  </span>
                  <span className="block text-xs text-slate-400">
                    {r.instrumento === "ficha" && esFichaDelTerapeuta(r.datos) ? (
                      <span className="font-semibold text-sky-300">Llenada por el terapeuta</span>
                    ) : (
                      <>
                        Respondió: {r.respondienteNombre}
                        {r.respondienteRelacion ? ` (${r.respondienteRelacion})` : ""}
                        {esFichaDelTerapeuta(r.datos) ? " · aplicada por el terapeuta" : r.origen === "codigo" ? " · ingresado manualmente" : ""}
                      </>
                    )}
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  {alarma ? (
                    atencionDe(informes[r.id]) ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-300">
                        <AlertTriangle className="h-4 w-4" /> Alarma atendida
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-300">
                        <AlertTriangle className="h-4 w-4" /> Alarma
                      </span>
                    )
                  ) : null}
                  {resumen?.insignia ? <span className="text-xs text-slate-200">{resumen.insignia}</span> : null}
                  <span className="text-xs font-semibold text-emerald-300">Ver informe →</span>
                </span>
              </button>
            );
          })}
        </div>
      ) : null}
    </SectionCard>
  );
}

/** Informe de una respuesta con comparación opcional (segundo cuidador y aplicación anterior). */
function InformeRespuesta({
  informe,
  onAlarma,
  onEliminada,
  onNuevaAplicacion,
  onProgramar,
  onVolver,
  paciente,
  respuestaId,
  respuestas,
}: {
  informe: InformeRow | undefined;
  onAlarma: (informe: InformeRow | null) => void;
  onEliminada: () => void;
  onNuevaAplicacion?: () => void;
  onProgramar?: (cadaDias: number) => void;
  onVolver: () => void;
  paciente: PacienteRow;
  respuestaId: string;
  respuestas: EvaluacionRespuestaRow[];
}) {
  const actual = respuestas.find((r) => r.id === respuestaId) ?? null;
  if (!actual) return null;
  const Informe = INFORMES[actual.instrumento];

  return (
    <SectionCard title="Informe de evaluación">
      <div className="grid gap-4">
        <div className="flex flex-wrap gap-2">
          <button className={BTN_GHOST} onClick={onVolver} type="button">
            <ChevronLeft className="h-4 w-4" />
            Volver a evaluaciones
          </button>
          {onNuevaAplicacion ? (
            <button
              className={BTN_ACCENT}
              onClick={() => {
                if (window.confirm("¿Crear una nueva aplicación del mismo instrumento (mismas escalas) para comparar la evolución?")) onNuevaAplicacion();
              }}
              type="button"
            >
              <Plus className="h-4 w-4" />
              Nueva aplicación (seguimiento)
            </button>
          ) : null}
          {onProgramar ? (
            <select
              aria-label="Programar seguimiento"
              className="field !w-auto"
              onChange={(e) => {
                const d = Number(e.target.value);
                if (d && window.confirm(`¿Programar que este test se repita ${textoCada(d)}? Te avisaré por Telegram con el mensaje de WhatsApp listo.`)) onProgramar(d);
                e.target.value = "0";
              }}
              value="0"
            >
              <option value="0">Programar seguimiento…</option>
              {FRECUENCIAS.map((d) => (
                <option key={d} value={d}>
                  Repetir {textoCada(d)}
                </option>
              ))}
            </select>
          ) : null}
          <button
            className={BTN_GHOST}
            onClick={() => {
              const blob = new Blob([JSON.stringify(actual.datos, null, 2)], { type: "application/json" });
              const a = document.createElement("a");
              a.href = URL.createObjectURL(blob);
              a.download = `${definicion(actual.instrumento)?.sigla ?? actual.instrumento.toUpperCase()}_${(actual.respondienteNombre || "respuesta").replace(/\s+/g, "_")}_${fechaDe(actual)}.json`;
              a.click();
              URL.revokeObjectURL(a.href);
            }}
            type="button"
          >
            <FileJson className="h-4 w-4" />
            Exportar JSON
          </button>
          <button
            className={BTN_DANGER}
            onClick={async () => {
              if (!window.confirm("¿Eliminar esta respuesta del expediente? No se puede deshacer.")) return;
              const { error } = await eliminarRespuesta(actual.id);
              if (!error) onEliminada();
            }}
            type="button"
          >
            <Trash2 className="h-4 w-4" />
            Eliminar respuesta
          </button>
        </div>

        <AlarmaAtencion informe={informe} onCambio={onAlarma} pacienteId={paciente.id} respuesta={actual} />

        {Informe ? (
          <Informe actual={actual} paciente={paciente} respuestas={respuestas} />
        ) : (
          <p className="text-sm text-red-200">Esta respuesta no tiene un formato válido para calificar.</p>
        )}
      </div>
    </SectionCard>
  );
}
