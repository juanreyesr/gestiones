"use client";

import { CalendarCheck2, CalendarDays, ChevronLeft, Clock, Globe, Home, Send } from "lucide-react";
import Image from "next/image";
import { useCallback, useEffect, useMemo, useState } from "react";
import { COSTO_EXTRANJERO, COSTO_GUATEMALA, estaEnGuatemala, MAX_AVISO_ZONA } from "@/lib/clinica/costo-consulta";
import type { SlotPublico } from "@/lib/clinica/slots";
import { PAREJA_INICIAL, ParejaCampos, parejaCompleta, parejaParaEnviar, telefonoCompleto, type FormPareja } from "./pareja-campos";
import {
  mismaHoraQueConsultorio,
  nombreZona,
  PAISES,
  paisDeZona,
  paisPorCodigo,
  ZONA_CONSULTORIO,
  zonaDelNavegador,
} from "@/lib/paises";

/*
 * Todas las fechas y horas de esta página se muestran en la zona horaria del
 * paciente: la detecta el navegador y la persona la puede cambiar (viaja, usa
 * VPN o su dispositivo tiene otra zona). Los horarios vienen en UTC, así que
 * convertirlos no cambia el instante: la cita le cae al consultorio a la
 * misma hora en Guatemala.
 */

/** Clave YYYY-MM-DD del día de ese instante en la zona indicada. */
function claveDia(instante: Date | string, zona: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: zona }).format(new Date(instante));
}

/** Mediodía UTC de una clave YYYY-MM-DD (para recorrer días sin saltos por horario de verano). */
function mediodiaUtc(clave: string) {
  const [y, m, d] = clave.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12));
}

/** "Martes, 29 de septiembre de 2026" (día de la clave, sin depender de la zona). */
function fechaLargaTitulo(clave: string) {
  const texto = new Intl.DateTimeFormat("es-GT", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(mediodiaUtc(clave));
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

function horaEn(iso: string, zona: string) {
  return new Intl.DateTimeFormat("es-GT", { timeZone: zona, hour: "numeric", minute: "2-digit" }).format(new Date(iso));
}

function agruparPorDia(slots: SlotPublico[], zona: string) {
  const grupos = new Map<string, SlotPublico[]>();
  for (const slot of slots) {
    const clave = claveDia(slot.inicio, zona);
    grupos.set(clave, [...(grupos.get(clave) ?? []), slot]);
  }
  return grupos;
}

/**
 * Dias de lunes a viernes desde hoy hasta el ultimo dia con horarios, mas los
 * dias con horarios que caigan en fin de semana. Los que no tienen horarios
 * se muestran como "Lleno" para que se vea que la agenda existe pero esta ocupada.
 */
function diasDelCalendario(conHorarios: string[], zona: string) {
  if (conHorarios.length === 0) return [];
  const ultimo = conHorarios[conHorarios.length - 1];
  const dias = new Set(conHorarios);
  const cursor = mediodiaUtc(claveDia(new Date(), zona));
  while (cursor.toISOString().slice(0, 10) <= ultimo) {
    const diaSemana = cursor.getUTCDay();
    if (diaSemana >= 1 && diaSemana <= 5) dias.add(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return Array.from(dias).sort();
}

/** Valor del selector de país para una zona ("otra" si no está en la lista). */
const OTRA_ZONA = "otra";
function paisDelSelector(zona: string) {
  return PAISES.find((p) => p.zonas.some((z) => z.id === zona))?.codigo ?? OTRA_ZONA;
}

/**
 * Barra "Horarios en tu hora local" con la opción de cambiar la zona:
 * país y, si el país tiene varias (Estados Unidos, México...), la zona.
 */
function SelectorZona({ zona, zonaNavegador, onCambiar }: { zona: string; zonaNavegador: string; onCambiar: (zona: string) => void }) {
  const [abierto, setAbierto] = useState(false);
  const pais = paisDelSelector(zona);
  const navegadorEnLista = paisDelSelector(zonaNavegador) !== OTRA_ZONA;
  const zonasPais = pais === OTRA_ZONA ? [] : paisPorCodigo(pais).zonas;
  const ahora = new Date().toISOString();

  return (
    <div className="rounded-lg border border-sky-100 bg-sky-50 p-3 text-sm text-sky-900">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-start gap-2">
          <Globe className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
          <span>
            Horarios en <b>tu hora local</b>: {nombreZona(zona)} (ahora son las {horaEn(ahora, zona)}).
            {!mismaHoraQueConsultorio(zona, ahora) ? (
              <span className="block text-xs text-sky-800/80">
                El consultorio está en Guatemala (allá son las {horaEn(ahora, ZONA_CONSULTORIO)}).
              </span>
            ) : null}
          </span>
        </span>
        <button
          className="text-xs font-semibold text-sky-700 underline underline-offset-2 hover:text-sky-900"
          onClick={() => setAbierto((v) => !v)}
          type="button"
        >
          {abierto ? "Listo" : "¿No es tu zona? Cambiar"}
        </button>
      </div>
      {abierto ? (
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <label className="grid gap-1">
            <span className="text-xs font-semibold uppercase text-sky-800/70">País donde estás</span>
            <select
              className="field-light"
              onChange={(event) => {
                const valor = event.target.value;
                if (valor === OTRA_ZONA) return onCambiar(zonaNavegador);
                const zonas = paisPorCodigo(valor).zonas;
                // Si el navegador ya está en una zona de ese país, se respeta.
                onCambiar(zonas.some((z) => z.id === zonaNavegador) ? zonaNavegador : zonas[0].id);
              }}
              value={pais}
            >
              {PAISES.map((p) => (
                <option key={p.codigo} value={p.codigo}>
                  {p.bandera} {p.nombre}
                </option>
              ))}
              {!navegadorEnLista ? <option value={OTRA_ZONA}>🌐 Otra: {nombreZona(zonaNavegador)}</option> : null}
            </select>
          </label>
          {zonasPais.length > 1 ? (
            <label className="grid gap-1">
              <span className="text-xs font-semibold uppercase text-sky-800/70">Zona horaria</span>
              <select className="field-light" onChange={(event) => onCambiar(event.target.value)} value={zona}>
                {zonasPais.map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.nombre} · {horaEn(ahora, z.id)}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** Zona de quien está fuera de Guatemala: no se cambia, solo se puede avisar que no es la correcta. */
function ZonaFija({ aviso, onAvisar, zona }: { aviso: string; onAvisar: (lugar: string) => void; zona: string }) {
  const [abierto, setAbierto] = useState(false);
  const [lugar, setLugar] = useState(aviso);
  const ahora = new Date().toISOString();
  const guardar = () => {
    onAvisar(lugar.trim());
    setAbierto(false);
  };

  return (
    <div className="rounded-lg border border-sky-100 bg-sky-50 p-3 text-sm text-sky-900" data-testid="zona-fija">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-start gap-2">
          <Globe className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
          <span>
            Horarios en <b>tu hora local</b>: {nombreZona(zona)} (ahora son las {horaEn(ahora, zona)}).
            {!mismaHoraQueConsultorio(zona, ahora) ? (
              <span className="block text-xs text-sky-800/80">
                El consultorio está en Guatemala (allá son las {horaEn(ahora, ZONA_CONSULTORIO)}).
              </span>
            ) : null}
          </span>
        </span>
        {!abierto ? (
          <button
            className="text-xs font-semibold text-sky-700 underline underline-offset-2 hover:text-sky-900"
            onClick={() => setAbierto(true)}
            type="button"
          >
            {aviso ? "Editar aviso" : "¿No estás en esta zona? Avísanos"}
          </button>
        ) : null}
      </div>
      {abierto ? (
        <div className="mt-3 grid gap-2">
          <label className="grid gap-1">
            <span className="text-xs font-semibold uppercase text-sky-800/70">¿En qué país o ciudad estás?</span>
            <input className="field-light" maxLength={MAX_AVISO_ZONA} onChange={(event) => setLugar(event.target.value)} value={lugar} />
          </label>
          <button
            className="w-fit rounded-lg bg-sky-700 px-3 py-2 text-xs font-semibold text-white hover:bg-sky-800"
            onClick={guardar}
            type="button"
          >
            Guardar aviso
          </button>
        </div>
      ) : aviso ? (
        <p className="mt-2 text-xs font-semibold text-sky-800" role="status">
          Tu solicitud incluirá este aviso: estás en {aviso}. Lo revisaremos al confirmar tu cita.
        </p>
      ) : null}
    </div>
  );
}

function CostoConsulta({ enGuatemala, nota }: { enGuatemala: boolean; nota?: string | null }) {
  return (
    <div
      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-lg border border-slate-200 bg-slate-50 p-3"
      data-testid="costo-consulta"
    >
      <span className="text-sm text-slate-600">
        Costo de la consulta
        {nota ? <span className="block text-xs text-slate-500">{nota}</span> : null}
      </span>
      <b className="text-lg text-slate-900">{enGuatemala ? COSTO_GUATEMALA : COSTO_EXTRANJERO}</b>
    </div>
  );
}

type Paso = "cargando" | "inactivo" | "dia" | "hora" | "datos" | "enviado";

type BookingInfo = { activo: boolean; duracionMin: number; zonaHoraria: string; consentimientoTexto?: string | null; pais?: string | null; parejaDisponible?: boolean };

export function BookingPage() {
  const [paso, setPaso] = useState<Paso>("cargando");
  const [info, setInfo] = useState<BookingInfo | null>(null);
  const [slots, setSlots] = useState<SlotPublico[]>([]);
  const [diaElegido, setDiaElegido] = useState<string | null>(null);
  const [slotElegido, setSlotElegido] = useState<SlotPublico | null>(null);
  const [nombre, setNombre] = useState("");
  const [telefono, setTelefono] = useState("");
  const [zonaNavegador] = useState(zonaDelNavegador);
  // Zona en la que se muestran los horarios (la del navegador, o la que elija la persona).
  const [zonaVisitante, setZonaVisitante] = useState(zonaDelNavegador);
  // Quien está fuera de Guatemala no cambia la zona: avisa dónde está y va en su solicitud.
  const [avisoZona, setAvisoZona] = useState("");
  const [paisTelefono, setPaisTelefono] = useState(() => paisDeZona(zonaDelNavegador()));
  const [email, setEmail] = useState("");
  const [motivo, setMotivo] = useState("");
  const [empresa, setEmpresa] = useState(""); // honeypot
  const [tipoPaciente, setTipoPaciente] = useState<"nuevo" | "existente" | null>(null);
  const [darSeguimiento, setDarSeguimiento] = useState(false);
  const [modalidad, setModalidad] = useState<"presencial" | "virtual" | null>(null);
  const [necesitaUbicacion, setNecesitaUbicacion] = useState(false);
  const [consentimiento, setConsentimiento] = useState(false);
  const [pareja, setPareja] = useState<FormPareja>(PAREJA_INICIAL);
  const cambiarPareja = (cambios: Partial<FormPareja>) => setPareja((actual) => ({ ...actual, ...cambios }));
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");

  const cargar = useCallback(async () => {
    try {
      const infoRes = await fetch("/api/booking/info");
      const infoData = (await infoRes.json()) as BookingInfo;
      if (!infoRes.ok || !infoData.activo) {
        setPaso("inactivo");
        return;
      }
      setInfo(infoData);

      // El rango se pide en días de Guatemala (la agenda del consultorio).
      const desde = new Date();
      const hasta = new Date(desde.getTime() + 45 * 86_400_000);
      const slotsRes = await fetch(
        `/api/booking/slots?desde=${claveDia(desde, ZONA_CONSULTORIO)}&hasta=${claveDia(hasta, ZONA_CONSULTORIO)}`
      );
      if (!slotsRes.ok) {
        setPaso("inactivo");
        return;
      }
      const slotsData = (await slotsRes.json()) as { slots: SlotPublico[] };
      setSlots(slotsData.slots);
      setPaso("dia");
    } catch {
      setPaso("inactivo");
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial data load on mount
    void cargar();
  }, [cargar]);

  const porDia = useMemo(() => agruparPorDia(slots, zonaVisitante), [slots, zonaVisitante]);
  const dias = useMemo(() => diasDelCalendario(Array.from(porDia.keys()).sort(), zonaVisitante), [porDia, zonaVisitante]);
  // Horarios para la sesión independiente de la pareja: los libres, menos el ya elegido.
  const diasPareja = useMemo(
    () =>
      Array.from(porDia.entries())
        .map(([clave, delDia]) => ({ clave, titulo: fechaLargaTitulo(clave), slots: delDia.filter((s) => s.inicio !== slotElegido?.inicio) }))
        .filter((d) => d.slots.length > 0)
        .sort((a, b) => a.clave.localeCompare(b.clave)),
    [porDia, slotElegido]
  );
  const distintaDeGuatemala = slotElegido ? !mismaHoraQueConsultorio(zonaVisitante, slotElegido.inicio) : false;

  const enGuatemala = estaEnGuatemala({ zona: zonaNavegador, paisConexion: info?.pais });

  const cambiarZona = (zona: string) => {
    setZonaVisitante(zona);
    // El país del teléfono sigue a la zona mientras la persona no haya escrito su número.
    if (!telefono.trim()) setPaisTelefono(paisDeZona(zona));
    cambiarPareja({ dia: "", slot: null });
    // Un día elegido puede cambiar de fecha con otra zona: se vuelve a elegir.
    if (paso === "hora") setPaso("dia");
  };

  const datosCompletos =
    Boolean(slotElegido) &&
    nombre.trim().length > 0 &&
    telefono.trim().length > 0 &&
    tipoPaciente !== null &&
    modalidad !== null &&
    parejaCompleta(pareja) &&
    consentimiento;
  const parejaIndependiente = pareja.activa && pareja.modo === "independiente";
  const notaCosto = !pareja.activa
    ? null
    : parejaIndependiente
      ? "Por persona: cada quien paga su sesión."
      : "Una sola sesión para los dos.";
  // Las sesiones presenciales son en el consultorio, en Guatemala.
  const presencialDisponible = paisTelefono === "GT";

  const handleEnviar = async () => {
    if (enviando) return;
    if (!datosCompletos || !slotElegido) {
      setError("Completa los campos obligatorios y acepta el consentimiento.");
      return;
    }
    setEnviando(true);
    setError("");
    try {
      const response = await fetch("/api/booking/solicitar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nombre: nombre.trim(),
          // Se guarda con "+codigo" para que el WhatsApp y el pais del paciente salgan bien.
          telefono: telefonoCompleto(telefono, paisTelefono),
          email: email.trim() || null,
          // Con «Seguimiento a la sesión anterior» no se envía la pregunta del motivo.
          motivo: tipoPaciente === "existente" && darSeguimiento ? null : motivo.trim() || null,
          inicio: slotElegido.inicio,
          consentimiento,
          yaEsPaciente: tipoPaciente === "existente",
          primeraSesion: tipoPaciente === "nuevo",
          darSeguimiento: tipoPaciente === "existente" ? darSeguimiento : false,
          modalidad,
          necesitaUbicacion: modalidad === "presencial" ? necesitaUbicacion : false,
          // Para que la confirmación y los recordatorios le lleguen en su hora.
          zonaHoraria: zonaVisitante,
          avisoZona: enGuatemala ? null : avisoZona.trim() || null,
          pareja: parejaParaEnviar(pareja, paisTelefono),
          empresa,
        }),
      });
      setEnviando(false);
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        setError(body?.error ?? "No se pudo enviar la solicitud. Intente de nuevo.");
        if (response.status === 409 || response.status === 422) {
          // El horario pudo haberse ocupado: recargar disponibilidad.
          cambiarPareja({ slot: null });
          void cargar();
        }
        return;
      }
      setPaso("enviado");
    } catch {
      setEnviando(false);
      setError("Error de conexión. Intente de nuevo.");
    }
  };

  return (
    <main className="min-h-screen bg-white text-slate-900">
      <div className="mx-auto flex min-h-screen w-full max-w-2xl flex-col px-4 py-10 sm:py-14">
        {/* Salida al sitio publico (paginas estaticas: <a> normal, no Link). */}
        <a
          className="mb-6 inline-flex items-center gap-1.5 self-start text-sm text-slate-400 transition hover:text-slate-700"
          href="/es"
        >
          <Home className="h-4 w-4" />
          Página principal
        </a>
        <header className="mb-8 text-center">
          <Image
            alt="Juan J. Reyes"
            className="mx-auto mb-4 h-24 w-24"
            height={96}
            priority
            src="/assets/logo-juanjreyes.png"
            width={96}
          />
          <h1 className="text-2xl font-semibold text-slate-900 sm:text-3xl">Agendar una cita</h1>
          <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-500">
            Elige el día y la hora que mejor te convenga. Tu solicitud será confirmada personalmente.
          </p>
        </header>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
          {paso === "cargando" ? (
            <p className="py-10 text-center text-sm text-slate-400">Cargando disponibilidad...</p>
          ) : null}

          {paso === "inactivo" ? (
            <div className="grid gap-3 py-8 text-center">
              <CalendarDays className="mx-auto h-8 w-8 text-slate-300" />
              <p className="text-base font-semibold text-slate-900">El agendamiento en línea no está disponible</p>
              <p className="text-sm leading-6 text-slate-500">
                Por el momento no es posible agendar citas desde esta página. Por favor comunícate directamente para
                coordinar tu cita.
              </p>
            </div>
          ) : null}

          {paso === "dia" ? (
            dias.length === 0 ? (
              <div className="grid gap-3 py-8 text-center">
                <CalendarDays className="mx-auto h-8 w-8 text-slate-300" />
                <p className="text-base font-semibold text-slate-900">No hay horarios disponibles</p>
                <p className="text-sm leading-6 text-slate-500">
                  Todos los espacios están ocupados por ahora. Intenta más tarde o comunícate directamente.
                </p>
              </div>
            ) : (
              <div className="grid gap-4">
                {error ? <div className="rounded-lg bg-red-50 p-3 text-sm text-red-600">{error}</div> : null}
                {enGuatemala ? (
                  <SelectorZona onCambiar={cambiarZona} zona={zonaVisitante} zonaNavegador={zonaNavegador} />
                ) : (
                  <ZonaFija aviso={avisoZona} onAvisar={setAvisoZona} zona={zonaVisitante} />
                )}
                <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">1 · Elige el día</h2>
                <div className="grid gap-2 sm:grid-cols-2">
                  {dias.map((dia) => {
                    const slotsDia = porDia.get(dia) ?? [];
                    const lleno = slotsDia.length === 0;
                    return (
                      <button
                        key={dia}
                        className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-4 text-left transition enabled:hover:border-emerald-300 enabled:hover:bg-emerald-50/50 disabled:cursor-not-allowed disabled:bg-slate-50"
                        disabled={lleno}
                        onClick={() => {
                          setError("");
                          setDiaElegido(dia);
                          setPaso("hora");
                        }}
                        type="button"
                      >
                        <span className={`text-sm font-semibold ${lleno ? "text-slate-400" : "text-slate-900"}`}>
                          {fechaLargaTitulo(dia)}
                        </span>
                        {lleno ? (
                          <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-500">
                            Lleno
                          </span>
                        ) : (
                          <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">
                            {slotsDia.length} {slotsDia.length === 1 ? "horario" : "horarios"}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
                <CostoConsulta enGuatemala={enGuatemala} />
              </div>
            )
          ) : null}

          {paso === "hora" && diaElegido ? (
            <div className="grid gap-4">
              <button
                className="inline-flex w-fit items-center gap-1.5 text-sm font-semibold text-slate-500 transition hover:text-slate-800"
                onClick={() => setPaso("dia")}
                type="button"
              >
                <ChevronLeft className="h-4 w-4" />
                Cambiar de día
              </button>
              <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
                2 · Elige la hora ·{" "}
                <span className="text-slate-900">{fechaLargaTitulo(diaElegido)}</span>
              </h2>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {(porDia.get(diaElegido) ?? []).map((slot) => (
                  <button
                    key={slot.inicio}
                    className="flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-3 text-sm font-semibold text-slate-900 transition hover:border-emerald-300 hover:bg-emerald-50"
                    onClick={() => {
                      setSlotElegido(slot);
                      if (pareja.slot?.inicio === slot.inicio) cambiarPareja({ slot: null });
                      setPaso("datos");
                    }}
                    type="button"
                  >
                    <Clock className="h-4 w-4 text-emerald-600" />
                    {horaEn(slot.inicio, zonaVisitante)}
                  </button>
                ))}
              </div>
              {info ? (
                <p className="text-xs text-slate-400">Cada sesión dura {info.duracionMin} minutos.</p>
              ) : null}
              <CostoConsulta enGuatemala={enGuatemala} />
{enGuatemala ? (
                  <SelectorZona onCambiar={cambiarZona} zona={zonaVisitante} zonaNavegador={zonaNavegador} />
                ) : (
                  <ZonaFija aviso={avisoZona} onAvisar={setAvisoZona} zona={zonaVisitante} />
                )}
            </div>
          ) : null}

          {paso === "datos" && slotElegido ? (
            <div className="grid gap-4">
              <button
                className="inline-flex w-fit items-center gap-1.5 text-sm font-semibold text-slate-500 transition hover:text-slate-800"
                onClick={() => setPaso("hora")}
                type="button"
              >
                <ChevronLeft className="h-4 w-4" />
                Cambiar de hora
              </button>
              <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">3 · Tus datos</h2>
              <div className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">
                <span>{fechaLargaTitulo(claveDia(slotElegido.inicio, zonaVisitante))}</span> ·{" "}
                <b>{horaEn(slotElegido.inicio, zonaVisitante)}</b>
                <span className="block text-xs text-emerald-800/80">
                  {distintaDeGuatemala
                    ? `Tu hora (${nombreZona(zonaVisitante)}). En Guatemala serán las ${horaEn(slotElegido.inicio, ZONA_CONSULTORIO)} del ${fechaLargaTitulo(claveDia(slotElegido.inicio, ZONA_CONSULTORIO)).toLowerCase()}.`
                    : `Hora de ${nombreZona(zonaVisitante)}, la misma que en Guatemala.`}
                </span>
              </div>

              <div className="grid gap-1.5">
                <span className="text-xs font-semibold uppercase text-slate-500">¿Es tu primera vez? *</span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    className={`rounded-lg border px-3 py-2.5 text-sm font-semibold transition ${tipoPaciente === "nuevo" ? "border-emerald-400 bg-emerald-50 text-emerald-800" : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"}`}
                    onClick={() => {
                      setTipoPaciente("nuevo");
                      setDarSeguimiento(false);
                    }}
                    type="button"
                  >
                    Es mi primera sesión
                  </button>
                  <button
                    className={`rounded-lg border px-3 py-2.5 text-sm font-semibold transition ${tipoPaciente === "existente" ? "border-emerald-400 bg-emerald-50 text-emerald-800" : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"}`}
                    onClick={() => {
                      if (tipoPaciente !== "existente") {
                        setDarSeguimiento(true);
                        setMotivo("");
                      }
                      setTipoPaciente("existente");
                    }}
                    type="button"
                  >
                    Ya soy paciente
                  </button>
                </div>
              </div>

              <label className="grid gap-1.5">
                <span className="text-xs font-semibold uppercase text-slate-500">Nombre completo *</span>
                <input className="field-light" onChange={(event) => setNombre(event.target.value)} value={nombre} />
              </label>
              <label className="grid gap-1.5">
                <span className="text-xs font-semibold uppercase text-slate-500">Teléfono (WhatsApp) *</span>
                <span className="flex gap-2">
                  <select
                    aria-label="País del teléfono"
                    className="field-light w-32 shrink-0"
                    onChange={(event) => {
                      setPaisTelefono(event.target.value);
                      // Fuera de Guatemala solo hay sesiones virtuales.
                      if (event.target.value !== "GT" && modalidad === "presencial") {
                        setModalidad("virtual");
                        setNecesitaUbicacion(false);
                      }
                    }}
                    value={paisTelefono}
                  >
                    {PAISES.map((p) => (
                      <option key={p.codigo} value={p.codigo}>
                        {p.bandera} +{p.prefijo}
                      </option>
                    ))}
                  </select>
                  <input
                    className="field-light min-w-0 flex-1"
                    inputMode="tel"
                    onChange={(event) => setTelefono(event.target.value)}
                    placeholder={paisTelefono === "GT" ? "5555 1234" : "Número"}
                    value={telefono}
                  />
                </span>
              </label>
              {info?.parejaDisponible ? (
                <ParejaCampos
                  dias={diasPareja}
                  hora={(iso) => horaEn(iso, zonaVisitante)}
                  onChange={cambiarPareja}
                  paisSolicitante={paisTelefono}
                  pareja={pareja}
                  pideConsentimiento={Boolean(info.consentimientoTexto)}
                />
              ) : null}
              <div className="grid gap-1.5">
                <span className="text-xs font-semibold uppercase text-slate-500">
                  {parejaIndependiente ? "Modalidad de tu sesión *" : "Modalidad de la sesión *"}
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    className={`rounded-lg border px-3 py-2.5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${modalidad === "presencial" ? "border-emerald-400 bg-emerald-50 text-emerald-800" : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"}`}
                    disabled={!presencialDisponible}
                    onClick={() => setModalidad("presencial")}
                    type="button"
                  >
                    🏢 Presencial
                  </button>
                  <button
                    className={`rounded-lg border px-3 py-2.5 text-sm font-semibold transition ${modalidad === "virtual" ? "border-emerald-400 bg-emerald-50 text-emerald-800" : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"}`}
                    onClick={() => {
                      setModalidad("virtual");
                      setNecesitaUbicacion(false);
                    }}
                    type="button"
                  >
                    💻 Virtual
                  </button>
                </div>
                <span className="text-xs text-slate-400">
                  {presencialDisponible
                    ? "Presencial: en el consultorio, en Guatemala."
                    : "Las sesiones presenciales son solo en Guatemala; desde otro país la sesión es virtual."}
                </span>
                {modalidad === "presencial" ? (
                  <label className="mt-1 flex cursor-pointer items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
                    <input
                      checked={necesitaUbicacion}
                      className="mt-0.5 h-4 w-4 accent-emerald-600"
                      onChange={(event) => setNecesitaUbicacion(event.target.checked)}
                      type="checkbox"
                    />
                    <span>
                      <b>Necesito la ubicación</b>
                      <span className="block text-xs text-slate-500">Te enviaremos la dirección por WhatsApp, con enlaces para Waze y Google Maps.</span>
                    </span>
                  </label>
                ) : null}
              </div>

              <label className="grid gap-1.5">
                <span className="text-xs font-semibold uppercase text-slate-500">Correo electrónico</span>
                <input className="field-light" onChange={(event) => setEmail(event.target.value)} type="email" value={email} />
              </label>

              <div className="grid gap-1.5">
                {tipoPaciente === "existente" ? (
                  <>
                    <span className="text-xs font-semibold uppercase text-slate-500">Motivo de la sesión</span>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        className={`rounded-lg border px-3 py-2.5 text-sm font-semibold transition ${darSeguimiento ? "border-emerald-400 bg-emerald-50 text-emerald-800" : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"}`}
                        onClick={() => {
                          setDarSeguimiento(true);
                          setMotivo("");
                        }}
                        type="button"
                      >
                        🔁 Seguimiento a la sesión anterior
                      </button>
                      <button
                        className={`rounded-lg border px-3 py-2.5 text-sm font-semibold transition ${!darSeguimiento ? "border-emerald-400 bg-emerald-50 text-emerald-800" : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"}`}
                        onClick={() => setDarSeguimiento(false)}
                        type="button"
                      >
                        Otro tema
                      </button>
                    </div>
                  </>
                ) : null}
                {tipoPaciente === "existente" && darSeguimiento ? (
                  <span className="text-xs text-slate-400">Continuaremos con lo trabajado en la sesión anterior.</span>
                ) : (
                  <label className="grid gap-1.5">
                    <span className="text-xs font-semibold uppercase text-slate-500">¿Qué te gustaría abordar?</span>
                    <textarea
                      className="field-light resize-y"
                      // Fuera de Guatemala se deja espacio para el aviso de zona.
                      maxLength={enGuatemala ? 500 : 370}
                      onChange={(event) => setMotivo(event.target.value)}
                      placeholder="Cuéntame brevemente el tema"
                      rows={3}
                      value={motivo}
                    />
                  </label>
                )}
              </div>

              {info?.consentimientoTexto ? (
                <label className="grid cursor-pointer gap-2 rounded-lg border border-slate-200 bg-white p-3">
                  <div className="flex items-start gap-2.5">
                    <input
                      checked={consentimiento}
                      className="mt-0.5 h-4 w-4 shrink-0 accent-emerald-600"
                      onChange={(event) => setConsentimiento(event.target.checked)}
                      type="checkbox"
                    />
                    <span className="text-sm font-semibold text-slate-900">He leído y acepto el consentimiento informado *</span>
                  </div>
                  <p className="max-h-32 overflow-y-auto text-xs leading-5 text-slate-500">{info.consentimientoTexto}</p>
                </label>
              ) : null}

              {/* Honeypot anti-bots: invisible para personas */}
              <input
                aria-hidden
                autoComplete="off"
                className="absolute -left-[9999px] h-0 w-0 opacity-0"
                name="empresa"
                onChange={(event) => setEmpresa(event.target.value)}
                tabIndex={-1}
                value={empresa}
              />

              <CostoConsulta enGuatemala={enGuatemala} nota={notaCosto} />

              {error ? <div className="rounded-lg bg-red-50 p-3 text-sm text-red-600">{error}</div> : null}

              <button
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-3 text-sm font-semibold text-white transition hover:bg-slate-700 disabled:opacity-60"
                disabled={enviando || !datosCompletos}
                onClick={handleEnviar}
                type="button"
              >
                <Send className="h-4 w-4" />
                {enviando ? "Enviando solicitud..." : "Solicitar cita"}
              </button>
              {!datosCompletos ? (
                <p className="text-center text-xs text-slate-400">
                  Completa nombre, teléfono, si es tu primera vez y acepta el consentimiento para habilitar el botón.
                  {pareja.activa && !parejaCompleta(pareja) ? " Falta completar los datos de tu pareja." : ""}
                </p>
              ) : null}
            </div>
          ) : null}

          {paso === "enviado" && slotElegido ? (
            <div className="grid gap-3 py-8 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
                <CalendarCheck2 className="h-7 w-7" />
              </div>
              <p className="text-lg font-semibold text-slate-900">¡Solicitud enviada!</p>
              <p className="mx-auto max-w-sm text-sm leading-6 text-slate-600">
                Tu cita para el <span>{fechaLargaTitulo(claveDia(slotElegido.inicio, zonaVisitante)).toLowerCase()}</span> a
                las <b>{horaEn(slotElegido.inicio, zonaVisitante)}</b>
                {distintaDeGuatemala ? ` (tu hora; en Guatemala, ${horaEn(slotElegido.inicio, ZONA_CONSULTORIO)})` : ""} quedó
                pendiente de confirmación. Recibirás la confirmación por teléfono o correo.
              </p>
              {pareja.activa ? (
                <p className="mx-auto max-w-sm text-sm leading-6 text-slate-600">
                  {parejaIndependiente && pareja.slot
                    ? `También solicitaste la sesión de ${pareja.nombre.trim()}: ${fechaLargaTitulo(claveDia(pareja.slot.inicio, zonaVisitante)).toLowerCase()}, ${horaEn(pareja.slot.inicio, zonaVisitante)}. Cada sesión se confirma por separado.`
                    : `Es una cita de pareja con ${pareja.nombre.trim()}: asisten juntos a la misma sesión.`}
                </p>
              ) : null}
            </div>
          ) : null}
        </div>

        <footer className="mt-6 text-center text-xs text-slate-400">Atención psicológica profesional</footer>
      </div>
    </main>
  );
}
