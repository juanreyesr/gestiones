# Calendario académico: validación local

Las pruebas usan únicamente fechas ficticias. No conectar a Telegram, Supabase de producción ni servicios de IA.

- Consultas: `node --experimental-strip-types --no-warnings scripts/probar-calendario-consultas.mjs`
- Base de datos (PostgreSQL WASM): instalar `@electric-sql/pglite@0.6.4` en una carpeta temporal; ejecutar `PGLITE_MODULE=/ruta/node_modules/@electric-sql/pglite/dist/index.js node scripts/probar-calendario-guardado.mjs`.
- Vista real de React con servicios simulados: instalar `react@19.2.4 react-test-renderer@19.2.4 typescript@5.9.3` en una carpeta temporal; ejecutar `UI_DEPS=/ruta/node_modules node --test scripts/probar-calendario-vista.cjs`.
- Validar TypeScript, ESLint de los archivos modificados y compilación Next con las dependencias del lockfile.

## Publicación (requiere autorización)

1. Revisar el estado del repositorio y que la migración 085 no colisione con migraciones recientes; conservar copia recuperable si corresponde. La migración solo crea/acota la función de guardado: no escribe fechas.
2. Aplicar la migración en el proyecto correcto, con autorización explícita; verificar metadatos de función y permisos sin leer ni modificar registros.
3. Publicar el código probado. La aplicación anterior no utiliza la RPC; el código nuevo debe usarla exclusivamente y reportar si falta.
4. Recargar las pestañas abiertas antes de editar. No hacer pruebas de escritura ni enviar mensajes de Telegram con registros reales sin autorización adicional. Las pestañas antiguas conservan la lógica antigua hasta recargarlas.
