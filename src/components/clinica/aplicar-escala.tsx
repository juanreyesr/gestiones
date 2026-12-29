"use client";

import { Save } from "lucide-react";
import { useState } from "react";
import { EscalaPregunta } from "@/components/evaluaciones/escala-pregunta";
import type { PacienteRow } from "@/lib/clinica/types";
import { ESCALAS, itemVisible, opcionesDeItem, RELACIONES_CUIDADOR, type EscalaId } from "@/lib/evaluaciones/escalas/catalogo";
import { avanceEscala, faltantesEscala, validarEscala } from "@/lib/evaluaciones/escalas/codigo";
import { guardarRespuestaTerapeuta } from "@/lib/evaluaciones/evaluaciones";
import { BTN_ACCENT, BTN_GHOST, Field, SectionCard } from "./ui";

/**
 * El terapeuta aplica una escala en el panel: lee las preguntas y marca lo que responde la persona.
 * Lo no guardado vive solo en la memoria de la página (es información clínica); al guardar queda
 * como respuesta del expediente, igual que si hubiera llegado por enlace.
 */
export function AplicarEscala({
  id,
  onCancelar,
  onGuardada,
  paciente,
}: {
  id: EscalaId;
  onCancelar: () => void;
  onGuardada: (respuestaId: string | null) => void;
  paciente: PacienteRow;
}) {
  const e = ESCALAS[id];
  const cuidador = e.responde === "cuidador";
  const [items, setItems] = useState<(number | null)[]>(() => e.items.map(() => null));
  const [nombre, setNombre] = useState("");
  const [relacion, setRelacion] = useState("");
  const [comentario, setComentario] = useState("");
  const [faltan, setFaltan] = useState<ReadonlySet<number>>(new Set());
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);
  const avance = avanceEscala(id, { items, nombre, relacion, comentario });
  const hayAlgo = items.some((v) => v !== null) || Boolean(comentario.trim());

  const guardar = async () => {
    if (guardando) return;
    const pendientes = faltantesEscala(id, items);
    if (pendientes.length) {
      setFaltan(new Set(pendientes));
      setError(`Falta${pendientes.length === 1 ? "" : "n"} ${pendientes.length} respuesta${pendientes.length === 1 ? "" : "s"}. Están marcadas en rojo.`);
      document.getElementById(`ap-it${pendientes[0]}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    if (cuidador && (!nombre.trim() || !relacion)) return setError("Indica quién dio la información y su relación.");
    const v = validarEscala(id, { items, nombre, relacion, comentario, autor: "terapeuta" }, { permitirAutor: true });
    if (!v.ok) return setError(v.error);
    setError("");
    setGuardando(true);
    const r = await guardarRespuestaTerapeuta(
      paciente.id,
      id,
      { ...v.datos, enviado: new Date().toISOString() },
      cuidador ? nombre.trim() : paciente.nombre,
      cuidador ? relacion : "Paciente"
    );
    setGuardando(false);
    if (r.error) return setError(`No se pudo guardar: ${r.error}. Tus marcas siguen aquí; intenta de nuevo.`);
    onGuardada(r.id);
  };

  return (
    <SectionCard title={`Aplicar ${e.sigla}`}>
      <div className="grid gap-4" data-testid="aplicar-escala">
        <div>
          <p className="text-sm font-semibold text-white">{e.nombre}</p>
          <p className="mt-1 text-xs leading-5 text-slate-400">
            {e.mide}. {e.minutos}. Lee cada pregunta y marca lo que responda {cuidador ? "el padre, la madre o el docente" : "la persona"}. Se guarda al final, no antes.
          </p>
        </div>
        <div className="grid gap-4 rounded-2xl bg-white p-4 text-slate-800">
          <div className="rounded-r-xl border-l-4 border-teal-600 bg-teal-50 p-3 text-sm leading-6 text-slate-700">{e.instruccion}</div>
          {e.items.map((texto, i) =>
            itemVisible(id, items, i) ? (
              <EscalaPregunta
                falta={faltan.has(i)}
                id={`ap-it${i}`}
                key={i}
                numero={i + 1}
                onElegir={(v) => {
                  setItems((prev) => prev.map((x, j) => (j === i ? v : x)));
                  setFaltan((prev) => new Set([...prev].filter((x) => x !== i)));
                }}
                opciones={opcionesDeItem(e, i)}
                texto={texto}
                valor={items[i]}
              />
            ) : null
          )}
        </div>
        {cuidador ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Quién dio la información">
              <input className="field" maxLength={120} onChange={(ev) => setNombre(ev.target.value)} value={nombre} />
            </Field>
            <Field label="Relación">
              <select className="field" onChange={(ev) => setRelacion(ev.target.value)} value={relacion}>
                <option value="">Selecciona…</option>
                {RELACIONES_CUIDADOR.map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </select>
            </Field>
          </div>
        ) : null}
        <Field label="Observaciones (opcional)">
          <textarea className="field min-h-20 resize-y" maxLength={2000} onChange={(ev) => setComentario(ev.target.value)} value={comentario} />
        </Field>
        {error ? (
          <p className="text-sm text-red-300" role="alert">
            {error}
          </p>
        ) : null}
        <div className="flex flex-wrap items-center gap-2">
          <button className={BTN_ACCENT} disabled={guardando} onClick={() => void guardar()} type="button">
            <Save className="h-4 w-4" />
            {guardando ? "Guardando…" : "Guardar y ver resultado"}
          </button>
          <button
            className={BTN_GHOST}
            disabled={guardando}
            onClick={() => {
              if (!hayAlgo || window.confirm("¿Salir sin guardar? Se perderá lo que marcaste.")) onCancelar();
            }}
            type="button"
          >
            Cancelar
          </button>
          <span className="text-xs text-slate-400">
            {avance.respondidas} de {avance.total} respondidas
          </span>
        </div>
      </div>
    </SectionCard>
  );
}
