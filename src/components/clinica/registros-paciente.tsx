"use client";

import { AlertTriangle } from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type KeyboardEvent, type PointerEvent } from "react";
import { fetchRegistros, marcarRegistroAtendido, sinAtender, type RegistroRow } from "@/lib/clinica/registros";
import { formatoFechaCorta } from "@/lib/clinica/slots";
import { CALIDAD_SUENO, duracion, fechaISO, lineasResumen, metricasSueno, resumirRegistros, sumarDias } from "@/lib/espacio/registros";
import { abrirSeccion } from "./seccion-plegable";
import { BTN_GHOST, SectionCard } from "./ui";

const AZUL = "#338ced";
const NARANJA = "#e76624";
const RANGOS = [14, 30, 90];
const MAX_DIAS = 90;
const MINI = `${BTN_GHOST} !px-2.5 !py-1.5 text-xs`;

type Serie = { nombre: string; color: string };
/** Un día de la gráfica. `null`: no anotó ese día (se deja el hueco). */
type Dia = { fecha: string; valores: number[] | null; detalle: string[] };

/** Líneas (0 a 10) o columnas (horas) por día, con lectura al pasar el puntero, tocar o usar las flechas. */
function GraficaDiaria({ dias, etiqueta, forma, max, series, unidad }: { dias: Dia[]; etiqueta: string; forma: "lineas" | "columnas"; max: number; series: Serie[]; unidad: string }) {
  const [activo, setActivo] = useState<number | null>(null);
  const W = 520;
  const H = 170;
  const m = { izq: 30, der: 12, arr: 10, aba: 24 };
  const ancho = W - m.izq - m.der;
  const alto = H - m.arr - m.aba;
  const paso = ancho / dias.length;
  const x = (i: number) => m.izq + paso * (i + 0.5);
  const y = (v: number) => m.arr + alto - (v / max) * alto;
  const marcas = [0, max / 2, max];
  const fechas = [0, Math.floor((dias.length - 1) / 2), dias.length - 1];
  const corta = (f: string) => new Intl.DateTimeFormat("es-GT", { day: "numeric", month: "short" }).format(new Date(`${f}T12:00:00`));

  // Un hueco corta la línea: unir días sin datos inventaría una tendencia.
  const tramos = (s: number) => {
    const out: string[][] = [[]];
    dias.forEach((d, i) => (d.valores ? out[out.length - 1].push(`${x(i).toFixed(1)},${y(d.valores[s]).toFixed(1)}`) : out[out.length - 1].length && out.push([])));
    return out.filter((t) => t.length > 1);
  };
  const conDato = dias.flatMap((d, i) => (d.valores ? [i] : []));
  const mover = (e: PointerEvent<SVGSVGElement>) => {
    const caja = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - caja.left) / caja.width) * W;
    setActivo(conDato.reduce((a, b) => (Math.abs(x(b) - px) < Math.abs(x(a) - px) ? b : a), conDato[0]));
  };
  const teclas = (e: KeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const pos = activo === null ? conDato.length - 1 : conDato.indexOf(activo) + (e.key === "ArrowRight" ? 1 : -1);
    setActivo(conDato[Math.min(Math.max(pos, 0), conDato.length - 1)]);
  };
  const leido = activo === null ? undefined : dias[activo];
  const barra = Math.min(24, Math.max(2, paso - 2));
  const radio = dias.length > 45 ? 2.5 : dias.length > 14 ? 3 : 4;

  return (
    <figure className="grid min-w-0 gap-1">
      {series.length > 1 ? (
        <figcaption className="flex flex-wrap gap-x-4 text-xs text-slate-300">
          {series.map((s) => (
            <span className="flex items-center gap-1.5" key={s.nombre}>
              <span aria-hidden className="h-0.5 w-4" style={{ background: s.color }} />
              {s.nombre}
            </span>
          ))}
        </figcaption>
      ) : null}
      <svg
        aria-label={`${etiqueta}. Usa las flechas para leer cada día.`}
        className="h-auto w-full touch-pan-y"
        onBlur={() => setActivo(null)}
        onKeyDown={teclas}
        onPointerDown={mover}
        onPointerLeave={(e) => e.pointerType === "mouse" && setActivo(null)}
        onPointerMove={mover}
        role="img"
        tabIndex={0}
        viewBox={`0 0 ${W} ${H}`}
      >
        {marcas.map((v) => (
          <g key={v}>
            <line stroke="#334155" x1={m.izq} x2={W - m.der} y1={y(v)} y2={y(v)} />
            <text fill="#94a3b8" fontSize="10" textAnchor="end" x={m.izq - 6} y={y(v) + 3}>{v}{unidad}</text>
          </g>
        ))}
        {[...new Set(fechas)].map((i, k, l) => (
          <text fill="#94a3b8" fontSize="10" key={i} textAnchor={l.length > 1 && k === l.length - 1 ? "end" : k === 0 ? "start" : "middle"} x={l.length > 1 && k === l.length - 1 ? W - m.der : k === 0 ? m.izq : x(i)} y={H - 6}>
            {corta(dias[i].fecha)}
          </text>
        ))}
        {activo !== null ? <line stroke="#94a3b8" x1={x(activo)} x2={x(activo)} y1={m.arr} y2={m.arr + alto} /> : null}
        {forma === "columnas"
          ? conDato.map((i) => {
              const v = dias[i].valores![0];
              const h = Math.max(alto * (Math.min(v, max) / max), 1);
              const r = Math.min(4, barra / 2, h);
              const [x0, x1, y0, y1] = [x(i) - barra / 2, x(i) + barra / 2, m.arr + alto - h, m.arr + alto];
              return <path d={`M${x0},${y1}V${y0 + r}Q${x0},${y0} ${x0 + r},${y0}H${x1 - r}Q${x1},${y0} ${x1},${y0 + r}V${y1}Z`} fill={series[0].color} fillOpacity={activo === null || activo === i ? 1 : 0.55} key={i} />;
            })
          : series.map((s, k) => (
              <g key={s.nombre}>
                {tramos(k).map((t) => <polyline fill="none" key={t[0]} points={t.join(" ")} stroke={s.color} strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} />)}
                {conDato.map((i) => <circle cx={x(i)} cy={y(dias[i].valores![k])} fill={s.color} key={i} r={activo === i ? 4.5 : radio} stroke="#0f172a" strokeWidth={radio === 4 ? 2 : 0.75} />)}
              </g>
            ))}
      </svg>
      <p aria-live="polite" className="min-h-10 text-xs leading-5 text-slate-300">
        {leido ? (
          <>
            <strong className="text-white">{leido.detalle[0]}</strong> · {formatoFechaCorta(leido.fecha)}
            {leido.detalle.slice(1).filter(Boolean).map((t) => <span className="block break-words text-slate-400" key={t}>{t}</span>)}
          </>
        ) : (
          <span className="text-slate-500">Toca o recorre la gráfica para leer cada día.</span>
        )}
      </p>
    </figure>
  );
}

function Pensamiento({ r }: { r: RegistroRow & { tipo: "pensamiento" } }) {
  const d = r.datos;
  const extra = [["A favor", d.aFavor], ["En contra", d.enContra], ["Alternativa", d.alternativa]].filter(([, t]) => t);
  return (
    <li className="grid gap-1 border border-white/10 bg-white/4 p-3 text-sm leading-6 text-slate-200" data-testid="registro-pensamiento">
      <p className="text-xs text-slate-400">
        {formatoFechaCorta(r.fecha)} · {d.emocion} {d.intensidad}/10{d.intensidadDespues === null ? "" : ` → ${d.intensidadDespues}/10 al terminar`}
      </p>
      <p className="whitespace-pre-wrap break-words font-semibold text-white">«{d.pensamiento}»</p>
      <p className="whitespace-pre-wrap break-words">{d.situacion}</p>
      {extra.map(([n, t]) => <p className="whitespace-pre-wrap break-words" key={n}><span className="text-slate-400">{n}:</span> {t}</p>)}
    </li>
  );
}

const textoDe = (r: RegistroRow) => (r.tipo === "pensamiento" ? [r.datos.situacion, r.datos.pensamiento, r.datos.emocion, r.datos.aFavor, r.datos.enContra, r.datos.alternativa].filter(Boolean).join(" · ") : r.datos.nota);

/** Lo que el paciente anotó en «Mi espacio»: ánimo, sueño y pensamientos. No aparece si no ha anotado nada. */
export function RegistrosPaciente({ pacienteId }: { pacienteId: string }) {
  const [registros, setRegistros] = useState<RegistroRow[]>([]);
  const [error, setError] = useState("");
  const [rango, setRango] = useState(30);
  const [tabla, setTabla] = useState(false);
  const [verTodos, setVerTodos] = useState(false);
  const [ocupado, setOcupado] = useState(false);

  const cargar = useCallback(async () => {
    const r = await fetchRegistros(pacienteId, MAX_DIAS);
    setError(r.error ?? "");
    if (!r.error) setRegistros(r.data);
  }, [pacienteId]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial
    void cargar();
  }, [cargar]);

  const hoy = fechaISO(new Date());
  const { animo, pensamientos, sueno } = useMemo(() => {
    const desde = sumarDias(hoy, 1 - rango);
    const enRango = registros.filter((r) => r.fecha >= desde);
    const porDia = (tipo: "animo" | "sueno") => new Map(enRango.filter((r) => r.tipo === tipo).map((r) => [r.fecha, r]));
    const [a, s] = [porDia("animo"), porDia("sueno")];
    const dias = Array.from({ length: rango }, (_, i) => sumarDias(desde, i));
    return {
      animo: dias.map((fecha): Dia => {
        const r = a.get(fecha);
        if (r?.tipo !== "animo") return { fecha, valores: null, detalle: [] };
        return { fecha, valores: [r.datos.animo, r.datos.ansiedad], detalle: [`Ánimo ${r.datos.animo} · ansiedad ${r.datos.ansiedad}`, r.datos.nota] };
      }),
      sueno: dias.map((fecha): Dia => {
        const r = s.get(fecha);
        if (r?.tipo !== "sueno") return { fecha, valores: null, detalle: [] };
        const { dormido, eficiencia, enCama } = metricasSueno(r.datos);
        const d = r.datos;
        return {
          fecha,
          valores: [dormido / 60],
          detalle: [
            `${duracion(dormido)} dormido · eficiencia ${eficiencia} %`,
            `${d.dormir} a ${d.levantarse} (${duracion(enCama)}) · tardó ${d.latencia} min · despertó ${d.despertares} ${d.despertares === 1 ? "vez" : "veces"}, ${d.despierto} min · ${CALIDAD_SUENO[d.calidad - 1].toLowerCase()}`,
            d.nota,
          ],
        };
      }),
      pensamientos: enRango.filter((r): r is RegistroRow & { tipo: "pensamiento" } => r.tipo === "pensamiento"),
    };
  }, [hoy, rango, registros]);

  const alertas = registros.filter(sinAtender);
  const resumen = useMemo(() => resumirRegistros(registros, hoy), [hoy, registros]);
  if (!registros.length && !error) return null;

  const atender = async (r: RegistroRow) => {
    setOcupado(true);
    const { error: e } = await marcarRegistroAtendido(r);
    setOcupado(false);
    await cargar();
    if (e) setError(e);
  };
  const hay = (dias: Dia[]) => dias.some((d) => d.valores);
  const filas = [...animo.map((d) => ({ ...d, que: "Ánimo" })), ...sueno.map((d) => ({ ...d, que: "Sueño" }))].filter((d) => d.valores).sort((a, b) => b.fecha.localeCompare(a.fecha));

  return (
    <>
      {/* Fuera de la sección plegable: una señal de riesgo no puede quedar escondida. */}
      {alertas.length ? (
        <div className="grid gap-3 border border-red-400/50 bg-red-400/10 p-3 text-sm text-red-100" data-testid="alerta-registros" role="alert">
          <p className="flex items-start gap-2 font-semibold">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            Posible señal de riesgo en lo que escribió en «Mi espacio». Detección por palabras: lee el texto y valora.
          </p>
          {error ? <p className="font-semibold">{error}</p> : null}
          {alertas.map((r) => (
            <div className="flex flex-wrap items-start justify-between gap-2 border-t border-red-400/30 pt-2" key={r.id}>
              <span className="min-w-0 flex-1 break-words">
                <span className="block text-xs opacity-80">{formatoFechaCorta(r.fecha)} · «{r.alertas.join("» · «")}»</span>
                <span className="whitespace-pre-wrap">{textoDe(r) || "El paciente cambió el texto después."}</span>
              </span>
              <button className={MINI} disabled={ocupado} onClick={() => void atender(r)} type="button">Marcar como atendida</button>
            </div>
          ))}
          <button className="w-fit text-xs font-semibold underline" onClick={() => abrirSeccion("registros")} type="button">Ver sus registros</button>
        </div>
      ) : null}
      <SectionCard plegable={{ id: "registros", resumen: alertas.length ? "señal de riesgo sin atender" : (resumen && lineasResumen(resumen)[0]) || "sin anotaciones en 7 días" }} title="Registros del paciente">
        <div className="grid gap-5" data-testid="registros-paciente">
          {error && !alertas.length ? (
            <p className="flex flex-wrap items-center gap-3 text-sm text-red-200" role="alert">
              {error}
              <button className="font-semibold underline" onClick={() => void cargar()} type="button">Reintentar</button>
            </p>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            {RANGOS.map((n) => (
              <button aria-pressed={rango === n} className={`${MINI} ${rango === n ? "!border-emerald-300/60 !text-emerald-200" : ""}`} key={n} onClick={() => setRango(n)} type="button">{n} días</button>
            ))}
            <button aria-pressed={tabla} className={MINI} onClick={() => setTabla(!tabla)} type="button">{tabla ? "Ver gráficas" : "Ver tabla"}</button>
          </div>
          {resumen ? (
            <div className="text-sm leading-6 text-slate-200">
              <p className="text-xs font-semibold uppercase text-slate-400">Últimos 7 días</p>
              {lineasResumen(resumen).map((l) => <p key={l}>{l}</p>)}
            </div>
          ) : null}
          {tabla ? (
            <div className="max-h-96 overflow-auto">
              <table className="w-full text-left text-sm text-slate-200">
                <thead className="text-xs text-slate-400"><tr><th className="py-1 pr-3">Fecha</th><th className="pr-3">Registro</th><th>Detalle</th></tr></thead>
                <tbody>
                  {filas.map((d) => (
                    <tr className="border-t border-white/10 align-top" key={d.que + d.fecha}>
                      <td className="whitespace-nowrap py-1.5 pr-3">{formatoFechaCorta(d.fecha)}</td>
                      <td className="py-1.5 pr-3">{d.que}</td>
                      <td className="break-words py-1.5">{d.detalle.filter(Boolean).join(" · ")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <>
              {hay(animo) ? (
                <div>
                  <h4 className="mb-1 text-sm font-semibold text-white">Ánimo y ansiedad (0 a 10)</h4>
                  <GraficaDiaria dias={animo} etiqueta="Ánimo y ansiedad por día" forma="lineas" key={`a${rango}`} max={10} series={[{ nombre: "Ánimo", color: AZUL }, { nombre: "Ansiedad", color: NARANJA }]} unidad="" />
                </div>
              ) : null}
              {hay(sueno) ? (
                <div>
                  <h4 className="mb-1 text-sm font-semibold text-white">Horas dormidas</h4>
                  <GraficaDiaria dias={sueno} etiqueta="Horas dormidas por noche" forma="columnas" key={`s${rango}`} max={Math.max(12, Math.ceil(Math.max(...sueno.map((d) => d.valores?.[0] ?? 0)) / 2) * 2)} series={[{ nombre: "Horas dormidas", color: AZUL }]} unidad=" h" />
                </div>
              ) : null}
            </>
          )}
          {pensamientos.length ? (
            <div className="grid gap-2">
              <h4 className="text-sm font-semibold text-white">Pensamientos ({pensamientos.length})</h4>
              <ul className="grid gap-2">{(verTodos ? pensamientos : pensamientos.slice(0, 5)).map((r) => <Pensamiento key={r.id} r={r} />)}</ul>
              {pensamientos.length > 5 ? <button className={`${MINI} w-fit`} onClick={() => setVerTodos(!verTodos)} type="button">{verTodos ? "Ver menos" : `Ver los ${pensamientos.length}`}</button> : null}
            </div>
          ) : null}
          {!hay(animo) && !hay(sueno) && !pensamientos.length && !error ? <p className="text-sm text-slate-400">No anotó nada en este período.</p> : null}
        </div>
      </SectionCard>
    </>
  );
}
