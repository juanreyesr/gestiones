"use client";

import { CheckSquare, ChevronDown, FolderOpen, Square, UserRound } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { fetchCitasDePaciente, fetchProximaCitaComoPareja } from "@/lib/clinica/citas";
import { fetchCompromisosSinCumplir } from "@/lib/clinica/compromisos";
import { fetchMetas, tendencia, type MetaRow } from "@/lib/clinica/metas";
import { fetchPaciente } from "@/lib/clinica/pacientes";
import {
  alertasDelPaciente,
  citaSiguiente,
  lineasPersonales,
  procesoDelPaciente,
  type AlertaPasada,
  type ProcesoPaciente,
} from "@/lib/clinica/perfil-rapido";
import { fetchRegistros } from "@/lib/clinica/registros";
import { fetchSesionesDePaciente } from "@/lib/clinica/sesiones";
import { formatoFechaCorta, formatoFechaHora } from "@/lib/clinica/slots";
import type { CitaRow, PacienteRow } from "@/lib/clinica/types";
import { fetchEvaluacionesDePaciente, fetchInformesDeRespuestasConEstado } from "@/lib/evaluaciones/evaluaciones";
import { Bloque, hace, Texto } from "./repaso-cita";

/** Alertas a la vista; el resto está en el expediente. */
const MAX_ALERTAS = 3;

/** Botón que muestra u oculta el perfil. Nunca se abre solo: el paciente puede estar viendo la pantalla. */
export function BotonPerfil({ abierto, onClick }: { abierto: boolean; onClick: () => void }) {
  return (
    <button
      aria-expanded={abierto}
      className="flex shrink-0 items-center gap-1 border border-sky-300/40 bg-sky-300/10 px-2.5 py-1.5 text-xs font-semibold text-sky-100 transition hover:bg-sky-300/20"
      data-testid="boton-perfil"
      onClick={onClick}
      title="Quién es, motivo de consulta, sesiones y tareas"
      type="button"
    >
      <UserRound className="h-3.5 w-3.5" />
      Perfil
      <ChevronDown className={`h-3.5 w-3.5 transition-transform ${abierto ? "rotate-180" : ""}`} />
    </button>
  );
}

type Datos = {
  paciente: PacienteRow | null;
  proceso: ProcesoPaciente;
  metas: MetaRow[];
  siguiente: CitaRow | null;
  alertas: AlertaPasada[];
  fallos: string[];
};

const estadoAlerta = (atendida: boolean | null) =>
  atendida === null ? "no se pudo comprobar si está atendida" : atendida ? "atendida" : "sin marcar como atendida";

export function PerfilRapido({
  cita,
  onAbrirExpediente,
  pacienteId,
}: {
  cita: Pick<CitaRow, "id" | "inicio" | "motivo">;
  onAbrirExpediente?: () => void;
  pacienteId: string;
}) {
  const [datos, setDatos] = useState<Datos | null>(null);
  const { id: citaId, inicio } = cita;

  const cargar = useCallback(async (): Promise<Datos> => {
    const [paciente, sesiones, compromisos, metas, citas, comoPareja, evaluaciones, registros] = await Promise.all([
      fetchPaciente(pacienteId),
      fetchSesionesDePaciente(pacienteId),
      fetchCompromisosSinCumplir(pacienteId),
      fetchMetas(pacienteId),
      fetchCitasDePaciente(pacienteId),
      // Desde después de la cita que se está viendo: la consulta solo trae una.
      fetchProximaCitaComoPareja(pacienteId, new Date(Math.max(Date.parse(inicio), Date.now()) + 1)),
      fetchEvaluacionesDePaciente(pacienteId),
      fetchRegistros(pacienteId, 365),
    ]);
    const informes = await fetchInformesDeRespuestasConEstado(evaluaciones.respuestas.map((r) => r.id));
    return {
      paciente: paciente.data,
      proceso: procesoDelPaciente(sesiones.data, compromisos.data),
      metas: metas.data.filter((m) => m.estado === "activa"),
      siguiente: citaSiguiente(comoPareja ? [...citas.data, comoPareja] : citas.data, { id: citaId, inicio }),
      alertas: alertasDelPaciente(evaluaciones.respuestas, informes.data, registros.data, !informes.error),
      fallos: [
        !paciente.data && "datos generales",
        sesiones.error && "sesiones",
        compromisos.error && "pendientes",
        metas.error && "metas",
        citas.error && "citas",
        (evaluaciones.error || informes.error || registros.error) && "alertas",
      ].filter(Boolean) as string[],
    };
  }, [citaId, inicio, pacienteId]);

  useEffect(() => {
    let vigente = true;
    void cargar().then((resultado) => {
      if (vigente) setDatos(resultado);
    });
    return () => {
      vigente = false;
    };
  }, [cargar]);

  if (!datos) return <p className="text-xs text-slate-400" role="status">Preparando el perfil…</p>;
  const { alertas, fallos, metas, paciente, proceso, siguiente } = datos;
  const fallo = (que: string) => fallos.includes(que);
  const { anteriores, primera, tareas, total, ultima } = proceso;
  const lineas = paciente ? lineasPersonales(paciente) : [];
  const motivo = paciente?.motivoConsulta?.trim();
  const motivoPaciente = paciente?.motivoPaciente?.trim();
  const primeraCita = !fallo("sesiones") && total === 0;
  const alAgendar = primeraCita ? cita.motivo?.trim() : null;
  const medicacion = paciente?.medicacionActual?.trim();
  const responsables = paciente?.esMenor ? paciente.responsables.filter((r) => r.nombre?.trim()) : [];

  return (
    <div className="grid min-w-0 gap-4 border-l-2 border-sky-300/50 pl-3" data-testid="perfil-rapido">
      {fallos.length ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border border-amber-300/40 bg-amber-300/10 p-2.5 text-sm text-amber-100">
          No se pudo leer: {fallos.join(", ")}. El perfil está incompleto.
          <button className="text-xs font-semibold underline" onClick={() => void cargar().then(setDatos)} type="button">
            Reintentar
          </button>
        </div>
      ) : null}

      {paciente ? (
        <div className="break-words text-sm leading-6 text-slate-200" data-testid="perfil-datos">
          {lineas.length ? (
            lineas.map((linea, i) => (
              <p className={i === 0 ? "font-semibold text-white" : ""} key={linea}>{linea}</p>
            ))
          ) : (
            <p className="text-slate-400">Aún no hay datos generales en su expediente.</p>
          )}
        </div>
      ) : null}

      {paciente ? (
        <Bloque titulo="Motivo de consulta">
          {motivo ? <Texto>{motivo}</Texto> : <p className="text-sm text-slate-400">Sin anotar en el expediente.</p>}
        </Bloque>
      ) : null}

      {motivoPaciente && motivoPaciente !== motivo ? (
        <Bloque titulo="Lo que quiere trabajar, en sus palabras">
          <Texto>{motivoPaciente}</Texto>
        </Bloque>
      ) : null}

      {fallo("sesiones") ? null : (
        <Bloque titulo="Sesiones">
          {ultima && primera ? (
            <p className="break-words text-sm leading-6 text-slate-200">
              <strong className="text-white">{total} {total === 1 ? "sesión" : "sesiones"}</strong>
              {total > 1 ? ` desde el ${formatoFechaCorta(primera.iniciadaAt)}` : ""} · última {hace(ultima.iniciadaAt)}
              {ultima.tema?.trim() ? `: ${ultima.tema.trim()}` : ""}
            </p>
          ) : (
            <p className="text-sm font-semibold text-sky-100">Es su primera sesión.</p>
          )}
          {fallo("citas") ? null : (
            <p className="text-sm leading-6 text-slate-300">
              {siguiente ? `Después de esta cita: ${formatoFechaHora(siguiente.inicio)}` : "No tiene otra cita programada."}
            </p>
          )}
        </Bloque>
      )}

      {alAgendar && alAgendar !== motivo && alAgendar !== motivoPaciente ? (
        <Bloque titulo="Lo que escribió al agendar">
          <Texto>{alAgendar}</Texto>
        </Bloque>
      ) : null}

      {ultima ? (
        <Bloque titulo="Tareas de la última sesión">
          {tareas.length ? (
            <ul className="grid gap-1 text-sm text-slate-200">
              {tareas.map((t) => {
                const Icono = t.cumplido ? CheckSquare : Square;
                return (
                  <li className="flex items-start gap-2" key={t.id}>
                    <Icono className={`mt-0.5 h-4 w-4 shrink-0 ${t.cumplido ? "text-emerald-300" : "text-slate-400"}`} />
                    <span className="min-w-0 break-words">
                      {t.descripcion}
                      <span className="text-xs text-slate-400">
                        {t.cumplido ? " · cumplida" : t.pacienteHechoAt ? " · el paciente la marcó como hecha" : " · pendiente"}
                      </span>
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-slate-400">No quedaron tareas.</p>
          )}
          {anteriores && !fallo("pendientes") ? (
            <p className="mt-1 text-xs text-slate-400">
              Y {anteriores} {anteriores === 1 ? "pendiente" : "pendientes"} de sesiones anteriores (en «Repaso»).
            </p>
          ) : null}
        </Bloque>
      ) : null}

      {metas.length ? (
        <Bloque titulo="Metas activas">
          <ul className="grid gap-1 text-sm leading-6 text-slate-200">
            {metas.map((m) => {
              const { ultima: puntuacion } = tendencia(m);
              return (
                <li className="break-words" key={m.id}>
                  {m.meta}
                  {puntuacion === null ? null : <strong className="text-white"> · {puntuacion}/10</strong>}
                </li>
              );
            })}
          </ul>
        </Bloque>
      ) : null}

      {medicacion || paciente?.esMenor || alertas.length ? (
        <div data-testid="perfil-recordar">
          <Bloque titulo="Para tener presente">
            <ul className="grid gap-1 break-words text-sm leading-6 text-slate-300">
              {medicacion ? <li>Medicación: {medicacion}</li> : null}
              {paciente?.esMenor ? (
                <li>
                  Es menor de edad.{" "}
                  {responsables.length
                    ? `Responsable${responsables.length === 1 ? "" : "s"}: ${responsables.map((r) => (r.parentesco?.trim() ? `${r.nombre} (${r.parentesco})` : r.nombre)).join(", ")}`
                    : "Sin responsable registrado."}
                </li>
              ) : null}
              {alertas.slice(0, MAX_ALERTAS).map((a) => (
                <li key={a.id}>
                  Alerta del {formatoFechaCorta(a.fecha)}: {a.texto}
                  <span className={`text-xs ${a.atendida ? "text-slate-400" : "text-amber-200"}`}> · {a.origen} · {estadoAlerta(a.atendida)}</span>
                </li>
              ))}
              {alertas.length > MAX_ALERTAS ? (
                <li className="text-xs text-slate-400">Y {alertas.length - MAX_ALERTAS} más en su expediente.</li>
              ) : null}
            </ul>
          </Bloque>
        </div>
      ) : null}

      {onAbrirExpediente ? (
        <button className="flex w-fit items-center gap-1.5 text-xs font-semibold text-emerald-300 hover:underline" onClick={onAbrirExpediente} type="button">
          <FolderOpen className="h-3.5 w-3.5" />
          Abrir expediente
        </button>
      ) : null}
    </div>
  );
}
