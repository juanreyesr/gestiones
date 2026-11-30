"use client";

import {
  Copy,
  Download,
  Link2,
  GraduationCap,
  Mail,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  QrCode,
  Search,
  Trash2,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { Roboto } from "next/font/google";
import QRCode from "qrcode";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { AZUL, BTN_AZUL, BTN_BORDE, CAMPO, CAMPO_BASE, VERDE } from "./estilos-admin";
import { HorariosCas } from "./horarios-cas";
import { resumenTurnos } from "@/lib/cas/horarios";
import { ModalPortal } from "@/components/modal-portal";
import {
  type Aspirante,
  type AspiranteInput,
  ESTADOS,
  type EstadoId,
  PRACTICAS,
  type PracticaId,
  RUTA_PREINSCRIPCION,
  borrarAspirante,
  CAMPUS,
  claveCampus,
  type ConfigCas,
  fetchConfigCas,
  guardarConfigCas,
  MIGRACION_INTERRUPTOR_PENDIENTE,
  enlaceWhatsApp,
  estadoDe,
  exportarAspirantesExcel,
  fechaHoraInscripcion,
  numerarOrden,
  detectarDuplicados,
  fetchAspirantes,
  guardarAspirante,
  normalizarAspirante,
  practicaDe,
  validarAspirante,
} from "@/lib/cas/aspirantes";

// Identidad visual de UPANA (www.upana.edu.gt): azul primario #00247B, verde de
// acento #9FD140, gris secundario #54595F y tipografía Roboto.
const roboto = Roboto({ subsets: ["latin"], weight: ["400", "500", "700"], display: "swap" });

const VACIO: AspiranteInput = {
  nombre_completo: "",
  carne: "",
  practica: "consejeria_cuarto",
  telefono: "",
  correo_institucional: "",
  correo_personal: "",
  estado: "aspirante",
  notas: "",
  disponibilidad: "",
  campus: "",
};

type FiltroPractica = "todas" | PracticaId;

/** Quita tildes y mayúsculas para que la búsqueda encuentre "Jose" en "José". */
const plano = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function CasView() {
  const [aspirantes, setAspirantes] = useState<Aspirante[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const [faltaTabla, setFaltaTabla] = useState(false);
  const [busqueda, setBusqueda] = useState("");
  const [filtroPractica, setFiltroPractica] = useState<FiltroPractica>("todas");
  const [filtroEstado, setFiltroEstado] = useState<"todos" | EstadoId>("todos");
  const [filtroCampus, setFiltroCampus] = useState("todos"); // «todos», uno de CAMPUS, «otro» o «sin»
  // Por defecto, por orden de inscripción: quien se inscribió primero tiene prioridad.
  const [ordenarPor, setOrdenarPor] = useState<"inscripcion" | "recientes" | "nombre">("inscripcion");
  const [soloDuplicados, setSoloDuplicados] = useState(false);
  const [editando, setEditando] = useState<{ id: string | null; datos: AspiranteInput } | null>(null);
  const [porBorrar, setPorBorrar] = useState<Aspirante | null>(null);
  const [borrando, setBorrando] = useState(false);
  const [aviso, setAviso] = useState("");
  const [pestana, setPestana] = useState<"aspirantes" | "horarios">("aspirantes");
  const [qr, setQr] = useState<{ url: string; imagen: string } | null>(null);

  const [actualizando, setActualizando] = useState(false);
  const [ultimaActualizacion, setUltimaActualizacion] = useState<Date | null>(null);
  // Ids que llegaron en la última actualización: se resaltan hasta la siguiente.
  const [nuevosIds, setNuevosIds] = useState<Set<string>>(new Set());
  const idsConocidos = useRef<Set<string> | null>(null);

  const cargar = useCallback(async () => {
    setCargando(true);
    const res = await fetchAspirantes();
    setAspirantes(res.data);
    setError(res.error ?? "");
    setFaltaTabla(res.faltaTabla);
    setCargando(false);
    idsConocidos.current = new Set(res.data.map((a) => a.id));
    setUltimaActualizacion(new Date());
  }, []);

  /**
   * Actualiza la lista sin vaciar la pantalla (no muestra «Cargando…») y avisa
   * cuántas preinscripciones nuevas llegaron desde la última vez.
   */
  const actualizar = useCallback(async (silencioso = false) => {
    setActualizando(true);
    const res = await fetchAspirantes();
    setActualizando(false);
    if (res.error) {
      if (!silencioso) setError(res.error);
      return;
    }
    const conocidos = idsConocidos.current ?? new Set<string>();
    const nuevos = res.data.filter((a) => !conocidos.has(a.id)).map((a) => a.id);
    idsConocidos.current = new Set(res.data.map((a) => a.id));
    setAspirantes(res.data);
    setError("");
    setFaltaTabla(false);
    setUltimaActualizacion(new Date());
    if (nuevos.length > 0) {
      setNuevosIds(new Set(nuevos));
      setAviso(
        nuevos.length === 1 ? "1 preinscripción nueva (resaltada en verde)." : `${nuevos.length} preinscripciones nuevas (resaltadas en verde).`,
      );
    } else if (!silencioso) {
      setNuevosIds(new Set());
      setAviso("Lista actualizada: no hay preinscripciones nuevas.");
    }
  }, []);

  // Al volver a esta pestaña o a la app, se actualiza solo (sin avisos si no hay nada nuevo).
  useEffect(() => {
    const alVolver = () => {
      if (document.visibilityState === "visible" && idsConocidos.current) void actualizar(true);
    };
    document.addEventListener("visibilitychange", alVolver);
    return () => document.removeEventListener("visibilitychange", alVolver);
  }, [actualizar]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial del módulo
    void cargar();
  }, [cargar]);

  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(""), 3500);
    return () => clearTimeout(t);
  }, [aviso]);

  // Número de orden de inscripción de cada aspirante (fijo: no depende de los filtros).
  const orden = useMemo(() => numerarOrden(aspirantes), [aspirantes]);
  const duplicados = useMemo(() => detectarDuplicados(aspirantes), [aspirantes]);

  const filtrados = useMemo(() => {
    const q = plano(busqueda.trim());
    const lista = aspirantes.filter((a) => {
      if (filtroPractica !== "todas" && a.practica !== filtroPractica) return false;
      if (filtroEstado !== "todos" && a.estado !== filtroEstado) return false;
      if (filtroCampus !== "todos" && claveCampus(a.campus) !== filtroCampus) return false;
      if (soloDuplicados && !duplicados.has(a.id)) return false;
      if (!q) return true;
      return plano(
        [a.nombre_completo, a.carne, a.campus, a.telefono, a.correo_institucional, a.correo_personal].filter(Boolean).join(" "),
      ).includes(q);
    });
    const n = (a: Aspirante) => orden.get(a.id) ?? 0;
    return lista.sort((a, b) =>
      ordenarPor === "nombre"
        ? a.nombre_completo.localeCompare(b.nombre_completo, "es")
        : ordenarPor === "recientes"
          ? n(b) - n(a)
          : n(a) - n(b),
    );
  }, [aspirantes, busqueda, filtroPractica, filtroEstado, filtroCampus, orden, ordenarPor, soloDuplicados, duplicados]);

  // Cuántos aspirantes hay por campus, para mostrarlo en el filtro.
  const porCampus = useMemo(() => {
    const cuenta: Record<string, number> = {};
    for (const a of aspirantes) cuenta[claveCampus(a.campus)] = (cuenta[claveCampus(a.campus)] ?? 0) + 1;
    return cuenta;
  }, [aspirantes]);

  const conteo = useMemo(
    () => ({
      total: aspirantes.length,
      cuarto: aspirantes.filter((a) => a.practica === "consejeria_cuarto").length,
      quinto: aspirantes.filter((a) => a.practica === "profesional_quinto").length,
      aceptados: aspirantes.filter((a) => a.estado === "aceptado").length,
      nuevosFormulario: aspirantes.filter((a) => a.origen === "formulario" && a.estado === "aspirante").length,
    }),
    [aspirantes],
  );

  const copiarCorreos = async () => {
    const correos = Array.from(
      new Set(filtrados.map((a) => a.correo_institucional || a.correo_personal).filter((c): c is string => Boolean(c))),
    );
    if (correos.length === 0) {
      setAviso("No hay correos en la lista filtrada.");
      return;
    }
    try {
      await navigator.clipboard.writeText(correos.join(", "));
      setAviso(`${correos.length} correo(s) copiados: pégalos en el campo «Para» o «CCO».`);
    } catch {
      setAviso("El navegador no permitió copiar al portapapeles.");
    }
  };

  const enlacePublico = () => `${window.location.origin}${RUTA_PREINSCRIPCION}`;

  const copiarEnlace = async () => {
    try {
      await navigator.clipboard.writeText(enlacePublico());
      setAviso("Enlace del formulario copiado: compártelo con los estudiantes.");
    } catch {
      setAviso(`Enlace del formulario: ${enlacePublico()}`);
    }
  };

  const mostrarQr = async () => {
    const url = enlacePublico();
    const imagen = await QRCode.toDataURL(url, { margin: 1, width: 480, color: { dark: AZUL } }).catch(() => "");
    if (imagen) setQr({ url, imagen });
  };

  const confirmarBorrado = async () => {
    if (!porBorrar) return;
    setBorrando(true);
    const { error: e } = await borrarAspirante(porBorrar.id);
    setBorrando(false);
    if (e) {
      setError(e);
      return;
    }
    setPorBorrar(null);
    setAviso("Aspirante eliminado.");
    void cargar();
  };

  return (
    <div className={`${roboto.className} overflow-hidden rounded-lg bg-slate-50 text-slate-800 shadow-xl`}>
      {/* Banda institucional */}
      <header className="relative overflow-hidden px-5 py-5 sm:px-7" style={{ backgroundColor: AZUL }}>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-white p-1 shadow-sm sm:h-20 sm:w-20">
            {/* eslint-disable-next-line @next/next/no-img-element -- logo estático en /public */}
            <img
              alt="Centro de Atención en Salud · Universidad Panamericana"
              className="h-full w-full object-contain"
              src="/cas/centro-atencion-salud-600.webp"
            />
          </span>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.18em]" style={{ color: VERDE }}>
              Universidad Panamericana · Campus Chimaltenango
            </p>
            <h2 className="text-xl font-bold text-white sm:text-2xl">Centro de Atención en Salud · CAS</h2>
            <p className="text-sm text-white/75">Gestión de estudiantes aspirantes a práctica</p>
          </div>
        </div>
        <div className="absolute inset-x-0 bottom-0 h-1" style={{ backgroundColor: VERDE }} />
      </header>

      {/* Pestañas: los horarios son internos (solo la coordinación los ve). */}
      <nav className="flex gap-1 border-b border-slate-200 bg-white px-4 sm:px-6">
        {(
          [
            ["aspirantes", "Aspirantes"],
            ["horarios", "Horarios"],
          ] as const
        ).map(([id, texto]) => (
          <button
            className={`-mb-px border-b-2 px-4 py-3 text-sm font-bold transition ${
              pestana === id ? "border-[#00247B] text-[#00247B]" : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
            key={id}
            onClick={() => setPestana(id)}
            type="button"
          >
            {texto}
          </button>
        ))}
      </nav>

      {pestana === "horarios" ? (
        <div className="p-4 sm:p-6">
          <HorariosCas
            aspirantes={aspirantes}
            fuente={roboto.className}
            onPreferenciasGuardadas={() => void actualizar(true)}
            orden={orden}
          />
        </div>
      ) : (
        <div className="grid gap-5 p-4 sm:p-6">
        {faltaTabla ? (
          <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">{error}</p>
        ) : error ? (
          <p className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>
        ) : null}

        <InterruptorFormulario />

        {conteo.nuevosFormulario > 0 ? (
          <button
            className="rounded-md border border-[#9FD140] bg-[#9FD140]/15 p-3 text-left text-sm text-[#3F6610] transition hover:bg-[#9FD140]/25"
            onClick={() => setFiltroEstado("aspirante")}
            type="button"
          >
            <strong>{conteo.nuevosFormulario}</strong> preinscripción(es) del formulario público con estado «Aspirante»
            esperan revisión. Toca para verlas.
          </button>
        ) : null}

        {duplicados.size > 0 ? (
          <button
            className="rounded-md border border-amber-300 bg-amber-50 p-3 text-left text-sm text-amber-900 transition hover:bg-amber-100"
            onClick={() => setSoloDuplicados((v) => !v)}
            type="button"
          >
            {soloDuplicados ? (
              <>Mostrando solo los posibles duplicados. Toca para ver a todos.</>
            ) : (
              <>
                <strong>{duplicados.size}</strong> registros comparten correo, teléfono o nombre con otro: pueden ser
                inscripciones repetidas. Toca para revisarlos.
              </>
            )}
          </button>
        ) : null}

        {/* Indicadores */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Indicador
            activo={filtroPractica === "todas"}
            etiqueta="Aspirantes"
            icono={Users}
            onClick={() => setFiltroPractica("todas")}
            valor={conteo.total}
          />
          <Indicador
            activo={filtroPractica === "consejeria_cuarto"}
            etiqueta="Consejería · 4.º año"
            icono={GraduationCap}
            onClick={() => setFiltroPractica("consejeria_cuarto")}
            valor={conteo.cuarto}
          />
          <Indicador
            activo={filtroPractica === "profesional_quinto"}
            etiqueta="Profesional · 5.º año"
            icono={GraduationCap}
            onClick={() => setFiltroPractica("profesional_quinto")}
            valor={conteo.quinto}
          />
          <Indicador acento etiqueta="Aceptados" icono={UserCheck} valor={conteo.aceptados} />
        </div>

        {/* Barra de herramientas */}
        <div className="grid gap-3 rounded-lg border border-slate-200 bg-white p-3 sm:p-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                className={`${CAMPO} pl-9`}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder="Buscar por nombre, ID, teléfono o correo"
                value={busqueda}
              />
            </div>
            <select
              aria-label="Filtrar por estado"
              className={`${CAMPO_BASE} w-full sm:w-auto`}
              onChange={(e) => setFiltroEstado(e.target.value as "todos" | EstadoId)}
              value={filtroEstado}
            >
              <option value="todos">Todos los estados</option>
              {ESTADOS.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.nombre}
                </option>
              ))}
            </select>
            <select
              aria-label="Filtrar por campus"
              className={`${CAMPO_BASE} w-full sm:w-auto`}
              onChange={(e) => setFiltroCampus(e.target.value)}
              value={filtroCampus}
            >
              <option value="todos">Todos los campus</option>
              {CAMPUS.map((c) => (
                <option key={c} value={c}>
                  {c} ({porCampus[c] ?? 0})
                </option>
              ))}
              <option value="otro">Otros campus ({porCampus.otro ?? 0})</option>
              {porCampus.sin ? <option value="sin">Sin campus ({porCampus.sin})</option> : null}
            </select>
            <button
              className={`${BTN_BORDE} w-full sm:w-auto`}
              disabled={actualizando || cargando}
              onClick={() => void actualizar()}
              title="Traer las preinscripciones nuevas sin recargar la página"
              type="button"
            >
              <RefreshCw className={`h-4 w-4 ${actualizando ? "animate-spin" : ""}`} />
              {actualizando ? "Actualizando…" : "Actualizar"}
            </button>
            <button
              className={`${BTN_AZUL} w-full sm:w-auto`}
              disabled={faltaTabla}
              onClick={() => setEditando({ id: null, datos: { ...VACIO } })}
              type="button"
            >
              <Plus className="h-4 w-4" />
              Nuevo aspirante
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-md border border-slate-200 bg-slate-100 p-0.5 text-xs font-semibold">
              {(
                [
                  ["todas", "Todas"],
                  ["consejeria_cuarto", "Consejería · 4.º"],
                  ["profesional_quinto", "Profesional · 5.º"],
                ] as const
              ).map(([id, texto]) => (
                <button
                  className={`rounded px-3 py-1.5 transition ${
                    filtroPractica === id ? "bg-white text-[#00247B] shadow-sm" : "text-slate-500 hover:text-slate-800"
                  }`}
                  key={id}
                  onClick={() => setFiltroPractica(id)}
                  type="button"
                >
                  {texto}{" "}
                  <span className="font-normal text-slate-400">
                    ({id === "todas" ? conteo.total : id === "consejeria_cuarto" ? conteo.cuarto : conteo.quinto})
                  </span>
                </button>
              ))}
            </div>
            <select
              aria-label="Ordenar la lista"
              className={`${CAMPO_BASE} w-full py-1.5 text-xs sm:w-auto`}
              onChange={(e) => setOrdenarPor(e.target.value as "inscripcion" | "recientes" | "nombre")}
              title="El orden de inscripción define la prioridad si dos estudiantes piden el mismo día y horario"
              value={ordenarPor}
            >
              <option value="inscripcion">Orden de inscripción (prioridad)</option>
              <option value="recientes">Más recientes primero</option>
              <option value="nombre">Nombre (A–Z)</option>
            </select>
            <div className="flex flex-wrap gap-2">
              <button className={BTN_BORDE} onClick={() => void copiarEnlace()} title="Copiar el enlace del formulario público" type="button">
                <Link2 className="h-4 w-4" />
                Enlace del formulario
              </button>
              <button className={BTN_BORDE} onClick={() => void mostrarQr()} title="Código QR del formulario público" type="button">
                <QrCode className="h-4 w-4" />
                QR
              </button>
              <button className={BTN_BORDE} disabled={filtrados.length === 0} onClick={copiarCorreos} type="button">
                <Copy className="h-4 w-4" />
                Copiar correos
              </button>
              <button
                className={BTN_BORDE}
                disabled={filtrados.length === 0}
                onClick={() => void exportarAspirantesExcel(filtrados, orden)}
                type="button"
              >
                <Download className="h-4 w-4" />
                Excel
              </button>
            </div>
          </div>
          {aviso ? <p className="text-xs font-semibold text-[#5E8F1A]">{aviso}</p> : null}
        </div>

        {/* Listado */}
        {cargando ? (
          <p className="py-8 text-center text-sm text-slate-500">Cargando aspirantes…</p>
        ) : filtrados.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
            {aspirantes.length === 0
              ? "Aún no hay aspirantes registrados. Empieza con «Nuevo aspirante»."
              : "Ningún aspirante coincide con la búsqueda o los filtros."}
          </div>
        ) : (
          <>
            <p className="-mb-2 text-xs text-slate-500">
              Mostrando {filtrados.length} de {aspirantes.length}
              {ultimaActualizacion
                ? ` · actualizado a las ${ultimaActualizacion.toLocaleTimeString("es-GT", { hour: "numeric", minute: "2-digit" })}`
                : ""}
            </p>

            {/* Escritorio: tabla */}
            <div className="hidden overflow-x-auto rounded-lg border border-slate-200 bg-white md:block">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Estudiante</th>
                    <th className="px-4 py-3 font-semibold">Práctica</th>
                    <th className="px-4 py-3 font-semibold">Contacto</th>
                    <th className="px-4 py-3 font-semibold">Estado</th>
                    <th className="px-4 py-3" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtrados.map((a) => (
                    <tr
                      className={`align-top transition hover:bg-slate-50 ${nuevosIds.has(a.id) ? "bg-[#9FD140]/15" : ""}`}
                      key={a.id}
                    >
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">
                          <NumeroOrden n={orden.get(a.id)} />
                          {a.nombre_completo}
                        </p>
                        <p className="text-xs text-slate-500">
                          ID {a.carne}
                          {a.origen === "formulario" ? <OrigenFormulario /> : null}
                          <MarcasRegistro aspirante={a} duplicadoDe={(duplicados.get(a.id) ?? []).map((id) => orden.get(id) ?? 0)} />
                        </p>
                        <p className="text-[11px] text-slate-400" title="Fecha y hora de inscripción (hora de Guatemala)">
                          Inscrito: {fechaHoraInscripcion(a.created_at)}
                        </p>
                        {(a as { turnos_disponibles?: string[] | null }).turnos_disponibles?.length ? (
                          <p className="mt-1 max-w-xs text-xs font-medium text-[#00247B]" title="Días y jornadas que marcó">
                            📅 {resumenTurnos((a as { turnos_disponibles?: string[] | null }).turnos_disponibles)}
                          </p>
                        ) : null}
                        {a.disponibilidad ? (
                          <p className="mt-1 max-w-xs text-xs text-slate-500" title="Disponibilidad tentativa">
                            🕒 {a.disponibilidad}
                          </p>
                        ) : null}
                      </td>
                      <td className="px-4 py-3">
                        <EtiquetaPractica campus={a.campus} practica={a.practica} />
                      </td>
                      <td className="px-4 py-3">
                        <Contacto aspirante={a} />
                      </td>
                      <td className="px-4 py-3">
                        <EtiquetaEstado estado={a.estado} />
                      </td>
                      <td className="px-4 py-3">
                        <Acciones
                          onBorrar={() => setPorBorrar(a)}
                          onEditar={() => setEditando({ id: a.id, datos: aInput(a) })}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Teléfono: tarjetas */}
            <div className="grid gap-3 md:hidden">
              {filtrados.map((a) => (
                <article
                  className={`rounded-lg border p-4 ${nuevosIds.has(a.id) ? "border-[#9FD140] bg-[#9FD140]/10" : "border-slate-200 bg-white"}`}
                  key={a.id}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900">
                        <NumeroOrden n={orden.get(a.id)} />
                        {a.nombre_completo}
                      </p>
                      <p className="text-xs text-slate-500">
                        ID {a.carne}
                        {a.origen === "formulario" ? <OrigenFormulario /> : null}
                          <MarcasRegistro aspirante={a} duplicadoDe={(duplicados.get(a.id) ?? []).map((id) => orden.get(id) ?? 0)} />
                      </p>
                      <p className="text-[11px] text-slate-400">Inscrito: {fechaHoraInscripcion(a.created_at)}</p>
                    </div>
                    <EtiquetaEstado estado={a.estado} />
                  </div>
                  <div className="mt-2">
                    <EtiquetaPractica campus={a.campus} practica={a.practica} />
                  </div>
                  {(a as { turnos_disponibles?: string[] | null }).turnos_disponibles?.length ? (
                    <p className="mt-2 text-xs font-medium text-[#00247B]">
                      📅 {resumenTurnos((a as { turnos_disponibles?: string[] | null }).turnos_disponibles)}
                    </p>
                  ) : null}
                  {a.disponibilidad ? <p className="mt-2 text-xs text-slate-500">🕒 {a.disponibilidad}</p> : null}
                  <div className="mt-3">
                    <Contacto aspirante={a} />
                  </div>
                  <div className="mt-3 flex justify-end border-t border-slate-100 pt-3">
                    <Acciones
                      onBorrar={() => setPorBorrar(a)}
                      onEditar={() => setEditando({ id: a.id, datos: aInput(a) })}
                    />
                  </div>
                </article>
              ))}
            </div>
          </>
        )}
        </div>
      )}

      {editando ? (
        <FormularioAspirante
          fuente={roboto.className}
          id={editando.id}
          inicial={editando.datos}
          onCerrar={() => setEditando(null)}
          onGuardado={(mensaje) => {
            setEditando(null);
            setAviso(mensaje);
            void cargar();
          }}
        />
      ) : null}

      {qr ? (
        <ModalPortal>
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4" onClick={() => setQr(null)}>
            <div
              className={`${roboto.className} w-full max-w-sm rounded-lg bg-white p-6 text-center text-slate-800 shadow-2xl`}
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className="text-lg font-bold" style={{ color: AZUL }}>
                Preinscripción · Centro de Atención en Salud
              </h3>
              {/* eslint-disable-next-line @next/next/no-img-element -- QR generado en el navegador */}
              <img alt="Código QR del formulario de preinscripción" className="mx-auto my-4 w-64" src={qr.imagen} />
              <p className="break-all text-xs text-slate-500">{qr.url}</p>
              <div className="mt-4 flex justify-center gap-2">
                <a className={BTN_AZUL} download="cas-upana-preinscripcion-qr.png" href={qr.imagen}>
                  <Download className="h-4 w-4" />
                  Descargar
                </a>
                <button className={BTN_BORDE} onClick={() => setQr(null)} type="button">
                  Cerrar
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      ) : null}

      <ConfirmDialog
        busy={borrando}
        message={
          porBorrar
            ? `Se eliminará a ${porBorrar.nombre_completo} (ID ${porBorrar.carne}) de la base de aspirantes. Si solo dejó el proceso, mejor cambia su estado a «No continúa».`
            : ""
        }
        onCancel={() => setPorBorrar(null)}
        onConfirm={() => void confirmarBorrado()}
        open={porBorrar !== null}
        title="¿Eliminar aspirante?"
      />
    </div>
  );
}

const aInput = (a: Aspirante): AspiranteInput => ({
  nombre_completo: a.nombre_completo,
  carne: a.carne,
  practica: a.practica,
  telefono: a.telefono ?? "",
  correo_institucional: a.correo_institucional ?? "",
  correo_personal: a.correo_personal ?? "",
  estado: a.estado,
  notas: a.notas ?? "",
  disponibilidad: a.disponibilidad ?? "",
  campus: a.campus ?? "",
});

function Indicador({
  acento,
  activo,
  etiqueta,
  icono: Icono,
  onClick,
  valor,
}: {
  acento?: boolean;
  activo?: boolean;
  etiqueta: string;
  icono: React.ComponentType<{ className?: string }>;
  onClick?: () => void;
  valor: number;
}) {
  const Contenedor = onClick ? "button" : "div";
  return (
    <Contenedor
      className={`flex items-center gap-3 rounded-lg border bg-white p-3 text-left transition sm:p-4 ${
        activo ? "border-[#00247B] ring-2 ring-[#00247B]/15" : "border-slate-200"
      } ${onClick ? "hover:border-[#00247B]/60" : ""}`}
      onClick={onClick}
      title={onClick ? `Filtrar: ${etiqueta}` : undefined}
      type={onClick ? "button" : undefined}
    >
      <span
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md"
        style={{ backgroundColor: acento ? `${VERDE}33` : `${AZUL}14`, color: acento ? "#4D7A12" : AZUL }}
      >
        <Icono className="h-5 w-5" />
      </span>
      <div className="min-w-0">
        <p className="text-2xl font-bold leading-none" style={{ color: AZUL }}>
          {valor}
        </p>
        <p className="mt-1 text-xs leading-tight text-slate-500">{etiqueta}</p>
      </div>
    </Contenedor>
  );
}

function EtiquetaPractica({ campus, practica }: { campus: string | null; practica: PracticaId }) {
  const p = practicaDe(practica);
  return (
    <div>
      <p className="text-sm font-medium text-slate-800">{p.nombre}</p>
      <p className="text-xs text-slate-500">{p.detalle}</p>
      {campus ? (
        <p className="mt-1 inline-flex rounded bg-[#00247B]/8 px-1.5 py-px text-[11px] font-semibold text-[#00247B]">
          🏫 {campus}
        </p>
      ) : null}
    </div>
  );
}

function EtiquetaEstado({ estado }: { estado: EstadoId }) {
  const e = estadoDe(estado);
  return (
    <span
      className="inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold"
      style={{ backgroundColor: `${e.color}18`, color: e.color }}
    >
      <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: e.color }} />
      {e.nombre}
    </span>
  );
}

function Contacto({ aspirante: a }: { aspirante: Aspirante }) {
  const wa = enlaceWhatsApp(a.telefono);
  return (
    <div className="grid gap-1 text-xs">
      {a.telefono ? (
        <span className="inline-flex flex-wrap items-center gap-2">
          <a className="inline-flex items-center gap-1.5 text-slate-700 hover:text-[#00247B]" href={`tel:${a.telefono}`}>
            <Phone className="h-3.5 w-3.5" />
            {a.telefono}
          </a>
          {wa ? (
            <a
              className="inline-flex items-center gap-1 font-semibold text-[#4D7A12] hover:underline"
              href={wa}
              rel="noopener noreferrer"
              target="_blank"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              WhatsApp
            </a>
          ) : null}
        </span>
      ) : null}
      {a.correo_institucional ? (
        <a
          className="inline-flex min-w-0 items-center gap-1.5 break-all text-slate-700 hover:text-[#00247B]"
          href={`mailto:${a.correo_institucional}`}
          title="Correo institucional"
        >
          <Mail className="h-3.5 w-3.5 shrink-0" style={{ color: AZUL }} />
          {a.correo_institucional}
        </a>
      ) : null}
      {a.correo_personal ? (
        <a
          className="inline-flex min-w-0 items-center gap-1.5 break-all text-slate-500 hover:text-[#00247B]"
          href={`mailto:${a.correo_personal}`}
          title="Correo personal"
        >
          <Mail className="h-3.5 w-3.5 shrink-0" />
          {a.correo_personal}
        </a>
      ) : null}
    </div>
  );
}

/**
 * Abre o cierra el formulario público /cas/registro. Con el formulario cerrado
 * se puede dejar un mensaje para los estudiantes (fechas, a quién escribir).
 */
function InterruptorFormulario() {
  const [config, setConfig] = useState<ConfigCas | null>(null);
  const [mensaje, setMensaje] = useState("");
  const [faltaTabla, setFaltaTabla] = useState(false);
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [guardado, setGuardado] = useState("");

  useEffect(() => {
    let vigente = true;
    void fetchConfigCas().then((res) => {
      if (!vigente) return;
      setConfig(res.data);
      setMensaje(res.data?.mensaje_cerrado ?? "");
      setFaltaTabla(res.faltaTabla);
      setError(res.faltaTabla ? "" : (res.error ?? ""));
    });
    return () => {
      vigente = false;
    };
  }, []);

  const guardar = async (nuevo: ConfigCas, texto: string) => {
    setGuardando(true);
    setError("");
    const { error: e } = await guardarConfigCas(nuevo);
    setGuardando(false);
    if (e) {
      setError(e);
      return false;
    }
    setConfig(nuevo);
    setGuardado(texto);
    setTimeout(() => setGuardado(""), 3000);
    return true;
  };

  const abierto = config?.formulario_abierto ?? true;
  const mensajeLimpio = mensaje.trim() || null;

  return (
    <div className="grid gap-3 rounded-lg border border-slate-200 bg-white p-3 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-bold" style={{ color: AZUL }}>
            Formulario público de preinscripción
          </p>
          <p className="text-xs text-slate-500">
            {faltaTabla
              ? MIGRACION_INTERRUPTOR_PENDIENTE
              : config === null
                ? "Consultando…"
                : abierto
                  ? "Abierto: los estudiantes pueden preinscribirse."
                  : "Cerrado: el enlace muestra un aviso y no recibe preinscripciones."}
          </p>
        </div>
        <button
          aria-checked={abierto}
          aria-label={abierto ? "Cerrar el formulario" : "Abrir el formulario"}
          className="inline-flex items-center gap-2 text-sm font-semibold disabled:opacity-50"
          disabled={faltaTabla || config === null || guardando}
          onClick={() =>
            void guardar(
              { formulario_abierto: !abierto, mensaje_cerrado: mensajeLimpio },
              abierto ? "Formulario cerrado." : "Formulario abierto.",
            )
          }
          role="switch"
          type="button"
        >
          <span className={abierto ? "text-[#3F6610]" : "text-slate-500"}>{abierto ? "Abierto" : "Cerrado"}</span>
          <span
            className="relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition"
            style={{ backgroundColor: abierto ? VERDE : "#CBD5E1" }}
          >
            <span
              className={`inline-block h-5 w-5 rounded-full bg-white shadow transition ${abierto ? "translate-x-5" : "translate-x-0.5"}`}
            />
          </span>
        </button>
      </div>

      {!faltaTabla && config && !abierto ? (
        <div className="grid gap-2">
          <label className="grid gap-1.5">
            <span className="text-xs font-bold uppercase tracking-wide text-slate-500">
              Mensaje para quien abra el enlace (opcional)
            </span>
            <textarea
              className={`${CAMPO} min-h-16`}
              maxLength={600}
              onChange={(e) => setMensaje(e.target.value)}
              placeholder="Ej.: La preinscripción abrirá de nuevo en enero. Dudas: coordinación de práctica."
              value={mensaje}
            />
          </label>
          <div className="flex justify-end">
            <button
              className={BTN_BORDE}
              disabled={guardando || mensajeLimpio === (config.mensaje_cerrado ?? null)}
              onClick={() => void guardar({ formulario_abierto: false, mensaje_cerrado: mensajeLimpio }, "Mensaje guardado.")}
              type="button"
            >
              Guardar mensaje
            </button>
          </div>
        </div>
      ) : null}

      {error ? <p className="text-xs text-red-700">{error}</p> : null}
      {guardado ? <p className="text-xs font-semibold text-[#5E8F1A]">{guardado}</p> : null}
    </div>
  );
}

/** Número de orden de inscripción: el menor tiene prioridad ante un mismo día y horario. */
function NumeroOrden({ n }: { n: number | undefined }) {
  if (!n) return null;
  return (
    <span
      className="mr-2 inline-flex min-w-8 items-center justify-center rounded-md px-1.5 py-0.5 align-middle text-xs font-bold text-white"
      style={{ backgroundColor: AZUL }}
      title="Orden de inscripción: ante un mismo día y horario, tiene prioridad el número menor"
    >
      #{n}
    </span>
  );
}

/** Avisos por registro: posible duplicado y corrección hecha por el estudiante. */
function MarcasRegistro({ aspirante: a, duplicadoDe }: { aspirante: Aspirante; duplicadoDe: number[] }) {
  return (
    <>
      {duplicadoDe.length > 0 ? (
        <span
          className="ml-2 inline-flex rounded bg-amber-100 px-1.5 py-px text-[10px] font-bold uppercase tracking-wide text-amber-800"
          title="Comparte correo, teléfono o nombre con otro registro"
        >
          ¿Duplicado de {duplicadoDe.sort((x, y) => x - y).map((n) => `#${n}`).join(", ")}?
        </span>
      ) : null}
      {a.actualizado_por_estudiante_at ? (
        <span
          className="ml-2 inline-flex rounded bg-sky-100 px-1.5 py-px text-[10px] font-bold uppercase tracking-wide text-sky-800"
          title={`El estudiante corrigió sus datos el ${fechaHoraInscripcion(a.actualizado_por_estudiante_at)}`}
        >
          Actualizó sus datos
        </span>
      ) : null}
    </>
  );
}

function OrigenFormulario() {
  return (
    <span
      className="ml-2 inline-flex rounded bg-[#9FD140]/25 px-1.5 py-px text-[10px] font-bold uppercase tracking-wide text-[#3F6610]"
      title="Se preinscribió desde el formulario público"
    >
      Formulario
    </span>
  );
}

function Acciones({ onBorrar, onEditar }: { onBorrar: () => void; onEditar: () => void }) {
  return (
    <div className="flex justify-end gap-1">
      <button
        aria-label="Editar"
        className="rounded-md p-2 text-slate-500 transition hover:bg-slate-100 hover:text-[#00247B]"
        onClick={onEditar}
        title="Editar"
        type="button"
      >
        <Pencil className="h-4 w-4" />
      </button>
      <button
        aria-label="Eliminar"
        className="rounded-md p-2 text-slate-400 transition hover:bg-red-50 hover:text-red-700"
        onClick={onBorrar}
        title="Eliminar"
        type="button"
      >
        <Trash2 className="h-4 w-4" />
      </button>
    </div>
  );
}

function FormularioAspirante({
  fuente,
  id,
  inicial,
  onCerrar,
  onGuardado,
}: {
  fuente: string;
  id: string | null;
  inicial: AspiranteInput;
  onCerrar: () => void;
  onGuardado: (mensaje: string) => void;
}) {
  const [datos, setDatos] = useState<AspiranteInput>(inicial);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCerrar();
    };
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, [onCerrar]);

  const poner = <K extends keyof AspiranteInput>(campo: K, valor: AspiranteInput[K]) =>
    setDatos((d) => ({ ...d, [campo]: valor }));

  const enviar = async (evento: React.FormEvent) => {
    evento.preventDefault();
    const limpio = normalizarAspirante(datos);
    const problema = validarAspirante(limpio);
    if (problema) {
      setError(problema);
      return;
    }
    setGuardando(true);
    const { error: e, aviso } = await guardarAspirante(id, limpio);
    setGuardando(false);
    if (e) {
      setError(e);
      return;
    }
    onGuardado(aviso ?? (id ? "Cambios guardados." : `${limpio.nombre_completo} quedó registrado.`));
  };

  // Aviso suave (no bloquea): el dominio institucional aún no está confirmado.
  const correoInst = (datos.correo_institucional ?? "").trim().toLowerCase();
  const avisoDominio = correoInst.includes("@") && !correoInst.endsWith("upana.edu.gt");

  return (
    <ModalPortal>
      <div
        className="print-hidden fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/70 p-4 py-8"
        onClick={onCerrar}
      >
        <form
          className={`${fuente} w-full max-w-xl overflow-hidden rounded-lg bg-white text-slate-800 shadow-2xl`}
          onClick={(e) => e.stopPropagation()}
          onSubmit={enviar}
        >
          <div className="flex items-center justify-between px-5 py-4" style={{ backgroundColor: AZUL }}>
            <h3 className="text-lg font-bold text-white">{id ? "Editar aspirante" : "Nuevo aspirante"}</h3>
            <button aria-label="Cerrar" className="rounded p-1 text-white/80 hover:text-white" onClick={onCerrar} type="button">
              <X className="h-5 w-5" />
            </button>
          </div>
          <div className="h-1" style={{ backgroundColor: VERDE }} />

          <div className="grid gap-4 p-5">
            <Campo etiqueta="Nombre completo *">
              <input
                autoFocus
                className={CAMPO}
                maxLength={160}
                onChange={(e) => poner("nombre_completo", e.target.value)}
                placeholder="Nombres y apellidos"
                value={datos.nombre_completo}
              />
            </Campo>

            <div className="grid gap-4 sm:grid-cols-2">
              <Campo etiqueta="ID (carné) *">
                <input
                  className={CAMPO}
                  maxLength={40}
                  onChange={(e) => poner("carne", e.target.value)}
                  value={datos.carne}
                />
              </Campo>
              <Campo etiqueta="Teléfono">
                <input
                  className={CAMPO}
                  inputMode="tel"
                  maxLength={40}
                  onChange={(e) => poner("telefono", e.target.value)}
                  placeholder="5555 5555"
                  type="tel"
                  value={datos.telefono ?? ""}
                />
              </Campo>
            </div>

            <fieldset className="grid gap-2">
              <legend className="mb-1 text-xs font-bold uppercase tracking-wide text-slate-500">Práctica a la que opta *</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {PRACTICAS.map((p) => {
                  const activa = datos.practica === p.id;
                  return (
                    <label
                      className={`flex cursor-pointer items-start gap-2 rounded-md border p-3 transition ${
                        activa ? "border-[#00247B] bg-[#00247B]/5" : "border-slate-200 hover:border-slate-400"
                      }`}
                      key={p.id}
                    >
                      <input
                        checked={activa}
                        className="mt-1 accent-[#00247B]"
                        name="practica"
                        onChange={() => poner("practica", p.id)}
                        type="radio"
                      />
                      <span>
                        <span className="block text-sm font-semibold text-slate-900">{p.nombre}</span>
                        <span className="block text-xs text-slate-500">{p.detalle}</span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>

            <Campo etiqueta="Correo institucional">
              <input
                autoCapitalize="off"
                className={CAMPO}
                inputMode="email"
                onChange={(e) => poner("correo_institucional", e.target.value)}
                type="email"
                value={datos.correo_institucional ?? ""}
              />
              {avisoDominio ? (
                <span className="text-xs text-amber-700">No termina en «upana.edu.gt»: verifica que sea el institucional.</span>
              ) : null}
            </Campo>
            <Campo etiqueta="Correo personal">
              <input
                autoCapitalize="off"
                className={CAMPO}
                inputMode="email"
                onChange={(e) => poner("correo_personal", e.target.value)}
                type="email"
                value={datos.correo_personal ?? ""}
              />
            </Campo>

            <Campo etiqueta="Estado">
              <select
                className={CAMPO}
                onChange={(e) => poner("estado", e.target.value as EstadoId)}
                value={datos.estado}
              >
                {ESTADOS.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.nombre}
                  </option>
                ))}
              </select>
            </Campo>
            <CampoCampus onChange={(valor) => poner("campus", valor)} valor={datos.campus ?? ""} />
            <Campo etiqueta="Disponibilidad tentativa">
              <textarea
                className={`${CAMPO} min-h-16`}
                maxLength={1000}
                onChange={(e) => poner("disponibilidad", e.target.value)}
                placeholder="Días y horarios en que podría asistir"
                value={datos.disponibilidad ?? ""}
              />
            </Campo>
            <Campo etiqueta="Notas">
              <textarea
                className={`${CAMPO} min-h-20`}
                maxLength={4000}
                onChange={(e) => poner("notas", e.target.value)}
                placeholder="Sede, observaciones, acuerdos…"
                value={datos.notas ?? ""}
              />
            </Campo>

            {error ? <p className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p> : null}
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3">
            <button className={BTN_BORDE} onClick={onCerrar} type="button">
              Cancelar
            </button>
            <button className={BTN_AZUL} disabled={guardando} type="submit">
              {guardando ? "Guardando…" : id ? "Guardar cambios" : "Registrar aspirante"}
            </button>
          </div>
        </form>
      </div>
    </ModalPortal>
  );
}

function Campo({ children, etiqueta }: { children: React.ReactNode; etiqueta: string }) {
  return (
    <label className="grid gap-1.5">
      <span className="text-xs font-bold uppercase tracking-wide text-slate-500">{etiqueta}</span>
      {children}
    </label>
  );
}

/** Lista con los tres campus principales y «Otro», que abre un campo para escribirlo. */
function CampoCampus({ onChange, valor }: { onChange: (valor: string) => void; valor: string }) {
  const esPrincipal = (CAMPUS as readonly string[]).includes(valor);
  const [otro, setOtro] = useState(valor !== "" && !esPrincipal);
  const seleccion = otro ? "otro" : valor;

  return (
    <Campo etiqueta="Campus">
      <select
        className={CAMPO}
        onChange={(e) => {
          if (e.target.value === "otro") {
            setOtro(true);
            onChange("");
          } else {
            setOtro(false);
            onChange(e.target.value);
          }
        }}
        value={seleccion}
      >
        <option value="">Sin dato</option>
        {CAMPUS.map((c) => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
        <option value="otro">Otro (escribirlo)</option>
      </select>
      {otro ? (
        <input
          className={CAMPO}
          maxLength={80}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Nombre del campus o sede"
          value={valor}
        />
      ) : null}
    </Campo>
  );
}
