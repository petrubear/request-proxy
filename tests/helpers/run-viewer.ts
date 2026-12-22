// Arranca el visor contra una carpeta de prueba: tsx tests/helpers/run-viewer.ts <carpeta> [--port N]
import path from "node:path";
import { run } from "../../src/viewer/app.ts";

const [dir, ...argv] = process.argv.slice(2);
if (!dir) throw new Error("Indica la carpeta de capturas");
await run(argv, { logDir: path.resolve(dir) });
