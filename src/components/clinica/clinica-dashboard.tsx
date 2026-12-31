"use client";

import { CalendarDays, CalendarPlus, Check, ChevronRight, CircleDollarSign, Clock, Inbox, NotebookPen, Play, Users, X } from "lucide-react";
import type React from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  cambiarEstadoCita,
  fetchCitas,
  fetchCitasSinCerrar,
  fetchCitasSinPagar,
  fetchCobradasDelMes,
  fetchProximaCitaPorPaciente,
  fetchProximasCitas,
} from "@/lib/clinica/citas";
import { estaPendiente, fetchCompromisosSinCumplir } from "@/lib/clinica/compromisos";
import { totalPorMoneda } from "@/lib/clinica/dinero";
import { syncCitaConGoogle } from "@/lib/clinica/google-client";
import { DIAS_PENDIENTE_ANTIGUO, esPendienteAntiguo } from "@/lib/clinica/repaso";
import { fetchSesionesAbiertas, type SesionAbierta } from "@/lib/clinica/sesiones";
import { pacientesSinProximaCita } from "@/lib/clinica/sin-proxima-cita";
import { fetchUltimasSesiones } from "@/lib/clinica/ultimas-sesiones";
import { formatoFechaCorta, formatoFechaHora, formatoHora } from "@/lib/clinica/slots";
import type { CitaEstado, CitaRow, PacienteRow } from "@/lib/clinica/types";
import { CitaDetalleModal, MotivoEstadoModal } from "./agenda-view";
import { BotonWhatsAppPaciente } from "./boton-whatsapp-paciente";
import { MontoCita, PagadaCheckbox } from "./pagos";
import { BotonPerfil, PerfilRapido } from "./perfil-rapido";
import { BotonRepaso, RepasoDeCita } from "./repaso-cita";
import { CitaBadge, EmptyState, Metric, SectionCard } from "./ui";

const REFRESCO_MS = 60_000;
const MAX_SIN_CITA = 5;

export function ClinicaDashboard({
  onAbrirSesion,
  onIrAPacientes,
  onIrASolicitudes,
  onLimpiarCompromisos,
  onOpenPaciente,
  onRefrescarSolicitudes,
  pacientes,
  solicitudesPendientes,
}: {
  /** Abre una sesión que quedó sin finalizar. */
  onAbrirSesion: (pacienteId: string, sesionId: string) => void;
  onIrAPacientes: () => void;
  onIrASolicitudes: () => void;
  onLimpiarCompromisos: () => void;
  /** Abre el expediente; con `iniciarCitaId` inicia (o continúa) de una vez la sesión de esa cita. */
  onOpenPaciente: (pacienteId: string, iniciarCitaId?: string) => void;
  onRefrescarSolicitudes: () => Promise<void>;
  pacientes: PacienteRow[];
  solicitudesPendientes: number;
}) {
  const [citasHoy, setCitasHoy] = useState<CitaRow[]>([]);
  const [sinPagar, setSinPagar] = useState<CitaRow[]>([]);
  const [sinCerrar, setSinCerrar] = useState<CitaRow[]>([]);
  const [cobradasMes, setCobradasMes] = useState<CitaRow[]>([]);
  const [error, setError] = useState("");
  const [motivoCita, setMotivoCita] = useState<{ cita: CitaRow; estado: "cancelada" | "no_asistio" } | null>(null);
  const [detalle, setDetalle] = useState<CitaRow | null>(null);
  const [proximas, setProximas] = useState<CitaRow[]>([]);
  const [abiertas, setAbiertas] = useState<SesionAbierta[]>([]);
  const [proximaPorPaciente, setProximaPorPaciente] = useState<Record<string, string> | null>(null);
  const [ultimasSesiones, setUltimasSesiones] = useState<Record<string, string>>({});
  const [compromisosAntiguos, setCompromisosAntiguos] = useState(0);
  const [repasoCitaId, setRepasoCitaId] = useState<string | null>(null);
  const [perfilCitaId, setPerfilCitaId] = useState<string | null>(null);
  const [verTodosSinCita, setVerTodosSinCita] = useState(false);
  const ultimaCarga = useRef(0);
  const agendaRef = useRef<HTMLDivElement>(null);
  const pagosRef = useRef<HTMLDivElement>(null);

  const irA = (ref: React.RefObject<HTMLDivElement | null>) => {
    ref.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const cargar = useCallback(async () => {
    const inicioDia = new Date();
    inicioDia.setHours(0, 0, 0, 0);
    const finDia = new Date(inicioDia);
    finDia.setDate(finDia.getDate() + 1);

    ultimaCarga.current = Date.now();
    const [citasRes, proximasRes, sinPagarRes, sinCerrarRes, cobradasRes, abiertasRes, porPacienteRes, ultimas, compromisosRes] = await Promise.all([
      fetchCitas(inicioDia.toISOString(), finDia.toISOString()),
      // Las siguientes a partir de mañana (las de hoy ya están arriba).
      fetchProximasCitas(finDia.toISOString(), 5),
      fetchCitasSinPagar(),
      fetchCitasSinCerrar(),
      fetchCobradasDelMes(),
      fetchSesionesAbiertas(),
      fetchProximaCitaPorPaciente(),
      fetchUltimasSesiones(),
      fetchCompromisosSinCumplir(),
    ]);

    if (citasRes.error) {
      setError(citasRes.error);
      return;
    }
    setError("");
    setCitasHoy(citasRes.data);
    setProximas(proximasRes.data);
    setSinPagar(sinPagarRes.data);
    setSinCerrar(sinCerrarRes.data);
    setCobradasMes(cobradasRes.data);
    setAbiertas(abiertasRes.data);
    setProximaPorPaciente(porPacienteRes.data);
    setUltimasSesiones(ultimas);
    setCompromisosAntiguos(compromisosRes.data.filter((c) => estaPendiente(c) && esPendienteAntiguo(c)).length);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial data load on mount
    void cargar();
  }, [cargar]);

  // Al volver al panel (p. ej. después de aprobar o cancelar desde Telegram) se actualiza solo.
  useEffect(() => {
    const alVolver = () => {
      if (document.visibilityState !== "visible" || Date.now() - ultimaCarga.current < REFRESCO_MS) return;
      void cargar();
      void onRefrescarSolicitudes();
    };
    document.addEventListener("visibilitychange", alVolver);
    return () => document.removeEventListener("visibilitychange", alVolver);
  }, [cargar, onRefrescarSolicitudes]);

  const sinProximaCita = useMemo(
    () => pacientesSinProximaCita(pacientes, ultimasSesiones, proximaPorPaciente),
    [pacientes, proximaPorPaciente, ultimasSesiones]
  );

  const activas = useMemo(
    () => citasHoy.filter((cita) => cita.estado === "pendiente" || cita.estado === "confirmada"),
    [citasHoy]
  );
  const sinMonto = useMemo(
    () => [...sinPagar, ...cobradasMes].filter((cita) => cita.monto === null).length,
    [sinPagar, cobradasMes]
  );
  const pacientesActivos = useMemo(() => pacientes.filter((paciente) => paciente.estado === "activo"), [pacientes]);

  // Pacientes con alguna cita atendida sin pagar (agrupadas por paciente).
  const pagosPorPaciente = useMemo(() => {
    const grupos = new Map<string, { pacienteId: string | null; nombre: string; citas: CitaRow[] }>();
    for (const cita of sinPagar) {
      const clave = cita.pacienteId ?? `contacto:${cita.contactoNombre ?? cita.id}`;
      const grupo = grupos.get(clave) ?? {
        pacienteId: cita.pacienteId,
        nombre: cita.pacienteNombre ?? cita.contactoNombre ?? "Sin nombre",
        citas: [],
      };
      grupo.citas.push(cita);
      grupos.set(clave, grupo);
    }
    return Array.from(grupos.entries());
  }, [sinPagar]);

  const handleCompletar = (cita: CitaRow) => cerrarCita(cita, "completada");

  const cerrarCita = async (cita: CitaRow, estado: CitaEstado, nota?: string) => {
    const { error: err } = await cambiarEstadoCita(cita.id, estado, nota);
    if (err) {
      setError(err);
      return;
    }
    void syncCitaConGoogle(cita.id, estado === "cancelada" ? "delete" : "update");
    void cargar();
  };

  /** Fila de una cita: al tocarla se abre su detalle (estado, pago, recordatorio, cuentas e iniciar sesión). */
  const filaCita = (cita: CitaRow, conFecha: boolean) => {
    const nombre = cita.pacienteNombre ?? cita.contactoNombre ?? "Sin nombre";
    const conPago = cita.estado !== "cancelada" && cita.estado !== "no_asistio";
    const conRepaso = cita.pacienteId !== null && (cita.estado === "pendiente" || cita.estado === "confirmada");
    const perfilAbierto = cita.pacienteId !== null && perfilCitaId === cita.id;
    const repasoAbierto = conRepaso && repasoCitaId === cita.id;
    return (
      <div key={cita.id} className="flex flex-wrap items-center justify-between gap-3 border border-white/10 bg-white/4 p-3">
        <button className="group min-w-0 text-left" data-testid="fila-cita" onClick={() => setDetalle(cita)} title="Ver la cita" type="button">
          <span className="flex items-center gap-1 text-sm font-semibold text-white group-hover:text-emerald-200">
            {conFecha ? formatoFechaHora(cita.inicio) : formatoHora(cita.inicio)} · {nombre}
            {cita.pareja ? <span className="text-violet-200">👥 {cita.pareja.nombre}</span> : null}
            <ChevronRight className="h-4 w-4 text-emerald-300" />
          </span>
          {cita.motivo ? <span className="mt-0.5 block truncate text-xs text-slate-400">{cita.motivo}</span> : null}
        </button>
        <div className="flex flex-wrap items-center gap-2">
          {!conFecha && cita.pacienteId && (cita.estado === "pendiente" || cita.estado === "confirmada") ? (
            <button
              className="flex items-center gap-1 border border-emerald-300/60 bg-emerald-300/15 px-2.5 py-1.5 text-xs font-bold text-emerald-100 transition hover:bg-emerald-300/25"
              data-testid="iniciar-sesion-hoy"
              onClick={() => onOpenPaciente(cita.pacienteId as string, cita.id)}
              title="Abrir las notas de esta cita"
              type="button"
            >
              <Play className="h-3.5 w-3.5" />
              Iniciar sesión
            </button>
          ) : null}
          {cita.pacienteId ? <BotonPerfil abierto={perfilAbierto} onClick={() => setPerfilCitaId(perfilAbierto ? null : cita.id)} /> : null}
          {conRepaso ? <BotonRepaso abierto={repasoAbierto} onClick={() => setRepasoCitaId(repasoAbierto ? null : cita.id)} /> : null}
          <CitaBadge estado={cita.estado} />
          {conPago && !conFecha ? <PagadaCheckbox key={`${cita.id}-${cita.pagada}`} cita={cita} onChanged={() => void cargar()} /> : null}
          {!conFecha && (cita.estado === "pendiente" || cita.estado === "confirmada") ? (
            <button
              aria-label="Marcar cancelada"
              className="flex items-center gap-1 border border-white/15 bg-white/8 px-2 py-1.5 text-xs font-semibold text-slate-300 transition hover:border-red-300/40 hover:text-red-200"
              onClick={() => setMotivoCita({ cita, estado: "cancelada" })}
              title="Marcar cancelada (con nota opcional)"
              type="button"
            >
              <X className="h-4 w-4" />
              Cancelada
            </button>
          ) : null}
          {!conFecha && cita.estado === "confirmada" ? (
            <button
              aria-label="Marcar completada"
              className="flex items-center gap-1 border border-sky-300/40 bg-sky-300/10 px-2 py-1.5 text-xs font-semibold text-sky-200 transition hover:bg-sky-300/20"
              onClick={() => handleCompletar(cita)}
              title="Marcar completada"
              type="button"
            >
              <Check className="h-4 w-4" />
              Atendida
            </button>
          ) : null}
        </div>
        {perfilAbierto ? (
          <div className="w-full min-w-0">
            <PerfilRapido cita={cita} onAbrirExpediente={() => onOpenPaciente(cita.pacienteId as string)} pacienteId={cita.pacienteId as string} />
          </div>
        ) : null}
        {repasoAbierto ? (
          <div className="w-full min-w-0">
            <RepasoDeCita pacienteId={cita.pacienteId as string} />
          </div>
        ) : null}
      </div>
    );
  };

  const contactoDe = (cita: CitaRow) => {
    const paciente = cita.pacienteId ? pacientes.find((p) => p.id === cita.pacienteId) : null;
    return {
      telefono: paciente?.telefono ?? cita.contactoTelefono,
      email: paciente?.email ?? cita.contactoEmail,
      nombre: paciente?.nombre ?? cita.contactoNombre,
      pais: paciente?.pais ?? null,
      zonaHoraria: paciente?.zonaHoraria ?? null,
    };
  };

  return (
    <div className="grid gap-5">
      {detalle ? (
        <CitaDetalleModal
          cita={detalle}
          contacto={contactoDe(detalle)}
          googleConectado
          onAbrirExpediente={() => onOpenPaciente(detalle.pacienteId as string)}
          onCambiarEstado={(estado) => {
            if (estado === "cancelada" || estado === "no_asistio") setMotivoCita({ cita: detalle, estado });
            else void cerrarCita(detalle, estado);
            setDetalle(null);
          }}
          onCerrar={() => setDetalle(null)}
          onIniciarSesion={() => onOpenPaciente(detalle.pacienteId as string, detalle.id)}
          onPagoCambiado={() => {
            setDetalle(null);
            void cargar();
          }}
        />
      ) : null}
      {motivoCita ? (
        <MotivoEstadoModal
          estado={motivoCita.estado}
          onCancelar={() => setMotivoCita(null)}
          onConfirmar={(nota) => {
            const { cita, estado } = motivoCita;
            setMotivoCita(null);
            void cerrarCita(cita, estado, nota);
          }}
        />
      ) : null}
      {error ? <div className="border border-red-400/40 bg-red-400/10 p-3 text-sm text-red-200">{error}</div> : null}

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Metric
          detail={activas.length === 1 ? "cita activa" : "citas activas"}
          icon={CalendarDays}
          onClick={() => irA(agendaRef)}
          title="Citas de hoy"
          value={String(activas.length)}
        />
        <Metric
          detail="por aprobar"
          icon={Inbox}
          onClick={onIrASolicitudes}
          title="Solicitudes"
          value={String(solicitudesPendientes)}
        />
        <Metric
          detail="en tratamiento"
          icon={Users}
          onClick={onIrAPacientes}
          title="Pacientes activos"
          value={String(pacientesActivos.length)}
        />
        <Metric
          detail={`${sinPagar.length === 1 ? "1 cita" : `${sinPagar.length} citas`} · ${totalPorMoneda(sinPagar)}`}
          icon={CircleDollarSign}
          onClick={() => irA(pagosRef)}
          title="Pendientes de pago"
          value={String(pagosPorPaciente.length)}
        />
      </div>

      {/* Lo primero al abrir la clínica, también en el teléfono: las citas de hoy. */}
      <div className="scroll-mt-4" ref={agendaRef}>
        <SectionCard title="Agenda de hoy">
          {citasHoy.length === 0 ? (
            <EmptyState>No tienes citas programadas para hoy.</EmptyState>
          ) : (
            <div className="grid gap-2">{citasHoy.map((cita) => filaCita(cita, false))}</div>
          )}
        </SectionCard>
      </div>

      {solicitudesPendientes > 0 ? (
        <button
          className="flex items-center justify-between border border-amber-300/40 bg-amber-300/10 p-4 text-left transition hover:bg-amber-300/15"
          onClick={onIrASolicitudes}
          type="button"
        >
          <span className="text-sm font-semibold text-amber-200">
            Tienes {solicitudesPendientes} {solicitudesPendientes === 1 ? "solicitud de cita" : "solicitudes de cita"} por
            revisar.
          </span>
          <span className="text-sm font-bold text-amber-300">Revisar →</span>
        </button>
      ) : null}

      {abiertas.length > 0 ? (
        <div className="grid gap-2 border border-sky-300/40 bg-sky-300/10 p-4" data-testid="sesiones-abiertas">
          <div className="flex items-center gap-2 text-sm font-semibold text-sky-100">
            <NotebookPen className="h-4 w-4" />
            {abiertas.length === 1 ? "Una sesión sin finalizar" : `${abiertas.length} sesiones sin finalizar`}
          </div>
          <ul className="grid gap-2">
            {abiertas.map((sesion) => (
              <li className="flex flex-wrap items-center justify-between gap-2 border border-white/10 bg-black/20 p-2.5" key={sesion.id}>
                <span className="text-sm text-slate-200">
                  <span className="font-semibold text-white">{sesion.pacienteNombre}</span> · {formatoFechaHora(sesion.iniciadaAt)}
                </span>
                <button
                  className="border border-sky-300/50 bg-sky-300/10 px-2.5 py-1.5 text-xs font-semibold text-sky-100 transition hover:bg-sky-300/20"
                  onClick={() => onAbrirSesion(sesion.pacienteId, sesion.id)}
                  type="button"
                >
                  Continuar
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {sinCerrar.length > 0 ? (
        <div className="grid gap-2 border border-amber-300/40 bg-amber-300/10 p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-amber-200">
            <Clock className="h-4 w-4" />
            {sinCerrar.length === 1
              ? "Una cita pasada sigue sin cerrar"
              : `${sinCerrar.length} citas pasadas siguen sin cerrar`}
          </div>
          <p className="text-xs text-slate-300">
            Toca una cita para ver su detalle, o «Registrar sesión» para escribir sus notas (al guardarla queda como
            atendida). Si solo indicas qué pasó, la cita sigue disponible en el expediente del paciente.
          </p>
          <ul className="grid gap-2">
            {sinCerrar.map((cita) => (
              <li
                key={cita.id}
                className="flex flex-wrap items-center justify-between gap-2 border border-white/10 bg-black/20 p-2.5"
              >
                <button
                  className="group flex min-w-0 items-center gap-1 text-left text-sm text-slate-200"
                  data-testid="cita-sin-cerrar"
                  onClick={() => setDetalle(cita)}
                  title="Ver la cita"
                  type="button"
                >
                  <span>
                    <span className="font-semibold text-white group-hover:text-emerald-200">
                      {cita.pacienteNombre ?? cita.contactoNombre ?? "Sin nombre"}
                      {cita.pareja ? ` 👥 ${cita.pareja.nombre}` : ""}
                    </span>{" "}
                    · {formatoFechaHora(cita.inicio)}
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-emerald-300" />
                </button>
                <span className="flex flex-wrap gap-1.5">
                  {cita.pacienteId ? (
                    <button
                      className="flex items-center gap-1 border border-emerald-300/50 bg-emerald-300/10 px-2.5 py-1 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-300/20"
                      onClick={() => onOpenPaciente(cita.pacienteId as string, cita.id)}
                      title="Abrir el expediente y registrar (o continuar) la sesión de esta cita"
                      type="button"
                    >
                      <NotebookPen className="h-3.5 w-3.5" />
                      Registrar sesión
                    </button>
                  ) : null}
                  <button
                    className="border border-sky-300/50 bg-sky-300/10 px-2.5 py-1 text-xs font-semibold text-sky-200 transition hover:bg-sky-300/20"
                    onClick={() => void cerrarCita(cita, "completada")}
                    type="button"
                  >
                    Atendida
                  </button>
                  <button
                    className="border border-red-400/40 bg-red-400/10 px-2.5 py-1 text-xs font-semibold text-red-200 transition hover:bg-red-400/20"
                    onClick={() => void cerrarCita(cita, "no_asistio")}
                    type="button"
                  >
                    No asistió
                  </button>
                  <button
                    className="border border-white/15 bg-white/8 px-2.5 py-1 text-xs font-semibold text-slate-300 transition hover:border-white/30"
                    onClick={() => void cerrarCita(cita, "cancelada")}
                    type="button"
                  >
                    Cancelada
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {compromisosAntiguos > 0 ? (
        <button
          className="flex items-center justify-between gap-3 border border-white/15 bg-white/6 p-4 text-left transition hover:border-emerald-300/50"
          data-testid="revisar-compromisos"
          onClick={onLimpiarCompromisos}
          type="button"
        >
          <span className="text-sm text-slate-200">
            <span className="font-semibold text-white">
              {compromisosAntiguos === 1 ? "1 compromiso o tarea lleva" : `${compromisosAntiguos} compromisos y tareas llevan`} más de {DIAS_PENDIENTE_ANTIGUO} días
            </span>{" "}
            sin cerrarse.
          </span>
          <span className="shrink-0 text-sm font-bold text-emerald-300">Revisar →</span>
        </button>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-2">
        <SectionCard title="Próximos 5 pacientes">
          {proximas.length === 0 ? (
            <EmptyState>No hay más citas agendadas.</EmptyState>
          ) : (
            <div className="grid content-start gap-2" data-testid="proximos-pacientes">{proximas.map((cita) => filaCita(cita, true))}</div>
          )}
        </SectionCard>

        <div className="scroll-mt-4" ref={pagosRef}>
          {sinProximaCita.length > 0 ? (
            <div className="mb-4" data-testid="sin-proxima-cita">
              <SectionCard title={`Sin próxima cita (${sinProximaCita.length})`}>
                <p className="mb-2 text-xs text-slate-400">Pacientes activos con sesión en los últimos 60 días y sin cita agendada.</p>
                <ul className="grid gap-2">
                  {(verTodosSinCita ? sinProximaCita : sinProximaCita.slice(0, MAX_SIN_CITA)).map(({ paciente, ultimaSesion }) => (
                    <li className="flex flex-wrap items-center justify-between gap-2 border border-white/10 bg-white/4 p-2.5" key={paciente.id}>
                      <span className="min-w-0 text-sm font-semibold text-white">
                        {paciente.nombre}
                        <span className="block text-xs font-normal text-slate-400">Última sesión: {formatoFechaCorta(ultimaSesion)}</span>
                      </span>
                      <span className="flex items-center gap-2">
                        <BotonWhatsAppPaciente paciente={paciente} />
                        <button
                          className="flex items-center gap-1 border border-emerald-300/50 bg-emerald-300/10 px-2.5 py-1.5 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-300/20"
                          onClick={() => onOpenPaciente(paciente.id)}
                          title="Abrir el expediente con las fechas sugeridas"
                          type="button"
                        >
                          <CalendarPlus className="h-3.5 w-3.5" />
                          Agendar
                        </button>
                      </span>
                    </li>
                  ))}
                </ul>
                {sinProximaCita.length > MAX_SIN_CITA ? (
                  <button
                    className="mt-2 text-xs font-semibold text-emerald-300 hover:underline"
                    onClick={() => setVerTodosSinCita(!verTodosSinCita)}
                    type="button"
                  >
                    {verTodosSinCita ? "Ver menos" : `Ver los ${sinProximaCita.length}`}
                  </button>
                ) : null}
              </SectionCard>
            </div>
          ) : null}
          <SectionCard title="Pendientes de pago">
            {pagosPorPaciente.length === 0 ? (
              <EmptyState>Todas las citas atendidas están pagadas.</EmptyState>
            ) : (
              <div className="grid gap-3">
                {pagosPorPaciente.map(([clave, grupo]) => (
                  <div key={clave} className="border border-white/10 bg-white/4 p-3">
                    {grupo.pacienteId ? (
                      <button
                        className="flex items-center gap-1 text-left text-sm font-semibold text-white transition hover:text-emerald-200"
                        onClick={() => onOpenPaciente(grupo.pacienteId as string)}
                        type="button"
                      >
                        {grupo.nombre}
                        <ChevronRight className="h-4 w-4 text-emerald-300" />
                      </button>
                    ) : (
                      <div className="text-sm font-semibold text-white">{grupo.nombre}</div>
                    )}
                    {grupo.citas.some((cita) => cita.monto !== null) ? (
                      <div className="mt-0.5 text-xs text-amber-200">Debe {totalPorMoneda(grupo.citas)}</div>
                    ) : null}
                    <ul className="mt-2 grid gap-1.5">
                      {grupo.citas.map((cita) => (
                        <li key={cita.id} className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
                          <span className="flex flex-wrap items-center gap-2">
                            {formatoFechaHora(cita.inicio)}
                            <MontoCita key={`${cita.id}-${cita.monto}-${cita.moneda}`} cita={cita} onChanged={() => void cargar()} />
                          </span>
                          <PagadaCheckbox cita={cita} label="Marcar pagada" onChanged={() => void cargar()} />
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </SectionCard>
        </div>
      </div>

      <SectionCard title={`Cobros de ${new Intl.DateTimeFormat("es-GT", { month: "long" }).format(new Date())}`}>
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <div className="text-xs font-semibold uppercase text-slate-400">Cobrado este mes</div>
            <div className="mt-1 text-xl font-semibold text-emerald-200">{totalPorMoneda(cobradasMes.map((c) => ({ monto: c.montoPagado ?? c.monto, moneda: c.moneda })))}</div>
            <div className="text-xs text-slate-500">
              {cobradasMes.length === 1 ? "1 cita pagada" : `${cobradasMes.length} citas pagadas`}
            </div>
          </div>
          <button className="text-left" onClick={() => irA(pagosRef)} type="button">
            <div className="text-xs font-semibold uppercase text-slate-400">Por cobrar</div>
            <div className="mt-1 text-xl font-semibold text-amber-200">{totalPorMoneda(sinPagar)}</div>
            <div className="text-xs text-slate-500">
              {sinPagar.length === 1 ? "1 cita sin pagar" : `${sinPagar.length} citas sin pagar`}
            </div>
          </button>
          <div>
            <div className="text-xs font-semibold uppercase text-slate-400">Sin monto</div>
            <div className="mt-1 text-xl font-semibold text-white">{sinMonto}</div>
            <div className="text-xs text-slate-500">
              {sinMonto > 0 ? "define la tarifa en el expediente del paciente" : "todas las citas tienen monto"}
            </div>
          </div>
        </div>
      </SectionCard>
    </div>
  );
}
