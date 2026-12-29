/** Informe profesional de una escala publicada (HTML autónomo, imprimible). Solo panel. */
import { calificarEscala, cambioEscala } from "./calificacion";
import { ESCALAS, itemVisible, opcionesDeItem } from "./catalogo";
import type { EscalaRespuesta } from "./codigo";

export type AplicacionEscala = { datos: EscalaRespuesta; nombre: string; relacion?: string | null; fecha: string };

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const fechaLarga = (iso: string) => {
  if (!/^\d{4}-\d{2}-\d{2}/.test(iso)) return iso || "—";
  const [a, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Date(a, m - 1, d).toLocaleDateString("es-GT", { day: "numeric", month: "long", year: "numeric" });
};
const COLOR = { bien: "#0d9488", leve: "#0ea5e9", atencion: "#d97706", alto: "#dc2626" } as const;

/** `anteriores`: de la más antigua a la más reciente. */
export function informeEscalaHtml(a: AplicacionEscala, anteriores: AplicacionEscala[] = [], notasPrivadas = "") {
  const e = ESCALAS[a.datos.instrumento];
  const c = calificarEscala(a.datos);
  const quien =
    a.datos.autor === "terapeuta"
      ? `Aplicada por el terapeuta a <strong>${esc(a.nombre || "—")}</strong>${a.relacion && a.relacion !== "Paciente" ? ` (${esc(a.relacion)})` : ""}`
      : `Respondió: <strong>${esc(a.nombre || "—")}</strong>${a.relacion && a.relacion !== "Paciente" ? ` (${esc(a.relacion)})` : ""}`;
  let html = `<h1>Informe · ${esc(e.nombre)}</h1>
<p class="muted">${quien} · Fecha: ${esc(fechaLarga(a.fecha))}</p>
<p class="muted">Mide: ${esc(e.mide)}.</p>
${c.alertas.map((t) => `<div class="flag alarma"><b>!</b> ${esc(t)}</div>`).join("")}
<table><thead><tr><th>Escala</th><th>Puntuación</th><th>Nivel</th><th>Referencia</th></tr></thead><tbody>
${c.subescalas
  .map(
    (s) =>
      `<tr><td><strong>${esc(s.nombre)}</strong></td><td>${e.id === "c-ssrs" ? "—" : `${esc(s.texto)} <span class="muted">(${s.min}–${s.max})</span>`}<div class="bar"><i style="width:${Math.round(((s.valor - s.min) / (s.max - s.min)) * 100)}%;background:${COLOR[s.tono]}"></i></div></td><td>${esc(s.nivel)}</td><td class="muted">${esc(s.referencia)}</td></tr>`
  )
  .join("")}
</tbody></table>
<h2>Lectura</h2>
<ul>${c.subescalas.map((s) => `<li><strong>${esc(s.nombre)}:</strong> ${esc(s.lectura)}</li>`).join("")}</ul>
${c.observaciones.map((t) => `<div class="flag regla">• ${esc(t)}</div>`).join("")}
${c.notas.map((t) => `<p class="muted">${esc(t)}</p>`).join("")}`;

  if (anteriores.length) {
    const previas = anteriores.map((x) => ({ fecha: x.fecha, c: calificarEscala(x.datos) }));
    const ultima = previas[previas.length - 1];
    html += `<h2>Evolución</h2>
<table><thead><tr><th>Escala</th>${previas.map((x) => `<th>${esc(fechaLarga(x.fecha))}</th>`).join("")}<th>Esta</th><th>Frente a la anterior</th></tr></thead><tbody>
${c.subescalas
  .map(
    (s, i) =>
      `<tr><td>${esc(s.nombre)}</td>${previas.map((x) => `<td>${esc(x.c.subescalas[i].texto)}</td>`).join("")}<td><strong>${esc(s.texto)}</strong></td><td>${esc(cambioEscala(e.id, s.id, ultima.c.subescalas[i].valor, s.valor))}</td></tr>`
  )
  .join("")}
</tbody></table><p class="muted">Es la diferencia en puntos, no un índice de cambio fiable: diferencias pequeñas pueden deberse al azar.</p>`;
  }

  html += `<h2>Respuestas</h2><table><thead><tr><th>N.º</th><th>Pregunta</th><th>Respuesta</th></tr></thead><tbody>
${e.items
  .map((t, i) => {
    const v = a.datos.items[i];
    const o = opcionesDeItem(e, i).find((x) => x.v === v);
    const r = !itemVisible(e.id, a.datos.items, i) || v === null ? `<span class="muted">No se preguntó</span>` : `<strong>${v}</strong>${o?.t ? ` <span class="muted">${esc(o.t)}</span>` : ""}`;
    return `<tr><td>${i + 1}</td><td>${esc(t)}</td><td>${r}</td></tr>`;
  })
  .join("")}
</tbody></table>`;
  if (a.datos.comentario) html += `<h2>Comentarios</h2><p class="cita">${esc(a.datos.comentario)}</p>`;
  if (notasPrivadas.trim()) html += `<h2>Notas del profesional</h2><p class="cita">${esc(notasPrivadas)}</p>`;
  html += `<p class="aviso">${esc(e.fuente)} ${esc(e.uso)}<br>Resultado de apoyo para el criterio clínico; por sí solo no establece un diagnóstico.</p>`;

  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(e.sigla)} · ${esc(a.nombre)}</title>
<style>
*{box-sizing:border-box}body{margin:0;padding:24px;font:14px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;color:#1e293b;background:#fff}
h1{font-size:20px;margin:0 0 4px}h2{font-size:15px;margin:22px 0 8px;padding-top:10px;border-top:1px solid #e2e8f0}
.muted{color:#64748b;font-size:12.5px}table{width:100%;border-collapse:collapse;font-size:13px}th,td{text-align:left;padding:6px;border-bottom:1px solid #e2e8f0;vertical-align:top}
th{font-size:11px;text-transform:uppercase;letter-spacing:.04em;color:#64748b}ul{margin:0;padding-left:18px}li{margin:4px 0}
.bar{height:7px;background:#f1f5f9;border-radius:99px;overflow:hidden;margin-top:4px}.bar i{display:block;height:100%}
.flag{padding:9px 12px;border-radius:8px;margin:8px 0;font-size:13px;border:1px solid #e2e8f0}.flag.alarma{background:#fee2e2;border-color:#fca5a5;color:#7f1d1d}.flag.regla{background:#fef3c7;border-color:#fcd34d;color:#78350f}
.cita{white-space:pre-wrap;background:#f8fafc;padding:10px;border-radius:8px}.aviso{margin-top:24px;padding-top:10px;border-top:1px solid #e2e8f0;font-size:11.5px;color:#64748b}
@media print{body{padding:0}h2{break-after:avoid}tr,.flag{break-inside:avoid}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
</style></head><body>${html}</body></html>`;
}
