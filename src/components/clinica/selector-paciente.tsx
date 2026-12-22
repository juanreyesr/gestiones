"use client";

import { Search, UserRound } from "lucide-react";
import { useMemo, useState } from "react";
import { coincideBusqueda } from "@/lib/clinica/buscar-paciente";
import type { PacienteRow } from "@/lib/clinica/types";

const MAXIMO = 8;

/** Elige un paciente escribiendo parte de su nombre o teléfono (primero los activos). */
export function SelectorPaciente({
  onChange,
  pacientes,
  value,
}: {
  onChange: (pacienteId: string) => void;
  pacientes: PacienteRow[];
  value: string;
}) {
  const [busqueda, setBusqueda] = useState("");
  const elegido = pacientes.find((paciente) => paciente.id === value);

  const resultados = useMemo(
    () =>
      pacientes
        .filter((paciente) => coincideBusqueda(paciente, busqueda))
        .sort((a, b) => Number(b.estado === "activo") - Number(a.estado === "activo") || a.nombre.localeCompare(b.nombre, "es")),
    [busqueda, pacientes]
  );

  if (elegido) {
    return (
      <div className="flex items-center justify-between gap-3 border border-emerald-300/40 bg-emerald-300/10 px-3 py-2">
        <span className="flex min-w-0 items-center gap-2 text-sm font-semibold text-white">
          <UserRound className="h-4 w-4 shrink-0 text-emerald-300" />
          <span className="truncate">{elegido.nombre}</span>
        </span>
        <button
          className="shrink-0 text-xs font-semibold text-emerald-200 hover:underline"
          onClick={() => {
            setBusqueda("");
            onChange("");
          }}
          type="button"
        >
          Cambiar
        </button>
      </div>
    );
  }

  return (
    <div className="grid gap-1.5">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
        <input
          aria-label="Buscar paciente"
          className="field pl-9"
          onChange={(event) => setBusqueda(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && busqueda.trim() && resultados.length === 1) {
              event.preventDefault();
              onChange(resultados[0].id);
            }
          }}
          placeholder="Escribe el nombre o el teléfono"
          value={busqueda}
        />
      </div>
      <ul className="max-h-52 overflow-y-auto border border-white/10">
        {resultados.slice(0, MAXIMO).map((paciente) => (
          <li key={paciente.id}>
            <button
              className="flex w-full items-center justify-between gap-2 border-b border-white/5 px-3 py-2.5 text-left text-sm text-slate-200 transition hover:bg-white/8"
              onClick={() => onChange(paciente.id)}
              type="button"
            >
              <span className="truncate">{paciente.nombre}</span>
              {paciente.estado !== "activo" ? (
                <span className="shrink-0 text-[11px] text-slate-500">{paciente.estado === "alta" ? "alta" : "inactivo"}</span>
              ) : null}
            </button>
          </li>
        ))}
        {resultados.length === 0 ? <li className="px-3 py-2.5 text-sm text-slate-400">Ningún paciente coincide.</li> : null}
        {resultados.length > MAXIMO ? (
          <li className="px-3 py-2 text-xs text-slate-500">y {resultados.length - MAXIMO} más: sigue escribiendo</li>
        ) : null}
      </ul>
    </div>
  );
}
