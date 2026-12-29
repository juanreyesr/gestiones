"use client";

import { BotonWhatsAppPaciente, IconoWhatsApp } from "./boton-whatsapp-paciente";
import {
  CalendarClock,
  CalendarDays,
  CreditCard,
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  Copy,
  FileDown,
  Link2,
  Pencil,
  Phone,
  Play,
  RefreshCw,
  ShieldCheck,
  Mail,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AgendarProxima, CitaRecienAgendada } from "./agendar-proxima";
import { ConfirmDialog } from "../confirm-dialog";
import { ModalPortal } from "../modal-portal";
import { redondearMediaHora, type BaseProximaCita } from "@/lib/clinica/proxima-cita";
import { fetchCitasPorIds, fetchCitasSinPagar, fetchProximaCitaComoPareja, fetchProximaCitaDePaciente } from "@/lib/clinica/citas";
import { estaPendiente, fetchCompromisosSinCumplir } from "@/lib/clinica/compromisos";
import {
  desvincularPareja,
  ensureDatosToken,
  fetchConsentimientos,
  fetchPaciente,
  fetchParejaVinculada,
  marcarMenor,
  reactivarDatos,
  type ConsentimientoRow,
} from "@/lib/clinica/pacientes";
import { fetchDocumentos } from "@/lib/clinica/documentos";
import { fetchMetas } from "@/lib/clinica/metas";
import { exportarExpedientePdf } from "@/lib/clinica/expediente-pdf";
import { fetchEvaluacionesDePaciente, fetchInformesDeRespuestas } from "@/lib/evaluaciones/evaluaciones";
import { fetchSesionAbiertaExacta, fetchSesionEnCurso, fetchSesionesDePaciente, iniciarSesion, vincularCitaASesion } from "@/lib/clinica/sesiones";
import { claveDiaLocal, formatoFechaCorta, formatoFechaHora } from "@/lib/clinica/slots";
import type { CitaRow, CompromisoRow, PacienteRow, SesionRow } from "@/lib/clinica/types";
import { CitasSinPagarAviso, MontoCita, PagadaCheckbox, SaldoPaciente, TarifaEditor } from "./pagos";
import { CompromisosPendientes, type CambioCompromiso } from "./compromisos-pendientes";
import { PacienteForm } from "./paciente-form";
import { ConsentimientosPaciente } from "./consentimientos-paciente";
import { EvaluacionesPaciente } from "./evaluaciones-paciente";
import { IntervencionGuiada } from "./intervencion-guiada";
import { MotivoYMetas } from "./comparativa-motivo";
import { AntesProximaSesion } from "./antes-proxima-sesion";
import { DocumentosPaciente } from "./documentos-paciente";
import { EspacioPaciente } from "./espacio-paciente";
import { PanelEvolucion } from "./panel-evolucion";
import { BitacoraCitas } from "./bitacora-citas";
import { PlanTratamiento } from "./plan-tratamiento";
import { RegistrosPaciente } from "./registros-paciente";
import { PlanIAPaciente } from "./plan-ia";
import { MetasPaciente } from "./metas-paciente";
import { SesionActiva } from "./sesion-activa";
import { SesionDetalle } from "./sesion-detalle";
import { SesionEditor } from "./sesion-editor";
import { BTN_ACCENT, BTN_GHOST, EmptyState, PacienteBadge, SectionCard } from "./ui";
import { urlPublica } from "@/lib/url-publica";
import { mensajeHojaDatos } from "@/lib/clinica/mensaje-paciente";
import { enlaceWhatsApp } from "@/lib/clinica/recordatorio";

type Vista = "ficha" | "editar" | "sesion" | "editar-sesion";

function edad(fechaNacimiento: string | null) {
  if (!fechaNacimiento) return null;
  const nacimiento = new Date(`${fechaNacimiento}T00:00:00`);
  const hoy = new Date();
  let years = hoy.getFullYear() - nacimiento.getFullYear();
  const cumpleEsteAnio = new Date(hoy.getFullYear(), nacimiento.getMonth(), nacimiento.getDate());
  if (hoy < cumpleEsteAnio) years -= 1;
  return years;
}

function DatoFicha({ label, value }: { label: string; value: string | null }) {
  if (!value) return null;
  return (
    <div>
      <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</div>
      <div className="mt-0.5 whitespace-pre-wrap text-sm leading-6 text-slate-200">{value}</div>
    </div>
  );
}

export function PacienteExpediente({
  abrirSesionId,
  iniciarCitaId,
  onAbrirPaciente,
  onAccionUsada,
  onDatosGuardados,
  onVolver,
  pacienteId,
  textoVolver,
}: {
  /** Acceso directo desde Inicio: al cargar, abre esta sesión que quedó sin finalizar. */
  abrirSesionId?: string;
  /** Acceso directo desde la agenda: al cargar, inicia (o continúa) la sesión de esta cita. */
  iniciarCitaId?: string;
  /** Avisa que `iniciarCitaId` o `abrirSesionId` ya se atendió, para no repetirlo. */
  onAccionUsada: () => void;
  /** Abre el expediente de otra persona (la pareja). */
  onAbrirPaciente: (pacienteId: string) => void;
  onDatosGuardados: () => void;
  onVolver: () => void;
  pacienteId: string;
  textoVolver: string;
}) {
  const [paciente, setPaciente] = useState<PacienteRow | null>(null);
  const [sesiones, setSesiones] = useState<SesionRow[]>([]);
  const [sesionEnCurso, setSesionEnCurso] = useState<SesionRow | null>(null);
  /** Incluye los marcados como «ya no aplica», para poder reactivarlos. */
  const [sinCumplir, setSinCumplir] = useState<CompromisoRow[]>([]);
  const compromisos = useMemo(() => sinCumplir.filter(estaPendiente), [sinCumplir]);
  const cambiarCompromiso = (id: string, cambio: CambioCompromiso) => {
    setSinCumplir((actual) => actual.map((c) => (c.id === id ? { ...c, ...cambio } : c)));
    // La lista y el historial contienen copias distintas del mismo compromiso.
    setSesiones((actual) =>
      actual.map((sesion) =>
        sesion.compromisos.some((c) => c.id === id)
          ? { ...sesion, compromisos: sesion.compromisos.map((c) => (c.id === id ? { ...c, ...cambio } : c)) }
          : sesion
      )
    );
  };
  const [proximaCita, setProximaCita] = useState<CitaRow | null>(null);
  const [citasSinPagar, setCitasSinPagar] = useState<CitaRow[]>([]);
  const [vista, setVista] = useState<Vista>("ficha");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [iniciando, setIniciando] = useState(false);
  const inicioEnCurso = useRef(false);
  const [sesionAbierta, setSesionAbierta] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [pagoCopiado, setPagoCopiado] = useState<string | null>(null);
  const [datosMsg, setDatosMsg] = useState("");
  const [sesionEditando, setSesionEditando] = useState<SesionRow | null>(null);
  const [consentimientos, setConsentimientos] = useState<ConsentimientoRow[]>([]);
  const [exportando, setExportando] = useState(false);
  // Cita (y su pago) de cada sesión del historial, por id de cita.
  const [citasDeSesiones, setCitasDeSesiones] = useState<Record<string, CitaRow>>({});

  // false si no se pudo leer la próxima cita: no se ofrece agendar sobre un dato desconocido.
  const [proximaConocida, setProximaConocida] = useState(false);
  const [sesionGuardada, setSesionGuardada] = useState(false);
  const [avisoPareja, setAvisoPareja] = useState<{ ok: boolean; texto: string } | null>(null);
  const [parejaVinculada, setParejaVinculada] = useState<{ id: string; nombre: string } | null>(null);
  const [citaComoPareja, setCitaComoPareja] = useState<CitaRow | null>(null);
  const [confirmarDesvincular, setConfirmarDesvincular] = useState(false);
  const [recienAgendada, setRecienAgendada] = useState<string | null>(null);
  // Cita que se quiere iniciar cuando hay otra sesión sin finalizar: se pregunta cuál.
  const [citaPorDecidir, setCitaPorDecidir] = useState<CitaRow | null>(null);
  // Sesión abierta con la que se está trabajando (el paciente puede tener otra anterior sin finalizar).
  const sesionPreferida = useRef<string | null>(abrirSesionId ?? null);

  const versionCarga = useRef(0);
  const cargar = useCallback(async () => {
    const version = ++versionCarga.current;
    setLoading(true);
    try {
      const [pacienteRes, sesionesRes, enCursoRes, compromisosRes, citaRes, sinPagarRes, consentimientosRes, parejaRes, citaParejaRes] = await Promise.all([
        fetchPaciente(pacienteId),
        fetchSesionesDePaciente(pacienteId),
        fetchSesionEnCurso(pacienteId, sesionPreferida.current),
        fetchCompromisosSinCumplir(pacienteId),
        fetchProximaCitaDePaciente(pacienteId),
        fetchCitasSinPagar(pacienteId),
        fetchConsentimientos(pacienteId),
        fetchParejaVinculada(pacienteId),
        fetchProximaCitaComoPareja(pacienteId),
      ]);

      if (version !== versionCarga.current) return;
      if (pacienteRes.error || !pacienteRes.data) {
        setError(pacienteRes.error ?? "No se encontró el paciente.");
        return;
      }
      setError("");
      const finalizadas = sesionesRes.data.filter((sesion) => sesion.estado === "finalizada");
      const idsCitas = finalizadas.map((s) => s.citaId).filter((id): id is string => Boolean(id));
      const { data: citasSesiones } = await fetchCitasPorIds(idsCitas);
      if (version !== versionCarga.current) return;
      setPaciente(pacienteRes.data);
      setSesiones(finalizadas);
      setCitasDeSesiones(Object.fromEntries(citasSesiones.map((c) => [c.id, c])));
      setSesionEnCurso(enCursoRes.data);
      // Si desapareció la sesión que se editaba, no abrir otra como sustituta.
      if (sesionPreferida.current && enCursoRes.data?.id !== sesionPreferida.current) {
        setVista((actual) => actual === "sesion" ? "ficha" : actual);
      }
      setSinCumplir(compromisosRes.data);
      setProximaCita(citaRes.data);
      setProximaConocida(!citaRes.error);
      setCitasSinPagar(sinPagarRes.data);
      setConsentimientos(consentimientosRes.data);
      setParejaVinculada(parejaRes);
      setCitaComoPareja(citaParejaRes);
      if (enCursoRes.error) setError("No se pudo verificar la sesión en curso. Revisa tu conexión.");
    } catch {
      if (version === versionCarga.current) setError("No se pudo cargar el expediente. Revisa tu conexión e inténtalo de nuevo.");
    } finally {
      if (version === versionCarga.current) setLoading(false);
    }
  }, [pacienteId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial data load on mount
    void cargar();
  }, [cargar]);

  const sesionAnterior = useMemo(() => sesiones[0] ?? null, [sesiones]);
  // El botón general solo liga la sesión a la cita si esta es de hoy.
  const citaDeHoy =
    proximaCita && claveDiaLocal(new Date(proximaCita.inicio)) === claveDiaLocal(new Date()) ? proximaCita : null;
  const anios = paciente ? edad(paciente.fechaNacimiento) : null;
  // Motivo de la próxima cita o, si no tiene, el de la cita más reciente de una sesión (prellena la ficha 1.1).
  const motivoUltimaCita = useMemo(
    () =>
      proximaCita?.motivo?.trim() ||
      Object.values(citasDeSesiones)
        .filter((c) => c.motivo?.trim())
        .sort((a, b) => b.inicio.localeCompare(a.inicio))[0]?.motivo ||
      null,
    [proximaCita, citasDeSesiones]
  );

  // Última cita atendida (o, si no hubo, la hora de la última sesión): de ahí se propone la próxima.
  const baseProxima = useMemo<BaseProximaCita | null>(() => {
    const ultima = sesiones[0];
    if (!ultima) return null;
    const cita = ultima.citaId ? citasDeSesiones[ultima.citaId] : undefined;
    if (!cita) return { inicio: redondearMediaHora(ultima.iniciadaAt), duracionMin: 50, modalidad: "presencial" };
    return {
      inicio: cita.inicio,
      duracionMin: Math.round((new Date(cita.fin).getTime() - new Date(cita.inicio).getTime()) / 60_000),
      modalidad: cita.modalidad ?? "presencial",
    };
  }, [sesiones, citasDeSesiones]);

  const abrirSesion = (sesion: SesionRow) => {
    ++versionCarga.current;
    setLoading(false);
    sesionPreferida.current = sesion.id;
    setSesionEnCurso(sesion);
    setVista("sesion");
  };

  // Evita que dos toques en el mismo expediente inicien dos escrituras.
  const conInicio = async (accion: () => Promise<void>) => {
    if (inicioEnCurso.current) return;
    inicioEnCurso.current = true;
    setIniciando(true);
    setError("");
    try {
      await accion();
    } catch {
      setError("No se pudo verificar o abrir la sesión. Revisa tu conexión e inténtalo de nuevo.");
    } finally {
      inicioEnCurso.current = false;
      setIniciando(false);
    }
  };

  const comenzarSesion = async (cita: CitaRow | null) => {
    const esDeOtroDia = cita && new Date(cita.inicio) < new Date() && claveDiaLocal(new Date(cita.inicio)) !== claveDiaLocal(new Date());
    const { id, error: startError } = await iniciarSesion(pacienteId, cita?.id ?? null, esDeOtroDia ? cita.inicio : null);
    if (startError || !id) {
      setError(startError ?? "No se pudo iniciar la sesión.");
      return;
    }
    const exacta = await fetchSesionAbiertaExacta(pacienteId, { id });
    if (exacta.error || !exacta.data) {
      setError(exacta.error ?? "No se pudo abrir la sesión. Comprueba las sesiones abiertas en Inicio.");
      return;
    }
    abrirSesion(exacta.data);
  };

  // La cita seleccionada tiene prioridad sobre cualquier otra sesión abierta.
  const iniciarOContinuar = async (cita: CitaRow | null) => {
    if (cita) {
      const misma = await fetchSesionAbiertaExacta(pacienteId, { citaId: cita.id });
      if (misma.error) { setError(misma.error); return; }
      if (misma.data) { abrirSesion(misma.data); return; }
    }
    const actual = await fetchSesionEnCurso(pacienteId, sesionPreferida.current);
    if (actual.error) { setError(actual.error); return; }
    setSesionEnCurso(actual.data);
    if (!actual.data) {
      await comenzarSesion(cita);
      return;
    }
    const abierta = actual.data;
    const deOtraCita = abierta.citaId
      ? abierta.citaId !== cita?.id
      : claveDiaLocal(new Date(abierta.iniciadaAt)) !== claveDiaLocal(new Date(cita?.inicio ?? abierta.iniciadaAt));
    if (cita && deOtraCita) {
      sesionPreferida.current = abierta.id;
      setCitaPorDecidir(cita);
      return;
    }
    if (cita && !abierta.citaId) {
      const vinculada = await vincularCitaASesion(abierta.id, cita.id);
      if (vinculada.error) { setError(vinculada.error); return; }
      const exacta = await fetchSesionAbiertaExacta(pacienteId, { id: abierta.id });
      if (exacta.error || exacta.data?.citaId !== cita.id) {
        setError(exacta.error ?? "No se pudo confirmar la cita asociada a la sesión.");
        return;
      }
      abrirSesion(exacta.data);
      return;
    }
    abrirSesion(abierta);
  };
  const handleIniciarSesion = (cita: CitaRow | null = citaDeHoy) => conInicio(() => iniciarOContinuar(cita));

  // El expediente termina de cargar antes de consumir el acceso directo.
  const autoIniciado = useRef(false);
  useEffect(() => {
    if (!(iniciarCitaId || abrirSesionId) || autoIniciado.current || loading || !paciente) return;
    autoIniciado.current = true;
    if (abrirSesionId) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- acceso directo explícito desde Inicio, una sola vez
      void conInicio(async () => {
        const exacta = await fetchSesionAbiertaExacta(pacienteId, { id: abrirSesionId });
        if (exacta.error || !exacta.data) {
          setError(exacta.error ?? "La sesión solicitada ya no está abierta.");
          return;
        }
        abrirSesion(exacta.data);
      }).finally(onAccionUsada);
      return;
    }
    void conInicio(async () => {
      const cita =
        proximaCita?.id === iniciarCitaId ? proximaCita : (await fetchCitasPorIds([iniciarCitaId as string])).data[0];
      if (!cita || cita.pacienteId !== pacienteId) {
        setError("No se pudo abrir la cita. Revisa tu conexión e inténtalo de nuevo.");
        return;
      }
      await iniciarOContinuar(cita);
    }).finally(onAccionUsada);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al terminar la primera carga
  }, [iniciarCitaId, abrirSesionId, loading, paciente]);

  const handleCopiarEnlaceDatos = async () => {
    if (!paciente) return;
    setDatosMsg("");
    const { token, error: tokenError } = await ensureDatosToken(paciente.id, paciente.datosToken);
    if (tokenError || !token) {
      setDatosMsg(tokenError ?? "No se pudo generar el enlace.");
      return;
    }
    const url = urlPublica(`/datos/${token}`);
    try {
      await navigator.clipboard.writeText(url);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
      if (!paciente.datosToken) void cargar();
    } catch {
      setDatosMsg(url);
    }
  };

  // Abre WhatsApp con el enlace y el mensaje ya escritos (saludo segun la hora al tocar).
  const handleWhatsAppDatos = async () => {
    if (!paciente) return;
    setDatosMsg("");
    const abrir = (token: string) =>
      enlaceWhatsApp(paciente.telefono, mensajeHojaDatos(paciente.nombre, urlPublica(`/datos/${token}`)), paciente.pais);
    if (paciente.datosToken) {
      window.open(abrir(paciente.datosToken), "_blank", "noopener,noreferrer");
      return;
    }
    // Sin enlace todavia hay que crearlo antes: la pestaña se abre ya, dentro
    // del toque, para que el navegador no la bloquee como ventana emergente.
    const ventana = window.open("", "_blank");
    const { token, error: tokenError } = await ensureDatosToken(paciente.id, paciente.datosToken);
    if (tokenError || !token) {
      ventana?.close();
      setDatosMsg(tokenError ?? "No se pudo generar el enlace.");
      return;
    }
    if (ventana) ventana.location.href = abrir(token);
    else window.location.href = abrir(token);
    void cargar();
  };

  // Enlace corto /pagar -> enlace de pago de PayPal (PAYPAL_ENLACE_CONSULTA).
  const handleCopiarEnlacePago = async () => {
    const url = urlPublica("/pagar");
    try {
      await navigator.clipboard.writeText(url);
      setPagoCopiado("¡Enlace copiado!");
    } catch {
      setPagoCopiado(url);
    }
    setTimeout(() => setPagoCopiado(null), 2500);
  };

  const handleReactivarDatos = async () => {
    if (!paciente) return;
    const { error: err } = await reactivarDatos(paciente.id);
    if (err) {
      setDatosMsg(err);
      return;
    }
    void cargar();
  };

  if (loading && !paciente) {
    return <EmptyState>Cargando expediente...</EmptyState>;
  }

  if (!paciente) {
    return (
      <div className="grid gap-4">
        <button className={BTN_GHOST} onClick={onVolver} type="button">
          <ChevronLeft className="h-4 w-4" />
          Volver a pacientes
        </button>
        <EmptyState>{error || "No se encontró el paciente."}</EmptyState>
      </div>
    );
  }

  if (vista === "sesion" && sesionEnCurso) {
    return (
      <SesionActiva
        citasSinPagar={citasSinPagar}
        motivoCita={motivoUltimaCita}
        compromisosPendientes={sinCumplir}
        onCompromisoCambiado={cambiarCompromiso}
        onPagoCambiado={() => void cargar()}
        onDescartada={() => {
          setVista("ficha");
          void cargar();
        }}
        key={sesionEnCurso.id}
        onFinalizada={(aviso) => {
          setAvisoPareja(aviso);
          setSesionGuardada(true);
          setRecienAgendada(null);
          setVista("ficha");
          window.scrollTo({ top: 0 });
          void cargar();
        }}
        onVerExpediente={(cambios) => {
          setSesionEnCurso((actual) => (actual ? { ...actual, ...cambios } : actual));
          setVista("ficha");
        }}
        paciente={paciente}
        sesion={sesionEnCurso}
        sesionAnterior={sesionAnterior}
      />
    );
  }

  if (vista === "editar") {
    return (
      <div className="grid gap-4">
        <button className={BTN_GHOST} onClick={() => setVista("ficha")} type="button">
          <ChevronLeft className="h-4 w-4" />
          Volver al expediente
        </button>
        <h2 className="text-xl font-semibold text-white">Hoja de datos generales · {paciente.nombre}</h2>
        <PacienteForm
          onSaved={() => {
            void cargar();
            onDatosGuardados();
            setVista("ficha");
          }}
          paciente={paciente}
        />
      </div>
    );
  }

  if (vista === "editar-sesion") {
    return (
      <SesionEditor
        onCancelar={() => {
          setSesionEditando(null);
          setVista("ficha");
        }}
        onGuardado={() => {
          setSesionEditando(null);
          setVista("ficha");
          void cargar();
        }}
        paciente={paciente}
        sesion={sesionEditando}
      />
    );
  }

  // Una sesión del historial (también se muestra la última con la sección plegada).
  const renderSesion = (sesion: SesionRow, index: number) => {
                  const abierta = sesionAbierta === sesion.id;
                  const citaSesion = sesion.citaId ? citasDeSesiones[sesion.citaId] : undefined;
                  return (
                    <div key={sesion.id} className="border border-white/10 bg-white/4">
                      <button
                        className="flex w-full items-center justify-between gap-3 p-3 text-left transition hover:bg-white/6"
                        onClick={() => setSesionAbierta(abierta ? null : sesion.id)}
                        type="button"
                      >
                        <span className="min-w-0">
                          <span className="block text-sm font-semibold text-white">
                            Sesión {sesiones.length - index} · {formatoFechaCorta(sesion.iniciadaAt)}
                            {sesion.modalidad === "tema_nuevo" && sesion.tema ? ` — ${sesion.tema}` : ""}
                            {sesion.modalidad === "seguimiento" ? " — Seguimiento" : ""}
                          </span>
                          {!abierta && sesion.resumen ? (
                            <span className="mt-0.5 block truncate text-xs text-slate-400">{sesion.resumen}</span>
                          ) : null}
                        </span>
                        {abierta ? (
                          <ChevronUp className="h-4 w-4 shrink-0 text-slate-400" />
                        ) : (
                          <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
                        )}
                      </button>
                      {citaSesion ? (
                        <div className="flex flex-wrap items-center gap-2 border-t border-white/10 px-3 py-2">
                          <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Pago</span>
                          <MontoCita
                            key={`m-${citaSesion.id}-${citaSesion.monto}-${citaSesion.moneda}`}
                            cita={citaSesion}
                            onChanged={() => void cargar()}
                          />
                          <PagadaCheckbox
                            key={`p-${citaSesion.id}-${citaSesion.pagada}-${citaSesion.montoPagado}`}
                            cita={citaSesion}
                            label="Marcar pagada"
                            onChanged={() => void cargar()}
                          />
                        </div>
                      ) : null}
                      {abierta ? (
                        <div className="border-t border-white/10 p-4">
                          <div className="mb-3 flex justify-end">
                            <button
                              className="inline-flex items-center gap-1.5 border border-white/10 bg-white/8 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-emerald-300/50"
                              onClick={() => {
                                setSesionEditando(sesion);
                                setVista("editar-sesion");
                              }}
                              type="button"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              Editar sesión
                            </button>
                          </div>
                          <SesionDetalle sesion={sesion} />
                        </div>
                      ) : null}
                    </div>
                  );
  };

  return (
    <div className="grid gap-5">
      <button className={`${BTN_GHOST} w-fit`} onClick={onVolver} type="button">
        <ChevronLeft className="h-4 w-4" />
        {textoVolver}
      </button>

      {citaPorDecidir && sesionEnCurso ? (
        <ModalPortal>
          <div
            className="clinica-scope fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
            onClick={() => setCitaPorDecidir(null)}
          >
            <div
              className="grid w-full max-w-md gap-4 border border-white/10 bg-slate-950 p-5"
              data-testid="sesion-abierta-otra-cita"
              onClick={(event) => event.stopPropagation()}
            >
              <h3 className="text-lg font-semibold text-white">Hay otra sesión sin finalizar</h3>
              <p className="text-sm leading-6 text-slate-300">
                La sesión del {formatoFechaCorta(sesionEnCurso.iniciadaAt)} sigue abierta. Si inicias la de la cita del{" "}
                {formatoFechaCorta(citaPorDecidir.inicio)}, la anterior conserva sus notas y la encuentras en Inicio para finalizarla.
              </p>
              <div className="flex flex-wrap justify-end gap-3">
                <button
                  className={BTN_GHOST}
                  onClick={() => {
                    setCitaPorDecidir(null);
                    void conInicio(async () => {
                      const exacta = await fetchSesionAbiertaExacta(pacienteId, { id: sesionEnCurso.id });
                      if (exacta.error || !exacta.data) { setError(exacta.error ?? "La sesión anterior ya no está abierta."); return; }
                      abrirSesion(exacta.data);
                    });
                  }}
                  type="button"
                >
                  Continuar la anterior
                </button>
                <button
                  className={BTN_ACCENT}
                  onClick={() => {
                    const cita = citaPorDecidir;
                    setCitaPorDecidir(null);
                    void conInicio(() => comenzarSesion(cita));
                  }}
                  type="button"
                >
                  <Play className="h-4 w-4" />
                  Iniciar la de esta cita
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      ) : null}

      {error ? <div className="border border-red-400/40 bg-red-400/10 p-3 text-sm text-red-200">{error}</div> : null}

      <header className="flex flex-wrap items-start justify-between gap-4 border border-white/10 bg-white/6 p-5">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-2xl font-semibold text-white">{paciente.nombre}</h2>
            <PacienteBadge estado={paciente.estado} />
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <Phone className="h-3.5 w-3.5 text-slate-500" />
              {paciente.telefono}
              <BotonWhatsAppPaciente paciente={paciente} />
            </span>
            {paciente.email ? (
              <span className="inline-flex items-center gap-1.5">
                <Mail className="h-3.5 w-3.5 text-slate-500" />
                {paciente.email}
              </span>
            ) : null}
            {anios !== null ? <span>{anios} años</span> : null}
            <span className="text-slate-500">Registro: {formatoFechaCorta(paciente.createdAt)}</span>
          </div>
          {proximaCita ? (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                className="inline-flex items-center gap-2 border border-emerald-300/40 bg-emerald-300/10 px-3 py-1.5 text-left text-sm text-emerald-200 transition hover:bg-emerald-300/20 disabled:opacity-60"
                disabled={iniciando}
                onClick={() => void handleIniciarSesion(proximaCita)}
                title="Abrir la sesión de esta cita"
                type="button"
              >
                <CalendarDays className="h-4 w-4 shrink-0" />
                <span>
                  {new Date(proximaCita.inicio) <= new Date() ? "Cita de hoy" : "Próxima cita"}:{" "}
                  {formatoFechaHora(proximaCita.inicio)}
                </span>
                <Play className="h-3.5 w-3.5 shrink-0" />
              </button>
              <PagadaCheckbox
                key={`${proximaCita.id}-${proximaCita.pagada}`}
                cita={proximaCita}
                onChanged={() => void cargar()}
              />
            </div>
          ) : null}
          {citaComoPareja ? (
            <p className="mt-3 text-sm text-violet-200" data-testid="cita-como-pareja">
              👥 Asiste como pareja a la cita de{" "}
              <button
                className="font-semibold underline underline-offset-2 hover:text-white"
                onClick={() => citaComoPareja.pacienteId && onAbrirPaciente(citaComoPareja.pacienteId)}
                type="button"
              >
                {citaComoPareja.pacienteNombre ?? "su pareja"}
              </button>
              : {formatoFechaHora(citaComoPareja.inicio)}
            </p>
          ) : null}
          {parejaVinculada ? (
            <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-300" data-testid="pareja-vinculada">
              <span>
                👥 Pareja:{" "}
                <button
                  className="font-semibold text-white underline underline-offset-2 hover:text-emerald-200"
                  onClick={() => onAbrirPaciente(parejaVinculada.id)}
                  type="button"
                >
                  {parejaVinculada.nombre}
                </button>
              </span>
              <button className="text-xs text-slate-500 hover:text-red-300" onClick={() => setConfirmarDesvincular(true)} type="button">
                Quitar vínculo
              </button>
            </p>
          ) : null}
          {citasSinPagar.length > 0 ? (
            <div className="mt-3">
              <CitasSinPagarAviso citas={citasSinPagar} onChanged={() => void cargar()} />
            </div>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            className={BTN_GHOST}
            disabled={exportando}
            onClick={async () => {
              // Expediente completo: también consentimientos firmados, evaluaciones, evolución y notas privadas.
              setExportando(true);
              setError("");
              try {
                // Leer al exportar: otra vista puede haber actualizado compromisos.
                const sesionesRes = await fetchSesionesDePaciente(paciente.id);
                if (sesionesRes.error) {
                  setError("No se pudo leer el historial actualizado. Intenta exportar de nuevo.");
                  return;
                }
                const sesionesActualizadas = sesionesRes.data.filter((s) => s.estado === "finalizada");
                setSesiones(sesionesActualizadas);
                const { respuestas } = await fetchEvaluacionesDePaciente(paciente.id);
                const informes = await fetchInformesDeRespuestas(respuestas.map((r) => r.id));
                const { data: documentos } = await fetchDocumentos(paciente.id);
                // Sin la migración 071 la lista llega vacía y el PDF omite la sección.
                const { data: metas } = await fetchMetas(paciente.id);
                await exportarExpedientePdf(paciente, sesionesActualizadas, { consentimientos, respuestas, informes, documentos, metas });
              } catch {
                setError("No se pudo generar el PDF. Intenta exportar de nuevo.");
              } finally {
                setExportando(false);
              }
            }}
            type="button"
          >
            <FileDown className="h-4 w-4" />
            {exportando ? "Generando PDF..." : "Exportar expediente completo (PDF)"}
          </button>
          <button className={BTN_GHOST} onClick={() => setVista("editar")} type="button">
            <Pencil className="h-4 w-4" />
            Editar datos
          </button>
          <button
            className={BTN_GHOST}
            onClick={() => {
              setSesionEditando(null);
              setVista("editar-sesion");
            }}
            type="button"
          >
            <CalendarClock className="h-4 w-4" />
            Agregar sesión anterior
          </button>
          <button className={BTN_ACCENT} disabled={iniciando} onClick={() => void handleIniciarSesion()} type="button">
            <Play className="h-4 w-4" />
            {sesionEnCurso ? "Continuar sesión en curso" : "Iniciar sesión"}
          </button>
        </div>
      </header>

      {avisoPareja ? (
        <p
          className={`border p-3 text-sm font-semibold ${avisoPareja.ok ? "border-violet-300/40 bg-violet-300/10 text-violet-100" : "border-amber-300/50 bg-amber-300/10 text-amber-100"}`}
          role="status"
        >
          👥 {avisoPareja.texto}
        </p>
      ) : null}
      <ConfirmDialog
        message="Los dos expedientes dejan de estar enlazados. Las citas y sesiones no cambian."
        onCancel={() => setConfirmarDesvincular(false)}
        onConfirm={() => {
          setConfirmarDesvincular(false);
          void desvincularPareja(pacienteId).then((err) => (err ? setError(err) : void cargar()));
        }}
        open={confirmarDesvincular}
        title="Quitar vínculo de pareja"
      />

      {recienAgendada ? (
        <CitaRecienAgendada inicio={recienAgendada} paciente={paciente} />
      ) : proximaConocida && !proximaCita && !citaComoPareja && !sesionEnCurso && paciente.estado !== "alta" ? (
        <AgendarProxima
          base={baseProxima}
          onAgendada={(inicio) => {
            setSesionGuardada(false);
            setRecienAgendada(inicio);
            void cargar();
          }}
          paciente={paciente}
          pareja={(sesiones[0]?.citaId && citasDeSesiones[sesiones[0].citaId]?.pareja) || null}
          sesionGuardada={sesionGuardada}
        />
      ) : sesionGuardada ? (
        <p className="border border-emerald-300/40 bg-emerald-300/10 p-3 text-sm font-semibold text-emerald-100">Sesión guardada.</p>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="grid min-w-0 content-start gap-4">
          <AntesProximaSesion
            citasSinPagar={citasSinPagar}
            compromisos={compromisos}
            consentimientos={consentimientos}
            paciente={paciente}
            proximaCita={proximaCita}
            sesiones={sesiones}
          />
          <MetasPaciente paciente={paciente} />
          <PlanIAPaciente compromisos={compromisos} onCambio={() => void cargar()} paciente={paciente} sesiones={sesiones} />
          <PlanTratamiento onCambio={() => void cargar()} sesiones={sesiones} />
          <PanelEvolucion paciente={paciente} sesiones={sesiones} />
          <EvaluacionesPaciente paciente={paciente} />
          <IntervencionGuiada citaInicial={sesiones.length === 0} motivoCita={motivoUltimaCita} paciente={paciente} />
          <RegistrosPaciente pacienteId={paciente.id} />
          <EspacioPaciente compromisos={compromisos} onCompromisoCambiado={cambiarCompromiso} paciente={paciente} />
          <DocumentosPaciente pacienteId={paciente.id} sesiones={sesiones} />
          <SectionCard
            plegable={{
              id: "sesiones",
              resumen: sesiones.length ? `${sesiones.length} · última ${formatoFechaCorta(sesiones[0].iniciadaAt)}` : "sin sesiones",
              vistaCerrada: sesiones.length ? (
                <div className="grid gap-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Última sesión</p>
                  {renderSesion(sesiones[0], 0)}
                </div>
              ) : undefined,
            }}
            title="Historial de sesiones"
          >
            {sesiones.length === 0 ? (
              <p className="text-sm text-slate-400">
                Aún no hay sesiones registradas. Al iniciar la primera sesión aparecerá aquí su registro.
              </p>
            ) : (
              <div className="grid gap-2">
                {sesiones.map(renderSesion)}
              </div>
            )}
          </SectionCard>
        </div>

        <aside className="grid content-start gap-4">
          <SectionCard
            plegable={{
              id: "datos",
              resumen: consentimientos.length || paciente.consentimientoAceptadoAt ? "consentimiento firmado" : "sin consentimiento",
            }}
            title="Hoja de datos y consentimiento"
          >
            <label className="mb-3 flex items-start gap-2 border-b border-white/10 pb-3 text-sm text-slate-200">
              <input
                checked={paciente.esMenor}
                className="mt-1"
                onChange={async (event) => {
                  const valor = event.target.checked;
                  const { error: err } = await marcarMenor(paciente.id, valor);
                  if (err) setDatosMsg(err);
                  else void cargar();
                }}
                type="checkbox"
              />
              <span>
                Es menor de edad
                <span className="block text-xs text-slate-400">
                  La hoja la llenan sus padres o tutores y el consentimiento lo firman ellos (nombre e identificación).
                </span>
              </span>
            </label>
            {paciente.datosCompletadosAt ? (
              <div className="grid gap-2">
                <p className="inline-flex items-center gap-1.5 text-sm text-emerald-300">
                  <ShieldCheck className="h-4 w-4" />
                  Completada por el paciente el {formatoFechaCorta(paciente.datosCompletadosAt)}
                </p>
                <button
                  className="inline-flex w-fit items-center gap-1.5 text-xs font-semibold text-slate-400 transition hover:text-slate-200"
                  onClick={handleReactivarDatos}
                  type="button"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Reabrir para que el paciente la vuelva a llenar
                </button>
              </div>
            ) : (
              <div className="grid gap-2">
                <p className="text-sm leading-6 text-slate-300">
                  Envía este enlace {paciente.esMenor ? "a los padres o tutores" : "al paciente"} para que complete
                  {paciente.esMenor ? "n" : ""} la información y acepte{paciente.esMenor ? "n" : ""} el consentimiento informado
                  (obligatorio). Al guardarla, el enlace se desactiva.
                </p>
                <button className={BTN_GHOST} onClick={handleCopiarEnlaceDatos} type="button">
                  <Link2 className="h-4 w-4" />
                  {copiado ? "¡Enlace copiado!" : "Copiar enlace para datos generales"}
                  {copiado ? null : <Copy className="h-3.5 w-3.5" />}
                </button>
                <button
                  className="inline-flex items-center gap-2 border border-emerald-400/40 bg-emerald-400/10 px-4 py-2 text-sm font-semibold text-emerald-200 transition hover:border-emerald-300 hover:text-emerald-100"
                  onClick={handleWhatsAppDatos}
                  type="button"
                >
                  <IconoWhatsApp />
                  Enviar por WhatsApp
                </button>
              </div>
            )}
            {datosMsg ? <p className="mt-2 break-all text-xs text-slate-400">{datosMsg}</p> : null}
            <ConsentimientosPaciente
              aceptadoAt={paciente.consentimientoAceptadoAt}
              consentimientos={consentimientos}
            />
          </SectionCard>

          <BitacoraCitas pacienteId={paciente.id} recarga={proximaCita} />

          <SectionCard
            plegable={{ id: "pago", resumen: citasSinPagar.length ? `${citasSinPagar.length} sin pagar` : "al día" }}
            title="Pago de la consulta"
          >
            <div className="grid gap-2">
              <TarifaEditor
                key={`${paciente.tarifa}-${paciente.tarifaMoneda}`}
                onSaved={() => void cargar()}
                paciente={paciente}
              />
              <SaldoPaciente
                key={`${paciente.id}-${proximaCita?.pagada}-${citasSinPagar.length}`}
                moneda={paciente.tarifaMoneda}
                pacienteId={paciente.id}
              />
              <div className="border-t border-white/10" />
              <p className="text-sm leading-6 text-slate-300">
                Envía este enlace para que el paciente pague con tarjeta o PayPal. Cuando el pago entre, te llega el aviso por Telegram.
              </p>
              <button className={BTN_GHOST} onClick={handleCopiarEnlacePago} type="button">
                <CreditCard className="h-4 w-4" />
                {pagoCopiado === "¡Enlace copiado!" ? pagoCopiado : "Copiar enlace de pago"}
                {pagoCopiado ? null : <Copy className="h-3.5 w-3.5" />}
              </button>
              {pagoCopiado && pagoCopiado !== "¡Enlace copiado!" ? <p className="break-all text-xs text-slate-400">{pagoCopiado}</p> : null}
            </div>
          </SectionCard>

          <SectionCard
            plegable={{ id: "compromisos", resumen: compromisos.length ? `${compromisos.length} pendiente${compromisos.length === 1 ? "" : "s"}` : "ninguno", abierta: compromisos.length > 0 }}
            title="Compromisos y tareas pendientes"
          >
            <CompromisosPendientes items={sinCumplir} onCambio={cambiarCompromiso} ultima={sesiones.find((s) => s.estado === "finalizada") ?? null} />
          </SectionCard>

          <SectionCard plegable={{ id: "situacion" }} title="Situación familiar y laboral">
            <div className="grid gap-3">
              <DatoFicha label="¿En qué trabaja?" value={paciente.ocupacion} />
              <DatoFicha label="Horario de trabajo" value={paciente.horarioTrabajo} />
              <DatoFicha
                label="¿Tiene hijos?"
                value={paciente.tieneHijos === true ? "Sí" : paciente.tieneHijos === false ? "No" : null}
              />
              {paciente.tieneHijos && paciente.hijos.length > 0 ? (
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Hijos</div>
                  <ul className="mt-0.5 grid gap-0.5 text-sm leading-6 text-slate-200">
                    {paciente.hijos.map((h, i) => (
                      <li key={i}>
                        {h.nombre || `Hijo ${i + 1}`}
                        {h.edad ? ` · ${h.edad} años` : ""}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              <DatoFicha
                label="¿Vive solo/a?"
                value={paciente.viveSolo === true ? "Sí" : paciente.viveSolo === false ? "No" : null}
              />
              {paciente.viveSolo === false ? (
                <DatoFicha
                  label="Vive con"
                  value={
                    [
                      ...paciente.conviveCon.filter((o) => o !== "Otros"),
                      ...(paciente.conviveOtros
                        ? [paciente.conviveOtros]
                        : paciente.conviveCon.includes("Otros")
                          ? ["Otros"]
                          : []),
                    ].join(", ") || null
                  }
                />
              ) : null}
              {paciente.tieneHijos === null && paciente.viveSolo === null && !paciente.ocupacion ? (
                <p className="text-sm text-slate-400">El paciente aún no ha completado esta información.</p>
              ) : null}
            </div>
          </SectionCard>

          <SectionCard plegable={{ id: "ficha", resumen: paciente.motivoConsulta ? paciente.motivoConsulta.slice(0, 60) : undefined }} title="Ficha clínica">
            <div className="grid gap-3">
              <DatoFicha label="Lo que le gustaría trabajar (hoja de datos generales)" value={paciente.motivoPaciente ?? null} />
              <DatoFicha label="Motivo de consulta" value={paciente.motivoConsulta} />
              <MotivoYMetas
                onActualizado={() => {
                  void cargar();
                  onDatosGuardados();
                }}
                paciente={paciente}
              />
              <DatoFicha label="Antecedentes psicológicos" value={paciente.antecedentesPsicologicos} />
              <DatoFicha label="Medicación actual" value={paciente.medicacionActual} />
              <DatoFicha label="Estado civil" value={paciente.estadoCivil} />
              <DatoFicha
                label="Contacto de emergencia"
                value={
                  paciente.emergenciaNombre
                    ? `${paciente.emergenciaNombre}${paciente.emergenciaTelefono ? ` · ${paciente.emergenciaTelefono}` : ""}${paciente.emergenciaRelacion ? ` (${paciente.emergenciaRelacion})` : ""}`
                    : null
                }
              />
              <DatoFicha label="Notas generales" value={paciente.notasGenerales} />
              {!paciente.motivoConsulta && !paciente.motivoPaciente && !paciente.antecedentesPsicologicos && !paciente.notasGenerales ? (
                <p className="text-sm text-slate-400">
                  La ficha está incompleta. Usa «Editar datos» para completarla cuando tengas la información.
                </p>
              ) : null}
            </div>
          </SectionCard>
        </aside>
      </div>
    </div>
  );
}
