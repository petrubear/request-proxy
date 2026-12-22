import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { createProxy } from "./server.ts";
import { claude } from "./targets.ts";

const LOG_DIR = fileURLToPath(new URL("../logs", import.meta.url));

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { port: { type: "string", default: "8787" } },
});

if (positionals[0] !== claude.name) {
  console.error("Uso: npm start -- claude [--port N]");
  process.exit(1);
}

const proxy = await createProxy({ target: claude, logDir: LOG_DIR, port: Number(values.port) });
const baseUrl = `http://127.0.0.1:${proxy.port}`;

console.log(`request-proxy escuchando en ${baseUrl}`);
console.log(`Capturas en ${LOG_DIR}`);
console.log(`\nEn otra terminal:\n\n  ${claude.launchCommand(baseUrl)}\n`);
