"use client";

import { Clock } from "lucide-react";
import type { ReactNode } from "react";
import type { SlotPublico } from "@/lib/clinica/slots";
import { PAISES, paisPorCodigo } from "@/lib/paises";

/** Terapia de pareja en /agendar: juntos (una cita) o independiente (la pareja llena su formulario y elige su horario). */
export type FormPareja = {
  activa: boolean;
  nombre: string;
  modo: "juntos" | "independiente";
  /** null = el mismo país del teléfono de quien agenda. */
  paisTelefono: string | null;
  telefono: string;
  tipoPaciente: "nuevo" | "existente" | null;
  modalidad: "presencial" | "virtual" | null;
  necesitaUbicacion: boolean;
  email: string;
  motivo: string;
  dia: string;
  slot: SlotPublico | null;
  consentimiento: boolean;
};

export const PAREJA_INICIAL: FormPareja = {
  activa: false,
  nombre: "",
  modo: "juntos",
  paisTelefono: null,
  telefono: "",
  tipoPaciente: null,
  modalidad: null,
  necesitaUbicacion: false,
  email: "",
  motivo: "",
  dia: "",
  slot: null,
  consentimiento: false,
};

export const telefonoCompleto = (telefono: string, pais: string) =>
  telefono.trim().startsWith("+") ? telefono.trim() : `+${paisPorCodigo(pais).prefijo} ${telefono.trim()}`;

/** ¿Se llenó lo obligatorio? (sin terapia de pareja, siempre) */
export function parejaCompleta(p: FormPareja) {
  if (!p.activa) return true;
  if (!p.nombre.trim()) return false;
  return p.modo === "juntos" || Boolean(p.telefono.trim() && p.tipoPaciente && p.modalidad && p.slot);
}

/** Lo que se envía a /api/booking/solicitar (null si la cita no es de pareja). */
export function parejaParaEnviar(p: FormPareja, paisSolicitante: string) {
  if (!p.activa) return null;
  const base = {
    modo: p.modo,
    nombre: p.nombre.trim(),
    telefono: p.telefono.trim() ? telefonoCompleto(p.telefono, p.paisTelefono ?? paisSolicitante) : null,
  };
  if (p.modo === "juntos") return base;
  return {
    ...base,
    email: p.email.trim() || null,
    motivo: p.motivo.trim() || null,
    inicio: p.slot?.inicio,
    consentimiento: p.consentimiento,
    yaEsPaciente: p.tipoPaciente === "existente",
    primeraSesion: p.tipoPaciente === "nuevo",
    modalidad: p.modalidad,
    necesitaUbicacion: p.modalidad === "presencial" && p.necesitaUbicacion,
  };
}

function Opcion({ activa, children, deshabilitada, onClick }: { activa: boolean; children: ReactNode; deshabilitada?: boolean; onClick: () => void }) {
  return (
    <button
      aria-pressed={activa}
      className={`rounded-lg border px-3 py-2.5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${activa ? "border-emerald-400 bg-emerald-50 text-emerald-800" : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"}`}
      disabled={deshabilitada}
      onClick={onClick}
      type="button"
    >
      {children}
    </button>
  );
}

const Titulo = ({ children }: { children: ReactNode }) => (
  <span className="text-xs font-semibold uppercase text-slate-500">{children}</span>
);

export function ParejaCampos({
  dias,
  hora,
  onChange,
  paisSolicitante,
  pareja,
  pideConsentimiento,
}: {
  /** Días con horarios libres, ya sin el que eligió quien agenda. */
  dias: { clave: string; titulo: string; slots: SlotPublico[] }[];
  hora: (iso: string) => string;
  onChange: (cambios: Partial<FormPareja>) => void;
  paisSolicitante: string;
  pareja: FormPareja;
  pideConsentimiento: boolean;
}) {
  const nombre = pareja.nombre.trim().split(/\s+/)[0];
  const pais = pareja.paisTelefono ?? paisSolicitante;
  const independiente = pareja.modo === "independiente";
  const slotsDia = dias.find((d) => d.clave === pareja.dia)?.slots ?? [];

  const telefono = (
    <div className="grid gap-1.5">
      <Titulo>{independiente ? `Teléfono (WhatsApp) de ${nombre} *` : `Teléfono de ${nombre} (opcional)`}</Titulo>
      <span className="flex gap-2">
        <select
          aria-label="País del teléfono de tu pareja"
          className="field-light w-32 shrink-0"
          onChange={(event) =>
            onChange({
              paisTelefono: event.target.value,
              // Fuera de Guatemala solo hay sesiones virtuales.
              ...(event.target.value !== "GT" && pareja.modalidad === "presencial" ? { modalidad: "virtual" as const, necesitaUbicacion: false } : {}),
            })
          }
          value={pais}
        >
          {PAISES.map((p) => (
            <option key={p.codigo} value={p.codigo}>
              {p.bandera} +{p.prefijo}
            </option>
          ))}
        </select>
        <input
          aria-label="Teléfono de tu pareja"
          className="field-light min-w-0 flex-1"
          inputMode="tel"
          maxLength={24}
          onChange={(event) => onChange({ telefono: event.target.value })}
          value={pareja.telefono}
        />
      </span>
      {!independiente ? <span className="text-xs text-slate-400">Nos ayuda a identificar a tu pareja. No le escribiremos sin confirmar antes la cita.</span> : null}
    </div>
  );

  return (
    <div className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3" data-testid="terapia-pareja">
      <label className="flex cursor-pointer items-start gap-2.5 text-sm text-slate-700">
        <input
          checked={pareja.activa}
          className="mt-0.5 h-4 w-4 accent-emerald-600"
          onChange={(event) => onChange({ activa: event.target.checked })}
          type="checkbox"
        />
        <span>
          <b>Terapia de pareja</b>
          <span className="block text-xs text-slate-500">Márcala si la cita es para ti y tu pareja.</span>
        </span>
      </label>

      {pareja.activa ? (
        <label className="grid gap-1.5">
          <Titulo>Nombre completo de tu pareja *</Titulo>
          <input className="field-light" maxLength={120} onChange={(event) => onChange({ nombre: event.target.value })} value={pareja.nombre} />
        </label>
      ) : null}

      {pareja.activa && nombre ? (
        <>
          <div className="grid gap-1.5">
            <Titulo>¿Cómo quieren la atención? *</Titulo>
            <div className="grid grid-cols-2 gap-2">
              <Opcion activa={!independiente} onClick={() => onChange({ modo: "juntos" })}>
                Juntos
              </Opcion>
              <Opcion activa={independiente} onClick={() => onChange({ modo: "independiente" })}>
                De forma independiente
              </Opcion>
            </div>
            <span className="text-xs text-slate-500">
              {independiente
                ? `Cada quien tiene su propia sesión, en su propio horario. Completa abajo los datos de ${nombre}.`
                : "Los dos asisten a la misma sesión, en el horario que elegiste."}
            </span>
          </div>
          {telefono}
        </>
      ) : null}

      {pareja.activa && nombre && independiente ? (
        <div className="grid gap-4 border-t border-slate-200 pt-3" data-testid="formulario-pareja">
          <p className="text-sm font-semibold text-slate-900">Sesión de {nombre}</p>
          <div className="grid gap-1.5">
            <Titulo>¿Es su primera vez? *</Titulo>
            <div className="grid grid-cols-2 gap-2">
              <Opcion activa={pareja.tipoPaciente === "nuevo"} onClick={() => onChange({ tipoPaciente: "nuevo" })}>
                Es su primera sesión
              </Opcion>
              <Opcion activa={pareja.tipoPaciente === "existente"} onClick={() => onChange({ tipoPaciente: "existente" })}>
                Ya es paciente
              </Opcion>
            </div>
          </div>
          <div className="grid gap-1.5">
            <Titulo>Modalidad de su sesión *</Titulo>
            <div className="grid grid-cols-2 gap-2">
              <Opcion activa={pareja.modalidad === "presencial"} deshabilitada={pais !== "GT"} onClick={() => onChange({ modalidad: "presencial" })}>
                🏢 Su sesión presencial
              </Opcion>
              <Opcion activa={pareja.modalidad === "virtual"} onClick={() => onChange({ modalidad: "virtual", necesitaUbicacion: false })}>
                💻 Su sesión virtual
              </Opcion>
            </div>
            {pareja.modalidad === "presencial" ? (
              <label className="flex cursor-pointer items-center gap-2.5 text-sm text-slate-700">
                <input
                  checked={pareja.necesitaUbicacion}
                  className="h-4 w-4 accent-emerald-600"
                  onChange={(event) => onChange({ necesitaUbicacion: event.target.checked })}
                  type="checkbox"
                />
                {nombre} necesita la ubicación
              </label>
            ) : null}
          </div>
          <div className="grid gap-1.5">
            <Titulo>Horario de {nombre} *</Titulo>
            {dias.length ? (
              <select
                aria-label="Día de la sesión de tu pareja"
                className="field-light"
                onChange={(event) => onChange({ dia: event.target.value, slot: null })}
                value={pareja.dia}
              >
                <option value="">Elige el día</option>
                {dias.map((d) => (
                  <option key={d.clave} value={d.clave}>
                    {d.titulo}
                  </option>
                ))}
              </select>
            ) : (
              <span className="text-xs text-slate-500">No quedan más horarios disponibles. Pueden elegir la atención juntos.</span>
            )}
            {slotsDia.length ? (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {slotsDia.map((slot) => (
                  <Opcion activa={pareja.slot?.inicio === slot.inicio} key={slot.inicio} onClick={() => onChange({ slot })}>
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="h-4 w-4 text-emerald-600" />
                      {hora(slot.inicio)}
                    </span>
                  </Opcion>
                ))}
              </div>
            ) : null}
          </div>
          <label className="grid gap-1.5">
            <Titulo>Correo electrónico de {nombre}</Titulo>
            <input className="field-light" maxLength={160} onChange={(event) => onChange({ email: event.target.value })} type="email" value={pareja.email} />
          </label>
          <label className="grid gap-1.5">
            <Titulo>¿Qué le gustaría abordar a {nombre}?</Titulo>
            <textarea
              className="field-light resize-y"
              maxLength={500}
              onChange={(event) => onChange({ motivo: event.target.value })}
              placeholder="Puede quedar en blanco y hablarlo en su sesión"
              rows={2}
              value={pareja.motivo}
            />
          </label>
          {pideConsentimiento ? (
            <label className="flex cursor-pointer items-start gap-2.5 text-sm text-slate-700">
              <input
                checked={pareja.consentimiento}
                className="mt-0.5 h-4 w-4 shrink-0 accent-emerald-600"
                onChange={(event) => onChange({ consentimiento: event.target.checked })}
                type="checkbox"
              />
              <span>
                <b>Soy {nombre} y acepto el consentimiento informado</b>
                <span className="block text-xs text-slate-500">
                  Solo lo puede aceptar {nombre}. Si no está contigo, déjalo sin marcar: se lo pediremos antes de su sesión.
                </span>
              </span>
            </label>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
