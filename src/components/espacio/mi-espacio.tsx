"use client";

import { BookOpen, CalendarDays, Check, ClipboardList, ExternalLink, FileText, HeartPulse, LifeBuoy, LogOut, Target } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import type { AsignacionEspacio, Espacio } from "@/lib/espacio/vista";
import { MetasEspacio } from "./metas";
import { RegistrosEspacio } from "./registros";

type Estado = "cargando" | "ok" | "codigo" | "invalido" | "cerrado" | "no_disponible" | "error" | "cerrando" | "salida_error";

const BOTON = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition disabled:opacity-60";
const VERDE = `${BOTON} bg-emerald-700 text-white hover:bg-emerald-800`;
const CLARO = `${BOTON} border border-slate-300 bg-white text-slate-800 hover:border-slate-400`;

const MENSAJES: Partial<Record<Estado, [string, string]>> = {
  invalido: ["Enlace no válido", "Revisa que esté completo o pide uno nuevo a tu psicólogo."],
  cerrado: ["Tu espacio está en pausa", "Pide a tu psicólogo que lo vuelva a habilitar."],
  no_disponible: ["Todavía no está disponible", "Inténtalo más tarde o escríbele a tu psicólogo."],
  error: ["No se pudo cargar", "Revisa tu conexión e inténtalo de nuevo."],
  salida_error: ["No se confirmó el cierre de sesión", "Tu información se ocultó. Reintenta el cierre o cierra esta pestaña; no uses un dispositivo compartido hasta confirmar el cierre."],
};

function Tarjeta({ children, icono: Icono, titulo }: { children: ReactNode; icono: typeof BookOpen; titulo: string }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
      <h2 className="mb-3 flex items-center gap-2 text-base font-semibold text-slate-900">
        <Icono aria-hidden className="h-5 w-5 text-emerald-700" />
        {titulo}
      </h2>
      {children}
    </section>
  );
}

function Entrada({ error, onEntrar }: { error: string; onEntrar: (codigo: string, recordar: boolean) => Promise<void> }) {
  const [codigo, setCodigo] = useState("");
  const [recordar, setRecordar] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setEnviando(true);
    await onEntrar(codigo, recordar);
    setEnviando(false);
  };
  return (
    <form className="mx-auto grid max-w-sm gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm" onSubmit={enviar}>
      <h1 className="text-xl font-semibold text-slate-900">Entra a tu espacio</h1>
      <label className="grid gap-2 text-sm text-slate-700">
        Código de 6 números que te dio tu psicólogo
        <input
          autoComplete="off"
          className="rounded-xl border border-slate-300 px-4 py-3 text-center text-2xl tracking-[0.3em] text-slate-900"
          inputMode="numeric"
          maxLength={7}
          onChange={(e) => setCodigo(e.target.value.replace(/[^\d ]/g, ""))}
          value={codigo}
        />
      </label>
      <label className="flex items-start gap-2 text-sm text-slate-700">
        <input checked={recordar} className="mt-0.5 h-5 w-5 accent-emerald-700" onChange={(e) => setRecordar(e.target.checked)} type="checkbox" />
        <span>
          Recordarme en este dispositivo 30 días
          <span className="block text-xs text-slate-500">No lo marques si otra persona también lo usa.</span>
        </span>
      </label>
      {error ? <p className="text-sm text-red-700" role="alert">{error}</p> : null}
      <button className={VERDE} disabled={enviando || codigo.replace(/\D/g, "").length !== 6} type="submit">
        {enviando ? "Entrando…" : "Entrar"}
      </button>
    </form>
  );
}

function Asignacion({ item, onAbrir, onCompletar, urlArchivo }: { item: AsignacionEspacio; onAbrir: () => void; onCompletar: () => void; urlArchivo: string }) {
  const [abierta, setAbierta] = useState(false);
  // Resalta el paso que sigue: primero abrirlo, después marcarlo.
  const principal = item.vista || item.completada ? CLARO : VERDE;
  const Icono = item.tipo === "lectura" ? BookOpen : item.tipo === "archivo" ? FileText : ExternalLink;
  return (
    <li className="grid gap-3 border-t border-slate-200 py-4 first:border-0 first:pt-0 last:pb-0" data-testid="asignacion">
      <div className="flex items-start gap-3">
        <Icono aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-slate-500" />
        <div className="min-w-0">
          <p className="break-words font-semibold text-slate-900">
            {item.titulo}
            {item.completada ? <span className="ml-2 text-xs font-semibold text-emerald-700">Completada</span> : item.vista ? null : <span className="ml-2 text-xs font-semibold text-amber-700">Nueva</span>}
          </p>
          {item.indicaciones ? <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-6 text-slate-600">{item.indicaciones}</p> : null}
        </div>
      </div>
      {abierta && item.contenido ? (
        <div className="whitespace-pre-wrap break-words rounded-xl bg-slate-50 p-4 text-base leading-7 text-slate-800">{item.contenido}</div>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {item.tipo === "lectura" ? (
          <button
            aria-expanded={abierta}
            className={principal}
            onClick={() => {
              if (!abierta) onAbrir();
              setAbierta(!abierta);
            }}
            type="button"
          >
            {abierta ? "Cerrar" : "Leer"}
          </button>
        ) : (
          <a className={principal} href={item.tipo === "archivo" ? urlArchivo : (item.url ?? "#")} onClick={onAbrir} rel="noopener noreferrer" target="_blank">
            {item.tipo === "archivo" ? "Abrir archivo" : "Abrir enlace"}
          </a>
        )}
        <button className={item.vista && !item.completada ? VERDE : CLARO} onClick={onCompletar} type="button">
          {item.completada ? "Desmarcar" : <><Check aria-hidden className="h-4 w-4" /> Ya lo completé</>}
        </button>
      </div>
    </li>
  );
}

/** Página personal del paciente. No guarda nada en el dispositivo (solo la cookie de sesión). */
export function MiEspacio({ crisis, token }: { crisis: readonly string[]; token: string }) {
  // Cambiar de enlace desmonta las solicitudes y el estado del paciente anterior.
  return <MiEspacioSesion crisis={crisis} key={token} token={token} />;
}

function MiEspacioSesion({ crisis, token }: { crisis: readonly string[]; token: string }) {
  const [estado, setEstado] = useState<Estado>("cargando");
  const [espacio, setEspacio] = useState<Espacio | null>(null);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const base = `/api/espacio/${token}`;

  // Las respuestas pendientes pertenecen a una sesión y a una lectura concretas.
  // Ocultar los datos al iniciar el cierre no basta: una respuesta anterior puede
  // terminar después. Una nueva entrada solo se habilita al validar el código.
  const montado = useRef(false);
  const epoca = useRef(0);
  const lectura = useRef(0);
  const fase = useRef<"normal" | "entrando" | "cerrando" | "bloqueada">("normal");
  const controlador = useRef<AbortController | null>(null);

  const vigente = (n: number) => montado.current && n === epoca.current && fase.current === "normal";
  const invalidar = useCallback(() => {
    epoca.current++;
    controlador.current?.abort();
    controlador.current = null;
  }, []);
  const cargar = useCallback(async () => {
    if (!montado.current || fase.current !== "normal") return;
    const n = epoca.current;
    const id = ++lectura.current;
    controlador.current?.abort();
    const ctrl = new AbortController();
    controlador.current = ctrl;
    const actual = () => montado.current && n === epoca.current && id === lectura.current && fase.current === "normal" && !ctrl.signal.aborted;
    try {
      const d = (await fetch(base, { cache: "no-store", signal: ctrl.signal }).then((r) => r.json())) as { estado?: Estado; espacio?: Espacio };
      if (!actual()) return;
      // Un fallo pasajero no quita lo que ya está en pantalla: se perdería un registro a medio escribir.
      if (d.estado === "error" || !d.estado) return setEstado((e) => (e === "ok" ? e : "error"));
      if (d.estado !== "ok") epoca.current++;
      setEspacio(d.estado === "ok" ? d.espacio ?? null : null);
      setEstado(d.estado);
    } catch {
      if (actual()) setEstado((e) => (e === "ok" ? e : "error"));
    } finally {
      if (controlador.current === ctrl) controlador.current = null;
    }
  }, [base]);

  useEffect(() => {
    montado.current = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial
    void cargar();
    // Al volver de un cuestionario (otra pestaña o «atrás») se actualiza lo pendiente.
    const alVolver = () => document.visibilityState === "visible" && void cargar();
    const alMostrar = (e: PageTransitionEvent) => e.persisted && void cargar();
    document.addEventListener("visibilitychange", alVolver);
    window.addEventListener("pageshow", alMostrar);
    return () => {
      montado.current = false;
      invalidar();
      document.removeEventListener("visibilitychange", alVolver);
      window.removeEventListener("pageshow", alMostrar);
    };
  }, [cargar, invalidar]);

  const enviar = (cuerpo: object) =>
    fetch(base, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo) });

  const entrar = async (codigo: string, recordar: boolean) => {
    if (!montado.current || fase.current === "entrando" || fase.current === "cerrando") return;
    invalidar();
    const n = epoca.current;
    fase.current = "entrando";
    setError("");
    try {
      const d = (await enviar({ accion: "entrar", codigo, recordar }).then((r) => r.json())) as { estado?: Estado; error?: string };
      if (!montado.current || n !== epoca.current) return;
      if (d.estado === "ok") {
        fase.current = "normal";
        setEstado("cargando");
        await cargar();
      } else {
        fase.current = "bloqueada";
        if (d.estado === "codigo" || !d.estado) setError(d.error ?? "No se pudo entrar.");
        else if (d.estado === "error") setError(d.error ?? "No se pudo entrar. Inténtalo de nuevo.");
        else setEstado(d.estado);
      }
    } catch {
      if (!montado.current || n !== epoca.current) return;
      fase.current = "bloqueada";
      setError("Sin conexión. Inténtalo de nuevo.");
    }
  };

  const salir = async () => {
    if (!montado.current || fase.current === "cerrando") return;
    invalidar();
    const n = epoca.current;
    fase.current = "cerrando";
    setEspacio(null);
    setError("");
    setAviso("");
    setEstado("cerrando");
    try {
      const res = await enviar({ accion: "salir" });
      const d = (await res.json().catch(() => null)) as { estado?: Estado } | null;
      if (!montado.current || n !== epoca.current) return;
      if (!res.ok || d?.estado !== "codigo") throw new Error();
      fase.current = "bloqueada";
      setEstado("codigo");
    } catch {
      if (!montado.current || n !== epoca.current) return;
      // La cookie puede seguir activa: nunca volver a consultar ni mostrar datos
      // automáticamente. Permitir reintentar el cierre sin exponer el expediente.
      fase.current = "bloqueada";
      setEstado("salida_error");
    }
  };

  /** Cambia en pantalla de inmediato; si no se guarda, vuelve a como estaba. */
  const cambiar = async (aplicar: (e: Espacio) => Espacio, deshacer: (e: Espacio) => Espacio, cuerpo: object) => {
    const n = epoca.current;
    if (!vigente(n)) return;
    setAviso("");
    setEspacio((e) => e && aplicar(e));
    try {
      const res = await enviar(cuerpo);
      if (!vigente(n)) return;
      if (res.status === 401) return void cargar();
      if (!res.ok) throw new Error();
    } catch {
      if (!vigente(n)) return;
      setEspacio((e) => e && deshacer(e));
      setAviso("No se guardó el cambio. Revisa tu conexión e inténtalo de nuevo.");
    }
  };
  const ponerTarea = (id: string, hecha: boolean) => (e: Espacio) => ({ ...e, tareas: e.tareas.map((t) => (t.id === id ? { ...t, hecha } : t)) });
  const ponerAsignacion = (id: string, c: Partial<AsignacionEspacio>) => (e: Espacio) => ({
    ...e,
    asignaciones: e.asignaciones.map((a) => (a.id === id ? { ...a, ...c } : a)),
  });

  const guardarRegistro = async (cuerpo: object) => {
    const n = epoca.current;
    const cerrada = { error: "Tu sesión se cerró. Entra otra vez con tu código." };
    if (!vigente(n)) return cerrada;
    try {
      const res = await enviar({ accion: "registro", ...cuerpo });
      const d = (await res.json().catch(() => ({}))) as { error?: string; riesgo?: boolean };
      if (!vigente(n)) return cerrada;
      if (res.status === 401) return { error: "Tu sesión se cerró y esto no se guardó. Copia lo que escribiste, recarga la página y entra otra vez con tu código." };
      return res.ok ? { riesgo: d.riesgo === true } : { error: d.error ?? "No se pudo guardar. Inténtalo de nuevo." };
    } catch {
      return { error: "Sin conexión: no se guardó. Inténtalo de nuevo sin cerrar la página." };
    }
  };

  const valorarMeta = async (cuerpo: { id: string; fecha: string; valor: number }) => {
    const n = epoca.current;
    if (!vigente(n)) return "Tu sesión se cerró. Entra otra vez con tu código.";
    try {
      const res = await enviar({ accion: "meta", ...cuerpo });
      if (!vigente(n)) return "Tu sesión se cerró. Entra otra vez con tu código.";
      if (res.status === 401) {
        void cargar();
        return "Tu sesión se cerró. Entra otra vez con tu código.";
      }
      if (!res.ok) return ((await res.json().catch(() => ({}))) as { error?: string }).error ?? "No se pudo guardar. Inténtalo de nuevo.";
      await cargar();
      return null;
    } catch {
      return "Sin conexión: no se guardó. Inténtalo de nuevo.";
    }
  };

  const mensaje = MENSAJES[estado];
  const vacio = espacio && !espacio.tareas.length && !espacio.metas.length && !espacio.evaluaciones.length && !espacio.asignaciones.length && !espacio.registros.activos.length;

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <div className="mx-auto grid w-full max-w-2xl gap-4 px-4 py-6 sm:py-10">
        <div className="flex items-center justify-between gap-3 text-sm font-semibold text-slate-600">
          <span className="flex items-center gap-2">
            <HeartPulse aria-hidden className="h-5 w-5 text-emerald-700" />
            Ps. Juan J. Reyes
          </span>
          {estado === "ok" ? (
            <button className="inline-flex min-h-11 items-center gap-1.5 px-2 hover:text-slate-900" onClick={() => void salir()} type="button">
              <LogOut aria-hidden className="h-4 w-4" />
              Salir
            </button>
          ) : null}
        </div>

        {estado === "cargando" ? <p className="py-10 text-center text-sm text-slate-500" role="status">Cargando…</p> : null}
        {estado === "cerrando" ? <p className="py-10 text-center text-sm text-slate-500" role="status">Cerrando sesión…</p> : null}
        {estado === "codigo" ? <Entrada error={error} onEntrar={entrar} /> : null}
        {mensaje ? (
          <div className="grid justify-items-center gap-3 rounded-2xl border border-slate-200 bg-white p-8 text-center">
            <h1 className="text-lg font-semibold">{mensaje[0]}</h1>
            <p className="text-sm leading-6 text-slate-600">{mensaje[1]}</p>
            {estado === "error" ? <button className={CLARO} onClick={() => void cargar()} type="button">Reintentar</button> : null}
            {estado === "salida_error" ? <button className={CLARO} onClick={() => void salir()} type="button">Reintentar cierre</button> : null}
          </div>
        ) : null}

        {estado === "ok" && espacio ? (
          <>
            <h1 className="text-2xl font-semibold">{espacio.nombre ? `Hola, ${espacio.nombre}` : "Hola"}</h1>
            {aviso ? <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800" role="alert">{aviso}</p> : null}

            <Tarjeta icono={CalendarDays} titulo="Tu próxima cita">
              {espacio.citaNoDisponible ? (
                <div className="grid justify-items-start gap-3 text-sm text-slate-600" role="status">
                  No se pudo verificar tu próxima cita. Inténtalo de nuevo.
                  <button className={CLARO} onClick={() => void cargar()} type="button">Consultar de nuevo</button>
                </div>
              ) : espacio.cita ? (
                <div className="grid gap-1 text-sm leading-6 text-slate-700">
                  <p className="text-lg font-semibold text-slate-900 first-letter:uppercase">{espacio.cita.fecha}</p>
                  <p>
                    {espacio.cita.hora}
                    {espacio.cita.modalidad ? ` · ${espacio.cita.modalidad === "virtual" ? "Virtual" : "Presencial"}` : ""}
                  </p>
                  {espacio.cita.direccion ? <p>{espacio.cita.direccion}</p> : null}
                  <div className="mt-2 flex flex-wrap gap-2">
                    {espacio.cita.enlace ? <a className={CLARO} href={espacio.cita.enlace}>Agregar a mi calendario</a> : null}
                    {espacio.cita.mapsUrl ? <a className={CLARO} href={espacio.cita.mapsUrl} rel="noopener noreferrer" target="_blank">Ver en el mapa</a> : null}
                  </div>
                </div>
              ) : (
                <div className="grid justify-items-start gap-3 text-sm text-slate-600">
                  No tienes una cita agendada.
                  <a className={CLARO} href="/agendar">Agendar una cita</a>
                </div>
              )}
            </Tarjeta>

            {espacio.registros.activos.length ? (
              <RegistrosEspacio
                activos={espacio.registros.activos}
                base={base}
                crisis={crisis}
                guardar={guardarRegistro}
                onGuardado={() => void cargar()}
                recientes={espacio.registros.recientes}
              />
            ) : null}

            {espacio.tareas.length ? (
              <Tarjeta icono={Check} titulo="Tus tareas">
                <ul className="grid gap-1">
                  {espacio.tareas.map((t) => (
                    <li key={t.id}>
                      <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl px-1 py-2.5 hover:bg-slate-50">
                        <input
                          checked={t.hecha}
                          className="mt-0.5 h-5 w-5 shrink-0 accent-emerald-700"
                          onChange={() => void cambiar(ponerTarea(t.id, !t.hecha), ponerTarea(t.id, t.hecha), { accion: "tarea", id: t.id, valor: !t.hecha })}
                          type="checkbox"
                        />
                        <span className={`min-w-0 break-words text-sm leading-6 ${t.hecha ? "text-slate-500 line-through" : "text-slate-800"}`}>{t.texto}</span>
                      </label>
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-xs text-slate-500">Lo que marques lo verá tu psicólogo y lo conversarán en la sesión.</p>
              </Tarjeta>
            ) : null}

            {espacio.metas.length ? (
              <Tarjeta icono={Target} titulo="Tus metas">
                <MetasEspacio metas={espacio.metas} valorar={valorarMeta} />
              </Tarjeta>
            ) : null}

            {espacio.evaluaciones.length ? (
              <Tarjeta icono={ClipboardList} titulo="Cuestionarios por responder">
                <ul className="grid gap-3">
                  {espacio.evaluaciones.map((e) => (
                    <li className="flex flex-wrap items-center justify-between gap-2" key={e.token}>
                      <span className="min-w-0 break-words text-sm text-slate-800">
                        {e.titulo}
                        {e.para ? <span className="block text-xs text-slate-500">Para: {e.para}</span> : null}
                      </span>
                      <a className={VERDE} href={`/evaluacion/${e.token}`}>{e.empezada ? "Continuar" : "Responder"}</a>
                    </li>
                  ))}
                </ul>
              </Tarjeta>
            ) : null}

            {espacio.asignaciones.length ? (
              <Tarjeta icono={BookOpen} titulo="Lecturas y materiales">
                <ul>
                  {espacio.asignaciones.map((a) => (
                    <Asignacion
                      item={a}
                      key={a.id}
                      onAbrir={() => {
                        if (a.vista) return;
                        setEspacio((e) => e && ponerAsignacion(a.id, { vista: true })(e));
                        // El archivo lo registra el servidor al abrirlo.
                        if (a.tipo !== "archivo") void enviar({ accion: "vista", id: a.id }).catch(() => undefined);
                      }}
                      onCompletar={() =>
                        void cambiar(ponerAsignacion(a.id, { completada: !a.completada }), ponerAsignacion(a.id, { completada: a.completada }), {
                          accion: "completada",
                          id: a.id,
                          valor: !a.completada,
                        })
                      }
                      urlArchivo={`${base}/archivo?id=${a.id}`}
                    />
                  ))}
                </ul>
              </Tarjeta>
            ) : null}

            {vacio ? <p className="text-center text-sm text-slate-500">Por ahora no tienes nada pendiente.</p> : null}
          </>
        ) : null}

        <aside className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm leading-6 text-amber-950">
          <p className="flex items-start gap-2 font-semibold">
            <LifeBuoy aria-hidden className="mt-0.5 h-5 w-5 shrink-0" />
            Este espacio no es un canal de emergencias: nadie lo revisa en el momento.
          </p>
          <details className="mt-2">
            <summary className="min-h-8 cursor-pointer font-semibold underline underline-offset-2">Necesito ayuda ahora</summary>
            <ul className="mt-2 grid list-disc gap-1 pl-5">
              {crisis.map((c) => <li key={c}>{c}</li>)}
            </ul>
          </details>
        </aside>
      </div>
    </main>
  );
}
