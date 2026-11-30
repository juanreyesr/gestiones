"use client";

import {
  CalendarCheck2,
  Download,
  Pin,
  PinOff,
  Settings2,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ModalPortal } from "@/components/modal-portal";
import { type Aspirante, practicaDe } from "@/lib/cas/aspirantes";
import {
  type Asignacion,
  type AspiranteHorario,
  CAPACIDAD_ESPACIOS,
  CAPACIDAD_PRACTICANTES,
  CLINICAS,
  JORNADAS,
  MODALIDADES,
  type ModalidadId,
  TURNOS,
  type TurnoId,
  asignarManual,
  borrarNoFijas,
  cambiarFijo,
  estadoSemana,
  etiquetaTurno,
  exportarHorarioExcel,
  fetchAsignaciones,
  guardarOrganizacion,
  guardarPreferencias,
  organizarHorarios,
  quitarAsignacion,
} from "@/lib/cas/horarios";
import { AZUL, BTN_AZUL, BTN_BORDE, CAMPO_BASE } from "./estilos-admin";

type Incluir = "activos" | "aceptados";

// Fondo de cada práctica en la cuadrícula, para distinguir 4.º y 5.º de un vistazo.
const COLOR_PRACTICA: Record<string, string> = {
  consejeria_cuarto: "bg-[#00247B]/8 text-[#00247B]",
  profesional_quinto: "bg-[#9FD140]/25 text-[#3F6610]",
};

const DIAS = TURNOS.reduce<{ dia: string; nombre: string; turnos: number }[]>(
  (acc, t) => {
    const ultimo = acc[acc.length - 1];
    if (ultimo && ultimo.dia === t.dia) ultimo.turnos += 1;
    else acc.push({ dia: t.dia, nombre: t.diaNombre, turnos: 1 });
    return acc;
  },
  [],
);

/**
 * Horarios de práctica del CAS (interno: solo en /admin). Organiza a los
 * aspirantes en los 11 turnos × 6 clínicas por orden de inscripción, permite
 * ajustar a mano (las asignaciones a mano quedan fijas) y exportar a Excel.
 */
export function HorariosCas({
  aspirantes,
  fuente,
  onPreferenciasGuardadas,
  orden,
}: {
  aspirantes: Aspirante[];
  fuente: string;
  onPreferenciasGuardadas: () => void;
  orden: Map<string, number>;
}) {
  const [asignaciones, setAsignaciones] = useState<Asignacion[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const [faltaTabla, setFaltaTabla] = useState(false);
  const [vistaPrevia, setVistaPrevia] = useState(false);
  const [incluir, setIncluir] = useState<Incluir>("activos");
  const [sinEspacio, setSinEspacio] = useState<
    { aspiranteId: string; motivo: string }[]
  >([]);
  const [aviso, setAviso] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [celda, setCelda] = useState<{
    turno: TurnoId;
    clinica: number;
  } | null>(null);
  const [preferencias, setPreferencias] = useState<AspiranteHorario | null>(
    null,
  );

  const porId = useMemo(
    () => new Map(aspirantes.map((a) => [a.id, a as AspiranteHorario])),
    [aspirantes],
  );

  // Candidatos en orden de prioridad (número de inscripción menor primero).
  const candidatos = useMemo(
    () =>
      (aspirantes as AspiranteHorario[])
        .filter((a) =>
          incluir === "aceptados"
            ? a.estado === "aceptado"
            : a.estado !== "no_continua",
        )
        .sort((x, y) => (orden.get(x.id) ?? 0) - (orden.get(y.id) ?? 0)),
    [aspirantes, incluir, orden],
  );

  const cargar = useCallback(async () => {
    setCargando(true);
    const res = await fetchAsignaciones();
    setAsignaciones(res.data);
    setFaltaTabla(res.faltaTabla);
    setError(res.faltaTabla ? "" : (res.error ?? ""));
    setVistaPrevia(false);
    setCargando(false);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial de los horarios
    void cargar();
  }, [cargar]);

  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(""), 5000);
    return () => clearTimeout(t);
  }, [aviso]);

  const porAspirante = useMemo(() => {
    const mapa = new Map<string, Asignacion[]>();
    for (const a of asignaciones)
      mapa.set(a.aspirante_id, [...(mapa.get(a.aspirante_id) ?? []), a]);
    return mapa;
  }, [asignaciones]);

  const completos = candidatos.filter(
    (a) => (porAspirante.get(a.id)?.length ?? 0) >= 2,
  ).length;
  const incompletos = candidatos.filter(
    (a) => (porAspirante.get(a.id)?.length ?? 0) === 1,
  ).length;
  const sinAsignar = candidatos.length - completos - incompletos;

  const organizar = async () => {
    const fijas = asignaciones.filter((a) => a.fijo);
    const resultado = organizarHorarios(candidatos, fijas);
    setSinEspacio(resultado.sinEspacio);
    const resumen =
      `Se organizó a ${new Set(resultado.nuevas.map((n) => n.aspirante_id)).size} estudiante(s)` +
      (resultado.sinEspacio.length
        ? `; ${resultado.sinEspacio.length} sin espacio.`
        : ".");

    if (faltaTabla) {
      // Sin la migración no se puede guardar: se muestra como vista previa.
      setAsignaciones([...fijas, ...resultado.nuevas]);
      setVistaPrevia(true);
      setAviso(`${resumen} Vista previa: aún no se puede guardar.`);
      return;
    }
    const automaticas = asignaciones.filter((a) => !a.fijo).length;
    if (
      automaticas > 0 &&
      !window.confirm(
        "Se reemplazarán las asignaciones automáticas actuales por una organización nueva. Las fijas (📌) se conservan. ¿Continuar?",
      )
    ) {
      return;
    }
    setOcupado(true);
    const { error: e } = await guardarOrganizacion(resultado.nuevas);
    setOcupado(false);
    if (e) {
      setError(e);
      return;
    }
    setAviso(resumen);
    await cargar();
  };

  const limpiar = async () => {
    if (
      !window.confirm(
        "Se borrarán las asignaciones automáticas. Las fijas (📌) se conservan. ¿Continuar?",
      )
    )
      return;
    setOcupado(true);
    const { error: e } = await borrarNoFijas();
    setOcupado(false);
    if (e) return setError(e);
    setSinEspacio([]);
    setAviso("Asignaciones automáticas borradas.");
    await cargar();
  };

  const exportar = () =>
    void exportarHorarioExcel(
      asignaciones,
      new Map(aspirantes.map((a) => [a.id, a])),
      orden,
    );

  const nombreCorto = (id: string) => {
    const a = porId.get(id);
    if (!a) return "—";
    const partes = a.nombre_completo.split(" ");
    return `${partes[0]} ${partes.length > 2 ? partes[partes.length - 2] : (partes[1] ?? "")}`.trim();
  };

  return (
    <div className="grid gap-5">
      {/* Reglas y capacidad */}
      <section className="grid gap-3 rounded-lg border border-slate-200 bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm font-bold" style={{ color: AZUL }}>
              Horarios de práctica · solo visible para la coordinación
            </p>
            <p className="mt-1 max-w-3xl text-xs leading-5 text-slate-500">
              Lunes a viernes: mañana {JORNADAS.m.horario} y tarde{" "}
              {JORNADAS.t.horario} (almuerzo de 12:00 a 13:00); sábado: mañana{" "}
              {JORNADAS.m.horario}. Cada turno tiene 4 sesiones de 50 minutos.
              Cada estudiante cumple 8 horas por semana: un día completo o dos
              medias jornadas. {CLINICAS.length} clínicas · {CAPACIDAD_ESPACIOS}{" "}
              espacios por semana · máximo {CAPACIDAD_PRACTICANTES}{" "}
              practicantes. Tiene prioridad el número de inscripción menor.
            </p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
          <Cifra etiqueta="Candidatos" valor={candidatos.length} />
          <Cifra color="#5E8F1A" etiqueta="Con 8 horas" valor={completos} />
          <Cifra color="#B7791F" etiqueta="Con 4 horas" valor={incompletos} />
          <Cifra color="#B42318" etiqueta="Sin horario" valor={sinAsignar} />
        </div>
        {candidatos.length > CAPACIDAD_PRACTICANTES ? (
          <p className="rounded-md border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900">
            Hay {candidatos.length} candidatos y caben {CAPACIDAD_PRACTICANTES}:
            los de número mayor quedarán sin espacio.
          </p>
        ) : null}
      </section>

      {faltaTabla ? (
        <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          Los horarios necesitan la migración 076. Mientras tanto puedes ver una{" "}
          <strong>vista previa</strong> de la organización automática, pero no
          guardarla ni ajustarla.
        </p>
      ) : null}
      {error ? (
        <p className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {error}
        </p>
      ) : null}

      {/* Acciones */}
      <section className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white p-3 sm:p-4">
        <select
          aria-label="Quiénes entran en la organización"
          className={`${CAMPO_BASE} w-full sm:w-auto`}
          onChange={(e) => setIncluir(e.target.value as Incluir)}
          value={incluir}
        >
          <option value="activos">Todos menos «No continúa»</option>
          <option value="aceptados">Solo «Aceptados»</option>
        </select>
        <button
          className={`${BTN_AZUL} w-full sm:w-auto`}
          disabled={ocupado || cargando}
          onClick={() => void organizar()}
          type="button"
        >
          <Sparkles className="h-4 w-4" />
          Organizar automáticamente
        </button>
        <button
          className={`${BTN_BORDE} w-full sm:w-auto`}
          disabled={ocupado || faltaTabla || asignaciones.every((a) => a.fijo)}
          onClick={() => void limpiar()}
          type="button"
        >
          <Trash2 className="h-4 w-4" />
          Borrar automáticas
        </button>
        <button
          className={`${BTN_BORDE} w-full sm:w-auto`}
          disabled={asignaciones.length === 0}
          onClick={exportar}
          type="button"
        >
          <Download className="h-4 w-4" />
          Excel
        </button>
        {aviso ? (
          <p className="w-full text-xs font-semibold text-[#5E8F1A]">{aviso}</p>
        ) : null}
        {vistaPrevia ? (
          <p className="w-full text-xs font-semibold text-amber-700">
            Vista previa sin guardar.
          </p>
        ) : null}
      </section>

      {/* Cuadrícula semanal */}
      <section className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full min-w-[980px] border-collapse text-xs">
          <thead>
            <tr className="bg-[#00247B] text-white">
              <th
                className="w-20 px-2 py-2 text-left font-semibold"
                rowSpan={2}
              >
                Clínica
              </th>
              {DIAS.map((d) => (
                <th
                  className="border-l border-white/20 px-2 py-1.5 font-semibold"
                  colSpan={d.turnos}
                  key={d.dia}
                >
                  {d.nombre}
                </th>
              ))}
            </tr>
            <tr className="bg-[#00247B]/90 text-[10px] text-white/85">
              {TURNOS.map((t) => (
                <th
                  className="border-l border-white/20 px-2 py-1 font-medium"
                  key={t.id}
                >
                  {JORNADAS[t.jornada].nombre}
                  <span className="block text-white/60">
                    {JORNADAS[t.jornada].horario}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {CLINICAS.map((c) => (
              <tr className="border-t border-slate-100" key={c}>
                <th className="bg-slate-50 px-2 py-2 text-left font-semibold text-slate-700">
                  Clínica {c}
                </th>
                {TURNOS.map((t) => {
                  const asig = asignaciones.find(
                    (a) => a.turno === t.id && a.clinica === c,
                  );
                  const asp = asig ? porId.get(asig.aspirante_id) : undefined;
                  return (
                    <td
                      className="border-l border-slate-100 p-1 align-top"
                      key={t.id}
                    >
                      <button
                        className={`flex h-12 w-full flex-col items-start justify-center rounded px-1.5 text-left transition ${
                          asig
                            ? `${COLOR_PRACTICA[asp?.practica ?? ""] ?? "bg-slate-100"} hover:ring-2 hover:ring-[#00247B]/30`
                            : "border border-dashed border-slate-200 text-slate-300 hover:border-[#00247B]/40 hover:text-[#00247B]"
                        }`}
                        disabled={faltaTabla || cargando}
                        onClick={() => setCelda({ turno: t.id, clinica: c })}
                        title={
                          asp
                            ? `${asp.nombre_completo} · ${practicaDe(asp.practica).nombre}`
                            : "Libre"
                        }
                        type="button"
                      >
                        {asig ? (
                          <>
                            <span className="flex w-full items-center gap-1 font-bold">
                              #{orden.get(asig.aspirante_id) ?? "?"}
                              {asig.fijo ? <Pin className="h-3 w-3" /> : null}
                            </span>
                            <span className="w-full truncate">
                              {nombreCorto(asig.aspirante_id)}
                            </span>
                          </>
                        ) : (
                          <span className="w-full text-center">Libre</span>
                        )}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        <div className="flex flex-wrap gap-3 border-t border-slate-100 px-3 py-2 text-[11px] text-slate-500">
          <span className="inline-flex items-center gap-1">
            <span className="h-3 w-3 rounded bg-[#00247B]/15" /> Consejería ·
            4.º
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-3 w-3 rounded bg-[#9FD140]/40" /> Profesional ·
            5.º
          </span>
          <span className="inline-flex items-center gap-1">
            <Pin className="h-3 w-3" /> Fija: la organización automática no la
            mueve
          </span>
          <span>Toca una celda para asignar, fijar o quitar.</span>
        </div>
      </section>

      {/* Lista por estudiante */}
      <section className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-3 py-2 font-semibold">Orden</th>
              <th className="px-3 py-2 font-semibold">Estudiante</th>
              <th className="px-3 py-2 font-semibold">Horario asignado</th>
              <th className="px-3 py-2 font-semibold">Preferencias</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {candidatos.map((a) => {
              const estado = estadoSemana(porAspirante.get(a.id) ?? []);
              const falta = sinEspacio.find((s) => s.aspiranteId === a.id);
              const marcados = a.turnos_disponibles?.length ?? 0;
              return (
                <tr className="align-top" key={a.id}>
                  <td className="px-3 py-2 font-bold" style={{ color: AZUL }}>
                    #{orden.get(a.id)}
                  </td>
                  <td className="px-3 py-2">
                    <p className="font-semibold text-slate-900">
                      {a.nombre_completo}
                    </p>
                    <p className="text-xs text-slate-500">
                      {practicaDe(a.practica).nombre}
                    </p>
                  </td>
                  <td className="px-3 py-2">
                    <p
                      className={
                        estado.completo ? "text-slate-800" : "text-slate-500"
                      }
                    >
                      {estado.texto}
                    </p>
                    {estado.aviso ? (
                      <p className="text-xs text-amber-700">{estado.aviso}</p>
                    ) : null}
                    {falta && !estado.completo ? (
                      <p className="text-xs text-red-700">{falta.motivo}</p>
                    ) : null}
                  </td>
                  <td className="px-3 py-2 text-xs text-slate-500">
                    {
                      MODALIDADES.find(
                        (m) => m.id === (a.modalidad ?? "indistinto"),
                      )?.nombre
                    }
                    <br />
                    {marcados > 0
                      ? `${marcados} turno(s) disponibles`
                      : "Disponible en todos"}
                  </td>
                  <td className="px-3 py-2 text-right">
                    <button
                      className="inline-flex items-center gap-1 rounded-md p-2 text-xs font-semibold text-slate-500 hover:bg-slate-100 hover:text-[#00247B]"
                      onClick={() => setPreferencias(a)}
                      type="button"
                    >
                      <Settings2 className="h-4 w-4" />
                      Disponibilidad
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      {celda ? (
        <ModalCelda
          asignacion={
            asignaciones.find(
              (a) => a.turno === celda.turno && a.clinica === celda.clinica,
            ) ?? null
          }
          candidatos={candidatos}
          celda={celda}
          fuente={fuente}
          onCerrar={() => setCelda(null)}
          onHecho={async (texto) => {
            setCelda(null);
            setAviso(texto);
            await cargar();
          }}
          orden={orden}
          porAspirante={porAspirante}
          porId={porId}
        />
      ) : null}

      {preferencias ? (
        <ModalPreferencias
          aspirante={preferencias}
          fuente={fuente}
          onCerrar={() => setPreferencias(null)}
          onGuardado={() => {
            setPreferencias(null);
            setAviso(
              "Disponibilidad guardada. Vuelve a organizar para aplicarla.",
            );
            onPreferenciasGuardadas();
          }}
          orden={orden}
        />
      ) : null}
    </div>
  );
}

function Cifra({
  color = AZUL,
  etiqueta,
  valor,
}: {
  color?: string;
  etiqueta: string;
  valor: number;
}) {
  return (
    <div className="rounded-md border border-slate-200 p-2">
      <p className="text-xl font-bold" style={{ color }}>
        {valor}
      </p>
      <p className="text-[11px] text-slate-500">{etiqueta}</p>
    </div>
  );
}

function Ventana({
  children,
  fuente,
  onCerrar,
  titulo,
}: {
  children: React.ReactNode;
  fuente: string;
  onCerrar: () => void;
  titulo: string;
}) {
  useEffect(() => {
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCerrar();
    };
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, [onCerrar]);
  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/70 p-4 py-8"
        onClick={onCerrar}
      >
        <div
          className={`${fuente} w-full max-w-lg overflow-hidden rounded-lg bg-white text-slate-800 shadow-2xl`}
          onClick={(e) => e.stopPropagation()}
        >
          <div
            className="flex items-center justify-between px-5 py-3"
            style={{ backgroundColor: AZUL }}
          >
            <h3 className="font-bold text-white">{titulo}</h3>
            <button
              aria-label="Cerrar"
              className="rounded p-1 text-white/80 hover:text-white"
              onClick={onCerrar}
              type="button"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          <div className="grid gap-4 p-5">{children}</div>
        </div>
      </div>
    </ModalPortal>
  );
}

function ModalCelda({
  asignacion,
  candidatos,
  celda,
  fuente,
  onCerrar,
  onHecho,
  orden,
  porAspirante,
  porId,
}: {
  asignacion: Asignacion | null;
  candidatos: AspiranteHorario[];
  celda: { turno: TurnoId; clinica: number };
  fuente: string;
  onCerrar: () => void;
  onHecho: (texto: string) => void;
  orden: Map<string, number>;
  porAspirante: Map<string, Asignacion[]>;
  porId: Map<string, AspiranteHorario>;
}) {
  const [elegido, setElegido] = useState("");
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const titulo = `${etiquetaTurno(celda.turno)} · Clínica ${celda.clinica}`;

  const correr = async (
    accion: () => Promise<{ error: string | null }>,
    texto: string,
  ) => {
    setOcupado(true);
    const { error: e } = await accion();
    setOcupado(false);
    if (e) return setError(e);
    onHecho(texto);
  };

  if (asignacion) {
    const a = porId.get(asignacion.aspirante_id);
    return (
      <Ventana fuente={fuente} onCerrar={onCerrar} titulo={titulo}>
        <div>
          <p className="text-lg font-bold" style={{ color: AZUL }}>
            #{orden.get(asignacion.aspirante_id)} {a?.nombre_completo ?? "—"}
          </p>
          <p className="text-sm text-slate-500">
            {a ? practicaDe(a.practica).nombre : ""}
          </p>
          <p className="mt-2 text-sm text-slate-600">
            {
              estadoSemana(porAspirante.get(asignacion.aspirante_id) ?? [])
                .texto
            }
          </p>
        </div>
        {error ? (
          <p className="rounded-md border border-red-200 bg-red-50 p-2 text-sm text-red-800">
            {error}
          </p>
        ) : null}
        <div className="flex flex-wrap justify-end gap-2">
          <button
            className={BTN_BORDE}
            disabled={ocupado}
            onClick={() =>
              void correr(
                () => cambiarFijo(asignacion.id!, !asignacion.fijo),
                asignacion.fijo
                  ? "Asignación liberada: la organización automática podrá moverla."
                  : "Asignación fijada.",
              )
            }
            type="button"
          >
            {asignacion.fijo ? (
              <PinOff className="h-4 w-4" />
            ) : (
              <Pin className="h-4 w-4" />
            )}
            {asignacion.fijo ? "Soltar (ya no fija)" : "Fijar aquí"}
          </button>
          <button
            className="inline-flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm font-semibold text-red-800 hover:border-red-400 disabled:opacity-60"
            disabled={ocupado}
            onClick={() =>
              void correr(
                () => quitarAsignacion(asignacion.id!),
                "Asignación quitada.",
              )
            }
            type="button"
          >
            <Trash2 className="h-4 w-4" />
            Quitar de este turno
          </button>
        </div>
      </Ventana>
    );
  }

  // Celda libre: elegir a quién asignar (primero quienes aún no completan sus 8 horas).
  const opciones = candidatos
    .filter(
      (a) =>
        !(porAspirante.get(a.id) ?? []).some((x) => x.turno === celda.turno),
    )
    .map((a) => ({ a, horas: (porAspirante.get(a.id)?.length ?? 0) * 4 }))
    .sort(
      (x, y) =>
        Number(x.horas >= 8) - Number(y.horas >= 8) ||
        (orden.get(x.a.id) ?? 0) - (orden.get(y.a.id) ?? 0),
    );
  const seleccion = opciones.find((o) => o.a.id === elegido);

  return (
    <Ventana fuente={fuente} onCerrar={onCerrar} titulo={titulo}>
      <p className="text-sm text-slate-600">
        Celda libre. Elige a quién asignar aquí; la asignación queda{" "}
        <strong>fija</strong> (la organización automática la respeta).
      </p>
      <select
        className={`${CAMPO_BASE} w-full`}
        onChange={(e) => setElegido(e.target.value)}
        value={elegido}
      >
        <option value="">Selecciona un estudiante</option>
        {opciones.map(({ a, horas }) => (
          <option key={a.id} value={a.id}>
            #{orden.get(a.id)} {a.nombre_completo} · {horas} h asignadas
          </option>
        ))}
      </select>
      {seleccion && seleccion.horas >= 8 ? (
        <p className="text-xs text-amber-700">
          Ya tiene 8 horas: con esta asignación pasaría a {seleccion.horas + 4}.
        </p>
      ) : null}
      {error ? (
        <p className="rounded-md border border-red-200 bg-red-50 p-2 text-sm text-red-800">
          {error}
        </p>
      ) : null}
      <div className="flex justify-end">
        <button
          className={BTN_AZUL}
          disabled={!elegido || ocupado}
          onClick={() =>
            void correr(
              () => asignarManual(elegido, celda.turno, celda.clinica),
              "Asignación guardada (fija).",
            )
          }
          type="button"
        >
          <CalendarCheck2 className="h-4 w-4" />
          Asignar aquí
        </button>
      </div>
    </Ventana>
  );
}

function ModalPreferencias({
  aspirante,
  fuente,
  onCerrar,
  onGuardado,
  orden,
}: {
  aspirante: AspiranteHorario;
  fuente: string;
  onCerrar: () => void;
  onGuardado: () => void;
  orden: Map<string, number>;
}) {
  const [turnos, setTurnos] = useState<Set<string>>(
    new Set(aspirante.turnos_disponibles ?? []),
  );
  const [modalidad, setModalidad] = useState<ModalidadId>(
    aspirante.modalidad ?? "indistinto",
  );
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);

  const alternar = (id: string) =>
    setTurnos((actual) => {
      const nuevo = new Set(actual);
      if (nuevo.has(id)) nuevo.delete(id);
      else nuevo.add(id);
      return nuevo;
    });

  const guardar = async () => {
    setOcupado(true);
    const lista = TURNOS.map((t) => t.id).filter((id) => turnos.has(id));
    const { error: e } = await guardarPreferencias(
      aspirante.id,
      lista.length ? lista : null,
      modalidad,
    );
    setOcupado(false);
    if (e) return setError(e);
    onGuardado();
  };

  return (
    <Ventana
      fuente={fuente}
      onCerrar={onCerrar}
      titulo={`Disponibilidad · #${orden.get(aspirante.id)} ${aspirante.nombre_completo}`}
    >
      {aspirante.disponibilidad ? (
        <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-sm text-slate-600">
          <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
            Lo que escribió en el formulario
          </p>
          <p className="mt-1 whitespace-pre-line">{aspirante.disponibilidad}</p>
        </div>
      ) : null}

      <div>
        <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">
          Turnos en los que puede asistir
        </p>
        <div className="grid grid-cols-[auto_1fr_1fr] gap-1 text-sm">
          <span />
          <span className="text-center text-xs font-semibold text-slate-500">
            Mañana
          </span>
          <span className="text-center text-xs font-semibold text-slate-500">
            Tarde
          </span>
          {DIAS.map((d) => (
            <FilaDia
              alternar={alternar}
              dia={d.dia}
              key={d.dia}
              nombre={d.nombre}
              turnos={turnos}
            />
          ))}
        </div>
        <p className="mt-2 text-xs text-slate-500">
          Si no marcas ninguno, se le considera disponible en todos los turnos.
        </p>
      </div>

      <label className="grid gap-1.5">
        <span className="text-xs font-bold uppercase tracking-wide text-slate-500">
          Modalidad preferida
        </span>
        <select
          className={`${CAMPO_BASE} w-full`}
          onChange={(e) => setModalidad(e.target.value as ModalidadId)}
          value={modalidad}
        >
          {MODALIDADES.map((m) => (
            <option key={m.id} value={m.id}>
              {m.nombre}
            </option>
          ))}
        </select>
      </label>

      {error ? (
        <p className="rounded-md border border-red-200 bg-red-50 p-2 text-sm text-red-800">
          {error}
        </p>
      ) : null}
      <div className="flex justify-end gap-2">
        <button className={BTN_BORDE} onClick={onCerrar} type="button">
          Cancelar
        </button>
        <button
          className={BTN_AZUL}
          disabled={ocupado}
          onClick={() => void guardar()}
          type="button"
        >
          {ocupado ? "Guardando…" : "Guardar"}
        </button>
      </div>
    </Ventana>
  );
}

function FilaDia({
  alternar,
  dia,
  nombre,
  turnos,
}: {
  alternar: (id: string) => void;
  dia: string;
  nombre: string;
  turnos: Set<string>;
}) {
  const casilla = (jornada: "m" | "t") => {
    const id = `${dia}_${jornada}`;
    if (!TURNOS.some((t) => t.id === id))
      return <span className="text-center text-xs text-slate-300">—</span>;
    const activo = turnos.has(id);
    return (
      <button
        className={`rounded-md border px-2 py-1.5 text-xs font-semibold transition ${
          activo
            ? "border-[#00247B] bg-[#00247B] text-white"
            : "border-slate-200 text-slate-500 hover:border-[#00247B]/50"
        }`}
        onClick={() => alternar(id)}
        type="button"
      >
        {activo ? "Disponible" : "—"}
      </button>
    );
  };
  return (
    <>
      <span className="self-center pr-2 text-xs font-semibold text-slate-600">
        {nombre}
      </span>
      {casilla("m")}
      {casilla("t")}
    </>
  );
}
