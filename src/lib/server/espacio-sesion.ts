import crypto from "node:crypto";

// Sesión de «Mi espacio»: tras escribir el código, una cookie HttpOnly firmada
// (HMAC con llave derivada de CRON_SECRET). La firma incluye el código vigente:
// al generar uno nuevo se cierran todas las sesiones anteriores.

export const COOKIE_ESPACIO = "gjj_espacio";
const HORAS_CORTA = 12;
const HORAS_RECORDAR = 24 * 30;

export type ClaveEspacio = { id: string; codigo: string };

const firma = (espacio: ClaveEspacio, vence: number, secreto: string) => {
  const clave = crypto.createHmac("sha256", secreto).update("gestionesjj:mi-espacio").digest();
  return crypto.createHmac("sha256", clave).update(`${espacio.id}.${espacio.codigo}.${vence}`).digest("base64url");
};

export function crearSesionEspacio(espacio: ClaveEspacio, recordar: boolean, secreto = process.env.CRON_SECRET, ahora = Date.now()) {
  if (!secreto) return null;
  const segundos = (recordar ? HORAS_RECORDAR : HORAS_CORTA) * 3600;
  const vence = Math.floor(ahora / 1000) + segundos;
  return { valor: `${vence}.${firma(espacio, vence, secreto)}`, segundos };
}

export function sesionEspacioValida(valor: string | undefined, espacio: ClaveEspacio, secreto = process.env.CRON_SECRET, ahora = Date.now()) {
  if (!secreto || !valor) return false;
  const [v, s] = valor.split(".");
  const vence = Number(v);
  if (!s || !Number.isSafeInteger(vence) || vence * 1000 <= ahora) return false;
  const esperada = Buffer.from(firma(espacio, vence, secreto));
  const recibida = Buffer.from(s);
  return esperada.length === recibida.length && crypto.timingSafeEqual(esperada, recibida);
}
