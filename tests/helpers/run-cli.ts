// Arranca la línea de comandos real con proveedor y carpeta de prueba.
import { run } from "../../src/app.ts";

const [logDir, upstream, ...argv] = process.argv.slice(2);
await run(argv, { logDir: logDir!, upstream: new URL(upstream!) });
