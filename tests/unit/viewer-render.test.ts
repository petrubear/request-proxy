import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { MESSAGES } from "../../src/viewer/public/i18n.js";
import { createRefresher } from "../../src/viewer/public/refresh.js";
import { renderDetail, renderSessions, renderTurns } from "../../src/viewer/public/render.js";

/** Lo mínimo del DOM que usa render.js. */
class El {
  tag: string;
  children: El[] = [];
  attributes: Record<string, string> = {};
  style: Record<string, unknown> = {};
  className = "";
  own = "";
  onclick?: () => void;
  constructor(tag: string) {
    this.tag = tag;
  }
  set textContent(value: string) {
    this.own = value;
    this.children = [];
  }
  get textContent(): string {
    return this.own + this.children.map((c) => c.textContent).join(" ");
  }
  append(...nodes: El[]) {
    this.children.push(...nodes);
  }
  replaceChildren(...nodes: El[]) {
    this.children = nodes;
  }
  setAttribute(name: string, value: string) {
    this.attributes[name] = value;
  }
  addEventListener(_: string, fn: () => void) {
    this.onclick = fn;
  }
  all(): El[] {
    return [this, ...this.children.flatMap((c) => c.all())];
  }
}
const doc = { createElement: (tag: string) => new El(tag) } as unknown as Document;
const root = () => new El("div");
const dom = (el: El) => el as unknown as HTMLElement;
const buttons = (el: El) => el.all().filter((e) => e.tag === "button");
const hostile = '<script>alert(1)</script><img src=x onerror="alert(2)">';

test("las sesiones se eligen con botones y el contenido queda como texto", () => {
  const el = root();
  const picked: string[] = [];
  const sessions = [{ key: "k1", name: hostile, lastAt: "2026-01-01T10:00:00.000Z", count: 2, problems: 1 }];
  renderSessions(doc, dom(el), sessions, "k1", (key: string) => picked.push(key), "es");
  const [button] = buttons(el);
  assert.ok(el.textContent.includes(hostile));
  assert.ok(!el.all().some((e) => e.tag === "script" || e.tag === "img"));
  assert.equal(button!.attributes["aria-pressed"], "true");
  assert.match(el.textContent, /2 peticiones · 1 con problemas/);
  button!.onclick!();
  assert.deepEqual(picked, ["k1"]);
});

const request = (id: string, over = {}) => ({
  id, startedAt: "2026-01-01T10:00:00.000Z", title: { key: "response" }, status: 200, outcome: "complete",
  durationMs: 1200, strip: [{ kind: "user", bytes: 4 }], problem: false, ...over,
});

test("los turnos se pliegan y marcan auxiliares y sin clasificar", () => {
  const data = {
    turns: [{ number: 1, prompt: hostile, durationMs: 2400, requests: [request("a"), request("b", { aux: "title" })] }],
    unassigned: [request("c", { issue: "badRequest" })],
  };
  const toggled: string[] = [];
  const el = root();
  renderTurns(doc, dom(el), data, "a", new Set(), () => {}, (key: string) => toggled.push(key), "es");
  assert.match(el.textContent, /Turno 1.*2 peticiones · 2\.4 s/);
  assert.match(el.textContent, /auxiliar/);
  assert.match(el.textContent, /Sin clasificar.*request\.json dañado/);
  const header = buttons(el)[0]!;
  assert.equal(header.attributes["aria-expanded"], "true");
  header.onclick!();
  assert.deepEqual(toggled, ["1"]);
  renderTurns(doc, dom(el), data, "a", new Set(["1"]), () => {}, () => {}, "es");
  assert.equal(buttons(el).length, 2); // cabecera del turno y la sin clasificar
});

test("cada bloque escribe su tipo, se pliega y ofrece el resto si está recortado", () => {
  const capture = {
    meta: { id: "a", startedAt: "2026-01-01T10:00:00.000Z", durationMs: 5, status: 200, outcome: "complete" },
    blocks: [
      { zone: "req", kind: "system", label: { key: "system" }, bytes: 10, preview: "oculto", collapsed: true, truncated: false },
      { zone: "res", kind: "text", label: { key: "reply" }, bytes: 2048, preview: hostile, collapsed: false, truncated: true },
    ],
  };
  const calls: unknown[] = [];
  const el = root();
  renderDetail(doc, dom(el), capture, new Map(), new Map(), (i: number, open: boolean) => calls.push([i, open]), (i: number) => calls.push(i), "es");
  assert.match(el.textContent, /Petición.*Sistema.*Respuesta.*Texto/s);
  assert.ok(!el.textContent.includes("oculto"));
  assert.ok(el.textContent.includes(hostile));
  assert.match(el.textContent, /2\.0 KB/);
  const [system, , more] = buttons(el);
  assert.equal(system!.attributes["aria-expanded"], "false");
  system!.onclick!();
  more!.onclick!();
  assert.deepEqual(calls, [[0, true], 1]);
});

test("el navegador no interpreta HTML ni usa atributos style", async () => {
  for (const name of ["app.js", "render.js", "i18n.js", "refresh.js", "index.html"]) {
    const source = await readFile(new URL(`../../src/viewer/public/${name}`, import.meta.url), "utf8");
    assert.doesNotMatch(source, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function|setAttribute\(\s*["']style|\sstyle=|https?:\/\//, name);
  }
});

test("los tamaños pequeños se ven y un error del proveedor no dice Completa", () => {
  const data = { turns: [{ number: 1, prompt: "p", durationMs: 1, requests: [request("a", { status: 429, problem: true })] }], unassigned: [] };
  const list = root();
  renderTurns(doc, dom(list), data, "a", new Set(), () => {}, () => {}, "es");
  assert.match(list.textContent, /429 · Error del proveedor/);
  const detail = root();
  const meta = { id: "a", title: { key: "callTo", name: "Read" }, startedAt: "2026-01-01T10:00:00.000Z", durationMs: 5 };
  const block = { zone: "req", kind: "user", label: { key: "user" }, bytes: 40, preview: "x", collapsed: false, truncated: false };
  renderDetail(doc, dom(detail), { meta, blocks: [block] }, new Map(), new Map(), () => {}, () => {}, "es");
  assert.match(detail.textContent, /Llamada a Read/);
  assert.match(detail.textContent, /40 B/);
  assert.equal(detail.textContent.match(/Usuario/g)!.length, 1);
});

test("la interfaz está en inglés por defecto y los dos idiomas tienen las mismas claves", () => {
  assert.deepEqual(Object.keys(MESSAGES.es).sort(), Object.keys(MESSAGES.en).sort());
  const data = { turns: [{ number: 1, prompt: "hola", durationMs: 1000, requests: [request("a", { aux: "title", title: { key: "title" } })] }], unassigned: [] };
  const el = root();
  renderTurns(doc, dom(el), data, "a", new Set(), () => {}, () => {});
  assert.match(el.textContent, /Turn 1.*1 request.*auxiliary.*200 · Complete.*Session title/);
  const sessions = root();
  renderSessions(doc, dom(sessions), [{ key: "sin-sesion", name: null, lastAt: "2026-01-01T10:00:00.000Z", count: 1, problems: 0 }], undefined, () => {});
  assert.match(sessions.textContent, /No session.*1 request/);
});

test("la actualización automática no se solapa y se puede apagar", async () => {
  const queue: (() => Promise<void>)[] = [];
  const delays: number[] = [];
  let runs = 0;
  const refresher = createRefresher(
    async () => void runs++,
    (fn, ms) => (delays.push(ms), queue.push(fn as () => Promise<void>)),
    () => {},
  );
  refresher.set(5);
  assert.deepEqual([delays, queue.length], [[5000], 1]);
  await queue.shift()!();
  assert.deepEqual([runs, queue.length], [1, 1]); // se programa la siguiente al terminar
  refresher.set(0);
  await queue.shift()!();
  assert.equal(queue.length, 0);
});
