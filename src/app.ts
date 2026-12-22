import { fork } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import zlib from "node:zlib";
import { createProxy, type Proxy } from "./server.ts";
import { TARGETS, type Target } from "./targets.ts";

const USAGE = `Uso: npm start -- [${Object.keys(TARGETS).join("|")}] [--port N] [--no-ui]`;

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

function parse(argv: string[]): { target?: Target; port: number; ui: boolean } {
  try {
    const { values, positionals } = parseArgs({
      args: argv,
      allowPositionals: true,
      options: { port: { type: "string", default: "8787" }, "no-ui": { type: "boolean", default: false } },
    });
    const port = /^\d+$/.test(values.port) ? Number(values.port) : NaN;
    const [name] = positionals;
    const target = name !== undefined && Object.hasOwn(TARGETS, name) ? TARGETS[name] : undefined;
    const known = name === undefined || (target !== undefined && positionals.length === 1);
    if (known && port <= 65535) return { target, port, ui: !values["no-ui"] };
  } catch {
    // Opción desconocida: cae en el uso.
  }
  fail(USAGE);
}

/** En otro proceso: ni un fallo ni una captura grande del visor tocan el tráfico. */
function startViewer(logDir: string, port: number): () => void {
  const child = fork(fileURLToPath(new URL("./viewer/child.ts", import.meta.url)), [logDir, "--port", String(port)]);
  child.on("error", (error) => console.log(`No se pudo arrancar el visor: ${error.message}`));
  return () => void child.kill();
}

export async function run(
  argv: string[],
  { uiPort, ...options }: { logDir: string; upstream?: URL; uiPort?: number },
): Promise<void> {
  const problem = checkRequirements(process.versions.node, zlib);
  if (problem) fail(problem);
  const { target, port, ui } = parse(argv);

  let proxy: Proxy;
  try {
    proxy = await createProxy({ target, port, ...options });
  } catch (error) {
    const { code, message } = error as NodeJS.ErrnoException;
    fail(
      code === "EADDRINUSE"
        ? `El puerto ${port} está ocupado. Usa otro con: npm start --${target ? ` ${target.name}` : ""} --port ${port + 1}`
        : `No se pudo arrancar en el puerto ${port}: ${message}`,
    );
  }

  const stopViewer = ui && uiPort !== undefined ? startViewer(options.logDir, uiPort) : undefined;

  // La señal puede llegar dos veces (terminal y tsx): las repetidas se ignoran.
  let stopping = false;
  const stop = () => {
    if (stopping) return;
    stopping = true;
    stopViewer?.();
    setTimeout(() => process.exit(1), 10_000).unref();
    void proxy.close().then(() => process.exit(0));
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);

  const baseUrl = `http://127.0.0.1:${proxy.port}`;
  console.log(`request-proxy escuchando en ${baseUrl}`);
  console.log(`Capturas en ${options.logDir}`);
  const commands = (target ? [target] : Object.values(TARGETS)).map((t) => `  ${t.name.padEnd(10)}${t.launchCommand(baseUrl)}`);
  console.log(`\nEn otra terminal:\n\n${commands.join("\n")}\n`);
}
