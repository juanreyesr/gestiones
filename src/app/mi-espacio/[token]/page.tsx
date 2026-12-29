import type { Metadata } from "next";
import { MiEspacio } from "@/components/espacio/mi-espacio";
import { RECURSOS_CRISIS } from "@/lib/tests/catalogo";

export const metadata: Metadata = {
  title: "Mi espacio · Ps. Juan J. Reyes",
  description: "Espacio personal de seguimiento.",
  robots: { index: false, follow: false },
};

export default async function MiEspacioPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <MiEspacio crisis={RECURSOS_CRISIS} token={token} />;
}
