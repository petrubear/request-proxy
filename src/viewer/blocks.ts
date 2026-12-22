import { isLocalCommand } from "./turns.ts";

export type Kind =
  | "system" | "tools" | "history" | "user" | "tool_use" | "tool_result"
  | "thinking" | "text" | "error" | "other";

/** Texto de interfaz: el navegador lo traduce. */
export interface Message {
  key: string;
  name?: string;
  n?: number;
}

export interface Block {
  zone: "req" | "res";
  kind: Kind;
  label: Message;
  /** Sustituye al texto cuando no hay contenido capturado que mostrar. */
  note?: Message;
  bytes: number;
  text: string;
  collapsed: boolean;
}

export const PREVIEW_LIMIT = 20_000;

type Json = Record<string, any>;

export const block = (zone: Block["zone"], kind: Kind, label: Message, text: string, note?: Message): Block => ({
  zone, kind, label, note, text,
  bytes: Buffer.byteLength(text),
  // Abiertos solo lo que escribió la persona y el texto que respondió el modelo.
  collapsed: !(kind === "user" || (kind === "text" && zone === "res")),
});

const l = (key: string, extra: Omit<Message, "key"> = {}): Message => ({ key, ...extra });

const show = (value: unknown) => (typeof value === "string" ? value : JSON.stringify(value, null, 2));

function plain(content: unknown): string {
  if (!Array.isArray(content)) return show(content ?? "");
  return content
    .map((b: Json) => {
      if (b?.type === "text") return String(b.text ?? "");
      if (b?.type === "thinking") return String(b.thinking ?? "");
      if (b?.type === "image" || b?.type === "document") {
        return `[${b.type}: ${String(b.source?.data ?? "").length} base64]`;
      }
      if (b?.type === "tool_use") return `${b.name} ${show(b.input)}`;
      if (b?.type === "tool_result") return plain(b.content);
      return show(b);
    })
    .join("\n");
}

function contentBlock(zone: Block["zone"], role: string, b: Json, tools: Map<string, string>, local = false): Block {
  switch (b?.type) {
    case "text": {
      const text = String(b.text ?? "");
      if (local && /^\s*<(local-command|command)-/.test(text)) return block(zone, "other", l("localCommand"), text);
      if (role === "assistant") return block(zone, "text", l(zone === "res" ? "reply" : "previousReply"), text);
      if (text.trimStart().startsWith("[SUGGESTION MODE:")) return block(zone, "other", l("agentInstruction"), text);
      const own = text.replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, "").trim();
      if (role === "user" && own) return block(zone, "user", l("user"), own);
      return block(zone, "other", l(role === "user" ? "reminder" : "systemNotice"), text);
    }
    case "thinking":
      if (b.thinking) return block(zone, "thinking", l("thinking"), String(b.thinking));
      return block(zone, "thinking", l("thinkingHidden"), "", l("thinkingHidden"));
    case "tool_use":
      tools.set(b.id, b.name);
      return block(zone, "tool_use", l("call", { name: b.name }), show(b.input));
    case "tool_result": {
      const name = tools.get(b.tool_use_id);
      return block(zone, b.is_error ? "error" : "tool_result", name ? l("result", { name }) : l("resultUnknown"), plain(b.content));
    }
    default:
      return block(zone, "other", l("block", { name: String(b?.type ?? "?") }), plain([b]));
  }
}

function messageBlocks(zone: Block["zone"], message: Json, tools: Map<string, string>): Block[] {
  const content = typeof message.content === "string" ? [{ type: "text", text: message.content }] : message.content;
  const local = isLocalCommand(message);
  return Array.isArray(content) ? content.map((b) => contentBlock(zone, message.role, b, tools, local)) : [];
}

function responseBlocks(response: Json | null | undefined, tools: Map<string, string>): Block[] {
  if (!response) return [block("res", "other", l("reply"), "", l("noResponse"))];
  if (response._proxy?.raw !== undefined) return [block("res", "other", l("raw"), String(response._proxy.raw))];
  if (response._proxy?.base64 !== undefined) {
    return [block("res", "other", l("encoded"), "", l("encoded", { name: response._proxy.encoding }))];
  }
  if (response.type === "error") return [block("res", "error", l("providerError"), show(response.error))];
  const blocks = Array.isArray(response.content)
    ? response.content.filter(Boolean).map((b: Json) => contentBlock("res", "assistant", b, tools))
    : [block("res", "other", l("reply"), show(response))];
  // La API informa los tokens de toda la respuesta, no de cada bloque.
  const n = response.usage?.output_tokens_details?.thinking_tokens;
  if (n) {
    for (const b of blocks) if (b.note?.key === "thinkingHidden") b.note = l("thinkingHiddenTokens", { n });
  }
  if (response._proxy?.truncated) blocks.push(block("res", "error", l("incomplete"), "", l("truncated")));
  if (response._proxy?.unhandled) {
    blocks.push(block("res", "other", l("unhandled"), show(response._proxy.unhandled)));
  }
  return blocks;
}

/** `anchor` es el índice del mensaje que abre el turno: lo anterior es historial. */
export function buildBlocks(request: Json | null | undefined, response: unknown, anchor: number | undefined): Block[] {
  const tools = new Map<string, string>();
  const blocks: Block[] = [];
  if (request?.system !== undefined) blocks.push(block("req", "system", l("system"), plain(request.system)));
  if (request?.tools?.length) {
    const text = request.tools
      .map((t: Json) => `${t.name}\n${t.description ?? ""}\n${show(t.input_schema ?? t)}`)
      .join("\n\n");
    blocks.push(block("req", "tools", l("tools", { n: request.tools.length }), text));
  }
  const messages: Json[] = request?.messages ?? [];
  const start = anchor ?? 0;
  if (start > 0) {
    const old = messages.slice(0, start);
    for (const m of old) {
      for (const b of Array.isArray(m.content) ? m.content : []) if (b?.type === "tool_use") tools.set(b.id, b.name);
    }
    const text = old.map((m, i) => `── ${i + 1}. ${m.role} ──\n${plain(m.content)}`).join("\n\n");
    blocks.push(block("req", "history", l("history", { n: start }), text));
  }
  for (const message of messages.slice(start)) blocks.push(...messageBlocks("req", message, tools));
  return [...blocks, ...responseBlocks(response as Json, tools)];
}

export function preview({ text, ...block }: Block) {
  return { ...block, preview: text.slice(0, PREVIEW_LIMIT), truncated: text.length > PREVIEW_LIMIT };
}
