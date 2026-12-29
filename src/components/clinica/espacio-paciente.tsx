"use client";

import { Copy, KeyRound, Library, Link2, Pause, Play, Plus, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import {
  activarEspacio,
  actualizarEspacio,
  codigoNuevo,
  compartirCompromisos,
  FALTA_MIGRACION_ESPACIO,
  fetchEspacio,
  quitarAsignacion,
  type AsignacionRow,
  type EspacioRow,
} from "@/lib/clinica/espacio";
import { mensajeEspacio } from "@/lib/clinica/mensaje-paciente";
import { enlaceWhatsApp } from "@/lib/clinica/recordatorio";
import { formatoFechaCorta, formatoFechaHora } from "@/lib/clinica/slots";
import type { CompromisoRow, PacienteRow } from "@/lib/clinica/types";
import { urlPublica } from "@/lib/url-publica";
import { ConfirmDialog } from "../confirm-dialog";
import { FormularioAsignar, SelectorBiblioteca } from "./asignar-material";
import { IconoWhatsApp } from "./boton-whatsapp-paciente";
import type { CambioCompromiso } from "./compromisos-pendientes";
import { MetasCompartidas } from "./metas-compartidas";
import { RegistrosActivos } from "./registros-activos";
import { BTN_ACCENT, BTN_GHOST, SectionCard } from "./ui";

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
  const [asignando, setAsignando] = useState<"" | "nuevo" | "biblioteca">("");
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
              Una página personal, con enlace y código, donde {paciente.esMenor ? "los padres o tutores ven" : "el paciente ve"} la próxima cita, las tareas y metas que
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

            <Bloque titulo="Metas que ve">
              <MetasCompartidas pacienteId={paciente.id} />
            </Bloque>

            <Bloque titulo="Registros que llena">
              <RegistrosActivos enlace={enlace} espacioId={espacio.id} paciente={paciente} />
            </Bloque>

            <Bloque
              accion={
                asignando ? null : (
                  <span className="flex flex-wrap gap-2">
                    <button className={MINI} onClick={() => setAsignando("biblioteca")} type="button">
                      <Library className="h-3.5 w-3.5" />
                      De la biblioteca
                    </button>
                    <button className={MINI} onClick={() => setAsignando("nuevo")} type="button">
                      <Plus className="h-3.5 w-3.5" />
                      Asignar
                    </button>
                  </span>
                )
              }
              titulo="Lecturas y materiales"
            >
              {asignando === "nuevo" ? (
                <FormularioAsignar
                  onCerrar={() => setAsignando("")}
                  onGuardado={() => {
                    setAsignando("");
                    void cargar();
                  }}
                  pacienteId={paciente.id}
                />
              ) : null}
              {asignando === "biblioteca" ? (
                <SelectorBiblioteca asignaciones={asignaciones} onAsignado={() => void cargar()} onCerrar={() => setAsignando("")} pacienteId={paciente.id} />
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
