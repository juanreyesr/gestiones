/**
 * Une el nombre libre de una evaluación sugerida por la IA («ECR-R y PSWQ o RRS») con los
 * instrumentos que sí están en el sistema, para poder enviarlos o aplicarlos desde su tarjeta.
 */
import { INSTRUMENTOS } from "../instrumentos";
import { esEscala, ESCALAS } from "./catalogo";

export type PruebaDisponible = {
  instrumento: string;
  /** Texto corto del botón. */
  sigla: string;
  opciones?: Record<string, unknown>;
  /** Se envía por enlace. */
  enviar: boolean;
  /** Se puede llenar en el panel. */
  aplicar: boolean;
  /** Por qué se ofrece esta y no la sugerida. */
  aviso?: string;
};

type Regla = { si: RegExp; instrumento: string; sigla?: string; opciones?: Record<string, unknown>; aviso?: [RegExp, string] };

const REGLAS: Regla[] = [
  { si: /columbia|c-?ssrs|suicid/, instrumento: "c-ssrs" },
  { si: /perfeccionismo|frost|hewitt|fmps/, instrumento: "fmps", aviso: [/hewitt/, "La de Hewitt y Flett es comercial; está disponible la de Frost."] },
  { si: /\becr\b|\becr-|relaciones cercanas|close relationships|apego adulto/, instrumento: "ecr-s", aviso: [/ecr-?r\b/, "Se usa la versión validada en español (ECR-S), que mide lo mismo que la ECR-R."] },
  { si: /pswq|penn state|pensilvania/, instrumento: "pswq-11" },
  { si: /\brrs\b|rumiativ|ruminative|rumiacion/, instrumento: "rrs" },
  { si: /rosenberg|\brse\b/, instrumento: "rosenberg" },
  { si: /\baudit\b|assist|consumo de alcohol/, instrumento: "audit", aviso: [/assist|dast/, "El AUDIT cubre solo alcohol; ASSIST y DAST (otras sustancias) aún no están en el sistema."] },
  { si: /bas-?2|body appreciation|apreciacion corporal|biqli|body image/, instrumento: "bas-2", aviso: [/biqli/, "El BIQLI no está en el sistema; la BAS-2 mide la imagen corporal positiva."] },
  { si: /snap|conners/, instrumento: "snap-iv", aviso: [/conners/, "Conners es comercial; el SNAP-IV evalúa los mismos síntomas centrales."] },
  { si: /phq|bdi|depresion de beck|\bmcea\b/, instrumento: "mcea", sigla: "PHQ-9 (MCEA)", opciones: { modo: "adapt" }, aviso: [/bdi|beck/, "El BDI-II es comercial; el PHQ-9 va dentro del MCEA."] },
  { si: /gad-?7|\bbai\b|ansiedad de beck/, instrumento: "eapi", sigla: "GAD-7 (EAPI)", opciones: { modulos: ["gad"] }, aviso: [/\bbai\b|ansiedad de beck/, "El BAI es comercial; el GAD-7 va dentro del EAPI."] },
  { si: /dass/, instrumento: "eapi", sigla: "DASS-21 (EAPI)", opciones: { modulos: ["dass"] } },
  { si: /\bptq\b|pensamiento perseverativo/, instrumento: "eapi", sigla: "PTQ (EAPI)", opciones: { modulos: ["ptq"] } },
  { si: /\bdocs\b|obsesivo-compulsiv/, instrumento: "eapi", sigla: "DOCS (EAPI)", opciones: { modulos: ["docs"] } },
  { si: /riasec|holland/, instrumento: "riasec", sigla: "RIASEC" },
];

const normal = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function pruebasDePropuesta(nombre: string): PruebaDisponible[] {
  const t = normal(nombre);
  const halladas = REGLAS.filter((r) => r.si.test(t));
  // Las demás pruebas del sistema (B-Breve, valores, temperamentos…), si la IA usó su nombre.
  const otras = INSTRUMENTOS.filter((i) => i.id !== "ficha" && !halladas.some((r) => r.instrumento === i.id) && t.includes(normal(i.nombre.split(" · ")[0])));
  return [...halladas, ...otras.map((i): Regla => ({ si: /./, instrumento: i.id, sigla: i.nombre.split(" · ")[0] }))].map((r) => {
    const e = esEscala(r.instrumento) ? ESCALAS[r.instrumento] : null;
    return {
      instrumento: r.instrumento,
      sigla: r.sigla ?? e?.sigla ?? r.instrumento.toUpperCase(),
      opciones: r.opciones,
      enviar: !e?.soloTerapeuta,
      aplicar: Boolean(e),
      aviso: r.aviso && r.aviso[0].test(t) ? r.aviso[1] : undefined,
    };
  });
}
