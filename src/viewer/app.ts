import { readdir } from "node:fs/promises";
import { parseArgs } from "node:util";
import { createViewer } from "./server.ts";

const USAGE = "Uso: npm run ui -- [--port N]";
const DEFAULT_PORT = "8790";

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function parsePort(argv: string[]): number {
  try {
    const { values } = parseArgs({ args: argv, options: { port: { type: "string", default: DEFAULT_PORT } } });
    const port = /^\d+$/.test(values.port) ? Number(values.port) : NaN;
    if (port <= 65535) return port;
  } catch {
    // Opción o argumento desconocido: cae en el uso.
  }
  fail(USAGE);
}

export async function run(argv: string[], { logDir }: { logDir: string }): Promise<void> {
  const port = parsePort(argv);
  try {
    await readdir(logDir);
  } catch (error) {
    const { code, message } = error as NodeJS.ErrnoException;
    if (code !== "ENOENT") fail(`No se puede leer la carpeta de capturas ${logDir}: ${message}`);
  }
  try {
    const viewer = await createViewer({ logDir, port });
    console.log(`Visor en http://127.0.0.1:${viewer.port}`);
    console.log(`Capturas de ${logDir}`);
  } catch (error) {
    const { code, message } = error as NodeJS.ErrnoException;
    fail(
      code === "EADDRINUSE"
        ? `El puerto ${port} está ocupado. Usa otro con: npm run ui -- --port ${port + 1}`
        : `No se pudo arrancar en el puerto ${port}: ${message}`,
    );
  }
}
