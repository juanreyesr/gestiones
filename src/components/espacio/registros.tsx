"use client";

import { CloudSun, LifeBuoy, Lightbulb, Moon, NotebookPen } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  CALIDAD_SUENO,
  duracion,
  fechaISO,
  minutosEnCama,
  sumarDias,
  validarRegistro,
  type DatosAnimo,
  type DatosPensamiento,
  type DatosSueno,
  type Registro,
  type TipoRegistro,
} from "@/lib/espacio/registros";
import { RecordatorioDiario } from "./recordatorio";

const BOTON = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition disabled:opacity-60";
const VERDE = `${BOTON} bg-emerald-700 text-white hover:bg-emerald-800`;
const CLARO = `${BOTON} border border-slate-300 bg-white text-slate-800 hover:border-slate-400`;
const CAMPO = "w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base text-slate-900";

const TIPOS: Record<TipoRegistro, { nombre: string; ayuda: string; icono: typeof Moon }> = {
  animo: { nombre: "Cómo estuvo mi día", ayuda: "Una vez al día, menos de un minuto.", icono: CloudSun },
  sueno: { nombre: "Cómo dormí", ayuda: "Por la mañana, poco después de levantarte.", icono: Moon },
  pensamiento: { nombre: "Un pensamiento que me afectó", ayuda: "Cuando notes que algo te cambió el ánimo.", icono: Lightbulb },
};
const dia = (fecha: string) => new Intl.DateTimeFormat("es-GT", { weekday: "short", day: "numeric", month: "short" }).format(new Date(`${fecha}T12:00:00`));

type Guardar = (cuerpo: { id: string; tipo: TipoRegistro; fecha: string; datos: unknown }) => Promise<{ error?: string; riesgo?: boolean }>;

function Campo({ ayuda, children, etiqueta }: { ayuda?: string; children: ReactNode; etiqueta: string }) {
  return (
    <label className="grid content-start gap-1.5 text-sm font-medium text-slate-800">
      <span>
        {etiqueta}
        {ayuda ? <span className="block text-xs font-normal text-slate-500">{ayuda}</span> : null}
      </span>
      {children}
    </label>
  );
}

/** Números para tocar. Sin valor inicial: una respuesta ya marcada influye en lo que se contesta. */
export function Escala({ etiqueta, extremos, onChange, valor }: { etiqueta: string; extremos: [string, string]; onChange: (n: number) => void; valor: number | null }) {
  return (
    <fieldset className="grid gap-1.5">
      <legend className="mb-1.5 text-sm font-medium text-slate-800">{etiqueta}</legend>
      <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-11">
        {Array.from({ length: 11 }, (_, n) => (
          <label
            className={`flex min-h-11 cursor-pointer items-center justify-center rounded-lg border text-sm font-semibold has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-emerald-700 ${
              valor === n ? "border-emerald-700 bg-emerald-700 text-white" : "border-slate-300 bg-white text-slate-700 hover:border-slate-400"
            }`}
            key={n}
          >
            <input aria-label={`${etiqueta} ${n}`} checked={valor === n} className="sr-only" name={etiqueta} onChange={() => onChange(n)} type="radio" />
            {n}
          </label>
        ))}
      </div>
      <p className="flex justify-between gap-3 text-xs text-slate-500">
        <span>0 = {extremos[0]}</span>
        <span className="text-right">10 = {extremos[1]}</span>
      </p>
    </fieldset>
  );
}

function CamposAnimo({ d, poner }: { d: Partial<DatosAnimo>; poner: (c: Partial<DatosAnimo>) => void }) {
  return (
    <>
      <Escala etiqueta="¿Cómo estuvo tu ánimo?" extremos={["muy mal", "muy bien"]} onChange={(animo) => poner({ animo })} valor={d.animo ?? null} />
      <Escala etiqueta="¿Cuánta ansiedad o tensión sentiste?" extremos={["nada", "muchísima"]} onChange={(ansiedad) => poner({ ansiedad })} valor={d.ansiedad ?? null} />
      <Campo etiqueta="¿Qué influyó? (opcional)">
        <textarea className={CAMPO} maxLength={1000} onChange={(e) => poner({ nota: e.target.value })} rows={2} value={d.nota ?? ""} />
      </Campo>
    </>
  );
}

function CamposSueno({ d, poner }: { d: Partial<DatosSueno>; poner: (c: Partial<DatosSueno>) => void }) {
  const hora = (clave: "dormir" | "despertar" | "levantarse", etiqueta: string) => (
    <Campo etiqueta={etiqueta}>
      <input className={CAMPO} onChange={(e) => poner({ [clave]: e.target.value })} type="time" value={d[clave] ?? ""} />
    </Campo>
  );
  const numero = (clave: "latencia" | "despertares" | "despierto", etiqueta: string) => (
    <Campo etiqueta={etiqueta}>
      <input
        className={CAMPO}
        inputMode="numeric"
        maxLength={3}
        onChange={(e) => {
          const limpio = e.target.value.replace(/\D/g, "");
          poner({ [clave]: limpio === "" ? undefined : Number(limpio) });
        }}
        value={d[clave] ?? ""}
      />
    </Campo>
  );
  return (
    <>
      <p className="text-xs text-slate-500">No hace falta mirar el reloj en la noche: basta con un cálculo aproximado.</p>
      {hora("dormir", "¿A qué hora intentaste dormirte?")}
      {numero("latencia", "¿Cuántos minutos tardaste en dormirte?")}
      <div className="grid items-end gap-4 sm:grid-cols-2">
        {numero("despertares", "¿Cuántas veces despertaste en la noche?")}
        {numero("despierto", "En total, ¿cuántos minutos pasaste sin dormir en la noche?")}
        {hora("despertar", "¿A qué hora despertaste por última vez?")}
        {hora("levantarse", "¿A qué hora te levantaste de la cama?")}
      </div>
      {d.dormir && d.levantarse ? <p className="text-sm text-slate-600">Entre una hora y la otra: {duracion(minutosEnCama({ dormir: d.dormir, levantarse: d.levantarse }))}. Si no cuadra, revisa a. m. y p. m.</p> : null}
      <Campo etiqueta="¿Cómo dormiste?">
        <select className={CAMPO} onChange={(e) => poner({ calidad: Number(e.target.value) || undefined })} value={d.calidad ?? ""}>
          <option value="">Elegir…</option>
          {CALIDAD_SUENO.map((c, i) => <option key={c} value={i + 1}>{c}</option>)}
        </select>
      </Campo>
      <Campo etiqueta="¿Algo que influyó? (opcional)">
        <textarea className={CAMPO} maxLength={1000} onChange={(e) => poner({ nota: e.target.value })} rows={2} value={d.nota ?? ""} />
      </Campo>
    </>
  );
}

function CamposPensamiento({ d, poner }: { d: Partial<DatosPensamiento>; poner: (c: Partial<DatosPensamiento>) => void }) {
  const parrafo = (clave: "situacion" | "pensamiento" | "aFavor" | "enContra" | "alternativa", etiqueta: string, ayuda?: string) => (
    <Campo ayuda={ayuda} etiqueta={etiqueta}>
      <textarea className={CAMPO} maxLength={2000} onChange={(e) => poner({ [clave]: e.target.value })} rows={2} value={d[clave] ?? ""} />
    </Campo>
  );
  return (
    <>
      {parrafo("situacion", "¿Qué pasó?", "Dónde estabas, con quién, qué ocurrió.")}
      {parrafo("pensamiento", "¿Qué pasó por tu mente?", "La frase tal como te cruzó. Por ejemplo: «Seguro se enojó conmigo».")}
      <Campo etiqueta="¿Qué sentiste?">
        <input className={CAMPO} maxLength={200} onChange={(e) => poner({ emocion: e.target.value })} placeholder="Tristeza, miedo, enojo…" value={d.emocion ?? ""} />
      </Campo>
      <Escala etiqueta="¿Qué tan fuerte fue?" extremos={["nada", "lo más fuerte"]} onChange={(intensidad) => poner({ intensidad })} valor={d.intensidad ?? null} />
      <details className="rounded-xl border border-slate-200 p-3" open={Boolean(d.aFavor || d.enContra || d.alternativa) || undefined}>
        <summary className="min-h-8 cursor-pointer text-sm font-semibold text-emerald-800">Si puedes, da un paso más (opcional)</summary>
        <div className="mt-3 grid gap-4">
          {parrafo("aFavor", "¿Qué hechos apoyan ese pensamiento?")}
          {parrafo("enContra", "¿Qué hechos no encajan con él?")}
          {parrafo("alternativa", "¿Cómo lo verías de una forma más equilibrada?")}
          <Escala etiqueta="Ahora, ¿qué tan fuerte es lo que sientes?" extremos={["nada", "lo más fuerte"]} onChange={(intensidadDespues) => poner({ intensidadDespues })} valor={d.intensidadDespues ?? null} />
        </div>
      </details>
    </>
  );
}

function Formulario({ guardar, onCerrar, onGuardado, recientes, tipo }: { guardar: Guardar; onCerrar: () => void; onGuardado: (riesgo: boolean) => void; recientes: Registro[]; tipo: TipoRegistro }) {
  const [hoy] = useState(() => fechaISO(new Date()));
  const delDia = (f: string) => (tipo === "pensamiento" ? undefined : recientes.find((r) => r.tipo === tipo && r.fecha === f));
  const [fecha, setFecha] = useState(hoy);
  const [id] = useState(() => crypto.randomUUID());
  const [datos, setDatos] = useState<Record<string, unknown>>(() => ({ ...delDia(hoy)?.datos }));
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);
  const existente = delDia(fecha);
  const poner = (c: object) => {
    setError("");
    setDatos((d) => ({ ...d, ...c }));
  };

  const cambiarFecha = (f: string) => {
    setFecha(f);
    // Un día ya anotado se corrige; uno sin anotar conserva lo que se estaba escribiendo, salvo que fuera del otro día.
    const otro = delDia(f);
    if (otro) setDatos({ ...otro.datos });
    else if (existente) setDatos({});
  };
  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    const v = validarRegistro(tipo, datos);
    if (!v.registro) return setError(v.error);
    setError("");
    setGuardando(true);
    const r = await guardar({ id, tipo, fecha, datos: v.registro.datos });
    setGuardando(false);
    if (r.error) setError(r.error);
    else onGuardado(r.riesgo === true);
  };

  return (
    <form className="mt-3 grid gap-5" data-testid={`form-${tipo}`} onSubmit={enviar}>
      <Campo etiqueta="¿De qué día?">
        <select className={CAMPO} onChange={(e) => cambiarFecha(e.target.value)} value={fecha}>
          <option value={hoy}>{tipo === "sueno" ? "Anoche (desperté hoy)" : "Hoy"}</option>
          <option value={sumarDias(hoy, -1)}>{tipo === "sueno" ? "La noche anterior (desperté ayer)" : "Ayer"}</option>
        </select>
      </Campo>
      {tipo === "animo" ? <CamposAnimo d={datos} poner={poner} /> : tipo === "sueno" ? <CamposSueno d={datos} poner={poner} /> : <CamposPensamiento d={datos} poner={poner} />}
      {error ? <p className="text-sm text-red-700" role="alert">{error}</p> : null}
      <div className="flex flex-wrap gap-2">
        <button className={VERDE} disabled={guardando} type="submit">{guardando ? "Guardando…" : existente ? "Guardar cambios" : "Guardar"}</button>
        <button className={CLARO} disabled={guardando} onClick={onCerrar} type="button">Cancelar</button>
      </div>
    </form>
  );
}

const resumen = (r: Registro) =>
  r.tipo === "animo"
    ? `Ánimo ${r.datos.animo}/10 · ansiedad ${r.datos.ansiedad}/10`
    : r.tipo === "sueno"
      ? `Dormí: ${CALIDAD_SUENO[r.datos.calidad - 1].toLowerCase()} · ${r.datos.dormir} a ${r.datos.levantarse}`
      : r.datos.pensamiento;

/** Registros que activó el terapeuta. Lo escrito vive solo en la página hasta guardarlo. */
export function RegistrosEspacio({ activos, base, crisis, guardar, onGuardado, recientes }: { activos: TipoRegistro[]; base: string; crisis: readonly string[]; guardar: Guardar; onGuardado: () => void; recientes: Registro[] }) {
  const [abierto, setAbierto] = useState<TipoRegistro | null>(null);
  const [mensaje, setMensaje] = useState<"" | "listo" | "apoyo">("");
  const apoyo = useRef<HTMLDivElement>(null);
  const hoy = fechaISO(new Date());

  useEffect(() => {
    if (mensaje !== "apoyo") return;
    apoyo.current?.focus();
    apoyo.current?.scrollIntoView({ block: "center" });
  }, [mensaje]);

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6" data-testid="registros">
      <h2 className="mb-3 flex items-center gap-2 text-base font-semibold text-slate-900">
        <NotebookPen aria-hidden className="h-5 w-5 text-emerald-700" />
        Mis registros
      </h2>
      {mensaje === "apoyo" ? (
        <div className="mb-4 grid gap-2 rounded-xl border-2 border-amber-400 bg-amber-50 p-4 text-sm leading-6 text-amber-950" ref={apoyo} role="alert" tabIndex={-1}>
          <p className="flex items-start gap-2 text-base font-semibold">
            <LifeBuoy aria-hidden className="mt-0.5 h-5 w-5 shrink-0" />
            Gracias por escribirlo. No tienes que pasar por esto a solas.
          </p>
          <p>Quedó guardado, pero tu psicólogo puede tardar en leerlo. Si estás en peligro o piensas en hacerte daño, busca ayuda ahora:</p>
          <ul className="grid list-disc gap-1 pl-5">{crisis.map((c) => <li key={c}>{c}</li>)}</ul>
        </div>
      ) : mensaje === "listo" ? (
        <p className="mb-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900" role="status">Guardado. Lo conversarán en la sesión.</p>
      ) : null}
      <ul>
        {activos.map((tipo) => {
          const { ayuda, icono: Icono, nombre } = TIPOS[tipo];
          const deHoy = tipo !== "pensamiento" && recientes.some((r) => r.tipo === tipo && r.fecha === hoy);
          return (
            <li className="border-t border-slate-200 py-4 first:border-0 first:pt-0 last:pb-0" key={tipo}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="flex min-w-0 items-start gap-3">
                  <Icono aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-slate-500" />
                  <span className="min-w-0 text-sm">
                    <span className="block font-semibold text-slate-900">{nombre}</span>
                    <span className="text-slate-600">{deHoy ? "Ya anotaste lo de hoy." : ayuda}</span>
                  </span>
                </span>
                {abierto === tipo ? null : (
                  <button
                    aria-label={`${deHoy ? "Corregir" : "Anotar"}: ${nombre}`}
                    className={deHoy ? CLARO : VERDE}
                    // Cambiar de registro borraría lo que se está escribiendo.
                    disabled={abierto !== null}
                    onClick={() => {
                      setMensaje("");
                      setAbierto(tipo);
                    }}
                    type="button"
                  >
                    {deHoy ? "Corregir" : "Anotar"}
                  </button>
                )}
              </div>
              {abierto === tipo ? (
                <Formulario
                  guardar={guardar}
                  onCerrar={() => setAbierto(null)}
                  onGuardado={(riesgo) => {
                    setAbierto(null);
                    setMensaje(riesgo ? "apoyo" : "listo");
                    onGuardado();
                  }}
                  recientes={recientes}
                  tipo={tipo}
                />
              ) : null}
            </li>
          );
        })}
      </ul>
      {recientes.length ? (
        <details className="mt-4 border-t border-slate-200 pt-3">
          <summary className="min-h-8 cursor-pointer text-sm font-semibold text-slate-700">Lo que anoté en las últimas dos semanas</summary>
          <ul className="mt-2 grid gap-2 text-sm text-slate-700">
            {[...recientes].sort((a, b) => b.fecha.localeCompare(a.fecha)).map((r) => (
              <li className="break-words" key={r.id}>
                <span className="font-semibold text-slate-900 first-letter:uppercase">{dia(r.fecha)}</span> · {resumen(r)}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      <RecordatorioDiario base={base} />
      <p className="mt-3 text-xs text-slate-500">Lo lee tu psicólogo para preparar la sesión, no en el momento.</p>
    </section>
  );
}
