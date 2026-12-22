import { fence, json, type View } from "./markdown.ts";

type Item = Record<string, any>;

/** Eventos cuyo contenido llega completo en `output_item.done`. */
const REDUNDANT = new Set([
  "response.created", "response.in_progress", "response.queued",
  "response.content_part.added", "response.content_part.done",
  "response.output_text.done", "response.refusal.done",
  "response.function_call_arguments.done", "response.custom_tool_call_input.done",
  "response.reasoning_summary_part.added", "response.reasoning_summary_part.done",
  "response.reasoning_summary_text.done", "response.reasoning_text.done",
]);
const FINAL = new Set(["response.completed", "response.incomplete", "response.failed"]);

/** Añade un fragmento a un elemento que aún no terminó. */
function addDelta(item: Item, type: string, at: number, delta: string): boolean {
  if (type === "response.function_call_arguments.delta") item.arguments = (item.arguments ?? "") + delta;
  else if (type === "response.custom_tool_call_input.delta") item.input = (item.input ?? "") + delta;
  else {
    const [list, kind] = type === "response.output_text.delta" ? ["content", "output_text"]
      : type === "response.refusal.delta" ? ["content", "refusal"]
      : type === "response.reasoning_summary_text.delta" ? ["summary", "summary_text"]
      : type === "response.reasoning_text.delta" ? ["content", "reasoning_text"]
      : [];
    if (!list) return false;
    const parts: Item[] = (item[list] ??= []);
    const part = (parts[at] ??= { type: kind, text: "" });
    const field = kind === "refusal" ? "refusal" : "text";
    part[field] = (part[field] ?? "") + delta;
  }
  return true;
}

/**
 * Reensambla los eventos SSE en un objeto como la respuesta sin streaming.
 * Lo que no encaja va en `_proxy`: el JSON es la única copia de la respuesta.
 */
function fromStream(text: string): Item {
  let response: Item = {};
  const items: Item[] = [];
  const finished = new Set<number>();
  const unhandled: unknown[] = [];
  const metadata: unknown[] = [];
  let ended = false;
  for (const line of text.split("\n")) {
    if (!line.startsWith("data:")) continue;
    let event: Item;
    try {
      event = JSON.parse(line.slice(5));
    } catch {
      unhandled.push(line.trimEnd());
      continue;
    }
    const type = String(event.type);
    const at = event.output_index as number;
    if (type === "response.created") response = { ...event.response };
    else if (type === "response.output_item.added") items[at] ??= structuredClone(event.item);
    else if (type === "response.output_item.done") {
      items[at] = event.item;
      finished.add(at);
    } else if (FINAL.has(type)) {
      ended = true;
      response = { ...event.response };
    } else if (type === "error") {
      ended = true;
      unhandled.push(event);
    } else if (type === "response.metadata") metadata.push(event);
    else if (type.endsWith(".delta")) {
      const part = event.content_index ?? event.summary_index ?? 0;
      if (finished.has(at)) continue;
      if (!items[at] || !addDelta(items[at]!, type, part, String(event.delta ?? ""))) unhandled.push(event);
    } else if (!REDUNDANT.has(type)) unhandled.push(event);
  }
  // El evento final puede traer la salida vacía: valen los elementos ya recibidos.
  const final: Item[] = response.output ?? [];
  const output = Array.from({ length: Math.max(items.length, final.length) }, (_, i) => (finished.has(i) ? items[i] : (final[i] ?? items[i])));
  response.output = output.filter(Boolean);
  const proxy = {
    ...(!ended && { truncated: true }),
    ...(unhandled.length && { unhandled }),
    ...(metadata.length && { metadata }),
  };
  if (Object.keys(proxy).length) response._proxy = proxy;
  return response;
}

/** El cuerpo de una respuesta como valor JSON; null si no hubo. */
export function parseResponse(text: string): unknown {
  if (!text) return null;
  if (/^(event|data):/.test(text)) return fromStream(text);
  try {
    return JSON.parse(text);
  } catch {
    return { _proxy: { raw: text } };
  }
}

function part(p: Item): string {
  if (typeof p?.text === "string") return fence(p.text);
  if (p?.type === "input_image" || p?.type === "input_file") {
    const data = String(p.image_url ?? p.file_data ?? "");
    return `**${p.type}** (${data.length} caracteres en base64 o URL, ver request.json)`;
  }
  return json(p);
}

function content(value: unknown): string {
  if (typeof value === "string") return fence(value);
  if (Array.isArray(value)) return value.map(part).join("\n\n");
  return value === undefined ? "" : json(value);
}

const callHead = (i: Item) => `**${i.type}**${i.name ? ` \`${i.name}\`` : ""}${i.call_id ? ` (${i.call_id})` : ""}`;

function item(i: Item): { title: string; body: string } {
  switch (i?.type) {
    case undefined:
    case "message":
      return { title: String(i.role), body: content(i.content) };
    case "function_call":
      return { title: i.type, body: `${callHead(i)}\n\n${fence(String(i.arguments ?? ""))}` };
    case "custom_tool_call":
      return { title: i.type, body: `${callHead(i)}\n\n${fence(String(i.input ?? ""))}` };
    case "function_call_output":
    case "custom_tool_call_output":
      return { title: i.type, body: `${callHead(i)}\n\n${content(i.output)}` };
    case "reasoning": {
      const texts = [...(i.summary ?? []), ...(i.content ?? [])].map(part).join("\n\n");
      const hidden = `(sin texto visible; ${String(i.encrypted_content ?? "").length} caracteres cifrados)`;
      return { title: i.type, body: texts || hidden };
    }
    default:
      return { title: String(i.type), body: json(i) };
  }
}

/** Las herramientas pueden venir agrupadas en espacios de nombres. */
function tools(list: Item[], prefix = ""): string[] {
  return list.flatMap((t) => {
    const name = `${prefix}${t.name ?? t.type}`;
    if (t.type === "namespace") return tools(t.tools ?? [], `${name}.`);
    const description = t.description ? `${fence(t.description)}\n\n` : "";
    return [`### ${name}\n\n${description}${json(t.parameters ?? t.format ?? t)}`];
  });
}

function response(value: any): string {
  if (value === null) return "(vacía)";
  if (value?._proxy?.raw !== undefined) {
    return `> No se pudo interpretar la respuesta.\n\n${fence(value._proxy.raw)}`;
  }
  if (!Array.isArray(value?.output)) return json(value);
  const notes = [];
  if (value._proxy?.truncated) notes.push("> Respuesta truncada: el stream no llegó a su final.");
  if (value.status && value.status !== "completed") notes.push(`**status**: ${value.status}`);
  if (value.error) notes.push(`**error**\n\n${json(value.error)}`);
  if (value.incomplete_details) notes.push(`**incomplete_details**\n\n${json(value.incomplete_details)}`);
  if (value._proxy?.unhandled) notes.push(`> Eventos sin interpretar:\n\n${json(value._proxy.unhandled)}`);
  const parts = value.output.map((o: Item) => {
    const { title, body } = item(o);
    return o.type === "message" ? body : body.startsWith("**") ? body : `**${title}**\n\n${body}`;
  });
  if (value.usage) parts.push(`**usage**\n\n${json(value.usage)}`);
  return [...notes, ...parts].join("\n\n");
}

export function renderOpenAI(requestText: string, parsedResponse: unknown): View {
  let request: Item;
  try {
    request = JSON.parse(requestText);
    if (request?.input === undefined) throw new Error();
  } catch {
    return {
      messages: `> No se pudo interpretar la petición.\n\n${fence(requestText)}`,
      response: response(parsedResponse),
    };
  }
  const { instructions, tools: declared = [], input, ...parameters } = request;
  const items: Item[] = typeof input === "string" ? [{ type: "message", role: "user", content: input }] : input;
  const added = items.filter((i) => i?.type === "additional_tools").flatMap((i) => i.tools ?? []);
  const messages = items
    .filter((i) => i?.type !== "additional_tools")
    .map((i, n) => {
      const { title, body } = item(i);
      return `### ${n + 1}. ${title}\n\n${body}`;
    });
  return {
    parameters: json(parameters),
    system: instructions === undefined ? undefined : content(instructions),
    tools: tools([...declared, ...added]).join("\n\n") || undefined,
    messages: messages.join("\n\n"),
    response: response(parsedResponse),
  };
}
