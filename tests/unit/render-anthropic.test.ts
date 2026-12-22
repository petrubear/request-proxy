import assert from "node:assert/strict";
import { test } from "node:test";
import zlib from "node:zlib";
import { renderCapture, type Exchange } from "../../src/render/document.ts";

const request = {
  model: "modelo-x",
  system: [{ type: "text", text: "eres un asistente" }],
  tools: [{ name: "leer", description: "lee un archivo", input_schema: { type: "object" } }],
  messages: [
    { role: "user", content: "lee a.txt" },
    { role: "assistant", content: [{ type: "tool_use", name: "leer", input: { ruta: "a.txt" } }] },
    { role: "user", content: [{ type: "tool_result", content: "```js\ncontenido\n```" }] },
  ],
};

const sse = (...events: object[]) =>
  events.map((e) => `event: ${(e as { type: string }).type}\ndata: ${JSON.stringify(e)}\n\n`).join("");

const stream = sse(
  { type: "message_start", message: { model: "modelo-x", usage: { input_tokens: 11 } } },
  { type: "content_block_start", index: 0, content_block: { type: "thinking", thinking: "" } },
  { type: "content_block_delta", index: 0, delta: { type: "thinking_delta", thinking: "pienso" } },
  { type: "content_block_start", index: 1, content_block: { type: "text", text: "" } },
  { type: "content_block_delta", index: 1, delta: { type: "text_delta", text: "Voy a " } },
  { type: "content_block_delta", index: 1, delta: { type: "text_delta", text: "leerlo" } },
  { type: "content_block_start", index: 2, content_block: { type: "tool_use", name: "leer", input: {} } },
  { type: "content_block_delta", index: 2, delta: { type: "input_json_delta", partial_json: '{"ruta":' } },
  { type: "content_block_delta", index: 2, delta: { type: "input_json_delta", partial_json: '"b.txt"}' } },
  { type: "message_delta", delta: { stop_reason: "tool_use" }, usage: { output_tokens: 22 } },
  { type: "message_stop" },
);

const renderDocument = async (e: Exchange) => (await renderCapture(e)).document(e.meta.id);

const exchange = (over: Partial<Exchange> = {}): Exchange => ({
  meta: {
    id: "abc", target: "claude", started: "2026-12-21T00:00:00.000Z", durationMs: 5,
    method: "POST", path: "/v1/messages", status: 200, outcome: "complete",
  },
  format: "anthropic",
  requestHeaders: [["content-type", "application/json"]],
  responseHeaders: [["content-type", "text/event-stream"]],
  requestBody: Buffer.from(JSON.stringify(request)),
  responseBody: Buffer.from(stream),
  ...over,
});

test("muestra la peticion y reensambla la respuesta en orden", async () => {
  const doc = await renderDocument(exchange());
  const order = [
    "## Cabeceras de petición", "## Instrucciones de sistema", "eres un asistente", "## Herramientas",
    "lee un archivo", "## Mensajes", "lee a.txt", "contenido", "## Cabeceras de respuesta", "## Respuesta",
    "pienso", "Voy a leerlo", '"ruta": "b.txt"', "tool_use", '"output_tokens": 22',
  ];
  let at = 0;
  for (const text of order) {
    const found = doc.indexOf(text, at);
    assert.ok(found >= 0, `falta o esta fuera de orden: ${text}`);
    at = found;
  }
  assert.match(doc, /````[^\n]*\n```js/, "la valla es mas larga que las del contenido");
});

test("lee una respuesta JSON sin streaming", async () => {
  const doc = await renderDocument(exchange({
    responseBody: Buffer.from(JSON.stringify({ content: [{ type: "text", text: "de una vez" }], stop_reason: "end_turn" })),
  }));
  assert.match(doc, /de una vez/);
  assert.match(doc, /end_turn/);
});

test("indica que un SSE esta truncado", async () => {
  const doc = await renderDocument(exchange({ responseBody: Buffer.from(stream.slice(0, stream.indexOf("leerlo") + 40)) }));
  assert.match(doc, /Voy a /);
  assert.match(doc, /truncada/);
});

test("muestra tal cual lo que no entiende", async () => {
  const doc = await renderDocument(exchange({ requestBody: Buffer.from("no soy json"), responseBody: Buffer.from("<html>") }));
  assert.match(doc, /no soy json/);
  assert.match(doc, /<html>/);
  assert.match(doc, /no se pudo interpretar/i);
});

for (const [name, compress] of [
  ["gzip", zlib.gzipSync], ["br", zlib.brotliCompressSync], ["zstd", zlib.zstdCompressSync],
] as const) {
  test(`descomprime ${name} solo para la vista`, async () => {
    const doc = await renderDocument(exchange({
      requestHeaders: [["content-encoding", name]],
      requestBody: compress(JSON.stringify(request)),
      responseHeaders: [["Content-Encoding", name]],
      responseBody: compress(stream),
    }));
    assert.match(doc, /eres un asistente/);
    assert.match(doc, /Voy a leerlo/);
  });
}

test("recupera lo posible de un gzip cortado", async () => {
  const full = zlib.gzipSync(stream);
  const doc = await renderDocument(exchange({
    responseHeaders: [["content-encoding", "gzip"]],
    responseBody: full.subarray(0, full.length - 20),
  }));
  assert.match(doc, /pienso/);
});

test("avisa de una codificacion no soportada", async () => {
  const doc = await renderDocument(exchange({
    responseHeaders: [["content-encoding", "compress"]],
    responseBody: Buffer.from([1, 2, 3]),
  }));
  assert.match(doc, /codificación no soportada: compress/i);
});

test("si el formateo falla, deja el contenido tal cual con una nota", async () => {
  const doc = await renderDocument(exchange({ requestBody: Buffer.from('{"messages":[null]}') }));
  assert.match(doc, /No se pudo interpretar el formato/);
  assert.match(doc, /\{"messages":\[null\]\}/);
});

test("una herramienta sin argumentos se muestra como objeto vacio", async () => {
  const doc = await renderDocument(exchange({
    responseBody: Buffer.from(sse(
      { type: "content_block_start", index: 0, content_block: { type: "tool_use", name: "ahora", input: {} } },
      { type: "content_block_delta", index: 0, delta: { type: "input_json_delta", partial_json: "" } },
      { type: "message_stop" },
    )),
  }));
  assert.match(doc, /\*\*tool_use\*\* `ahora`\n\n```json\n\{\}\n```/);
});

const jsons = async (over: Partial<Exchange> = {}) => {
  const out = await renderCapture(exchange(over));
  return { request: JSON.parse(out.request), response: JSON.parse(out.response) };
};

test("response.json reensambla un SSE comprimido", async () => {
  const out = await jsons({ responseHeaders: [["content-encoding", "gzip"]], responseBody: zlib.gzipSync(stream) });
  assert.deepEqual(out.request, request);
  assert.deepEqual(out.response, {
    model: "modelo-x",
    content: [
      { type: "thinking", thinking: "pienso" },
      { type: "text", text: "Voy a leerlo" },
      { type: "tool_use", name: "leer", input: { ruta: "b.txt" } },
    ],
    usage: { input_tokens: 11, output_tokens: 22 },
    stop_reason: "tool_use",
  });
});

test("response.json no pierde firmas, citas, extras ni eventos desconocidos", async () => {
  const out = await jsons({
    responseBody: Buffer.from(sse(
      { type: "message_start", message: {} },
      { type: "ping" },
      { type: "content_block_start", index: 0, content_block: { type: "thinking", thinking: "" } },
      { type: "content_block_delta", index: 0, delta: { type: "signature_delta", signature: "firma" } },
      { type: "content_block_start", index: 1, content_block: { type: "text", text: "" } },
      { type: "content_block_delta", index: 1, delta: { type: "citations_delta", citation: { cited_text: "c" } } },
      { type: "content_block_delta", index: 1, delta: { type: "novedad_delta", x: 1 } },
      { type: "evento_nuevo", y: 2 },
      { type: "message_delta", delta: {}, context_management: { z: 3 } },
      { type: "message_stop" },
    ) + "data: {roto\n\n"),
  });
  assert.equal(out.response.content[0].signature, "firma");
  assert.deepEqual(out.response.content[1].citations, [{ cited_text: "c" }]);
  assert.deepEqual(out.response.context_management, { z: 3 });
  assert.deepEqual(
    out.response._proxy.unhandled.map((e: any) => e.type ?? e),
    ["content_block_delta", "evento_nuevo", "data: {roto"],
  );
  assert.equal(out.response._proxy.truncated, undefined);
});

test("response.json marca el stream cortado y guarda los errores", async () => {
  const cut = await jsons({ responseBody: Buffer.from(stream.slice(0, stream.indexOf("leerlo") + 40)) });
  assert.equal(cut.response._proxy.truncated, true);
  const failed = await jsons({ responseBody: Buffer.from(sse({ type: "error", error: { type: "overloaded_error" } })) });
  assert.deepEqual(failed.response._proxy.unhandled, [{ type: "error", error: { type: "overloaded_error" } }]);
});

test("lo que no es JSON, no se puede descomprimir o esta vacio sigue siendo JSON valido", async () => {
  const html = await jsons({ responseBody: Buffer.from("<html>") });
  assert.deepEqual(html.response, { _proxy: { raw: "<html>" } });
  const unknown = await jsons({ responseHeaders: [["content-encoding", "compress"]], responseBody: Buffer.from([1, 2, 3]) });
  assert.deepEqual(unknown.response, { _proxy: { encoding: "compress", base64: "AQID" } });
  const empty = await jsons({ requestBody: Buffer.alloc(0), responseBody: Buffer.alloc(0) });
  assert.deepEqual(empty, { request: null, response: null });
});
