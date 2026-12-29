"use client";

import { CalendarDays, Inbox, LayoutDashboard, Library, Settings2, Users } from "lucide-react";
import type React from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { fetchPacientes } from "@/lib/clinica/pacientes";
import { contarSolicitudesPendientes } from "@/lib/clinica/solicitudes";
import { fetchUltimasSesiones } from "@/lib/clinica/ultimas-sesiones";
import type { PacienteRow } from "@/lib/clinica/types";
import { AgendaView } from "./agenda-view";
import { BibliotecaMateriales } from "./biblioteca-materiales";
import { ClinicaDashboard } from "./clinica-dashboard";
import { ConsentimientoEditor } from "./consentimiento-editor";
import { DisponibilidadConfigView } from "./disponibilidad-config";
import { RespaldoDatos } from "./respaldo-datos";
import { LimpiezaCompromisos } from "./limpieza-compromisos";
import { PacienteExpediente } from "./paciente-expediente";
import { PacienteForm } from "./paciente-form";
import { PacientesList } from "./pacientes-list";
import { SolicitudesView } from "./solicitudes-view";
import { BTN_GHOST } from "./ui";

type ClinicaTab = "dashboard" | "pacientes" | "agenda" | "solicitudes" | "biblioteca" | "configuracion";
type Origen = "dashboard" | "pacientes" | "agenda";
type PacientesScreen =
  | { view: "lista" }
  | { view: "nuevo" }
  | {
      view: "expediente";
      pacienteId: string;
      /** Distingue cada apertura: abrir otra cita del mismo paciente vuelve a cargar el expediente. */
      apertura: number;
      /** Desde dónde se abrió, para que «Volver» regrese ahí. */
      origen: Origen;
      iniciarCitaId?: string;
      abrirSesionId?: string;
    };

const TEXTO_VOLVER: Record<Origen, string> = {
  dashboard: "Volver al inicio de la clínica",
  pacientes: "Volver a pacientes",
  agenda: "Volver a la agenda",
};

function ClinicaTabs({
  onChange,
  solicitudesPendientes,
  value,
}: {
  onChange: (value: ClinicaTab) => void;
  solicitudesPendientes: number;
  value: ClinicaTab;
}) {
  const tabs: Array<{ value: ClinicaTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { value: "dashboard", label: "Inicio", icon: LayoutDashboard },
    { value: "pacientes", label: "Pacientes", icon: Users },
    { value: "agenda", label: "Agenda", icon: CalendarDays },
    { value: "solicitudes", label: "Solicitudes", icon: Inbox },
    { value: "biblioteca", label: "Biblioteca", icon: Library },
    { value: "configuracion", label: "Configuración", icon: Settings2 },
  ];

  return (
    <div className="flex flex-wrap gap-2">
      {tabs.map((tab) => {
        const Icon = tab.icon;
        const active = value === tab.value;
        return (
          <button
            key={tab.value}
            className={`inline-flex items-center gap-2 border px-4 py-2 text-sm font-semibold transition ${
              active
                ? "border-emerald-300/70 bg-emerald-300/14 text-white"
                : "border-white/10 bg-white/8 text-slate-300 hover:border-white/30"
            }`}
            onClick={() => onChange(tab.value)}
            type="button"
          >
            <Icon className="h-4 w-4" />
            {tab.label}
            {tab.value === "solicitudes" && solicitudesPendientes > 0 ? (
              <span className="ml-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-amber-300 px-1 text-[11px] font-bold text-slate-950">
                {solicitudesPendientes}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

export function ClinicaView() {
  const [tab, setTab] = useState<ClinicaTab>("dashboard");
  const [pacientesScreen, setPacientesScreen] = useState<PacientesScreen>({ view: "lista" });
  const [pacientes, setPacientes] = useState<PacienteRow[]>([]);
  const [ultimasSesiones, setUltimasSesiones] = useState<Record<string, string>>({});
  const [loadingPacientes, setLoadingPacientes] = useState(true);
  const [limpiando, setLimpiando] = useState(false);
  const [solicitudesPendientes, setSolicitudesPendientes] = useState(0);

  const cargarPacientes = useCallback(async () => {
    setLoadingPacientes(true);
    const [{ data }, ultimas] = await Promise.all([fetchPacientes(), fetchUltimasSesiones()]);
    setLoadingPacientes(false);
    setPacientes(data);
    setUltimasSesiones(ultimas);
  }, []);

  const cargarBadge = useCallback(async () => {
    const { count } = await contarSolicitudesPendientes();
    setSolicitudesPendientes(count);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial data load on mount
    void cargarPacientes();
    void cargarBadge();
  }, [cargarPacientes, cargarBadge]);

  const aperturas = useRef(0);
  const openPaciente = (origen: Origen, pacienteId: string, accion: { iniciarCitaId?: string; abrirSesionId?: string } = {}) => {
    aperturas.current += 1;
    setPacientesScreen({ view: "expediente", pacienteId, apertura: aperturas.current, origen, ...accion });
    setTab("pacientes");
  };

  return (
    <div className="clinica-scope grid gap-5">
      <ClinicaTabs
        onChange={(value) => {
          setTab(value);
          // «Inicio» siempre lleva al inicio, también desde la limpieza.
          if (value === "dashboard") setLimpiando(false);
          if (value === "pacientes" && pacientesScreen.view === "nuevo") {
            setPacientesScreen({ view: "lista" });
          }
          if (value === "solicitudes") {
            void cargarBadge();
          }
        }}
        solicitudesPendientes={solicitudesPendientes}
        value={tab}
      />

      {tab === "dashboard" && limpiando ? (
        <LimpiezaCompromisos
          onOpenPaciente={(pacienteId) => openPaciente("dashboard", pacienteId)}
          onVolver={() => setLimpiando(false)}
          pacientes={pacientes}
        />
      ) : null}

      {tab === "dashboard" && !limpiando ? (
        <ClinicaDashboard
          onIrAPacientes={() => {
            setPacientesScreen({ view: "lista" });
            setTab("pacientes");
          }}
          onIrASolicitudes={() => setTab("solicitudes")}
          onLimpiarCompromisos={() => setLimpiando(true)}
          onAbrirSesion={(pacienteId, abrirSesionId) => openPaciente("dashboard", pacienteId, { abrirSesionId })}
          onOpenPaciente={(pacienteId, iniciarCitaId) => openPaciente("dashboard", pacienteId, { iniciarCitaId })}
          onRefrescarSolicitudes={cargarBadge}
          pacientes={pacientes}
          solicitudesPendientes={solicitudesPendientes}
        />
      ) : null}

      {tab === "pacientes" ? (
        pacientesScreen.view === "lista" ? (
          <PacientesList
            loading={loadingPacientes}
            onChanged={() => void cargarPacientes()}
            onNuevo={() => setPacientesScreen({ view: "nuevo" })}
            onOpen={(paciente) => openPaciente("pacientes", paciente.id)}
            pacientes={pacientes}
            ultimasSesiones={ultimasSesiones}
          />
        ) : pacientesScreen.view === "nuevo" ? (
          <div className="grid gap-4">
            <button className={`${BTN_GHOST} w-fit`} onClick={() => setPacientesScreen({ view: "lista" })} type="button">
              ← Volver a pacientes
            </button>
            <h2 className="text-xl font-semibold text-white">Nuevo paciente · Hoja de datos generales</h2>
            <PacienteForm
              onSaved={(id) => {
                void cargarPacientes();
                openPaciente("pacientes", id);
              }}
              paciente={null}
            />
          </div>
        ) : (
          <PacienteExpediente
            onAbrirPaciente={(pacienteId) => openPaciente(pacientesScreen.origen, pacienteId)}
            onDatosGuardados={() => void cargarPacientes()}
            abrirSesionId={pacientesScreen.abrirSesionId}
            iniciarCitaId={pacientesScreen.iniciarCitaId}
            key={pacientesScreen.apertura}
            // La orden de iniciar o abrir la sesión se usa una sola vez: si quedara guardada,
            // al cambiar de pestaña y volver se crearía otra sesión vacía de la misma cita.
            onAccionUsada={() =>
              setPacientesScreen((actual) =>
                actual.view === "expediente" && actual.apertura === pacientesScreen.apertura
                  ? { ...actual, iniciarCitaId: undefined, abrirSesionId: undefined }
                  : actual
              )
            }
            onVolver={() => {
              setTab(pacientesScreen.origen);
              setPacientesScreen({ view: "lista" });
              void cargarPacientes();
            }}
            textoVolver={TEXTO_VOLVER[pacientesScreen.origen]}
            pacienteId={pacientesScreen.pacienteId}
          />
        )
      ) : null}

      {tab === "agenda" ? (
        <AgendaView
          onOpenPaciente={(pacienteId, iniciarCitaId) => openPaciente("agenda", pacienteId, { iniciarCitaId })}
          pacientes={pacientes}
        />
      ) : null}

      {tab === "solicitudes" ? (
        <SolicitudesView
          onCambio={() => {
            void cargarBadge();
            void cargarPacientes();
          }}
          pacientes={pacientes}
        />
      ) : null}

      {tab === "biblioteca" ? <BibliotecaMateriales /> : null}

      {tab === "configuracion" ? (
        <div className="grid gap-5">
          <DisponibilidadConfigView />
          <ConsentimientoEditor />
          <RespaldoDatos />
        </div>
      ) : null}
    </div>
  );
}
