# Instrucciones para Claude

## Comunicación
- Responder **siempre en español**, también en commits, descripciones de PR y comentarios de código.
- Respuestas puntuales y verificadas; al final, sugerir el siguiente paso lógico.

## Flujo de trabajo
- Cuando un PR propio esté en verde (despliegue de Vercel exitoso) y sin conflictos, marcarlo como listo y **fusionarlo sin preguntar** (squash).
- Supabase: el conector pide confirmación en cada cambio (en el teléfono no aparece; en tablet o computadora sí). Por eso las migraciones nuevas **no se aplican durante el trabajo**: se agregan a `supabase/PENDIENTES.md` (y al archivo único `supabase/pendientes.sql`) y el código debe funcionar sin ellas (mensaje claro si falta la tabla). El propietario las aplica todas juntas desde la tablet o la computadora (pidiendo «aplica las migraciones pendientes» o pegando `pendientes.sql` en el SQL Editor); después, verificar y vaciar la lista. Las consultas de solo lectura se pueden hacer cuando se necesiten.
- Antes de subir cambios: `npx tsc --noEmit -p .`, `pnpm lint` (0 errores) y `pnpm build`.

## Proyecto
- Next.js (App Router) + Supabase, desplegado en Vercel en `www.juanjreyes.org`.
- Sitio público estático: se genera con `node sitio-web/build.mjs` hacia `public/es` y `public/en`; no editar esos HTML a mano (ver `sitio-web/README.md`). La portada (`/es`, `/en`) es dinámica: se edita en `/admin` → "Editar página" y se renderiza con `sitio-web/plantilla.mjs`.
- `/admin` (GestionesJJ) y `/estudiante` (Aula virtual) bloquean el "atrás" del navegador (`src/lib/use-bloquear-atras.ts`); salir al sitio (botón "Página principal" o "atrás" en la pantalla principal) pide confirmación ("¿Quieres regresar a la página de portada?", `src/components/confirmar-portada.tsx`).
- CAS UPANA (Centro de Atención en Salud): área «CAS UPANA» en `/admin` (`src/components/cas/`, `src/lib/cas/`) con la identidad de UPANA (azul #00247B, verde #9FD140, Roboto, logo en `public/cas/`); formulario público `/cas/registro` → `/api/cas/preinscripcion` → RPC `gestionesjj_public_cas_preinscripcion`, aviso por Telegram «cas_preinscripciones». «Actualizar mis datos» en `/cas/mis-datos`. Pestaña interna «Horarios» (`src/lib/cas/horarios.ts`): 11 turnos (L–V mañana/tarde, sábado mañana) × 6 clínicas, 2 turnos (8 h) por estudiante, prioridad por orden de inscripción; los estudiantes no la ven.
- Calendario académico (Coordinación UPANA, independiente del Aula virtual): pestaña «Calendario académico» en `/admin` → Coordinación (`src/components/coordinacion/calendario-academico-view.tsx`), tabla `gestionesjj_calendario_academico` (migración 079) editable por año; un año nuevo se sube desde la imagen oficial (`/api/coordinacion/calendario/extraer`, IA con revisión antes de guardar). Lógica en `src/lib/calendario-academico.ts` (copia de respaldo 2027 si falta la tabla). Telegram: `/calendario` y preguntas libres; avisos «calendario_academico» a las 7:00 a. m. (resumen de los lunes, una semana antes y el mismo día).
- Pagos: `/pagar` → enlace de PayPal; `/pago/gracias`; aviso por Telegram desde `/api/paypal/webhook` (ver README, "Pagos de consultas con PayPal").
- Centro de Capacitación Internacional (sistema de gestión alterno, repo `juanreyesr/centrodecapacitacioninternacional`): tarjeta al final del menú de áreas de `/admin` (`EnlaceCentroCapacitacion` en `src/components/gestiones-app.tsx`) que abre su `/admin` en otra pestaña; URL en `NEXT_PUBLIC_CCI_URL` (por defecto `https://centrodecapacitacioninternacional.vercel.app`). Usa el mismo proyecto de Supabase: el enlace lleva `#entrada=<token de la sesión>` y el Centro abre su panel directo, sin otra contraseña (requiere `SUPABASE_SECRET_KEY` en el Vercel del Centro).
- App móvil: Capacitor 8 (`android/`, `ios/`, `capacitor.config.ts`); abre todo `https://www.juanjreyes.org` (inicio en la página principal) en un WebView. Tras cambiar la config o el ícono: `pnpm cap:sync`.
