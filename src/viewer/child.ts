// Visor lanzado por el proxy: se cierra cuando el proxy desaparece, aunque sea a la fuerza.
import { run } from "./app.ts";

process.on("disconnect", () => process.exit(0));
const [logDir, ...argv] = process.argv.slice(2);
await run(argv, { logDir: logDir! });
