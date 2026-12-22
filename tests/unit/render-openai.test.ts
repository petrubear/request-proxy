import assert from "node:assert/strict";
import { test } from "node:test";
import zlib from "node:zlib";
import { renderCapture, type Exchange } from "../../src/render/document.ts";
import { parseResponse } from "../../src/render/openai.ts";

const sse = (...events: object[]) =>
  events.map((e) => `event: ${(e as { type: string }).type}\ndata: ${JSON.stringify(e)}\n\n`).join("");
const message = { type: "message", role: "assistant", content: [{ type: "output_text", text: "Hola mundo" }] };
const call = { type: "custom_tool_call", call_id: "c1", name: "exec", input: "echo hola" };
const fn = { type: "function_call", call_id: "c2", name: "leer", arguments: '{"a":1}' };
const usage = { input_tokens: 5, output_tokens: 2 };
const added = (output_index: number, item: object) => ({ type: "response.output_item.added", output_index, item });
const done = (output_index: number, item: object) => ({ type: "response.output_item.done", output_index, item });
const delta = (type: string, output_index: number, text: string) => ({ type, output_index, content_index: 0, delta: text });
const created = { type: "response.created", response: { id: "r1", status: "in_progress", output: [] } };
const end = (type: string, extra: object = {}) => ({ type, response: { id: "r1", status: type.slice(9), output: [], usage, ...extra } });
const parse = (text: string) => parseResponse(text) as Record<string, any>;

test("reensambla el stream aunque el evento final no traiga la salida", () => {
  const out = parse(sse(
    created,
    added(0, { ...message, content: [] }),
    delta("response.output_text.delta", 0, "Hola "),
    done(0, message),
    added(1, { ...call, input: "" }),
    delta("response.custom_tool_call_input.delta", 1, "echo"),
    done(1, call),
    done(2, fn),
    end("response.completed"),
  ));
  assert.equal(out.status, "completed");
  assert.deepEqual(out.output, [message, call, fn]);
  assert.deepEqual(out.usage, usage);
  assert.equal(out._proxy, undefined);
});

test("usa la salida del evento final si no hubo eventos por elemento", () => {
  const out = parse(sse(created, end("response.completed", { output: [message] })));
  assert.deepEqual(out.output, [message]);
});

test("un stream cortado queda marcado y conserva lo parcial", () => {
  const out = parse(sse(
    created,
    added(0, { type: "message", role: "assistant", content: [] }),
    delta("response.output_text.delta", 0, "Hola "),
    delta("response.output_text.delta", 0, "mun"),
    added(1, { ...call, input: "" }),
    delta("response.custom_tool_call_input.delta", 1, "echo ho"),
    added(2, { ...fn, arguments: "" }),
    delta("response.function_call_arguments.delta", 2, '{"a"'),
  ));
  assert.equal(out._proxy.truncated, true);
  assert.equal(out.output[0].content[0].text, "Hola mun");
  assert.equal(out.output[1].input, "echo ho");
  assert.equal(out.output[2].arguments, '{"a"');
});

test("fallo, respuesta incompleta, error y eventos desconocidos no se pierden", () => {
  const failed = parse(sse(created, end("response.failed", { error: { message: "cuota" } })));
  assert.equal(failed.error.message, "cuota");
  assert.equal(failed._proxy, undefined);
  assert.equal(parse(sse(end("response.incomplete"))).status, "incomplete");
  const error = parse(sse(created, { type: "error", message: "roto" }));
  assert.deepEqual(error._proxy, { unhandled: [{ type: "error", message: "roto" }] });
  const odd = parse(sse(created, { type: "response.nuevo", x: 1 }, { type: "response.metadata", y: 2 }, end("response.completed")) + "data: {mal\n");
  assert.deepEqual(odd._proxy.unhandled, [{ type: "response.nuevo", x: 1 }, "data: {mal"]);
  assert.deepEqual(odd._proxy.metadata, [{ type: "response.metadata", y: 2 }]);
});

test("JSON sin streaming, vacío y texto suelto", () => {
  assert.deepEqual(parse('{"output":[]}'), { output: [] });
  assert.equal(parseResponse(""), null);
  assert.deepEqual(parse("<html>"), { _proxy: { raw: "<html>" } });
});

const request = {
  model: "modelo-x",
  instructions: "Eres un agente",
  stream: true,
  tools: [{ type: "function", name: "leer", description: "Lee", parameters: { type: "object" } }],
  input: [
    { type: "additional_tools", tools: [{ type: "namespace", name: "esp", tools: [{ type: "custom", name: "exec", description: "Ejecuta" }] }] },
    { type: "message", role: "developer", content: [{ type: "input_text", text: "normas" }] },
    { type: "message", role: "user", content: [{ type: "input_text", text: "haz eco" }, { type: "input_image", image_url: "data:image/png;base64,AAAA" }] },
    { type: "reasoning", summary: [], encrypted_content: "xxxx" },
    call,
    { type: "custom_tool_call_output", call_id: "c1", output: [{ type: "input_text", text: "hola" }] },
    fn,
    { type: "function_call_output", call_id: "c2", output: "contenido" },
    { type: "algo_nuevo", dato: "visible" },
  ],
};

async function document(body: Buffer, headers: [string, string][], response: string) {
  const exchange: Exchange = {
    meta: { id: "", target: "codex", started: "2026-01-01T00:00:00.000Z", durationMs: 1, method: "POST", path: "/v1/responses", status: 200, outcome: "complete" },
    format: "openai",
    requestHeaders: headers,
    responseHeaders: [],
    requestBody: body,
    responseBody: Buffer.from(response),
  };
  const rendered = await renderCapture(exchange);
  return { ...rendered, md: await rendered.document("id1") };
}

test("un body zstd se descomprime y el documento muestra todas las secciones", async () => {
  const body = zlib.zstdCompressSync(JSON.stringify(request));
  const { md, request: saved } = await document(body, [["content-encoding", "zstd"]], sse(created, done(0, message), end("response.completed")));
  assert.deepEqual(JSON.parse(saved), request);
  for (const text of ["## Instrucciones de sistema", "Eres un agente", "## Herramientas", "### leer", "### esp.exec", "developer", "haz eco", "base64", "sin texto visible", "custom_tool_call", "echo hola", "contenido", "visible", "## Respuesta", "Hola mundo", '"input_tokens": 5']) {
    assert.ok(md.includes(text), text);
  }
  assert.ok(!md.includes("No se pudo interpretar"));
});

test("una petición que no es JSON se muestra igual", async () => {
  const { md } = await document(Buffer.from("no es json"), [], '{"output":[]}');
  assert.match(md, /No se pudo interpretar la petición[\s\S]*no es json/);
});

test("la versión completa del evento final gana a la parcial", () => {
  const out = parse(sse(
    created,
    added(0, { type: "message", role: "assistant", content: [] }),
    delta("response.output_text.delta", 0, "Ho"),
    end("response.completed", { output: [message] }),
  ));
  assert.deepEqual(out.output, [message]);
});
