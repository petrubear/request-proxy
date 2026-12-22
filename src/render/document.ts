import { promisify } from "node:util";
import zlib from "node:zlib";
import * as anthropic from "./anthropic.ts";
import { fence, type View } from "./markdown.ts";
import * as openai from "./openai.ts";

const FORMATS = {
  anthropic: { parse: anthropic.parseResponse, render: anthropic.renderAnthropic },
  openai: { parse: openai.parseResponse, render: openai.renderOpenAI },
};

export type Outcome = "complete" | "upstream-cut" | "client-cut" | "shutdown" | "upstream-error";

export interface Exchange {
  meta: {
    id: string;
    target: string;
    started: string;
    durationMs: number;
    method: string;
    path: string;
    status: number | undefined;
    outcome: Outcome;
  };
  format: "anthropic" | "openai";
  requestHeaders: [string, string][];
  responseHeaders: [string, string][];
  requestBody: Buffer;
  responseBody: Buffer;
}

// finishFlush permite recuperar el principio de un cuerpo cortado.
async function decompress(encoding: string, body: Buffer): Promise<Buffer> {
  switch (encoding) {
    case "identity":
      return body;
    case "gzip":
    case "x-gzip":
      return promisify(zlib.gunzip)(body, { finishFlush: zlib.constants.Z_SYNC_FLUSH });
    case "deflate":
      return promisify(zlib.inflate)(body, { finishFlush: zlib.constants.Z_SYNC_FLUSH });
    case "br":
      return promisify(zlib.brotliDecompress)(body, { finishFlush: zlib.constants.BROTLI_OPERATION_FLUSH });
    case "zstd":
      return promisify(zlib.zstdDecompress)(body, { finishFlush: zlib.constants.ZSTD_e_flush });
    default:
      throw new Error(`codificación no soportada: ${encoding}`);
  }
}

interface Decoded {
  text: string;
  /** Solo si no se pudo descomprimir: el cuerpo se conserva en base64. */
  failed?: { note: string; value: unknown };
}

async function decode(headers: [string, string][], body: Buffer): Promise<Decoded> {
  const encodings = headers
    .filter(([name]) => name.toLowerCase() === "content-encoding")
    .flatMap(([, value]) => value.split(","))
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean)
    .reverse();
  if (body.length === 0) return { text: "" };
  try {
    let out = body;
    for (const encoding of encodings) out = await decompress(encoding, out);
    return { text: out.toString("utf8") };
  } catch (error) {
    return {
      text: "",
      failed: {
        note: `> No se pudo descomprimir (${(error as Error).message}). El contenido está en base64 en el JSON.`,
        value: { _proxy: { encoding: encodings.reverse().join(", "), base64: body.toString("base64") } },
      },
    };
  }
}

function parseRequest(text: string): unknown {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return { _proxy: { raw: text } };
  }
}

const toFile = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

const headerList = (headers: [string, string][]) =>
  headers.length ? fence(headers.map(([name, value]) => `${name}: ${value}`).join("\n")) : "(ninguna)";

/** Descomprime e interpreta una vez; de ahí salen los dos JSON y el documento. */
export async function renderCapture(exchange: Exchange) {
  const request = await decode(exchange.requestHeaders, exchange.requestBody);
  const response = await decode(exchange.responseHeaders, exchange.responseBody);
  const parsed = response.failed ? response.failed.value : FORMATS[exchange.format].parse(response.text);
  return {
    request: toFile(request.failed ? request.failed.value : parseRequest(request.text)),
    response: toFile(parsed),
    document: async (id: string) => renderDocument({ ...exchange, meta: { ...exchange.meta, id } }, request, response, parsed),
  };
}

function renderDocument(exchange: Exchange, request: Decoded, response: Decoded, parsed: unknown): string {
  const { meta } = exchange;
  let view: View;
  try {
    view = FORMATS[exchange.format].render(request.text, parsed);
  } catch (error) {
    const note = `> No se pudo interpretar el formato (${(error as Error).message}).`;
    view = { messages: `${note}\n\n${fence(request.text)}`, response: fence(response.text) };
  }
  const sections: [string, string | undefined][] = [
    ["Cabeceras de petición", headerList(exchange.requestHeaders)],
    ["Parámetros", view.parameters],
    ["Instrucciones de sistema", view.system],
    ["Herramientas", view.tools],
    ["Mensajes", request.failed?.note ?? view.messages],
    ["Cabeceras de respuesta", headerList(exchange.responseHeaders)],
    ["Respuesta", response.failed?.note ?? view.response],
  ];
  const front = [
    "---",
    `id: ${meta.id}`,
    `target: ${meta.target}`,
    `started: ${meta.started}`,
    `duration_ms: ${meta.durationMs}`,
    `method: ${meta.method}`,
    `path: ${meta.path}`,
    `status: ${meta.status ?? ""}`,
    `outcome: ${meta.outcome}`,
    "---",
  ].join("\n");
  const body = sections.filter(([, text]) => text).map(([title, text]) => `## ${title}\n\n${text}`);
  return `${[front, ...body].join("\n\n")}\n`;
}
