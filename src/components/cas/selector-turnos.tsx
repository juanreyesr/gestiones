"use client";

import { Info } from "lucide-react";
import { JORNADAS, MODALIDADES, type ModalidadId, TURNOS } from "@/lib/cas/horarios";
import { AZUL } from "./marco-cas";

type Jornada = "completa" | "m" | "t";

const DIAS = TURNOS.reduce<{ dia: string; nombre: string; jornadas: ("m" | "t")[] }[]>((acc, t) => {
  const ultimo = acc[acc.length - 1];
  if (ultimo && ultimo.dia === t.dia) ultimo.jornadas.push(t.jornada);
  else acc.push({ dia: t.dia, nombre: t.diaNombre, jornadas: [t.jornada] });
  return acc;
}, []);

/**
 * Selección de días y jornadas de práctica (formulario público y «mis datos»).
 * Al marcar un día queda «Jornada completa» por defecto; se puede cambiar a
 * solo mañana o solo tarde. El sábado solo tiene mañana.
 */
export function SelectorTurnos({
  modalidad,
  onCambiarModalidad,
  onCambiarTurnos,
  turnos,
}: {
  modalidad: ModalidadId;
  onCambiarModalidad: (m: ModalidadId) => void;
  onCambiarTurnos: (t: string[]) => void;
  turnos: string[];
}) {
  const marcados = new Set(turnos);

  const jornadaDe = (dia: string, posibles: ("m" | "t")[]): Jornada | null => {
    const m = marcados.has(`${dia}_m`);
    const t = marcados.has(`${dia}_t`);
    if (posibles.length === 1) return m ? "m" : null;
    if (m && t) return "completa";
    if (m) return "m";
    if (t) return "t";
    return null;
  };

  const poner = (dia: string, posibles: ("m" | "t")[], jornada: Jornada | null) => {
    const sin = turnos.filter((id) => !id.startsWith(`${dia}_`));
    const nuevos =
      jornada === null ? [] : jornada === "completa" ? posibles.map((j) => `${dia}_${j}`) : [`${dia}_${jornada}`];
    onCambiarTurnos(TURNOS.map((x) => x.id).filter((id) => [...sin, ...nuevos].includes(id)));
  };

  return (
    <div className="grid gap-4">
      <div className="flex gap-2 rounded-md border border-[#00247B]/15 bg-[#00247B]/5 p-3 text-xs leading-5 text-slate-600">
        <Info className="mt-0.5 h-4 w-4 shrink-0" style={{ color: AZUL }} />
        <p>
          Horario del CAS: lunes a viernes, mañana {JORNADAS.m.horario} y tarde {JORNADAS.t.horario}; sábado, mañana{" "}
          {JORNADAS.m.horario}. Sesiones de 50 minutos. Debes cumplir <strong>8 horas por semana</strong>: un día
          completo o dos medias jornadas. Marca <strong>todos</strong> los días en que podrías asistir: así hay más
          posibilidades de encontrarte espacio.
        </p>
      </div>

      <div className="grid gap-2">
        {DIAS.map(({ dia, jornadas, nombre }) => {
          const actual = jornadaDe(dia, jornadas);
          const opciones: { id: Jornada; texto: string }[] =
            jornadas.length === 1
              ? [{ id: "m", texto: `Mañana · ${JORNADAS.m.horario}` }]
              : [
                  { id: "completa", texto: "Jornada completa" },
                  { id: "m", texto: "Solo mañana" },
                  { id: "t", texto: "Solo tarde" },
                ];
          return (
            <div
              className={`rounded-md border p-2.5 transition ${actual ? "border-[#00247B] bg-[#00247B]/5" : "border-slate-200"}`}
              key={dia}
            >
              <label className="flex cursor-pointer items-center gap-3">
                <input
                  checked={actual !== null}
                  className="h-5 w-5 accent-[#00247B]"
                  onChange={(e) => poner(dia, jornadas, e.target.checked ? (jornadas.length === 1 ? "m" : "completa") : null)}
                  type="checkbox"
                />
                <span className="font-semibold text-slate-800">{nombre}</span>
                {!actual ? <span className="text-xs text-slate-400">No disponible</span> : null}
              </label>
              {actual && opciones.length > 1 ? (
                <div className="mt-2 grid grid-cols-3 gap-1.5 pl-8">
                  {opciones.map((o) => (
                    <button
                      className={`rounded-md border px-2 py-1.5 text-xs font-semibold transition ${
                        actual === o.id
                          ? "border-[#00247B] bg-[#00247B] text-white"
                          : "border-slate-300 bg-white text-slate-600 hover:border-[#00247B]/60"
                      }`}
                      key={o.id}
                      onClick={() => poner(dia, jornadas, o.id)}
                      type="button"
                    >
                      {o.texto}
                    </button>
                  ))}
                </div>
              ) : null}
              {actual && opciones.length === 1 ? (
                <p className="mt-1 pl-8 text-xs text-slate-500">{opciones[0].texto}</p>
              ) : null}
            </div>
          );
        })}
      </div>

      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-semibold text-slate-700">¿Cómo prefieres cumplir tus 8 horas?</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {MODALIDADES.map((m) => (
            <label
              className={`flex cursor-pointer items-center gap-2 rounded-md border p-2.5 text-sm transition ${
                modalidad === m.id ? "border-[#00247B] bg-[#00247B]/5 font-semibold text-slate-900" : "border-slate-200 text-slate-600"
              }`}
              key={m.id}
            >
              <input
                checked={modalidad === m.id}
                className="accent-[#00247B]"
                name="modalidad"
                onChange={() => onCambiarModalidad(m.id)}
                type="radio"
              />
              {m.id === "indistinto" ? "Me da igual" : m.nombre}
            </label>
          ))}
        </div>
      </fieldset>
    </div>
  );
}

/** Aviso obligatorio: elegir turnos no asegura el horario. */
export function AvisoNoGarantiza() {
  return (
    <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-xs leading-5 text-amber-900">
      <strong>Importante:</strong> los días y jornadas que selecciones son una <strong>referencia</strong> y no
      aseguran tu horario de práctica. La asignación final la hace la coordinación según la disponibilidad de clínicas,
      el orden de inscripción y otros factores.
    </p>
  );
}
