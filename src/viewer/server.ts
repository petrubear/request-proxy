import { readFile } from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { preview } from "./blocks.ts";
import { createLibrary } from "./library.ts";

export interface ViewerOptions {
  logDir: string;
  port: number;
  log?: (line: string) => void;
}

const HEADERS = {
  "Content-Security-Policy":
    "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; " +
    "frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  "X-Content-Type-Options": "nosniff",
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
};

// Mapa fijo: la URL nunca se une a una ruta de disco.
const STATIC: Record<string, [file: string, type: string]> = {
  "/": ["index.html", "text/html"],
  "/app.js": ["app.js", "text/javascript"],
  "/render.js": ["render.js", "text/javascript"],
  "/i18n.js": ["i18n.js", "text/javascript"],
  "/refresh.js": ["refresh.js", "text/javascript"],
  "/theme.css": ["theme.css", "text/css"],
};

export async function createViewer({ logDir, port, log = console.log }: ViewerOptions) {
  const library = createLibrary(logDir);
  let hosts: string[] = [];

  function send(res: http.ServerResponse, status: number, type: string, body: string | Buffer): void {
    res.writeHead(status, {
      ...HEADERS,
      "Content-Type": `${type}; charset=utf-8`,
      "Content-Length": Buffer.byteLength(body),
    });
    res.end(res.req.method === "HEAD" ? undefined : body);
  }
  const json = (res: http.ServerResponse, value: unknown) => send(res, 200, "application/json", JSON.stringify(value));
  const refuse = (res: http.ServerResponse, status: number, message: string) => send(res, status, "text/plain", message);

  /** Escuchar en loopback no basta: otra web podría pedir esto desde el navegador. */
  function allowed({ headers }: http.IncomingMessage): boolean {
    const { host = "", origin } = headers;
    const site = headers["sec-fetch-site"];
    if (!hosts.includes(host)) return false;
    if (origin !== undefined && origin !== `http://${host}`) return false;
    return site === undefined || site === "none" || site === "same-origin";
  }

  async function api(res: http.ServerResponse, parts: string[]): Promise<void> {
    const [kind, key, sub, index] = parts;
    if (kind === "sessions" && parts.length === 1) return json(res, await library.sessions());
    if (kind === "sessions" && parts.length === 2) {
      const data = await library.session(key!);
      return data ? json(res, data) : refuse(res, 404, "No existe la sesión");
    }
    if (kind === "captures" && (parts.length === 2 || (parts.length === 4 && sub === "blocks"))) {
      const capture = await library.capture(key!);
      if (capture && parts.length === 2) return json(res, { ...capture, blocks: capture.blocks.map(preview) });
      const block = /^\d+$/.test(index ?? "") ? capture?.blocks[Number(index)] : undefined;
      if (block) return json(res, { text: block.text });
    }
    if (kind === "captures" && parts.length === 4 && sub === "files") {
      const content = await library.file(key!, index!);
      if (content) return send(res, 200, "text/plain", content);
    }
    return refuse(res, 404, "No encontrado");
  }

  async function handle(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    if (!allowed(req)) return refuse(res, 403, "Petición no permitida");
    if (req.method !== "GET" && req.method !== "HEAD") return refuse(res, 405, "Solo lectura");
    const url = (req.url ?? "/").split("?", 1)[0]!;
    const asset = STATIC[url];
    if (asset) return send(res, 200, asset[1], await readFile(new URL(`./public/${asset[0]}`, import.meta.url)));
    if (url.startsWith("/api/")) return api(res, url.slice(5).split("/").map(decodeURIComponent));
    return refuse(res, 404, "No encontrado");
  }

  const server = http.createServer((req, res) => {
    handle(req, res).catch((error: Error) => {
      if (error instanceof URIError) return refuse(res, 404, "No encontrado");
      log(`visor  error: ${error.message}`);
      refuse(res, 500, `No se pudieron leer las capturas: ${error.message}`);
    });
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      server.off("error", reject);
      resolve();
    });
  });
  const actual = (server.address() as AddressInfo).port;
  hosts = [`127.0.0.1:${actual}`, `localhost:${actual}`];

  return {
    port: actual,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}
