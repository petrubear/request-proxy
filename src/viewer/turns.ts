export type Aux = "title" | "suggestion" | "probe";

export interface Anchor {
  index: number;
  text: string;
  /** Identificador del turno, si el agente lo envía. */
  key?: string;
}

export interface TurnItem {
  id: string;
  time: number;
  durationMs: number;
  aux?: Aux;
  anchor?: Anchor;
}

export interface Turn {
  number: number;
  prompt: string;
  durationMs: number;
  requests: string[];
}

type Json = Record<string, any>;

const SUGGESTION = "[SUGGESTION MODE:";

/** Todo el texto de un mensaje, venga como cadena o como bloques. */
function textsOf(message: Json): string[] {
  const { content } = message;
  if (typeof content === "string") return [content];
  if (!Array.isArray(content)) return [];
  return content.filter((b) => b?.type === "text").map((b) => String(b.text ?? ""));
}

/** Lo que escribió la persona: sin recordatorios ni marcas que añade el agente. */
// Un comando local (/clear, /rename) no se envía como petición: el agente solo lo anota.
const LOCAL = /<local-command-caveat>[\s\S]*?<\/local-command-caveat>/g;
const COMMAND_TAGS = /<command-(name|message|args)>[\s\S]*?<\/command-\1>/g;

export const isLocalCommand = (message: Json) => textsOf(message).some((t) => t.includes("<local-command-caveat>"));

export function ownText(message: Json): string {
  if (message?.role !== "user") return "";
  if (Array.isArray(message.content) && message.content.some((b: Json) => b?.type === "tool_result")) return "";
  const args = textsOf(message).map((t) => /<command-args>([\s\S]*?)<\/command-args>/.exec(t)?.[1]).find((a) => a !== undefined);
  const local = isLocalCommand(message);
  const text = textsOf(message)
    .join("\n")
    .replace(LOCAL, "")
    .replace(COMMAND_TAGS, (tag) => (local ? "" : tag))
    .replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, "")
    .replace(/\[Request interrupted by user[^\]]*\]/g, "")
    .replace(/<local-command-stdout>[\s\S]*?<\/local-command-stdout>/g, "")
    .replace(/<command-(message|args)>[\s\S]*?<\/command-\1>/g, "")
    .replace(/<command-name>([^<]*)<\/command-name>/g, (_, name) => `${name} ${args ?? ""}`.trim())
    .replace(/\n\s*\n/g, "\n")
    .trim();
  return text.startsWith(SUGGESTION) ? "" : text;
}

export function findAnchor(messages: Json[] | undefined): Anchor | undefined {
  for (let index = (messages?.length ?? 0) - 1; index >= 0; index--) {
    const text = ownText(messages![index]!);
    if (text) return { index, text };
  }
  return undefined;
}

function isTitle(response: Json | null | undefined): boolean {
  const text = response?.content?.find?.((b: Json) => b?.type === "text")?.text;
  if (typeof text !== "string") return false;
  try {
    const value = JSON.parse(text);
    return typeof value?.title === "string" && Object.keys(value).length === 1;
  } catch {
    return false;
  }
}

/** Peticiones que el agente hace por su cuenta. */
export function classify(request: Json | null | undefined, response: Json | null | undefined): Aux | undefined {
  const lastUser = [...(request?.messages ?? [])].reverse().find((m: Json) => m?.role === "user");
  if (lastUser && textsOf(lastUser).some((t) => t.trimStart().startsWith(SUGGESTION))) return "suggestion";
  if (request?.tools?.length) return undefined;
  if (isTitle(response)) return "title";
  return request?.max_tokens === 1 ? "probe" : undefined;
}

export function groupTurns(items: TurnItem[]): { turns: Turn[]; unclassified: string[] } {
  const ordered = [...items].sort((a, b) => a.time - b.time || a.id.localeCompare(b.id));
  const groups = new Map<string, { prompt: string; start: number; items: TurnItem[] }>();
  const loose: TurnItem[] = [];
  const unclassified: string[] = [];

  for (const item of ordered) {
    // El título y la comprobación llevan su propio texto: crearían turnos falsos.
    if (item.aux === "title" || item.aux === "probe") {
      loose.push(item);
    } else if (item.anchor) {
      const key = item.anchor.key ?? `${item.anchor.index}\n${item.anchor.text}`;
      const group = groups.get(key) ?? { prompt: item.anchor.text, start: item.time, items: [] };
      group.items.push(item);
      groups.set(key, group);
    } else {
      unclassified.push(item.id);
    }
  }

  const list = [...groups.values()];
  for (const item of loose) {
    const nearest = list.reduce<(typeof list)[number] | undefined>(
      (best, g) => (!best || Math.abs(g.start - item.time) < Math.abs(best.start - item.time) ? g : best),
      undefined,
    );
    if (nearest) nearest.items.push(item);
    else unclassified.push(item.id);
  }

  const turns = list.map((group, i) => {
    const own = group.items.sort((a, b) => a.time - b.time || a.id.localeCompare(b.id));
    return {
      number: i + 1,
      prompt: group.prompt,
      durationMs: own.reduce((sum, item) => sum + item.durationMs, 0),
      requests: own.map((item) => item.id),
    };
  });
  return { turns, unclassified };
}
