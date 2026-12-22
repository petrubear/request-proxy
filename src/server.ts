import { createHash } from "node:crypto";
import http from "node:http";
import https from "node:https";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { createBurstGuard } from "./burst.ts";
import { redactHeaders, redactPath } from "./redact.ts";
import { renderCapture, type Outcome } from "./render/document.ts";
import { appendOmitted, writeCapture } from "./store.ts";
import { routeTarget, type Target } from "./targets.ts";

export interface ProxyOptions {
  /** Sin destino, cada petición va al que indique su ruta. */
  target?: Target;
  logDir: string;
  port: number;
  /** Sustituye al proveedor del destino; lo usan las pruebas. */
  upstream?: URL | ((target: Target) => URL);
  log?: (line: string) => void;
}

export interface Proxy {
  port: number;
  /** Se resuelve cuando todas las capturas pendientes estan en disco. */
  idle: () => Promise<void>;
  close: () => Promise<void>;
}

const HOP_BY_HOP = ["connection", "keep-alive", "proxy-connection", "transfer-encoding", "upgrade"];

/** Quita las cabeceras de salto conservando orden, mayusculas y duplicados. */
function endToEnd(raw: string[], connection: string | undefined, alsoDrop: string[] = []): string[] {
  const drop = new Set([
    ...HOP_BY_HOP,
    ...alsoDrop,
    ...(connection ?? "").split(",").map((name) => name.trim().toLowerCase()),
  ]);
  const out: string[] = [];
  for (let i = 0; i < raw.length; i += 2) {
    if (!drop.has(raw[i]!.toLowerCase())) out.push(raw[i]!, raw[i + 1]!);
  }
  return out;
}

export async function createProxy(options: ProxyOptions): Promise<Proxy> {
  const { logDir, log = console.log } = options;
  const resolve = (url: string) => {
    const target = options.target ?? routeTarget(url);
    const forward = target.strip && url.startsWith(`${target.strip}/`) ? url.slice(target.strip.length) : url;
    const override = typeof options.upstream === "function" ? options.upstream(target) : options.upstream;
    return { target, url: forward, upstream: override ?? target.upstream };
  };
  const pending = new Set<Promise<void>>();
  const active = new Set<() => void>();

  /** Registra trabajo en disco que idle() y close() deben esperar. */
  function track(work: Promise<void>): void {
    pending.add(work);
    void work.then(() => pending.delete(work));
  }

  const burst = createBurstGuard({
    onStart: ({ method, path, status }) =>
      log(`proxy  bucle detectado: ${method} ${path} -> ${status}; se reenvía sin capturar`),
    onEnd: (episode) => {
      log(`proxy  fin del bucle: ${episode.omitted} peticiones omitidas`);
      track(
        appendOmitted(logDir, episode).catch((error: Error) =>
          log(`proxy  no se pudo escribir omitted.log: ${error.message}`),
        ),
      );
    },
  });
  const sweeper = setInterval(() => burst.sweep(Date.now()), 500).unref();

  function handle(req: http.IncomingMessage, res: http.ServerResponse): void {
    const startedAt = new Date();
    const method = req.method ?? "GET";
    const { target, url, upstream } = resolve(req.url ?? "/");
    const transport = upstream.protocol === "https:" ? https : http;
    // Viene del cliente y acaba en omitted.log: solo letras, números y guiones.
    const session = req.headers[target.sessionHeader]?.toString().replace(/[^A-Za-z0-9-]/g, "").slice(0, 128) || undefined;
    const requestChunks: Buffer[] = [];
    const responseChunks: Buffer[] = [];
    let status: number | undefined;
    let responseHeaders: string[] = [];
    let outcome: Outcome | undefined;

    let settle!: () => void;
    const done = new Promise<void>((resolve) => (settle = resolve));
    track(done);

    const bodyHash = createHash("sha256");
    const abort = () => {
      if (!res.writableFinished) outcome ??= "shutdown";
    };
    active.add(abort);

    async function capture(durationMs: number): Promise<void> {
      const shownPath = redactPath(url);
      const line = `${target.name}  ${method} ${shownPath} -> ${status ?? "sin respuesta"}`;
      if (!target.isCapturable(method, url)) return log(`${line}  (no capturada)`);
      // Antes de formatear: un bucle no debe costar CPU ni disco.
      const result = `${status ?? "sin respuesta"} ${outcome}`;
      const key = `${session} ${method} ${url} ${result} ${bodyHash.digest("hex")}`;
      if (burst.omit(key, { method, path: shownPath, status: result, session }, Date.now())) return;
      try {
        const rendered = await renderCapture({
          meta: {
            id: "",
            target: target.name,
            started: startedAt.toISOString(),
            durationMs,
            method,
            path: shownPath,
            status,
            outcome: outcome!,
          },
          format: target.format,
          requestHeaders: redactHeaders(req.rawHeaders),
          responseHeaders: redactHeaders(responseHeaders),
          requestBody: Buffer.concat(requestChunks),
          responseBody: Buffer.concat(responseChunks),
        });
        const id = await writeCapture(logDir, {
          startedAt,
          session: req.headers[target.sessionHeader]?.toString(),
          ...rendered,
        });
        log(`${line}  ${path.join(path.basename(logDir), `${id}.md`)}`);
      } catch (error) {
        log(`${line}  captura perdida: ${(error as Error).message}`);
      }
    }

    // "close" de la respuesta ocurre siempre, termine bien o mal.
    res.on("close", () => {
      active.delete(abort);
      outcome ??= res.writableFinished ? "complete" : "client-cut";
      if (!res.writableFinished) upstreamReq.destroy();
      const durationMs = Date.now() - startedAt.getTime();
      setImmediate(() => void capture(durationMs).then(settle, settle));
    });
    req.on("error", () => {});
    res.on("error", () => {});

    const headers = endToEnd(req.rawHeaders, req.headers.connection, ["host"]);
    headers.push("Host", upstream.host);
    if (req.headers["transfer-encoding"]) headers.push("Transfer-Encoding", "chunked");

    const upstreamReq = transport.request({
      protocol: upstream.protocol,
      hostname: upstream.hostname,
      port: upstream.port,
      method,
      path: url,
      headers,
    });

    upstreamReq.on("response", (upstreamRes) => {
      status = upstreamRes.statusCode!;
      responseHeaders = upstreamRes.rawHeaders;
      res.writeHead(status, endToEnd(responseHeaders, upstreamRes.headers.connection));
      res.flushHeaders();
      upstreamRes.on("data", (chunk: Buffer) => responseChunks.push(chunk));
      upstreamRes.on("error", () => {});
      upstreamRes.on("close", () => {
        if (upstreamRes.complete) return;
        // Cerrar con end() haria pasar la respuesta por completa.
        outcome ??= "upstream-cut";
        res.destroy();
      });
      upstreamRes.pipe(res);
    });

    upstreamReq.on("error", (error) => {
      if (res.destroyed) return;
      log(`${target.name}  error del proveedor: ${(error as NodeJS.ErrnoException).code ?? ""} ${error.message}`);
      if (res.headersSent) {
        outcome ??= "upstream-cut";
        res.destroy();
      } else {
        outcome ??= "upstream-error";
        const reason = [(error as NodeJS.ErrnoException).code, error.message].filter(Boolean).join(" ");
        const message = `request-proxy no pudo contactar con ${upstream.host}: ${reason}`;
        res.writeHead(502, { "content-type": "application/json" });
        // Con la forma de error de Anthropic para que el agente muestre el mensaje.
        res.end(JSON.stringify({ type: "error", source: "request-proxy", error: { type: "api_error", message } }));
      }
      req.unpipe(upstreamReq);
      req.resume();
    });

    req.on("data", (chunk: Buffer) => {
      requestChunks.push(chunk);
      bodyHash.update(chunk);
    });
    req.pipe(upstreamReq);
  }

  const server = http.createServer((req, res) => {
    try {
      handle(req, res);
    } catch (error) {
      log(`proxy  peticion no reenviada: ${(error as Error).message}`);
      res.destroy();
    }
  });
  server.requestTimeout = 0;
  server.on("upgrade", (req, socket) => {
    socket.on("error", () => {});
    const { target, url } = resolve(req.url ?? "/");
    const shown = redactPath(url);
    log(`${target.name}  WebSocket ${req.method} ${shown} -> 426 (el agente debe usar HTTP)`);
    socket.end("HTTP/1.1 426 Upgrade Required\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
  });

  await new Promise<void>((ready, reject) => {
    server.once("error", reject);
    server.listen(options.port, "127.0.0.1", () => {
      server.off("error", reject);
      ready();
    });
  });

  const idle = async () => {
    while (pending.size) await Promise.all(pending);
  };

  async function shutdown(): Promise<void> {
    const closed = new Promise<void>((resolve) => server.close(() => resolve()));
    for (const abort of active) abort();
    server.closeAllConnections();
    await closed;
    await idle();
    clearInterval(sweeper);
    burst.flush();
    await idle();
  }
  let closing: Promise<void> | undefined;

  return {
    port: (server.address() as AddressInfo).port,
    idle,
    close: () => (closing ??= shutdown()),
  };
}
