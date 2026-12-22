import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

export const SESSION = "11111111-aaaa-bbbb-cccc-000000000001";

export interface FakeCapture {
  n: number;
  session?: string;
  messages?: unknown[];
  system?: unknown;
  tools?: unknown[];
  maxTokens?: number;
  response?: unknown;
  status?: number;
  outcome?: string;
}

export const user = (...texts: string[]) => ({
  role: "user",
  content: texts.map((text) => ({ type: "text", text })),
});
export const reply = (text: string) => ({ content: [{ type: "text", text }], stop_reason: "end_turn" });
export const toolUse = (id: string, name: string) => ({ type: "tool_use", id, name, input: { path: "a" } });
export const toolResult = (id: string, content: string) => ({
  role: "user",
  content: [{ type: "tool_result", tool_use_id: id, content }],
});
export const TOOLS = [{ name: "Read", description: "lee", input_schema: { type: "object" } }];

export const fakeId = (n: number, session?: string) =>
  `2026-01-01T10-${String(Math.floor(n / 60) % 60).padStart(2, "0")}-${String(n % 60).padStart(2, "0")}-000Z-` +
  `${n.toString(16).padStart(6, "0")}_${session ? session.slice(0, 8) : "sin-sesion"}`;

/** Escribe una captura con el formato del proxy y devuelve su id. */
export async function writeFake(dir: string, capture: FakeCapture): Promise<string> {
  const { n, session, messages = [user("hola")], system, tools = TOOLS, maxTokens = 1000 } = capture;
  const { response = reply("ok"), status = 200, outcome = "complete" } = capture;
  const id = fakeId(n, session);
  const started = `${id.slice(0, 13)}:${id.slice(14, 16)}:${id.slice(17, 19)}.000Z`;
  const headers = ["content-type: application/json", ...(session ? [`X-Claude-Code-Session-Id: ${session}`] : [])];
  const md = [
    "---", `id: ${id}`, "target: claude", `started: ${started}`, "duration_ms: 1000", "method: POST",
    "path: /v1/messages", `status: ${status}`, `outcome: ${outcome}`, "---", "",
    "## Cabeceras de petición", "", "```", ...headers, "```", "", "## Parámetros", "",
  ].join("\n");
  const request = { model: "modelo-x", max_tokens: maxTokens, system, tools, messages };
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, `${id}.request.json`), JSON.stringify(request, null, 2));
  await writeFile(path.join(dir, `${id}.response.json`), JSON.stringify(response, null, 2));
  await writeFile(path.join(dir, `${id}.md`), md);
  return id;
}

export const CODEX_SESSION = "0199aaaa-0000-7000-8000-000000000001";

type Item = Record<string, unknown>;
const meta = (turn?: string) => (turn ? { internal_chat_message_metadata_passthrough: { turn_id: turn } } : {});
export const codexMessage = (role: string, turn: string | undefined, parts: [kind: string, text: string][]) => ({
  type: "message",
  role,
  content: parts.map(([, text]) => ({ type: role === "assistant" ? "output_text" : "input_text", text })),
  internal_chat_message_metadata_passthrough: { ...(turn && { turn_id: turn }), content_item_kinds: parts.map(([kind]) => kind) },
});
export const codexCall = (id: string, turn: string) => ({ type: "custom_tool_call", call_id: id, name: "exec", input: "echo hola", ...meta(turn) });
export const codexOutput = (id: string, turn: string, text: string) => ({
  type: "custom_tool_call_output", call_id: id, output: [{ type: "input_text", text }], ...meta(turn),
});
/** Lo que Codex manda antes del primer mensaje de la persona. */
export const codexPreamble = (turn: string): Item[] => [
  { type: "additional_tools", role: "developer", tools: [{ type: "namespace", name: "esp", tools: [{ type: "custom", name: "exec" }, { type: "function", name: "leer" }] }] },
  codexMessage("developer", turn, [["model.base_instructions", "Eres un agente"]]),
  codexMessage("user", turn, [["agents_md.instructions", "# AGENTS.md instructions"], ["environments.environment_context", "<environment_context>x</environment_context>"]]),
];
export const codexReply = (text: string) => ({ status: "completed", output: [{ type: "message", role: "assistant", content: [{ type: "output_text", text }] }] });

export interface FakeCodex {
  n: number;
  input: Item[];
  turn?: string;
  session?: string;
  source?: "user" | "thread_title";
  response?: unknown;
  outcome?: string;
}

/** Captura de Codex; sin `turn` no lleva metadatos de turno. */
export async function writeCodex(dir: string, capture: FakeCodex): Promise<string> {
  const { n, input, turn, session = CODEX_SESSION, source = "user", outcome = "complete" } = capture;
  const { response = codexReply("ok") } = capture;
  const id = fakeId(n, session);
  const started = `${id.slice(0, 13)}:${id.slice(14, 16)}:${id.slice(17, 19)}.000Z`;
  const turnMeta = turn ? JSON.stringify({ turn_id: turn, thread_source: source }) : undefined;
  const md = [
    "---", `id: ${id}`, "target: codex", `started: ${started}`, "duration_ms: 1000", "method: POST",
    "path: /backend-api/codex/responses", "status: 200", `outcome: ${outcome}`, "---", "",
    "## Cabeceras de petición", "", "```", ...(turnMeta ? [`x-codex-turn-metadata: ${turnMeta}`] : []), `session-id: ${session}`, "```", "", "## Parámetros", "",
  ].join("\n");
  const request = {
    model: "modelo-c",
    input,
    ...(source === "thread_title" && { text: { format: { name: "codex_output_schema", schema: { properties: { title: {} } } } } }),
    ...(turnMeta && { client_metadata: { turn_id: turn, "x-codex-turn-metadata": turnMeta } }),
  };
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, `${id}.request.json`), JSON.stringify(request, null, 2));
  await writeFile(path.join(dir, `${id}.response.json`), JSON.stringify(response, null, 2));
  await writeFile(path.join(dir, `${id}.md`), md);
  return id;
}
