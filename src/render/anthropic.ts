import { fence, json, type View } from "./markdown.ts";

type Block = Record<string, any>;

function block(b: Block): string {
  switch (b.type) {
    case "text":
      return fence(String(b.text ?? ""));
    case "thinking":
      return `**thinking**\n\n${fence(String(b.thinking ?? ""))}`;
    case "tool_use":
      return `**tool_use** \`${b.name}\`${b.id ? ` (${b.id})` : ""}\n\n${json(b.input)}`;
    case "tool_result":
      return `**tool_result**${b.is_error ? " (error)" : ""}${b.tool_use_id ? ` (${b.tool_use_id})` : ""}\n\n${content(b.content)}`;
    case "image":
    case "document":
      return `**${b.type}** (${String(b.source?.data ?? "").length} caracteres en base64, ver request.json)`;
    default:
      return json(b);
  }
}

function content(value: unknown): string {
  if (typeof value === "string") return fence(value);
  if (Array.isArray(value)) return value.map(block).join("\n\n");
  return value === undefined ? "" : json(value);
}

/**
 * Reensambla los eventos SSE en un mensaje como el de la respuesta sin streaming.
 * Lo que no encaja va en `_proxy`: el JSON es la única copia de la respuesta.
 */
function fromStream(text: string): Block {
  const message: Block = { content: [] };
  const partialInput: string[] = [];
  const unhandled: unknown[] = [];
  let finished = false;
  for (const line of text.split("\n")) {
    if (!line.startsWith("data:")) continue;
    let event: Block;
    try {
      event = JSON.parse(line.slice(5));
    } catch {
      unhandled.push(line.trimEnd());
      continue;
    }
    const at = event.index as number;
    const current: Block | undefined = message.content[at];
    const delta: Block = event.delta ?? {};
    if (event.type === "message_start") {
      Object.assign(message, event.message, { content: [] });
    } else if (event.type === "content_block_start") {
      message.content[at] = { ...event.content_block };
    } else if (event.type === "content_block_delta" && current) {
      if (delta.type === "text_delta") current.text += delta.text;
      else if (delta.type === "thinking_delta") current.thinking += delta.thinking;
      else if (delta.type === "signature_delta") current.signature = (current.signature ?? "") + delta.signature;
      else if (delta.type === "citations_delta") current.citations = [...(current.citations ?? []), delta.citation];
      else if (delta.type === "input_json_delta") partialInput[at] = (partialInput[at] ?? "") + delta.partial_json;
      else unhandled.push(event);
    } else if (event.type === "message_delta") {
      const { type, delta: changes, usage, ...extra } = event;
      Object.assign(message, changes, extra);
      message.usage = { ...message.usage, ...usage };
    } else if (event.type === "message_stop") {
      finished = true;
    } else if (event.type === "error") {
      finished = true;
      unhandled.push(event);
    } else if (event.type !== "content_block_stop" && event.type !== "ping") {
      unhandled.push(event);
    }
  }
  partialInput.forEach((raw, at) => {
    if (!raw) return;
    try {
      message.content[at].input = JSON.parse(raw);
    } catch {
      message.content[at].input = raw;
    }
  });
  if (!finished || unhandled.length) {
    message._proxy = { ...(!finished && { truncated: true }), ...(unhandled.length && { unhandled }) };
  }
  return message;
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

function response(value: any): string {
  if (value === null) return "(vacía)";
  if (value?._proxy?.raw !== undefined) {
    return `> No se pudo interpretar la respuesta.\n\n${fence(value._proxy.raw)}`;
  }
  if (!Array.isArray(value?.content)) return json(value);
  const parts = value.content.filter(Boolean).map(block);
  if (value.stop_reason) parts.push(`**stop_reason**: ${value.stop_reason}`);
  if (value.usage) parts.push(`**usage**\n\n${json(value.usage)}`);
  const notes = [];
  if (value._proxy?.truncated) notes.push("> Respuesta truncada: el stream no llegó a su final.");
  if (value._proxy?.unhandled) notes.push(`> Eventos sin interpretar:\n\n${json(value._proxy.unhandled)}`);
  return [...notes, ...parts].join("\n\n");
}

export function renderAnthropic(requestText: string, parsedResponse: unknown): View {
  let request: Block;
  try {
    request = JSON.parse(requestText);
    if (!Array.isArray(request?.messages)) throw new Error();
  } catch {
    return {
      messages: `> No se pudo interpretar la petición.\n\n${fence(requestText)}`,
      response: response(parsedResponse),
    };
  }
  const { system, tools, messages, ...parameters } = request;
  return {
    parameters: json(parameters),
    system: system === undefined ? undefined : content(system),
    tools: (tools as Block[] | undefined)
      ?.map((t) => `### ${t.name}\n\n${t.description ? `${fence(t.description)}\n\n` : ""}${json(t.input_schema ?? t)}`)
      .join("\n\n"),
    messages: (messages as Block[]).map((m, i) => `### ${i + 1}. ${m.role}\n\n${content(m.content)}`).join("\n\n"),
    response: response(parsedResponse),
  };
}
