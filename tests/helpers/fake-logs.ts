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
