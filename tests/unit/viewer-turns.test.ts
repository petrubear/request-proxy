import assert from "node:assert/strict";
import { test } from "node:test";
import { classify, findAnchor, groupTurns, type TurnItem } from "../../src/viewer/turns.ts";
import { reply, TOOLS, toolResult, user } from "../helpers/fake-logs.ts";

const assistant = (text: string) => ({ role: "assistant", content: [{ type: "text", text }] });
const reminder = "<system-reminder>\nreglas\n</system-reminder>";

test("el ancla es el último mensaje con texto de la persona", () => {
  assert.deepEqual(findAnchor([user(reminder, reminder, "hello")]), { index: 0, text: "hello" });
  // Como cadena y como bloque es el mismo mensaje.
  assert.deepEqual(findAnchor([{ role: "user", content: "lee" }]), findAnchor([user("lee")]));
  assert.deepEqual(findAnchor([{ role: "user", content: `${reminder}\nlee` }]), { index: 0, text: "lee" });
  const after = [user("lee"), assistant("voy"), toolResult("t", "x"), { role: "system", content: "aviso" }];
  assert.deepEqual(findAnchor(after), { index: 0, text: "lee" });
  assert.deepEqual(findAnchor([user("lee"), assistant("a"), user("[Request interrupted by user]")]), { index: 0, text: "lee" });
  assert.deepEqual(findAnchor([user("lee"), assistant("a"), user("[SUGGESTION MODE: sugiere]", "nada")]), { index: 0, text: "lee" });
  assert.equal(findAnchor([user(reminder)]), undefined);
  assert.equal(findAnchor(undefined), undefined);
});

test("una orden con barra se muestra como tal", () => {
  const command = "<command-message>x</command-message>\n<command-name>/revisar</command-name>\n<command-args>todo</command-args>";
  assert.equal(findAnchor([user(command)])!.text, "/revisar todo");
});

test("reconoce las peticiones automáticas", () => {
  const title = reply('{"title": "Algo"}');
  assert.equal(classify({ messages: [user("hola")], tools: [] }, title), "title");
  assert.equal(classify({ messages: [user("hola")], tools: TOOLS }, title), undefined);
  assert.equal(classify({ messages: [user("x"), user("[SUGGESTION MODE: y]")], tools: TOOLS }, reply("z")), "suggestion");
  assert.equal(classify({ messages: [user("quota")], max_tokens: 1 }, reply("#")), "probe");
  assert.equal(classify({ messages: [user("hola")], tools: TOOLS, max_tokens: 100 }, reply("z")), undefined);
});

const item = (id: string, time: number, text?: string, index = 0, aux?: TurnItem["aux"]): TurnItem => ({
  id, time, durationMs: 10, aux, anchor: text === undefined ? undefined : { index, text },
});

test("agrupa por posición y texto, y cada captura sale una sola vez", () => {
  const items = [
    item("titulo", 0, "continúa", 0, "title"),
    item("a", 1, "continúa", 0),
    item("b", 2, "continúa", 0),
    item("c", 9, "continúa", 4),
    item("sug", 10, "continúa", 4, "suggestion"),
    item("rara", 11),
  ];
  const { turns, unclassified } = groupTurns(items);
  assert.deepEqual(turns.map((t) => [t.number, t.prompt, t.requests, t.durationMs]), [
    [1, "continúa", ["titulo", "a", "b"], 30],
    [2, "continúa", ["c", "sug"], 20],
  ]);
  assert.deepEqual(unclassified, ["rara"]);
});

test("el título va al turno más cercano en el tiempo; sin turnos, queda sin clasificar", () => {
  const { turns } = groupTurns([item("a", 0, "uno"), item("b", 100, "dos", 2), item("t", 101, "x", 0, "title")]);
  assert.deepEqual(turns[1]!.requests, ["b", "t"]);
  assert.deepEqual(groupTurns([item("t", 0, "x", 0, "title")]).unclassified, ["t"]);
});

test("un comando no tapa el resto del mensaje", () => {
  const command = "<command-name>/rename</command-name>\n<command-message>rename</command-message>\n<command-args>proxy</command-args>";
  const output = "<local-command-stdout>Session renamed</local-command-stdout>";
  assert.equal(findAnchor([user(command, output, "analiza esto")])!.text, "/rename proxy\nanaliza esto");
});

const afterClear = [
  "<local-command-caveat>The command below was run directly in Claude Code.</local-command-caveat>\n",
  "<command-name>/clear</command-name>\n  <command-message>clear</command-message>\n  <command-args></command-args>\n",
  "<local-command-stdout></local-command-stdout>\n",
];

test("un comando local como /clear no forma parte del mensaje", () => {
  assert.equal(findAnchor([user(reminder, ...afterClear, "holw")])!.text, "holw");
  assert.equal(findAnchor([user(...afterClear)]), undefined);
});
