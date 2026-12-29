"use client";

import { useCallback, useState } from "react";
import { ESCALAS, itemVisible, opcionesDeItem, RELACIONES_CUIDADOR, type EscalaId } from "@/lib/evaluaciones/escalas/catalogo";
import { avanceEscala, faltantesEscala, type EscalaBorrador } from "@/lib/evaluaciones/escalas/codigo";
import { EscalaPregunta } from "./escala-pregunta";
import { AvisoFalloEnvio, BarraGuardado, PantallaCerrada, PantallaEnviada, PieEnvio, useFormularioEvaluacion } from "./formulario-comun";

/** Formulario público de cualquier escala publicada (sin calificación: quien responde no ve puntuaciones). */
export function EscalaForm({ borradorInicial, id, token }: { borradorInicial: EscalaBorrador | null; id: EscalaId; token: string }) {
  const e = ESCALAS[id];
  const tu = e.trato === "tu";
  const cuidador = e.responde === "cuidador";
  const [items, setItems] = useState<(number | null)[]>(() => borradorInicial?.items ?? e.items.map(() => null));
  const [nombre, setNombre] = useState(borradorInicial?.nombre ?? "");
  const [relacion, setRelacion] = useState(borradorInicial?.relacion ?? "");
  const [comentario, setComentario] = useState(borradorInicial?.comentario ?? "");
  const [continua] = useState(() => Boolean(borradorInicial?.items.some((v) => v !== null)));

  const borrador = useCallback((): EscalaBorrador => ({ items, nombre, relacion, comentario }), [items, nombre, relacion, comentario]);
  const { error, enviar: enviarRespuesta, faltan, fase, guardado, marcarFaltantes, quitarFalta } = useFormularioEvaluacion({ borrador, token });
  const { respondidas, total } = avanceEscala(id, borrador());

  const enviar = async () => {
    if (fase === "enviando") return;
    const faltantes = [
      ...(cuidador && !nombre.trim() ? ["nombre"] : []),
      ...(cuidador && !relacion ? ["relacion"] : []),
      ...faltantesEscala(id, items).map((i) => `it${i}`),
    ];
    if (marcarFaltantes(faltantes, "Faltan respuestas. Las marcamos en rojo.")) return;
    await enviarRespuesta(borrador());
  };

  if (fase === "enviado")
    return <PantallaEnviada mensaje={`¡Gracias por responder! ${tu ? "Tu" : "Su"} psicólogo revisará las respuestas y las comentará en la próxima sesión.`} testId="escala-gracias" trato={e.trato} />;
  if (fase === "cerrado") return <PantallaCerrada testId="escala-cerrado" trato={e.trato} />;

  const marco = (clave: string) => (faltan.has(clave) ? "border-red-300 bg-red-50/60" : "border-transparent");
  return (
    <div className="grid gap-5">
      <BarraGuardado continua={continua} guardado={guardado} respondidas={respondidas} testId="escala-guardado" total={total} trato={e.trato} />
      {fase === "fallo-envio" ? <AvisoFalloEnvio onReintentar={() => void enviar()} trato={e.trato} /> : null}

      <div>
        <h1 className="text-2xl font-semibold leading-tight text-slate-900 sm:text-3xl">{e.tituloPublico}</h1>
        <p className="mt-2 text-sm text-slate-500">
          Tiempo aproximado: {e.minutos}. {tu ? "Puedes" : "Puede"} cerrar la página y continuar después con el mismo enlace.
        </p>
      </div>
      <div className="rounded-r-xl border-l-4 border-teal-600 bg-teal-50 p-4 text-sm leading-6 text-slate-700">{e.instruccion}</div>

      {cuidador ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={`grid gap-1.5 rounded-lg border p-1 ${marco("nombre")}`} id="ea-nombre">
            <span className="text-xs font-semibold uppercase text-slate-500">Nombre de quien responde</span>
            <input
              className="field-light"
              maxLength={120}
              onChange={(ev) => {
                setNombre(ev.target.value);
                quitarFalta("nombre");
              }}
              value={nombre}
            />
          </label>
          <label className={`grid gap-1.5 rounded-lg border p-1 ${marco("relacion")}`} id="ea-relacion">
            <span className="text-xs font-semibold uppercase text-slate-500">Relación con el niño, niña o adolescente</span>
            <select
              className="field-light"
              onChange={(ev) => {
                setRelacion(ev.target.value);
                quitarFalta("relacion");
              }}
              value={relacion}
            >
              <option value="">Seleccione…</option>
              {RELACIONES_CUIDADOR.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
          </label>
        </div>
      ) : null}

      <div className="grid gap-2">
        {e.items.map((texto, i) =>
          itemVisible(id, items, i) ? (
            <EscalaPregunta
              falta={faltan.has(`it${i}`)}
              id={`ea-it${i}`}
              key={i}
              numero={i + 1}
              onElegir={(v) => {
                setItems((prev) => prev.map((x, j) => (j === i ? v : x)));
                quitarFalta(`it${i}`);
              }}
              opciones={opcionesDeItem(e, i)}
              texto={texto}
              valor={items[i]}
            />
          ) : null
        )}
      </div>

      <label className="grid gap-1.5">
        <span className="text-sm font-medium text-slate-700">¿{tu ? "Quieres" : "Quiere"} agregar algo más? (opcional)</span>
        <textarea className="field-light min-h-24 resize-y" maxLength={2000} onChange={(ev) => setComentario(ev.target.value)} value={comentario} />
      </label>

      <PieEnvio error={error} fase={fase} onEnviar={() => void enviar()} />
      <p className="text-center text-[11px] leading-4 text-slate-400">{e.fuente}</p>
    </div>
  );
}
