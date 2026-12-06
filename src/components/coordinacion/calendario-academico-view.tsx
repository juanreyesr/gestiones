"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, ImageUp, Plus, Save, Trash2, Undo2 } from "lucide-react";
import { CampoFecha } from "@/components/campo-fecha";
import { getSupabaseClient } from "@/lib/supabase";
import {
  ETIQUETA_MODALIDAD,
  EVENTOS_2027,
  MODALIDADES,
  TIPOS_EVENTO,
  TIPOS_ORDEN,
  nombreTrimestre,
  ordenarEventos,
  proximosEventos,
  textoRango,
  type EventoAcademico,
  type Modalidad,
  type TipoEventoAcademico,
  type Trimestre,
} from "@/lib/calendario-academico";

/**
 * Calendario académico de la coordinación (UPANA): independiente del Aula
 * virtual. Se ve y edita por año; un año nuevo se sube desde la imagen que
 * envía la universidad (la IA la transcribe y se revisa antes de guardar).
 * El bot de Telegram responde y recuerda con lo que se guarda aquí.
 */

const TABLA = "gestionesjj_calendario_academico";
const TRIMESTRES: Trimestre[] = [1, 2, 3];

type Fila = EventoAcademico & { clave: string };

const hoyGt = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Guatemala" }).format(new Date());
let contador = 0;
const conClave = (e: EventoAcademico): Fila => ({ ...e, nombre: e.nombre ?? null, clave: `f${++contador}` });

const faltaTabla = (e: { code?: string; message: string } | null) =>
  !!e && (e.code === "42P01" || e.code === "PGRST205" || /does not exist|schema cache/i.test(e.message));

/** Reduce la foto (máx. 2400 px por lado, JPEG) para que quepa en la petición. */
async function imagenADataUrl(archivo: File): Promise<string> {
  const url = URL.createObjectURL(archivo);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("No se pudo abrir la imagen."));
      el.src = url;
    });
    const escala = Math.min(1, 2400 / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.naturalWidth * escala);
    canvas.height = Math.round(img.naturalHeight * escala);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("El navegador no pudo procesar la imagen.");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.9);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function CalendarioAcademicoView() {
  const [todos, setTodos] = useState<EventoAcademico[]>([]);
  const [sinTabla, setSinTabla] = useState(false);
  const [cargando, setCargando] = useState(true);
  const [anio, setAnio] = useState<number | null>(null);
  const [filas, setFilas] = useState<Fila[]>([]);
  const [cambios, setCambios] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [leyendo, setLeyendo] = useState(false);
  const [mensaje, setMensaje] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);
  const [observaciones, setObservaciones] = useState<string[]>([]);
  const [nuevoAnio, setNuevoAnio] = useState("");
  const archivoRef = useRef<HTMLInputElement | null>(null);

  const cargar = useCallback(async (anioElegido?: number) => {
    const supabase = getSupabaseClient();
    let lista: EventoAcademico[] = EVENTOS_2027;
    let falta = true;
    if (supabase) {
      const { data, error } = await supabase.from(TABLA).select("anio,trimestre,tipo,modalidad,desde,hasta,nombre").order("desde");
      if (!error) {
        falta = false;
        lista = ((data ?? []) as EventoAcademico[]).sort(ordenarEventos);
      } else if (!faltaTabla(error)) {
        setMensaje({ tipo: "error", texto: `No se pudo leer el calendario: ${error.message}` });
      }
    }
    setSinTabla(falta);
    setTodos(lista);
    const anios = [...new Set(lista.map((e) => e.anio))].sort();
    const hoy = hoyGt();
    const vigente = anios.find((a) => lista.some((e) => e.anio === a && e.hasta >= hoy)) ?? anios[anios.length - 1] ?? Number(hoy.slice(0, 4));
    const elegido = anioElegido ?? vigente;
    setAnio(elegido);
    setFilas(lista.filter((e) => e.anio === elegido).map(conClave));
    setCambios(false);
    setObservaciones([]);
    setCargando(false);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial
    void cargar();
  }, [cargar]);

  const anios = useMemo(() => {
    const set = new Set(todos.map((e) => e.anio));
    if (anio) set.add(anio);
    return [...set].sort();
  }, [todos, anio]);

  const proximos = useMemo(() => proximosEventos(todos, hoyGt(), 30), [todos]);

  function elegirAnio(valor: number) {
    if (cambios && !window.confirm("Hay cambios sin guardar en este año. ¿Descartarlos?")) return;
    setAnio(valor);
    setFilas(todos.filter((e) => e.anio === valor).map(conClave));
    setCambios(false);
    setObservaciones([]);
    setMensaje(null);
  }

  function crearAnio() {
    const valor = Number(nuevoAnio);
    if (!Number.isInteger(valor) || valor < 2020 || valor > 2100) {
      setMensaje({ tipo: "error", texto: "Escribe un año válido, por ejemplo 2028." });
      return;
    }
    setNuevoAnio("");
    elegirAnio(valor);
  }

  function editar(clave: string, cambio: Partial<EventoAcademico>) {
    setFilas((actuales) => actuales.map((f) => (f.clave === clave ? { ...f, ...cambio } : f)));
    setCambios(true);
  }

  function agregar(trimestre: Trimestre) {
    if (!anio) return;
    const dia = `${anio}-01-01`;
    setFilas((actuales) => [...actuales, conClave({ anio, trimestre, tipo: "otro", modalidad: "general", desde: dia, hasta: dia, nombre: "" })]);
    setCambios(true);
  }

  function quitar(clave: string) {
    setFilas((actuales) => actuales.filter((f) => f.clave !== clave));
    setCambios(true);
  }

  async function subirImagen(archivo: File) {
    if (!anio) return;
    if (filas.length && !window.confirm(`Se reemplazarán en pantalla las ${filas.length} fechas de ${anio} por las de la imagen (nada se guarda hasta que pulses «Guardar»). ¿Continuar?`)) return;
    setLeyendo(true);
    setMensaje(null);
    setObservaciones([]);
    try {
      const imagen = await imagenADataUrl(archivo);
      const supabase = getSupabaseClient();
      const { data: sesion } = (await supabase?.auth.getSession()) ?? { data: { session: null } };
      const token = sesion.session?.access_token;
      if (!token) throw new Error("Tu sesión expiró. Vuelve a iniciar sesión.");
      const res = await fetch("/api/coordinacion/calendario/extraer", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ imagen, anio }),
      });
      const json = (await res.json().catch(() => null)) as { eventos?: EventoAcademico[]; observaciones?: string[]; error?: string } | null;
      if (!res.ok || !json?.eventos) throw new Error(json?.error ?? "No se pudo leer la imagen.");
      setFilas(json.eventos.sort(ordenarEventos).map(conClave));
      setObservaciones(json.observaciones ?? []);
      setCambios(true);
      setMensaje({
        tipo: "ok",
        texto: `La IA leyó ${json.eventos.length} fechas. Revísalas contra la imagen, corrige lo necesario y pulsa «Guardar calendario ${anio}».`,
      });
    } catch (error) {
      setMensaje({ tipo: "error", texto: error instanceof Error ? error.message : "No se pudo leer la imagen." });
    } finally {
      setLeyendo(false);
      if (archivoRef.current) archivoRef.current.value = "";
    }
  }

  async function guardar() {
    if (!anio) return;
    const errores: string[] = [];
    for (const f of filas) {
      const nombre = f.nombre?.trim() || TIPOS_EVENTO[f.tipo].nombre;
      if (f.hasta < f.desde) errores.push(`«${nombre}» (${nombreTrimestre(f.trimestre)}): la fecha final es anterior a la inicial.`);
      if (f.tipo === "otro" && !f.nombre?.trim()) errores.push(`Hay un evento «Otro» sin nombre en el ${nombreTrimestre(f.trimestre).toLowerCase()}.`);
    }
    if (errores.length) {
      setMensaje({ tipo: "error", texto: errores.slice(0, 4).join(" ") });
      return;
    }
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setGuardando(true);
    setMensaje(null);
    // Se reemplaza el año completo: así lo que se borró en pantalla también se borra en la base.
    const { error: errorBorrar } = await supabase.from(TABLA).delete().eq("anio", anio);
    if (errorBorrar) {
      setGuardando(false);
      setMensaje({ tipo: "error", texto: `No se pudo guardar: ${errorBorrar.message}` });
      return;
    }
    if (filas.length) {
      const { error } = await supabase.from(TABLA).insert(
        filas.map((f) => ({
          anio,
          trimestre: f.trimestre,
          tipo: f.tipo,
          modalidad: f.modalidad,
          desde: f.desde,
          hasta: f.hasta,
          nombre: f.nombre?.trim() || null,
        })),
      );
      if (error) {
        // Las filas siguen en pantalla: se puede volver a pulsar «Guardar».
        setGuardando(false);
        setMensaje({ tipo: "error", texto: `No se pudieron guardar las fechas (vuelve a intentarlo): ${error.message}` });
        return;
      }
    }
    setGuardando(false);
    await cargar(anio);
    setMensaje({ tipo: "ok", texto: `Calendario ${anio} guardado (${filas.length} fechas). El bot de Telegram ya responde con estos datos.` });
  }

  const soloLectura = sinTabla;

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.3em] text-emerald-200">Coordinación</p>
          <h2 className="mt-2 text-2xl font-bold text-white">Calendario académico</h2>
          <p className="mt-1 max-w-2xl text-sm text-slate-400">
            Fechas de cada trimestre. Telegram te las recuerda cada lunes, una semana antes y el mismo día; pregúntale, por ejemplo,
            «¿cuándo son los parciales del segundo trimestre?» o usa /calendario.
          </p>
        </div>
      </div>

      {sinTabla ? (
        <p className="border border-amber-300/40 bg-amber-300/10 p-3 text-sm text-amber-100">
          Falta aplicar la migración <b>079</b> (está en <code>supabase/pendientes.sql</code>). Mientras tanto ves el calendario 2027 en solo
          lectura y el bot de Telegram responde con él; para editar o subir otro año, aplica la migración.
        </p>
      ) : null}

      {proximos.length ? (
        <section className="border border-white/10 bg-white/5 p-4">
          <p className="text-xs font-semibold uppercase tracking-widest text-slate-400">Próximos 30 días</p>
          <ul className="mt-2 grid gap-1 text-sm text-slate-200">
            {proximos.map((e, i) => (
              <li key={`${e.tipo}-${e.desde}-${i}`}>
                {TIPOS_EVENTO[e.tipo].emoji} {e.nombre?.trim() || TIPOS_EVENTO[e.tipo].nombre}
                {ETIQUETA_MODALIDAD[e.modalidad] ? <span className="text-slate-400"> ({ETIQUETA_MODALIDAD[e.modalidad]})</span> : null}
                <span className="text-slate-400"> — {textoRango(e.desde, e.hasta, e.anio)}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        {anios.map((a) => (
          <button
            className={`inline-flex items-center gap-2 border px-3 py-1.5 text-sm font-semibold transition ${
              a === anio ? "border-emerald-300/60 bg-emerald-300/15 text-emerald-100" : "border-white/10 bg-white/8 text-slate-200 hover:border-white/30"
            }`}
            key={a}
            onClick={() => elegirAnio(a)}
            type="button"
          >
            <CalendarDays className="h-4 w-4" />
            {a}
          </button>
        ))}
        {!soloLectura ? (
          <span className="inline-flex items-center gap-2">
            <input
              aria-label="Año nuevo"
              className="field w-28"
              inputMode="numeric"
              onChange={(event) => setNuevoAnio(event.target.value.replace(/\D/g, "").slice(0, 4))}
              placeholder="Año nuevo"
              value={nuevoAnio}
            />
            <button
              className="inline-flex items-center gap-2 border border-white/10 bg-white/8 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-white/30"
              onClick={crearAnio}
              type="button"
            >
              <Plus className="h-3.5 w-3.5" /> Agregar año
            </button>
          </span>
        ) : null}
      </div>

      {!soloLectura && anio ? (
        <div className="flex flex-wrap items-center gap-2">
          <input
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(event) => {
              const archivo = event.target.files?.[0];
              if (archivo) void subirImagen(archivo);
            }}
            ref={archivoRef}
            type="file"
          />
          <button
            className="inline-flex items-center gap-2 border border-sky-300/40 bg-sky-300/10 px-3 py-2 text-sm font-semibold text-sky-100 transition hover:border-sky-300/70 disabled:opacity-50"
            disabled={leyendo || guardando}
            onClick={() => archivoRef.current?.click()}
            type="button"
          >
            <ImageUp className="h-4 w-4" />
            {leyendo ? "Leyendo la imagen…" : `Subir imagen del calendario ${anio}`}
          </button>
          <button
            className="inline-flex items-center gap-2 border border-emerald-300/50 bg-emerald-300/15 px-3 py-2 text-sm font-semibold text-emerald-100 transition hover:border-emerald-300/80 disabled:opacity-50"
            disabled={!cambios || guardando || leyendo}
            onClick={() => void guardar()}
            type="button"
          >
            <Save className="h-4 w-4" />
            {guardando ? "Guardando…" : `Guardar calendario ${anio}`}
          </button>
          {cambios ? (
            <button
              className="inline-flex items-center gap-2 border border-white/10 bg-white/8 px-3 py-2 text-sm font-semibold text-slate-200 transition hover:border-white/30"
              disabled={guardando}
              onClick={() => void cargar(anio)}
              type="button"
            >
              <Undo2 className="h-4 w-4" /> Descartar cambios
            </button>
          ) : null}
        </div>
      ) : null}

      {mensaje ? <p className={`text-sm ${mensaje.tipo === "ok" ? "text-emerald-200" : "text-red-300"}`}>{mensaje.texto}</p> : null}

      {observaciones.length ? (
        <div className="border border-amber-300/40 bg-amber-300/10 p-3 text-sm text-amber-100">
          <p className="font-semibold">Para revisar (según la IA):</p>
          <ul className="mt-1 list-disc pl-5">
            {observaciones.map((o, i) => (
              <li key={i}>{o}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {cargando ? <p className="text-sm text-slate-400">Cargando calendario…</p> : null}

      {!cargando && anio
        ? TRIMESTRES.map((trimestre) => {
            const del = filas.filter((f) => f.trimestre === trimestre).sort(ordenarEventos);
            return (
              <section className="border border-white/10 bg-slate-950/40 p-4" key={trimestre}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-lg font-semibold text-white">
                    {nombreTrimestre(trimestre)} {anio}
                  </h3>
                  {!soloLectura ? (
                    <button
                      className="inline-flex items-center gap-2 border border-white/10 bg-white/8 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-white/30"
                      onClick={() => agregar(trimestre)}
                      type="button"
                    >
                      <Plus className="h-3.5 w-3.5" /> Agregar fecha
                    </button>
                  ) : null}
                </div>
                {!del.length ? <p className="mt-3 text-sm text-slate-400">Sin fechas en este trimestre.</p> : null}
                <div className="mt-3 grid gap-3">
                  {del.map((f) =>
                    soloLectura ? (
                      <div className="text-sm text-slate-200" key={f.clave}>
                        {TIPOS_EVENTO[f.tipo].emoji} {f.nombre?.trim() || TIPOS_EVENTO[f.tipo].nombre}
                        {ETIQUETA_MODALIDAD[f.modalidad] ? <span className="text-slate-400"> ({ETIQUETA_MODALIDAD[f.modalidad]})</span> : null}
                        <span className="text-slate-400"> — {textoRango(f.desde, f.hasta, f.anio)}</span>
                      </div>
                    ) : (
                      <div className="grid gap-2 border-t border-white/10 pt-3 md:grid-cols-[minmax(0,1.6fr)_minmax(0,0.8fr)_auto_auto_auto] md:items-center" key={f.clave}>
                        <div className="grid gap-1">
                          <select
                            aria-label="Tipo de evento"
                            className="field"
                            onChange={(event) => editar(f.clave, { tipo: event.target.value as TipoEventoAcademico })}
                            value={f.tipo}
                          >
                            {TIPOS_ORDEN.map((t) => (
                              <option key={t} value={t}>
                                {TIPOS_EVENTO[t].nombre}
                              </option>
                            ))}
                          </select>
                          {f.tipo === "otro" ? (
                            <input
                              aria-label="Nombre del evento"
                              className="field"
                              maxLength={200}
                              onChange={(event) => editar(f.clave, { nombre: event.target.value })}
                              placeholder="Nombre del evento"
                              value={f.nombre ?? ""}
                            />
                          ) : null}
                        </div>
                        <select
                          aria-label="Modalidad"
                          className="field"
                          onChange={(event) => editar(f.clave, { modalidad: event.target.value as Modalidad })}
                          value={f.modalidad}
                        >
                          {MODALIDADES.map((m) => (
                            <option key={m} value={m}>
                              {m === "general" ? "General" : ETIQUETA_MODALIDAD[m]}
                            </option>
                          ))}
                        </select>
                        <CampoFecha
                          anioDesde={anio - 1}
                          anioHasta={anio + 1}
                          etiqueta="Desde"
                          onChange={(valor) => editar(f.clave, { desde: valor, hasta: valor > f.hasta ? valor : f.hasta })}
                          value={f.desde}
                        />
                        <CampoFecha anioDesde={anio - 1} anioHasta={anio + 1} etiqueta="Hasta" onChange={(valor) => editar(f.clave, { hasta: valor })} value={f.hasta} />
                        <button
                          aria-label="Quitar fecha"
                          className="inline-flex items-center justify-center border border-red-300/30 bg-red-300/10 p-2 text-red-200 transition hover:border-red-300/60"
                          onClick={() => quitar(f.clave)}
                          type="button"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    ),
                  )}
                </div>
              </section>
            );
          })
        : null}
    </div>
  );
}
