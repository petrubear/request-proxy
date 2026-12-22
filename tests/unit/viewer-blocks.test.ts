import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBlocks, PREVIEW_LIMIT, preview } from "../../src/viewer/blocks.ts";
import { reply, TOOLS, toolResult, toolUse, user } from "../helpers/fake-logs.ts";

const request = {
  system: [{ type: "text", text: "eres un agente" }],
  tools: TOOLS,
  messages: [
    user("antes"),
    { role: "assistant", content: [{ type: "text", text: "respuesta vieja" }] },
    user("<system-reminder>r</system-reminder>", "lee a"),
    { role: "assistant", content: [toolUse("t1", "Read")] },
    toolResult("t1", "contenido"),
  ],
};

test("separa sistema, herramientas, historial y lo nuevo", () => {
  const blocks = buildBlocks(request, { content: [{ type: "thinking", thinking: "" }, { type: "text", text: "listo" }] }, 2);
  assert.deepEqual(blocks.map((b) => [b.zone, b.kind]), [
    ["req", "system"], ["req", "tools"], ["req", "history"], ["req", "other"], ["req", "user"],
    ["req", "tool_use"], ["req", "tool_result"], ["res", "thinking"], ["res", "text"],
  ]);
  // Solo quedan abiertos lo que escribió la persona y el texto de la respuesta.
  assert.deepEqual(blocks.filter((b) => !b.collapsed).map((b) => [b.zone, b.kind]), [["req", "user"], ["res", "text"]]);
  assert.match(blocks[2]!.text, /antes[\s\S]*respuesta vieja/);
  assert.equal(blocks[4]!.text, "lee a");
  assert.deepEqual(blocks[6]!.label, { key: "result", name: "Read" });
  assert.deepEqual(blocks[7]!.note, { key: "thinkingHidden" });
  assert.equal(blocks[8]!.bytes, 5);
});

test("sin ancla muestra todos los mensajes", () => {
  const kinds = buildBlocks({ messages: request.messages.slice(0, 2) }, reply("x"), undefined).map((b) => b.kind);
  assert.deepEqual(kinds, ["user", "text", "text"]);
});

test("dice expresamente lo que falta o no se entiende", () => {
  const res = (response: unknown) => buildBlocks({}, response, undefined).filter((b) => b.zone === "res");
  assert.equal(res(null)[0]!.note!.key, "noResponse");
  assert.equal(res({ _proxy: { raw: "<html>" } })[0]!.text, "<html>");
  assert.deepEqual(res({ type: "error", error: { type: "x", message: "m" } }).map((b) => b.kind), ["error"]);
  const cut = res({ content: [{ type: "text", text: "a" }], _proxy: { truncated: true } });
  assert.equal(cut.at(-1)!.note!.key, "truncated");
});

test("recorta la vista previa de un bloque grande", () => {
  const [block] = buildBlocks({ messages: [user("y".repeat(PREVIEW_LIMIT + 5))] }, null, undefined);
  const out = preview(block!);
  assert.equal(out.preview.length, PREVIEW_LIMIT);
  assert.equal(out.truncated, true);
});

test("la instrucción de sugerencia no se muestra como del usuario", () => {
  const [block] = buildBlocks({ messages: [user("[SUGGESTION MODE: sugiere]")] }, null, undefined);
  assert.deepEqual([block!.kind, block!.label.key, block!.collapsed], ["other", "agentInstruction", true]);
});

test("los bloques de un comando local no se muestran como del usuario", () => {
  const blocks = buildBlocks({
    messages: [user(
      "<local-command-caveat>x</local-command-caveat>",
      "<command-name>/clear</command-name>",
      "<local-command-stdout></local-command-stdout>",
      "holw",
    )],
  }, null, undefined).filter((b) => b.zone === "req");
  assert.deepEqual(blocks.map((b) => [b.kind, b.label.key, b.collapsed]), [
    ["other", "localCommand", true], ["other", "localCommand", true], ["other", "localCommand", true],
    ["user", "user", false],
  ]);
});

test("un razonamiento sin texto dice que la API lo ocultó y cuánto fue", () => {
  const response = { content: [{ type: "thinking", thinking: "", signature: "x" }], usage: { output_tokens_details: { thinking_tokens: 33 } } };
  const [block] = buildBlocks({}, response, undefined);
  assert.deepEqual(block!.label, { key: "thinkingHidden" });
  assert.deepEqual(block!.note, { key: "thinkingHiddenTokens", n: 33 });
  const [old] = buildBlocks({}, { content: [{ type: "thinking", thinking: "" }] }, undefined);
  assert.deepEqual(old!.note, { key: "thinkingHidden" });
  const [visible] = buildBlocks({}, { content: [{ type: "thinking", thinking: "pienso" }] }, undefined);
  assert.deepEqual([visible!.label.key, visible!.note], ["thinking", undefined]);
});
