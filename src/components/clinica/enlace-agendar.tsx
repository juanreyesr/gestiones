"use client";

import { Check, Copy, QrCode, X } from "lucide-react";
import QRCode from "qrcode";
import { useCallback, useEffect, useState } from "react";
import { fetchDisponibilidad } from "@/lib/clinica/disponibilidad";
import { urlPublica } from "@/lib/url-publica";
import { ModalPortal } from "../modal-portal";
import { BTN_GHOST } from "./ui";

/** PNG del QR como Blob, sin esperas: Safari solo deja copiar dentro del mismo toque. */
function blobDeDataUrl(dataUrl: string) {
  const bytes = Uint8Array.from(atob(dataUrl.split(",")[1]), (c) => c.charCodeAt(0));
  return new Blob([bytes], { type: "image/png" });
}

function QrPantallaCompleta({ enlace, onCerrar, qr }: { enlace: string; onCerrar: () => void; qr: string }) {
  useEffect(() => {
    // Donde se puede (computadora, Android) oculta también las barras del navegador; en iPhone basta la capa.
    void document.documentElement.requestFullscreen?.().catch(() => undefined);
    const alCambiar = () => {
      if (!document.fullscreenElement) onCerrar();
    };
    const alTeclear = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCerrar();
    };
    document.addEventListener("fullscreenchange", alCambiar);
    document.addEventListener("keydown", alTeclear);
    return () => {
      document.removeEventListener("fullscreenchange", alCambiar);
      document.removeEventListener("keydown", alTeclear);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    };
  }, [onCerrar]);

  return (
    <ModalPortal>
      <div
        aria-label="Código QR para agendar"
        aria-modal="true"
        className="fixed inset-0 z-[70] flex flex-col items-center justify-center gap-5 p-6 text-center"
        data-testid="qr-pantalla-completa"
        onClick={onCerrar}
        role="dialog"
        style={{ background: "#ffffff", color: "#0f172a" }}
      >
        <button aria-label="Cerrar" autoFocus className="absolute right-4 top-4 p-3" onClick={onCerrar} style={{ color: "#475569" }} type="button">
          <X className="h-7 w-7" />
        </button>
        <p className="text-2xl font-semibold">Escanea para agendar tu cita</p>
        <img alt="Código QR para agendar una cita" src={qr} style={{ width: "min(86vw, 68dvh)", height: "auto" }} />
        <p className="break-all text-base" style={{ color: "#475569" }}>{enlace.replace(/^https?:\/\//, "")}</p>
      </div>
    </ModalPortal>
  );
}

/** Enlace público de citas en la Agenda: copiar el enlace, copiar el QR o mostrarlo en grande. */
export function EnlaceAgendar() {
  const [enlace, setEnlace] = useState("");
  const [qr, setQr] = useState("");
  const [abierto, setAbierto] = useState(false);
  const [copiado, setCopiado] = useState<"enlace" | "qr" | null>(null);
  const [error, setError] = useState("");
  const [cerrado, setCerrado] = useState(false);

  useEffect(() => {
    const url = urlPublica("/agendar");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- el dominio solo se conoce en el navegador
    setEnlace(url);
    QRCode.toDataURL(url, { margin: 2, width: 1024 })
      .then(setQr)
      .catch(() => setError("No se pudo generar el código QR."));
    void fetchDisponibilidad().then(({ data }) => setCerrado(Boolean(data.id) && !data.agendamientoPublico));
  }, []);

  const cerrarQr = useCallback(() => setAbierto(false), []);

  const copiar = async (que: "enlace" | "qr") => {
    setError("");
    try {
      if (que === "enlace") await navigator.clipboard.writeText(enlace);
      else await navigator.clipboard.write([new ClipboardItem({ "image/png": blobDeDataUrl(qr) })]);
      setCopiado(que);
      setTimeout(() => setCopiado(null), 2000);
    } catch {
      setError(
        que === "enlace"
          ? "No se pudo copiar el enlace."
          : "Este dispositivo no permite copiar imágenes. Toca el QR para verlo en grande y haz una captura."
      );
    }
  };

  return (
    <section className="flex flex-wrap items-center gap-4 border border-white/10 bg-white/6 p-3" data-testid="enlace-agendar">
      <button
        aria-label="Mostrar el QR en pantalla completa"
        className="grid h-20 w-20 shrink-0 place-items-center overflow-hidden disabled:opacity-50"
        disabled={!qr}
        onClick={() => setAbierto(true)}
        style={{ background: "#ffffff" }}
        type="button"
      >
        {qr ? <img alt="" className="h-full w-full" src={qr} /> : <QrCode className="h-8 w-8 text-slate-400" />}
      </button>
      <div className="min-w-0 flex-1 basis-56">
        <p className="text-sm font-semibold text-white">Enlace para agendar</p>
        <p className="break-all text-sm text-slate-300">{enlace}</p>
        <p className="mt-0.5 text-xs text-slate-500">Toca el QR para mostrarlo en pantalla completa.</p>
        {cerrado ? (
          <p className="mt-1 text-xs text-amber-300">El agendamiento en línea está desactivado: actívalo en Configuración.</p>
        ) : null}
        {error ? <p className="mt-1 text-xs text-red-200" role="alert">{error}</p> : null}
      </div>
      <div className="flex flex-wrap gap-2">
        <button className={BTN_GHOST} disabled={!enlace} onClick={() => void copiar("enlace")} type="button">
          {copiado === "enlace" ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
          {copiado === "enlace" ? "Enlace copiado" : "Copiar enlace"}
        </button>
        <button className={BTN_GHOST} disabled={!qr} onClick={() => void copiar("qr")} type="button">
          {copiado === "qr" ? <Check className="h-4 w-4" /> : <QrCode className="h-4 w-4" />}
          {copiado === "qr" ? "QR copiado" : "Copiar QR"}
        </button>
      </div>
      {abierto ? <QrPantallaCompleta enlace={enlace} onCerrar={cerrarQr} qr={qr} /> : null}
    </section>
  );
}
