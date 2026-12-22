import { parseArgs } from "node:util";
import zlib from "node:zlib";
import { createProxy, type Proxy } from "./server.ts";
import { claude } from "./targets.ts";

const USAGE = "Uso: npm start -- claude [--port N]";

export function checkRequirements(version: string, zlibModule: object): string | undefined {
  const [major = 0, minor = 0] = version.split(".").map(Number);
  if (major < 22 || (major === 22 && minor < 15)) {
    return `Se necesita Node.js 22.15 o superior (tienes ${version}). Actualiza Node y vuelve a arrancar.`;
  }
  if (!("zstdDecompress" in zlibModule)) {
    return `Este Node.js (${version}) no tiene zstd. Instala la versión 22.15 o superior.`;
  }
  return undefined;
}

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function parse(argv: string[]): { port: number } {
  try {
    const { values, positionals } = parseArgs({
      args: argv,
      allowPositionals: true,
      options: { port: { type: "string", default: "8787" } },
    });
    const port = /^\d+$/.test(values.port) ? Number(values.port) : NaN;
    if (positionals.length === 1 && positionals[0] === claude.name && port <= 65535) return { port };
  } catch {
    // Opción desconocida: cae en el uso.
  }
  fail(USAGE);
}

export async function run(argv: string[], options: { logDir: string; upstream?: URL }): Promise<void> {
  const problem = checkRequirements(process.versions.node, zlib);
  if (problem) fail(problem);
  const { port } = parse(argv);

  let proxy: Proxy;
  try {
    proxy = await createProxy({ target: claude, port, ...options });
  } catch (error) {
    const { code, message } = error as NodeJS.ErrnoException;
    fail(
      code === "EADDRINUSE"
        ? `El puerto ${port} está ocupado. Usa otro con: npm start -- claude --port ${port + 1}`
        : `No se pudo arrancar en el puerto ${port}: ${message}`,
    );
  }

  // La señal puede llegar dos veces (terminal y tsx): las repetidas se ignoran.
  let stopping = false;
  const stop = () => {
    if (stopping) return;
    stopping = true;
    setTimeout(() => process.exit(1), 10_000).unref();
    void proxy.close().then(() => process.exit(0));
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);

  const baseUrl = `http://127.0.0.1:${proxy.port}`;
  console.log(`request-proxy escuchando en ${baseUrl}`);
  console.log(`Capturas en ${options.logDir}`);
  console.log(`\nEn otra terminal:\n\n  ${claude.launchCommand(baseUrl)}\n`);
}
