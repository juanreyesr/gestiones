"use client";

import { useMemo, useState } from "react";
import type { PacienteRow } from "@/lib/clinica/types";
import { ESCALAS, type EscalaId } from "@/lib/evaluaciones/escalas/catalogo";
import { datosEscalaGuardados } from "@/lib/evaluaciones/escalas/codigo";
import { informeEscalaHtml, type AplicacionEscala } from "@/lib/evaluaciones/escalas/informe-html";
import { areasEscala, informePacienteEscala, opcionesPorDefectoEscala, tieneInformePaciente } from "@/lib/evaluaciones/escalas/informe-paciente";
import type { EvaluacionRespuestaRow } from "@/lib/evaluaciones/evaluaciones";
import { InformeFrame } from "./informe-frame";
import { InformePacientePanel, PROFESIONAL_INFORME } from "./informe-paciente-panel";
import { NotasPrivadas } from "./notas-privadas";

const fechaDe = (r: EvaluacionRespuestaRow) => r.fecha ?? r.createdAt.slice(0, 10);
const orden = (r: EvaluacionRespuestaRow) => fechaDe(r) + r.createdAt;

/** Aplicaciones anteriores que se muestran en la tabla de evolución. */
const MAX_ANTERIORES = 3;

/** Informe de cualquier escala publicada: puntuaciones, evolución y, si aplica, informe para el paciente. */
export function InformeEscala({
  actual,
  id,
  paciente,
  respuestas,
}: {
  actual: EvaluacionRespuestaRow;
  id: EscalaId;
  paciente: PacienteRow;
  respuestas: EvaluacionRespuestaRow[];
}) {
  const [notasPrivadas, setNotasPrivadas] = useState("");
  const datos = useMemo(() => datosEscalaGuardados(id, actual.datos), [actual, id]);
  // Solo se compara lo comparable: en las escalas de cuidadores, la misma relación (madre con madre, docente con docente).
  const anteriores = useMemo(
    () =>
      respuestas
        .filter((r) => r.instrumento === id && r.id !== actual.id && orden(r) < orden(actual))
        .filter((r) => ESCALAS[id].responde === "paciente" || r.respondienteRelacion === actual.respondienteRelacion)
        .sort((a, b) => orden(a).localeCompare(orden(b)))
        .flatMap((r): AplicacionEscala[] => {
          const d = datosEscalaGuardados(id, r.datos);
          return d ? [{ datos: d, nombre: r.respondienteNombre, relacion: r.respondienteRelacion, fecha: fechaDe(r) }] : [];
        })
        .slice(-MAX_ANTERIORES),
    [respuestas, actual, id]
  );

  if (!datos) return <p className="text-sm text-red-200">Esta respuesta no tiene un formato válido para calificar.</p>;
  const html = informeEscalaHtml({ datos, nombre: actual.respondienteNombre, relacion: actual.respondienteRelacion, fecha: fechaDe(actual) }, anteriores, notasPrivadas);

  return (
    <div className="grid gap-4">
      <NotasPrivadas onCambio={setNotasPrivadas} pacienteId={paciente.id} respuestaId={actual.id} />
      <InformeFrame html={html} textoBoton="Descargar PDF (informe profesional)" titulo={`Informe ${ESCALAS[id].sigla}`} />
      {tieneInformePaciente(id) ? (
        <InformePacientePanel
          areas={areasEscala(datos)}
          conAyuda={false}
          construir={(opciones, notas) =>
            informePacienteEscala(datos, opciones, { paciente: paciente.nombre, fechaAplicacion: fechaDe(actual), notas, profesional: PROFESIONAL_INFORME })
          }
          descripcion="Explica los resultados en palabras sencillas, sin etiquetas clínicas. Elige qué incluir, agrega tus comentarios y envíaselo si lo consideras útil."
          opcionesPorDefecto={opcionesPorDefectoEscala(datos)}
          paciente={paciente}
          placeholderNotas="Ej. Lo que vimos en sesión sobre esto fue… Esta semana le propongo…"
          respuestaId={actual.id}
        />
      ) : null}
    </div>
  );
}
