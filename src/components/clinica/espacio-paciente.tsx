"use client";

import { Copy, KeyRound, Link2, Pause, Play, Plus, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { ACEPTA_ARCHIVOS, fetchDocumentos, subirDocumento, validarArchivo, type DocumentoRow } from "@/lib/clinica/documentos";
import {
  activarEspacio,
  actualizarEspacio,
  asignarMaterial,
  codigoNuevo,
  compartirCompromisos,
  FALTA_MIGRACION_ESPACIO,
  fetchEspacio,
  normalizarUrl,
  quitarAsignacion,
  type AsignacionRow,
  type EspacioRow,
  type TipoAsignacion,
} from "@/lib/clinica/espacio";
import { mensajeEspacio } from "@/lib/clinica/mensaje-paciente";
import { enlaceWhatsApp } from "@/lib/clinica/recordatorio";
import { claveDiaLocal, formatoFechaCorta, formatoFechaHora } from "@/lib/clinica/slots";
import type { CompromisoRow, PacienteRow } from "@/lib/clinica/types";
import { urlPublica } from "@/lib/url-publica";
import { ConfirmDialog } from "../confirm-dialog";
import { IconoWhatsApp } from "./boton-whatsapp-paciente";
import type { CambioCompromiso } from "./compromisos-pendientes";
import { RegistrosActivos } from "./registros-activos";
import { BTN_ACCENT, BTN_GHOST, Field, SectionCard } from "./ui";

const TIPOS: { id: TipoAsignacion; nombre: string }[] = [
  { id: "lectura", nombre: "Texto para leer" },
  { id: "enlace", nombre: "Enlace (artículo, video…)" },
  { id: "archivo", nombre: "Archivo (PDF, Word, imagen)" },
];
const MINI = `${BTN_GHOST} !px-2.5 !py-1.5 text-xs`;

function Bloque({ accion, children, titulo }: { accion?: ReactNode; children: ReactNode; titulo: string }) {
  return (
    <div className="grid gap-2 border-t border-white/10 pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-xs font-semibold uppercase text-slate-400">{titulo}</h4>
        {accion}
      </div>
      {children}
    </div>
  );
}

function FormularioAsignar({ onCerrar, onGuardado, pacienteId }: { onCerrar: () => void; onGuardado: () => void; pacienteId: string }) {
  const [tipo, setTipo] = useState<TipoAsignacion>("lectura");
  const [titulo, setTitulo] = useState("");
  const [indicaciones, setIndicaciones] = useState("");
  const [contenido, setContenido] = useState("");
  const [url, setUrl] = useState("");
  const [docs, setDocs] = useState<DocumentoRow[]>([]);
  const [documentoId, setDocumentoId] = useState("");
  const [archivo, setArchivo] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    let vigente = true;
    void fetchDocumentos(pacienteId).then((r) => vigente && setDocs(r.data));
    return () => {
      vigente = false;
    };
  }, [pacienteId]);

  const guardar = async () => {
    setError("");
    const direccion = tipo === "enlace" ? normalizarUrl(url) : null;
    const falta = !titulo.trim()
      ? "Escribe un título."
      : tipo === "lectura" && !contenido.trim()
        ? "Escribe o pega el texto."
        : tipo === "enlace" && !direccion
          ? "Escribe una dirección web válida, por ejemplo https://www.sitio.com/articulo."
          : tipo === "archivo" && !archivo && !documentoId
            ? "Elige un archivo."
            : tipo === "archivo" && archivo
              ? validarArchivo(archivo)
              : null;
    if (falta) return setError(falta);
    setGuardando(true);
    let documento = documentoId;
    if (tipo === "archivo" && archivo) {
      const subida = await subirDocumento({ pacienteId, file: archivo, categoria: "material", titulo, nota: "", fecha: claveDiaLocal(new Date()), sesionId: null });
      if (!subida.data) {
        setGuardando(false);
        return setError(subida.error ?? "No se pudo subir el archivo.");
      }
      // Si falla el paso siguiente, reintentar no lo sube otra vez.
      const subido = subida.data;
      documento = subido.id;
      setDocs((d) => [subido, ...d]);
      setDocumentoId(subido.id);
      setArchivo(null);
    }
    const { error: e } = await asignarMaterial({ pacienteId, tipo, titulo, indicaciones, contenido, url: direccion ?? undefined, documentoId: documento });
    setGuardando(false);
    if (e) setError(e);
    else onGuardado();
  };

  return (
    <div className="grid gap-3 border border-emerald-300/30 bg-emerald-300/5 p-3" data-testid="asignar-material">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Qué asignas">
          <select className="field" onChange={(e) => setTipo(e.target.value as TipoAsignacion)} value={tipo}>
            {TIPOS.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}
          </select>
        </Field>
        <Field label="Título (lo ve el paciente)">
          <input className="field" maxLength={160} onChange={(e) => setTitulo(e.target.value)} value={titulo} />
        </Field>
      </div>
      {tipo === "lectura" ? (
        <Field label="Texto">
          <textarea className="field" maxLength={30000} onChange={(e) => setContenido(e.target.value)} rows={8} value={contenido} />
        </Field>
      ) : null}
      {tipo === "enlace" ? (
        <Field label="Dirección web">
          <input className="field" inputMode="url" maxLength={2000} onChange={(e) => setUrl(e.target.value)} placeholder="https://" value={url} />
        </Field>
      ) : null}
      {tipo === "archivo" ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Subir uno nuevo">
            <input
              accept={ACEPTA_ARCHIVOS}
              className="field"
              onChange={(e) => {
                setArchivo(e.target.files?.[0] ?? null);
                setDocumentoId("");
              }}
              type="file"
            />
          </Field>
          {docs.length && !archivo ? (
            <Field label="O elegir del expediente">
              <select className="field" onChange={(e) => setDocumentoId(e.target.value)} value={documentoId}>
                <option value="">Elegir…</option>
                {docs.map((d) => <option key={d.id} value={d.id}>{d.titulo}</option>)}
              </select>
            </Field>
          ) : null}
        </div>
      ) : null}
      <Field label="Indicaciones para el paciente (opcional)">
        <textarea className="field" maxLength={2000} onChange={(e) => setIndicaciones(e.target.value)} placeholder="Léelo antes de la próxima sesión y anota una idea que te haya servido." rows={2} value={indicaciones} />
      </Field>
      {error ? <p className="text-sm text-red-200" role="alert">{error}</p> : null}
      <div className="flex flex-wrap gap-2">
        <button className={BTN_ACCENT} disabled={guardando} onClick={() => void guardar()} type="button">{guardando ? "Asignando…" : "Asignar"}</button>
        <button className={BTN_GHOST} disabled={guardando} onClick={onCerrar} type="button">Cancelar</button>
      </div>
    </div>
  );
}

const estadoAsignacion = (a: AsignacionRow) =>
  a.completado_at
    ? { texto: `Completada el ${formatoFechaCorta(a.completado_at)}`, clase: "text-emerald-300" }
    : a.visto_at
      ? { texto: `La abrió el ${formatoFechaCorta(a.visto_at)}`, clase: "text-sky-200" }
      : { texto: "Sin abrir", clase: "text-slate-400" };

/**
 * «Mi espacio» del paciente: enlace y código, qué tareas ve y qué lecturas o
 * materiales tiene asignados. Nada se comparte solo, salvo la próxima cita y los
 * cuestionarios que ya se enviaron por enlace.
 */
export function EspacioPaciente({
  compromisos,
  onCompromisoCambiado,
  paciente,
}: {
  compromisos: CompromisoRow[];
  onCompromisoCambiado: (id: string, cambio: CambioCompromiso) => void;
  paciente: PacienteRow;
}) {
  const [espacio, setEspacio] = useState<EspacioRow | null>(null);
  const [asignaciones, setAsignaciones] = useState<AsignacionRow[]>([]);
  const [estado, setEstado] = useState<"cargando" | "falta" | "listo" | "error">("cargando");
  const [error, setError] = useState("");
  const [copiado, setCopiado] = useState("");
  const [asignando, setAsignando] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [confirmar, setConfirmar] = useState<"codigo" | AsignacionRow | null>(null);

  const cargar = useCallback(async () => {
    const r = await fetchEspacio(paciente.id);
    if (r.error) {
      setError(r.error);
      setEstado((e) => (e === "listo" ? e : "error"));
      return;
    }
    setEspacio(r.espacio);
    setAsignaciones(r.asignaciones);
    setEstado(r.falta ? "falta" : "listo");
  }, [paciente.id]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial
    void cargar();
  }, [cargar]);

  const hacer = async (accion: () => Promise<{ error: string | null }>) => {
    setError("");
    setOcupado(true);
    const { error: e } = await accion();
    setOcupado(false);
    if (e) setError(e);
    else await cargar();
    return !e;
  };

  const compartir = async (items: CompromisoRow[], mostrar: boolean) => {
    const compartidoAt = mostrar ? new Date().toISOString() : null;
    if (await hacer(() => compartirCompromisos(items.map((c) => c.id), compartidoAt)))
      items.forEach((c) => onCompromisoCambiado(c.id, mostrar ? { compartidoAt, pacienteHechoAt: null } : { compartidoAt }));
  };

  const copiar = async (que: string, texto: string) => {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(que);
      setTimeout(() => setCopiado(""), 2000);
    } catch {
      setError(`No se pudo copiar. ${texto}`);
    }
  };

  const enlace = espacio ? urlPublica(`/mi-espacio/${espacio.token}`) : "";
  const hechas = compromisos.filter((c) => c.pacienteHechoAt).length;
  const ocultas = compromisos.filter((c) => !c.compartidoAt);
  const resumen =
    estado === "falta" ? "pendiente de activar" : estado !== "listo" ? undefined : !espacio ? "sin activar" : !espacio.activo ? "en pausa" : hechas ? `activo · marcó ${hechas} como hecha${hechas === 1 ? "" : "s"}` : "activo";

  return (
    <SectionCard plegable={{ id: "espacio", resumen }} title="Espacio del paciente">
      <div className="grid gap-4" data-testid="espacio-paciente">
        {error ? <p className="break-all border border-red-400/40 bg-red-400/10 p-2.5 text-sm text-red-200" role="alert">{error}</p> : null}
        {estado === "cargando" ? <p className="text-sm text-slate-400" role="status">Cargando…</p> : null}
        {estado === "error" ? <button className={`${BTN_GHOST} w-fit`} onClick={() => (setError(""), void cargar())} type="button">Reintentar</button> : null}
        {estado === "falta" ? <p className="border border-amber-400/30 bg-amber-400/10 p-3 text-sm text-amber-100">{FALTA_MIGRACION_ESPACIO}</p> : null}

        {estado === "listo" && !espacio ? (
          <>
            <p className="text-sm leading-6 text-slate-300">
              Una página personal, con enlace y código, donde {paciente.esMenor ? "los padres o tutores ven" : "el paciente ve"} la próxima cita, las tareas que
              tú elijas, los cuestionarios por responder, las lecturas o materiales que asignes y los registros (ánimo, sueño, pensamientos) que actives. Nunca muestra tus notas, resúmenes ni puntuaciones.
            </p>
            <button className={`${BTN_ACCENT} w-fit`} disabled={ocupado} onClick={() => void hacer(() => activarEspacio(paciente.id))} type="button">
              Activar espacio
            </button>
          </>
        ) : null}

        {estado === "listo" && espacio ? (
          <>
            <div className="grid gap-3">
              {espacio.activo ? null : <p className="border border-amber-400/30 bg-amber-400/10 p-2.5 text-sm text-amber-100">En pausa: el enlace no deja entrar.</p>}
              <div className="flex flex-wrap items-center gap-2">
                <button className={BTN_GHOST} onClick={() => void copiar("enlace", enlace)} type="button">
                  <Link2 className="h-4 w-4" />
                  {copiado === "enlace" ? "¡Enlace copiado!" : "Copiar enlace"}
                </button>
                <a
                  className="inline-flex items-center gap-2 border border-emerald-400/40 bg-emerald-400/10 px-4 py-2 text-sm font-semibold text-emerald-200 transition hover:border-emerald-300"
                  href={enlaceWhatsApp(paciente.telefono, mensajeEspacio(paciente.nombre, enlace, paciente.esMenor), paciente.pais)}
                  rel="noopener noreferrer"
                  target="_blank"
                >
                  <IconoWhatsApp />
                  Enviar por WhatsApp
                </a>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-sm text-slate-300">
                <span>
                  Código: <strong className="text-base tracking-widest text-white" data-testid="codigo-espacio">{espacio.codigo.slice(0, 3)} {espacio.codigo.slice(3)}</strong>
                </span>
                <button className={MINI} onClick={() => void copiar("codigo", espacio.codigo)} type="button">
                  <Copy className="h-3.5 w-3.5" />
                  {copiado === "codigo" ? "¡Copiado!" : "Copiar"}
                </button>
                <button className={MINI} disabled={ocupado} onClick={() => setConfirmar("codigo")} type="button">
                  <KeyRound className="h-3.5 w-3.5" />
                  Cambiar código
                </button>
                <button className={MINI} disabled={ocupado} onClick={() => void hacer(() => actualizarEspacio(espacio.id, { activo: !espacio.activo }))} type="button">
                  {espacio.activo ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                  {espacio.activo ? "Pausar" : "Reactivar"}
                </button>
              </div>
              <p className="text-xs leading-5 text-slate-400">
                Da el código en persona o por llamada, no junto con el enlace.{" "}
                {espacio.ultimo_acceso_at ? `Última vez que escribió el código: ${formatoFechaHora(espacio.ultimo_acceso_at)}` : "Aún no ha entrado."}
              </p>
            </div>

            <Bloque
              accion={
                ocultas.length > 1 ? (
                  <button className={MINI} disabled={ocupado} onClick={() => void compartir(ocultas, true)} type="button">Mostrar todas</button>
                ) : null
              }
              titulo="Tareas que ve"
            >
              {compromisos.length ? (
                <ul className="grid gap-2">
                  {compromisos.map((c) => (
                    <li className="border border-white/10 bg-white/4 p-2.5" key={c.id}>
                      <label className="flex cursor-pointer items-start gap-2.5">
                        <input checked={Boolean(c.compartidoAt)} className="mt-1 h-4 w-4 accent-emerald-300" disabled={ocupado} onChange={() => void compartir([c], !c.compartidoAt)} type="checkbox" />
                        <span className="min-w-0 break-words text-sm leading-5 text-slate-200">{c.descripcion}</span>
                      </label>
                      {c.pacienteHechoAt ? (
                        <p className="mt-1 flex flex-wrap items-center gap-x-3 pl-[26px] text-xs font-semibold text-sky-200">
                          La marcó como hecha el {formatoFechaCorta(c.pacienteHechoAt)}
                          <button className="text-slate-400 underline-offset-2 hover:underline" disabled={ocupado} onClick={() => void compartir([c], true)} type="button">Volver a pedir</button>
                        </p>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-slate-400">No hay compromisos ni tareas pendientes.</p>
              )}
              <p className="text-xs text-slate-400">Las nuevas quedan ocultas hasta que las marques aquí: revisa que el texto se entienda.</p>
            </Bloque>

            <Bloque titulo="Registros que llena">
              <RegistrosActivos espacioId={espacio.id} esMenor={paciente.esMenor} />
            </Bloque>

            <Bloque
              accion={
                asignando ? null : (
                  <button className={MINI} onClick={() => setAsignando(true)} type="button">
                    <Plus className="h-3.5 w-3.5" />
                    Asignar
                  </button>
                )
              }
              titulo="Lecturas y materiales"
            >
              {asignando ? (
                <FormularioAsignar
                  onCerrar={() => setAsignando(false)}
                  onGuardado={() => {
                    setAsignando(false);
                    void cargar();
                  }}
                  pacienteId={paciente.id}
                />
              ) : null}
              {asignaciones.length ? (
                <ul className="grid gap-2">
                  {asignaciones.map((a) => {
                    const { clase, texto } = estadoAsignacion(a);
                    return (
                      <li className="flex items-start justify-between gap-3 border border-white/10 bg-white/4 p-2.5" key={a.id}>
                        <span className="min-w-0">
                          <span className="block break-words text-sm font-semibold text-slate-100">{a.titulo}</span>
                          <span className={`text-xs ${clase}`}>
                            {a.tipo === "archivo" && !a.documento_id ? "El archivo se eliminó del expediente: el paciente ya no lo ve" : texto}
                          </span>
                        </span>
                        <button aria-label={`Quitar: ${a.titulo}`} className={MINI} disabled={ocupado} onClick={() => setConfirmar(a)} type="button">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : asignando ? null : (
                <p className="text-sm text-slate-400">Aún no has asignado nada.</p>
              )}
            </Bloque>
            <p className="text-xs text-slate-400">La próxima cita y los cuestionarios enviados por enlace que sigan abiertos aparecen solos.</p>
          </>
        ) : null}
      </div>
      <ConfirmDialog
        confirmLabel={confirmar === "codigo" ? "Sí, cambiar" : "Sí, quitar"}
        message={
          confirmar === "codigo"
            ? "El código actual deja de funcionar y se cierra la sesión en todos los dispositivos. El enlace no cambia."
            : "Deja de aparecer en el espacio del paciente y se pierde el registro de si la abrió. Si es un archivo, sigue en el expediente."
        }
        onCancel={() => setConfirmar(null)}
        onConfirm={() => {
          const que = confirmar;
          setConfirmar(null);
          if (que === "codigo" && espacio) void hacer(() => actualizarEspacio(espacio.id, { codigo: codigoNuevo() }));
          else if (que && que !== "codigo") void hacer(() => quitarAsignacion(que.id));
        }}
        open={confirmar !== null}
        title={confirmar === "codigo" ? "Cambiar código" : "Quitar asignación"}
      />
    </SectionCard>
  );
}
