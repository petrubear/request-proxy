import { constants } from "node:fs";
import { lstat, open, readdir } from "node:fs/promises";
import path from "node:path";
import { buildBlocks, type Kind, type Message } from "./blocks.ts";
import * as codex from "./codex.ts";
import { parseOmitted } from "./omitted.ts";
import { classify, findAnchor, groupTurns, type Anchor, type Aux } from "./turns.ts";

const FILE = /^(\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d-\d{3}Z-[0-9a-f]{6}(?:_[A-Za-z0-9-]+)?)\.(md|request\.json|response\.json|request\.bin|response\.bin)$/;
const NO_SESSION = "sin-sesion";
const OLD_FORMAT = "oldFormat";
const HEAD_LIMIT = 64 * 1024;
const TITLE_LIMIT = 8 * 1024;
/** Margen entre una sesión de Codex y la petición de su título. */
const TITLE_WINDOW_MS = 60_000;

type Json = Record<string, any>;
type Parts = Set<string>;

interface Head {
  id: string;
  startedAt: string;
  status?: number;
  outcome?: string;
  durationMs: number;
  session?: string;
  agent?: string;
  /** Petición de título de Codex, que llega con otra sesión. */
  titleThread?: boolean;
  issue?: string;
}

interface Summary {
  model?: string;
  aux?: Aux;
  anchor?: Anchor;
  title: Message;
  strip: { kind: Kind; bytes: number }[];
  failed?: boolean;
  issue?: string;
}

/** Lee un archivo regular; no sigue enlaces simbólicos. */
async function readBytes(file: string, limit?: number): Promise<Buffer | undefined> {
  let handle;
  try {
    handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW);
    const info = await handle.stat();
    if (!info.isFile()) return undefined;
    if (limit === undefined) return await handle.readFile();
    const buffer = Buffer.alloc(Math.min(limit, info.size));
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    return buffer.subarray(0, bytesRead);
  } catch {
    return undefined;
  } finally {
    await handle?.close();
  }
}

const read = async (file: string, limit?: number) => (await readBytes(file, limit))?.toString("utf8");

const FILES = new Map([["md", "md"], ["request", "request.json"], ["response", "response.json"]]);

function parse(text: string | undefined): Json | null | undefined {
  if (text === undefined) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

async function inBatches<T, R>(items: T[], work: (item: T) => Promise<R>, size = 32): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += size) out.push(...(await Promise.all(items.slice(i, i + size).map(work))));
  return out;
}

/** Metadatos y sesión: solo el inicio del .md, hasta cerrar el bloque de cabeceras. */
function parseHead(id: string, md: string): Head {
  const front = /^---\n([\s\S]*?)\n---/.exec(md)?.[1];
  const field = (name: string) => new RegExp(`^${name}: (.*)$`, "m").exec(front ?? "")?.[1]?.trim() || undefined;
  const headers = /\n## Cabeceras de petición\n\n(`{3,})[^\n]*\n([\s\S]*?)\n\1(?:\n|$)/.exec(md)?.[2];
  return {
    id,
    startedAt: field("started") ?? startFromId(id),
    status: field("status") ? Number(field("status")) : undefined,
    outcome: field("outcome"),
    durationMs: Number(field("duration_ms") ?? 0),
    session: /^(?:x-claude-code-session-id|session-id): (.+)$/im.exec(headers ?? "")?.[1]?.trim(),
    agent: field("target"),
    titleThread: parse(/^x-codex-turn-metadata: (.+)$/im.exec(headers ?? "")?.[1])?.thread_source === "thread_title",
    issue: front === undefined ? "badMd" : undefined,
  };
}

const startFromId = (id: string) => `${id.slice(0, 13)}:${id.slice(14, 16)}:${id.slice(17, 19)}.${id.slice(20, 23)}Z`;
const hasProblem = (h: Head) => (h.status ?? 0) >= 400 || (h.outcome !== undefined && h.outcome !== "complete");
const excerpt = (text: string) => (text.length > 80 ? `${text.slice(0, 80)}…` : text);

const blocksOf = (request: Json | null | undefined, response: Json | null | undefined, anchor: number | undefined) =>
  codex.isCodexRequest(request) ? codex.blocks(request!, response) : buildBlocks(request, response, anchor);

/** Resume lo que aporta la petición. */
function describe(request: Json, response: Json | null | undefined, aux: Aux | undefined): Message {
  if (aux) return { key: aux };
  const messages: Json[] = request.messages ?? [];
  const last = [...messages].reverse().find((m) => m.role !== "system");
  const results = Array.isArray(last?.content) ? last.content.filter((b: Json) => b.type === "tool_result") : [];
  if (results.length) {
    const calls = messages.flatMap((m) => (Array.isArray(m.content) ? m.content : []));
    const names = results.map((r: Json) => calls.find((c: Json) => c.id === r.tool_use_id)?.name ?? "?");
    return { key: "resultOf", name: [...new Set(names)].join(", ") };
  }
  const used = (response?.content ?? []).filter?.((b: Json) => b.type === "tool_use").map((b: Json) => b.name) ?? [];
  return used.length ? { key: "callTo", name: [...new Set(used)].join(", ") } : { key: "response" };
}

export function createLibrary(logDir: string) {
  const heads = new Map<string, { stamp: string; value: Head }>();
  const summaries = new Map<string, { stamp: string; value: Summary }>();
  const file = (id: string, ext: string) => path.join(logDir, `${id}.${ext}`);

  async function listing(): Promise<Map<string, Parts>> {
    let names: string[];
    try {
      names = await readdir(logDir);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return new Map();
      throw error;
    }
    const out = new Map<string, Parts>();
    for (const name of names) {
      const match = FILE.exec(name);
      if (!match) continue;
      const parts = out.get(match[1]!) ?? new Set<string>();
      out.set(match[1]!, parts.add(match[2]!));
    }
    return out;
  }

  async function stamp(id: string, exts: string[]): Promise<string> {
    const stats = await Promise.all(exts.map((ext) => lstat(file(id, ext)).catch(() => undefined)));
    return stats.map((s) => (s?.isFile() ? `${s.size}:${s.mtimeMs}` : "-")).join("|");
  }

  async function head(id: string, parts: Parts): Promise<Head | undefined> {
    const fallback = { id, startedAt: startFromId(id), durationMs: 0 };
    if (!parts.has("md")) {
      const old = parts.has("request.bin") || parts.has("response.bin");
      const issue = old ? OLD_FORMAT : "missingMd";
      const info = await Promise.all([...parts].map((ext) => lstat(file(id, ext))));
      return info.every((s) => s.isFile()) ? { ...fallback, issue } : undefined;
    }
    const current = await stamp(id, ["md"]);
    if (current === "-") return undefined; // enlace simbólico u otra cosa
    const cached = heads.get(id);
    if (cached?.stamp === current) return cached.value;
    const md = await read(file(id, "md"), HEAD_LIMIT);
    if (md === undefined) return undefined;
    const value = parseHead(id, md);
    heads.set(id, { stamp: current, value });
    return value;
  }

  /** Todas las capturas, ya repartidas por sesión. */
  async function grouped(): Promise<Map<string, Head[]>> {
    const all = await listing();
    const found = (await inBatches([...all], ([id, parts]) => head(id, parts))).filter((h) => h !== undefined);
    const groups = new Map<string, Head[]>();
    const orphans: Head[] = [];
    for (const h of found) {
      if (h.issue && !h.session && !h.status) orphans.push(h);
      else groups.set(h.session ?? NO_SESSION, [...(groups.get(h.session ?? NO_SESSION) ?? []), h]);
    }
    for (const h of orphans) {
      // Sin .md solo queda el id corto del nombre de archivo.
      const short = h.id.split("_")[1] ?? NO_SESSION;
      const matches = [...groups.keys()].filter((key) => key === short || key.slice(0, 8) === short);
      const key = matches.length === 1 ? matches[0]! : short;
      groups.set(key, [...(groups.get(key) ?? []), h]);
    }
    await joinTitles(groups);
    for (const list of groups.values()) list.sort((a, b) => a.id.localeCompare(b.id));
    return groups;
  }

  const requestOf = async (h: Head) => parse(await read(file(h.id, "request.json")));
  const promptOf = async (h: Head) => {
    const request = await requestOf(h);
    return request && codex.isCodexRequest(request) ? codex.anchor(request)?.text : undefined;
  };
  const joined = new Map<string, string>();

  /** Une cada título de Codex a su sesión, solo si no hay duda de cuál es. */
  async function joinTitles(groups: Map<string, Head[]>): Promise<void> {
    for (const [key, list] of [...groups]) {
      if (!list.every((h) => h.titleThread)) continue;
      const title = list[0]!;
      let target = joined.get(title.id);
      if (!target) {
        const prompt = await promptOf(title);
        const found: string[] = [];
        for (const [other, heads] of groups) {
          const start = heads.reduce((a, b) => (a.id < b.id ? a : b));
          const near = Math.abs(Date.parse(start.startedAt) - Date.parse(title.startedAt)) <= TITLE_WINDOW_MS;
          if (other === key || !near || start.titleThread || !start.agent?.startsWith("codex")) continue;
          const asked = await promptOf(start);
          if (asked && prompt?.includes(asked.slice(0, 200))) found.push(other);
        }
        if (found.length !== 1) continue;
        joined.set(title.id, (target = found[0]!));
      }
      const into = groups.get(target);
      if (!into) continue;
      into.push(...list);
      groups.delete(key);
    }
  }

  async function summary(h: Head): Promise<Summary> {
    const current = await stamp(h.id, ["request.json", "response.json"]);
    const cached = summaries.get(h.id);
    if (cached?.stamp === current) return cached.value;
    const requestText = await read(file(h.id, "request.json"));
    const old = requestText === undefined && (await stamp(h.id, ["request.bin"])) !== "-";
    const request = parse(requestText);
    const response = parse(await read(file(h.id, "response.json")));
    let value: Summary;
    if (!request) {
      value = { title: { key: "noContent" }, strip: [], issue: old ? OLD_FORMAT : h.issue ?? "badRequest" };
    } else {
      const isCodex = codex.isCodexRequest(request);
      const aux = isCodex ? codex.classify(request) : classify(request, response);
      const anchor = isCodex ? codex.anchor(request) : findAnchor(request.messages);
      value = {
        model: request.model,
        aux,
        ...(isCodex && codex.failed(response) && { failed: true }),
        // Solo el principio: el texto completo no hace falta para agrupar.
        anchor: anchor && { ...anchor, text: anchor.text.slice(0, 500) },
        title: isCodex ? codex.describe(request, response, aux) : describe(request, response, aux),
        strip: blocksOf(request, response, anchor?.index).map(({ kind, bytes }) => ({ kind, bytes })),
        issue: h.issue ?? (response === undefined ? "badResponse" : undefined),
      };
    }
    summaries.set(h.id, { stamp: current, value });
    return value;
  }

  // Con actualización automática la lista se pide a menudo: el nombre se recuerda.
  const names = new Map<string, { stamp: string; name: string }>();

  /** null: la sesión no tiene identificador y el navegador pone el texto. */
  async function sessionName(key: string, list: Head[]): Promise<string | null> {
    if (key === NO_SESSION) return null;
    const current = `${list[0]!.id}|${list.length}`;
    const cached = names.get(key);
    if (cached?.stamp === current) return cached.name;
    const name = await findName(key, list);
    names.set(key, { stamp: current, name });
    return name;
  }

  async function findName(key: string, list: Head[]): Promise<string> {
    for (const h of list.filter((h) => h.titleThread)) {
      const title = codex.titleOf(parse(await read(file(h.id, "response.json"))));
      if (title) return title;
    }
    for (const h of list) {
      const info = await lstat(file(h.id, "response.json")).catch(() => undefined);
      if (!info?.isFile() || info.size > TITLE_LIMIT) continue;
      const response = parse(await read(file(h.id, "response.json")));
      if (classify({}, response) !== "title") continue;
      return JSON.parse(response!.content.find((b: Json) => b.type === "text").text).title;
    }
    for (const h of list.slice(0, 3)) {
      const request = await requestOf(h);
      const anchor = codex.isCodexRequest(request) ? codex.anchor(request!) : findAnchor(request?.messages);
      if (anchor) return excerpt(anchor.text);
    }
    return key;
  }

  const omissions = async () => parseOmitted((await read(path.join(logDir, "omitted.log"))) ?? "");
  const total = (list: { count: number }[]) => list.reduce((sum, o) => sum + o.count, 0);

  return {
    async sessions() {
      const omitted = await omissions();
      const groups = await grouped();
      const out = await inBatches([...groups], async ([key, list]) => ({
        key,
        name: await sessionName(key, list),
        startedAt: list[0]!.startedAt,
        lastAt: list.at(-1)!.startedAt,
        count: list.length,
        agents: [...new Set(list.map((h) => h.agent).filter(Boolean))].sort(),
        problems: list.filter(hasProblem).length,
        omitted: total(omitted.filter((o) => o.session === key)),
      }), 4);
      return {
        sessions: out.sort((a, b) => b.lastAt.localeCompare(a.lastAt)),
        // Las que no se pueden colgar de una sesión no deben perderse.
        omissions: omitted.filter((o) => !o.session || !groups.has(o.session)),
      };
    },

    async session(key: string) {
      const list = (await grouped()).get(key);
      if (!list) return undefined;
      const rows = await inBatches(list, async (h) => ({ head: h, ...(await summary(h)) }), 8);
      const byId = new Map(rows.map(({ head: h, anchor, issue, ...rest }) => [h.id, {
        ...rest,
        id: h.id,
        agent: h.agent,
        startedAt: h.startedAt,
        status: h.status,
        outcome: h.outcome,
        durationMs: h.durationMs,
        problem: hasProblem(h) || Boolean(rest.failed),
        issue,
      }]));
      // Sin metadatos fiables no se asigna turno.
      const usable = rows.filter((r) => !r.head.issue && r.issue !== OLD_FORMAT);
      const { turns, unclassified } = groupTurns(usable.map((r) => ({
        id: r.head.id,
        time: Date.parse(r.head.startedAt),
        durationMs: r.head.durationMs,
        aux: r.aux,
        anchor: r.anchor,
      })));
      const assigned = new Set(turns.flatMap((t) => t.requests));
      return {
        turns: turns.map((t) => ({ ...t, requests: t.requests.map((id) => byId.get(id)!) })),
        unassigned: rows.filter((r) => !assigned.has(r.head.id)).map((r) => byId.get(r.head.id)!),
        omissions: (await omissions()).filter((o) => o.session === key),
      };
    },

    /** Un archivo de la captura tal como está en disco. */
    async file(id: string, name: string) {
      const ext = FILES.get(name);
      return ext && FILE.test(`${id}.md`) ? readBytes(file(id, ext)) : undefined;
    },

    /** Bloques completos de una captura; undefined si no existe. */
    async capture(id: string) {
      if (!FILE.test(`${id}.md`)) return undefined;
      const md = await read(file(id, "md"), HEAD_LIMIT);
      const requestText = await read(file(id, "request.json"));
      const old = requestText === undefined && (await stamp(id, ["request.bin"])) !== "-";
      if (md === undefined && requestText === undefined && !old) return undefined;
      const request = parse(requestText);
      const response = parse(await read(file(id, "response.json")));
      const h = parseHead(id, md ?? "");
      const issue = old ? OLD_FORMAT
        : md === undefined ? "missingMd"
        : !request ? "badRequest"
        : response === undefined ? "badResponse" : h.issue;
      const anchor = findAnchor(request?.messages);
      return {
        meta: {
          id, startedAt: h.startedAt, status: h.status, outcome: h.outcome,
          durationMs: h.durationMs, model: request?.model, session: h.session, agent: h.agent, issue,
          ...(codex.isCodexRequest(request) && codex.failed(response) && { failed: true }),
        },
        blocks: request ? blocksOf(request, response, anchor?.index) : [],
      };
    },
  };
}
