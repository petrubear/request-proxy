// Formato de Codex (OpenAI Responses). Codex marca cada parte con su tipo y cada
// elemento con su turno, así que no hacen falta las heurísticas de Claude.
import { block as make, type Block, type Message } from "./blocks.ts";
import type { Anchor, Aux } from "./turns.ts";

type Json = Record<string, any>;

export const isCodexRequest = (request: Json | null | undefined) =>
  Array.isArray(request?.input) || typeof request?.input === "string";

const itemsOf = (request: Json): Json[] =>
  typeof request.input === "string" ? [{ type: "message", role: "user", content: request.input }] : (request.input ?? []);

const partsOf = (item: Json): Json[] =>
  typeof item.content === "string" ? [{ type: "input_text", text: item.content }] : (item.content ?? []);
const turnOf = (item: Json): string | undefined => item.internal_chat_message_metadata_passthrough?.turn_id;

/** Lo que escribió la persona dentro de un elemento; vacío si no hay nada suyo. */
function userText(item: Json): string {
  if (item?.role !== "user") return "";
  const kinds: string[] | undefined = item.internal_chat_message_metadata_passthrough?.content_item_kinds;
  return partsOf(item)
    .filter((p, i) => (kinds ? kinds[i] === "user.text" : !/^\s*(<[a-z_ ]+>|# AGENTS\.md)/i.test(String(p.text ?? ""))))
    .map((p) => String(p.text ?? ""))
    .join("\n")
    .trim();
}

export function anchor(request: Json): Anchor | undefined {
  const items = itemsOf(request);
  const turn: string | undefined = request.client_metadata?.turn_id;
  const mine = items.findIndex((i) => turnOf(i) === turn && userText(i));
  const index = turn && mine >= 0 ? mine : items.findLastIndex((i) => userText(i));
  return index < 0 ? undefined : { index, text: userText(items[index]!), key: turn };
}

/** El título llega en un hilo aparte que responde con un esquema fijo. */
export function classify(request: Json): Aux | undefined {
  const fields = Object.keys(request.text?.format?.schema?.properties ?? {});
  return fields.length === 1 && fields[0] === "title" ? "title" : undefined;
}

/** El proveedor puede fallar dentro de un 200. */
export const failed = (response: Json | null | undefined) =>
  Boolean(response?.error ?? response?.detail) || ["failed", "incomplete"].includes(response?.status);

export function titleOf(response: Json | null | undefined): string | undefined {
  const text = response?.output?.findLast?.((o: Json) => o.type === "message")?.content?.[0]?.text;
  try {
    const { title } = JSON.parse(text);
    return typeof title === "string" ? title : undefined;
  } catch {
    return undefined;
  }
}

const isCall = (type: unknown) => type === "function_call" || type === "custom_tool_call";
const isOutput = (type: unknown) => type === "function_call_output" || type === "custom_tool_call_output";
const unique = (names: string[]) => [...new Set(names)].join(", ");

export function describe(request: Json, response: Json | null | undefined, aux: Aux | undefined): Message {
  if (aux) return { key: aux };
  const items = itemsOf(request).filter((i) => i.type !== "additional_tools" && i.type !== "configuration_update" && i.role !== "developer");
  const results = items.slice(items.findLastIndex((i) => !isOutput(i.type)) + 1);
  if (results.length) {
    const names = results.map((r) => items.find((i) => isCall(i.type) && i.call_id === r.call_id)?.name ?? "?");
    return { key: "resultOf", name: unique(names) };
  }
  const calls = (response?.output ?? []).filter?.((o: Json) => isCall(o.type)).map((o: Json) => String(o.name)) ?? [];
  return calls.length ? { key: "callTo", name: unique(calls) } : { key: "response" };
}

const show = (value: unknown) => (typeof value === "string" ? value : JSON.stringify(value, null, 2));

const partText = (p: Json) =>
  typeof p?.text === "string" ? p.text
  : p?.type === "input_image" || p?.type === "input_file" ? `[${p.type}: ${String(p.image_url ?? p.file_data ?? "").length}]`
  : show(p);
const textOf = (value: unknown) => (Array.isArray(value) ? value.map(partText).join("\n") : show(value ?? ""));

/** Las herramientas pueden venir agrupadas en espacios de nombres. */
const flatten = (list: Json[], prefix = ""): Json[] =>
  list.flatMap((t) => (t.type === "namespace" ? flatten(t.tools ?? [], `${prefix}${t.name}.`) : [{ ...t, name: `${prefix}${t.name ?? t.type}` }]));

function itemBlocks(zone: Block["zone"], item: Json, names: Map<string, string>): Block[] {
  const type = item.type ?? "message";
  if (type === "message") {
    if (item.role === "assistant") {
      return [make(zone, "text", { key: zone === "res" ? "reply" : "previousReply" }, textOf(partsOf(item)))];
    }
    const kinds: string[] | undefined = item.internal_chat_message_metadata_passthrough?.content_item_kinds;
    // Cada parte por separado: junto a lo que escribió la persona van textos del agente.
    return partsOf(item).map((p, i) => {
      const text = partText(p);
      if (item.role !== "user") return make(zone, "other", { key: "systemNotice" }, text);
      const own = userText({ ...item, content: [p], internal_chat_message_metadata_passthrough: kinds && { content_item_kinds: [kinds[i]] } });
      return own ? make(zone, "user", { key: "user" }, own) : make(zone, "other", { key: "reminder" }, text);
    });
  }
  if (isCall(type)) {
    names.set(item.call_id, item.name);
    return [make(zone, "tool_use", { key: "call", name: item.name }, String(item.input ?? item.arguments ?? ""))];
  }
  if (isOutput(type)) {
    const name = names.get(item.call_id);
    return [make(zone, "tool_result", name ? { key: "result", name } : { key: "resultUnknown" }, textOf(item.output))];
  }
  if (type === "reasoning") {
    const text = [...(item.summary ?? []), ...(item.content ?? [])].map(partText).join("\n");
    if (text) return [make(zone, "thinking", { key: "thinking" }, text)];
    return [make(zone, "thinking", { key: "thinkingHidden" }, "", { key: "thinkingEncrypted" })];
  }
  return [make(zone, "other", { key: "block", name: String(type) }, show(item))];
}

function responseBlocks(response: Json | null | undefined, names: Map<string, string>): Block[] {
  const empty = make("res", "other", { key: "reply" }, "", { key: "noResponse" });
  if (!response) return [empty];
  if (response._proxy?.raw !== undefined) return [make("res", "other", { key: "raw" }, String(response._proxy.raw))];
  if (response._proxy?.base64 !== undefined) {
    return [make("res", "other", { key: "encoded" }, "", { key: "encoded", name: response._proxy.encoding })];
  }
  const blocks: Block[] = (response.output ?? []).flatMap((o: Json) => itemBlocks("res", o, names));
  const n = response.usage?.output_tokens_details?.reasoning_tokens;
  if (n) for (const b of blocks) if (b.note?.key === "thinkingEncrypted") b.note = { key: "thinkingEncryptedTokens", n };
  // Un rechazo del proveedor no trae "output": llega como error o detail.
  const error = response.error ?? response.detail;
  if (error) blocks.push(make("res", "error", { key: "providerError" }, show(error)));
  if (response.status && !["completed", "in_progress"].includes(response.status)) {
    blocks.push(make("res", "error", { key: "status", name: response.status }, show(response.incomplete_details ?? response.status)));
  }
  if (response._proxy?.truncated) blocks.push(make("res", "error", { key: "incomplete" }, "", { key: "truncated" }));
  if (response._proxy?.unhandled) blocks.push(make("res", "other", { key: "unhandled" }, show(response._proxy.unhandled)));
  return blocks.length ? blocks : [empty];
}

/** Un elemento del historial como texto, sin perder nada de lo que no se reconoce. */
function historyEntry(item: Json): string {
  const type = item.type ?? "message";
  if (type === "message") return `${item.role} ──\n${textOf(partsOf(item))}`;
  if (isCall(type)) return `${type} ${item.name} ──\n${show(item.input ?? item.arguments ?? "")}`;
  if (isOutput(type)) return `${type} ──\n${textOf(item.output)}`;
  if (type === "reasoning") {
    const text = [...(item.summary ?? []), ...(item.content ?? [])].map(partText).join("\n");
    return `${type} ──\n${text || `(oculto: ${String(item.encrypted_content ?? "").length} caracteres cifrados)`}`;
  }
  return `${type} ──\n${show(item)}`;
}

export function blocks(request: Json, response: Json | null | undefined): Block[] {
  const items = itemsOf(request);
  const names = new Map<string, string>();
  for (const item of items) if (isCall(item.type)) names.set(item.call_id, item.name);

  const tools = flatten([
    ...(request.tools ?? []),
    ...items.filter((i) => i.type === "additional_tools").flatMap((i) => i.tools ?? []),
  ]);
  const messages = items.filter((i) => i.type !== "additional_tools");

  // Antes del primer mensaje de la persona: instrucciones y contexto del agente.
  const preamble = messages.slice(0, Math.max(messages.findIndex((i) => userText(i)), 0));
  const system = [
    ...(request.instructions ? [String(request.instructions)] : []),
    ...preamble.filter((i) => i.role === "developer" || i.role === "system").map((i) => textOf(partsOf(i))),
  ];

  const current = anchor(request);
  const own = current && messages.indexOf(items[current.index]!);
  const turn: string | undefined = request.client_metadata?.turn_id;
  // El turno actual empieza en su primer elemento, que puede ser un aviso anterior al mensaje.
  const tagged = turn ? messages.findIndex((i, n) => n >= preamble.length && turnOf(i) === turn) : -1;
  const start = tagged >= 0 ? tagged : Math.max(own ?? preamble.length, preamble.length);
  const history = messages.slice(preamble.length, start);

  const out: Block[] = [];
  if (system.length) out.push(make("req", "system", { key: "system" }, system.join("\n\n")));
  if (tools.length) {
    const text = tools.map((t) => `${t.name}\n${t.description ?? ""}\n${show(t.parameters ?? t.format ?? t)}`).join("\n\n");
    out.push(make("req", "tools", { key: "tools", n: tools.length }, text));
  }
  // El contexto inicial (AGENTS.md, entorno) acompaña a todos los turnos.
  for (const item of preamble.filter((i) => i.role === "user")) out.push(...itemBlocks("req", item, names));
  if (history.length) {
    const text = history.map((item, n) => `── ${n + 1}. ${historyEntry(item)}`).join("\n\n");
    out.push(make("req", "history", { key: "history", n: history.length }, text));
  }
  for (const item of messages.slice(start)) out.push(...itemBlocks("req", item, names));
  return [...out, ...responseBlocks(response, names)];
}
