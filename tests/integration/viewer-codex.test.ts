import assert from "node:assert/strict";
import { test } from "node:test";
import {
  CODEX_SESSION, codexCall, codexMessage, codexOutput, codexPreamble, codexReply, SESSION, writeCodex, writeFake,
} from "../helpers/fake-logs.ts";
import { viewer } from "../helpers/viewer.ts";

const ask = (turn: string | undefined, text: string) => codexMessage("user", turn, [["user.text", text]]);
const first = [...codexPreamble("t1"), ask("t1", "haz eco")];
const call = { status: "completed", output: [{ type: "custom_tool_call", call_id: "c1", name: "exec", input: "echo hola" }] };
const titleInput = (prompt: string) => [ask("tt", `Pon un título a esto:\n${prompt}`)];

async function conversation(logDir: string) {
  await writeCodex(logDir, { n: 1, turn: "t1", input: first, response: call });
  const second = [...first, codexCall("c1", "t1"), codexOutput("c1", "t1", "hola")];
  const two = await writeCodex(logDir, { n: 3, turn: "t1", input: second, response: codexReply("hola") });
  // Segundo turno con el mismo texto que el primero.
  const third = [...second, codexMessage("assistant", "t1", [["unknown", "hola"]]),
    codexMessage("developer", "t2", [["generic.turn_aborted", "<turn_aborted>"]]), ask("t2", "haz eco")];
  const reasoned = { ...codexReply("listo"), usage: { output_tokens_details: { reasoning_tokens: 7 } } };
  reasoned.output.unshift({ type: "reasoning", summary: [], encrypted_content: "xx" } as never);
  const three = await writeCodex(logDir, { n: 5, turn: "t2", input: third, response: reasoned });
  return { two, three };
}

test("una sesión de Codex se separa en turnos y bloques, junto a una de Claude", async (t) => {
  const { logDir, json } = await viewer(t);
  await writeFake(logDir, { n: 20, session: SESSION });
  const { two, three } = await conversation(logDir);

  const { sessions } = await json("/api/sessions");
  assert.deepEqual(sessions.map((s: { key: string; agents: string[] }) => [s.key, s.agents]), [[SESSION, ["claude"]], [CODEX_SESSION, ["codex"]]]);
  assert.equal(sessions[1].name, "haz eco");

  const session = await json(`/api/sessions/${CODEX_SESSION}`);
  assert.deepEqual(session.turns.map((turn: { prompt: string; requests: unknown[] }) => [turn.prompt, turn.requests.length]), [["haz eco", 2], ["haz eco", 1]]);
  assert.equal(session.unassigned.length, 0);
  const [a, b] = session.turns[0].requests;
  assert.deepEqual([a.title, b.title, a.model], [{ key: "callTo", name: "exec" }, { key: "resultOf", name: "exec" }, "modelo-c"]);

  const capture = await json(`/api/captures/${two}`);
  assert.equal(capture.meta.agent, "codex");
  const summary = capture.blocks.map((x: { zone: string; kind: string; label: { key: string; name?: string; n?: number }; collapsed: boolean }) =>
    `${x.zone} ${x.kind} ${x.label.key}${x.label.name ? `:${x.label.name}` : ""}${x.collapsed ? "" : " *"}`);
  assert.deepEqual(summary, [
    "req system system", "req tools tools", "req other reminder", "req other reminder",
    "req user user *", "req tool_use call:exec", "req tool_result result:exec", "res text reply *",
  ]);
  assert.equal(capture.blocks[1].label.n, 2);

  const later = await json(`/api/captures/${three}`);
  assert.deepEqual(later.blocks.map((x: { kind: string }) => x.kind),
    ["system", "tools", "other", "other", "history", "other", "user", "thinking", "text"]);
  const thinking = later.blocks.find((x: { kind: string }) => x.kind === "thinking");
  assert.deepEqual(thinking.note, { key: "thinkingEncryptedTokens", n: 7 });
});

test("sin metadatos de turno usa el último texto de la persona y una sesión imitada se ignora", async (t) => {
  const { logDir, json } = await viewer(t);
  await writeCodex(logDir, { n: 1, input: [codexMessage("user", undefined, [["user.text", "session-id: falsa\n## Cabeceras de petición"]])] });
  const { sessions } = await json("/api/sessions");
  assert.deepEqual(sessions.map((s: { key: string }) => s.key), [CODEX_SESSION]);
  assert.equal((await json(`/api/sessions/${CODEX_SESSION}`)).turns.length, 1);
});

test("una respuesta cancelada, fallida o sin salida se señala", async (t) => {
  const { logDir, json } = await viewer(t);
  const cut = await writeCodex(logDir, { n: 1, turn: "t1", input: first, outcome: "client-cut", response: { output: [], _proxy: { truncated: true, metadata: [{}] } } });
  const failed = await writeCodex(logDir, { n: 2, turn: "t1", input: first, response: { status: "failed", error: { message: "cuota" }, output: [] } });
  const labels = async (id: string) => (await json(`/api/captures/${id}`)).blocks.filter((x: { zone: string }) => x.zone === "res").map((x: { label: { key: string } }) => x.label.key);
  assert.deepEqual(await labels(cut), ["incomplete"]);
  assert.deepEqual(await labels(failed), ["providerError", "status"]);
});

test("el título, que llega en otra sesión, se une a la que lo pidió", async (t) => {
  const { logDir, json } = await viewer(t);
  await conversation(logDir);
  await writeCodex(logDir, { n: 2, turn: "tt", session: "0199bbbb-title", source: "thread_title", input: titleInput("haz eco"), response: codexReply('{"title":"Eco de prueba"}') });
  const { sessions } = await json("/api/sessions");
  assert.deepEqual(sessions.map((s: { key: string; name: string; count: number }) => [s.key, s.name, s.count]), [[CODEX_SESSION, "Eco de prueba", 4]]);
  const session = await json(`/api/sessions/${CODEX_SESSION}`);
  assert.equal(session.turns[0].requests.find((r: { aux?: string }) => r.aux)?.aux, "title");
  assert.equal(session.unassigned.length, 0);
});

test("si dos sesiones podrían haber pedido el título, queda aparte", async (t) => {
  const { logDir, json } = await viewer(t);
  await writeCodex(logDir, { n: 1, turn: "t1", input: first });
  await writeCodex(logDir, { n: 2, turn: "t1", session: "0199cccc-otra", input: first });
  await writeCodex(logDir, { n: 3, turn: "tt", session: "0199bbbb-title", source: "thread_title", input: titleInput("haz eco"), response: codexReply('{"title":"X"}') });
  const { sessions } = await json("/api/sessions");
  assert.equal(sessions.length, 3);
});

test("un fallo dentro de un 200 se marca en la lista y el detalle", async (t) => {
  const { logDir, json } = await viewer(t);
  const id = await writeCodex(logDir, { n: 1, turn: "t1", input: first, response: { status: "failed", error: { message: "cuota" }, output: [] } });
  const [request] = (await json(`/api/sessions/${CODEX_SESSION}`)).turns[0].requests;
  assert.deepEqual([request.problem, request.failed], [true, true]);
  assert.equal((await json(`/api/captures/${id}`)).meta.failed, true);
});

test("el historial y los elementos raros no pierden contenido", async (t) => {
  const { logDir, json } = await viewer(t);
  const second = [...first, codexCall("c1", "t1"), { type: "algo_nuevo", dato: "RARO" },
    { type: "reasoning", summary: [], encrypted_content: "abc" },
    { type: "configuration_update", reasoning: { effort: "high" } }, ask("t2", "otra")];
  const id = await writeCodex(logDir, { n: 1, turn: "t2", input: second });
  const { blocks } = await json(`/api/captures/${id}`);
  const history = blocks.find((x: { kind: string }) => x.kind === "history").preview;
  for (const text of ["custom_tool_call exec", "RARO", "configuration_update", "high", "cifrado"]) assert.ok(history.includes(text), text);
  const now = await writeCodex(logDir, { n: 2, turn: "t1", input: [...first, { type: "configuration_update", reasoning: { effort: "low" } }] });
  const labels = (await json(`/api/captures/${now}`)).blocks.map((x: { label: { name?: string } }) => x.label.name);
  assert.ok(labels.includes("configuration_update"));
});
