// Arranca la línea de comandos real con proveedor y carpeta de prueba.
import { run } from "../../src/app.ts";

const [logDir, upstream, ...argv] = process.argv.slice(2);
// Sin UI_PORT no se levanta el visor: las pruebas no deben ocupar el 8790.
const uiPort = process.env.UI_PORT === undefined ? undefined : Number(process.env.UI_PORT);
await run(argv, { logDir: logDir!, upstream: new URL(upstream!), uiPort });
