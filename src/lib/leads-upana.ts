// UPANA Leads (repo juanreyesr/Leads-Upana): captación de interesados en las
// carreras de Psicología. Es otra app con su propio proyecto de Supabase, así que
// su panel pide su propio inicio de sesión.
export const URL_LEADS_UPANA = (process.env.NEXT_PUBLIC_LEADS_UPANA_URL ?? "https://leads-upana.vercel.app").replace(
  /\/+$/,
  "",
);

export const CARRERAS_LEADS_UPANA: Record<string, string> = {
  psicologia_clinica: "Psicología Clínica y Consejería Social",
  licenciatura_psicologicas: "Licenciatura en Ciencias Psicológicas",
};
