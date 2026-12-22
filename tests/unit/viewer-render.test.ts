import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { MESSAGES } from "../../src/viewer/public/i18n.js";
import { createRefresher } from "../../src/viewer/public/refresh.js";
import { renderDetail, renderSessions, renderTurns } from "../../src/viewer/public/render.js";
import { buttons, doc, dom, El, root } from "../helpers/fake-dom.ts";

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
  const [system, , more] = buttons(el).filter((b) => b.className !== "view");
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

const omission = { from: "2026-01-01T10:00:00.000Z", to: "2026-01-01T10:00:05.000Z", method: "POST", path: "/v1/messages", status: "429 complete", count: 7 };

test("las omisiones se ven en la sesión, en sus turnos y sin sesión", () => {
  const sessions = root();
  const list = [{ key: "k", name: "n", lastAt: "2026-01-01T10:00:00.000Z", count: 1, problems: 0, omitted: 7 }];
  renderSessions(doc, dom(sessions), list, undefined, () => {}, "es", [{ ...omission, count: 3 }]);
  assert.match(sessions.textContent, /7 omitidas/);
  assert.match(sessions.textContent, /Omisiones sin sesión.*Peticiones repetidas sin capturar: 3.*POST \/v1\/messages.*429 complete/s);
  const turns = root();
  renderTurns(doc, dom(turns), { turns: [], unassigned: [], omissions: [omission] }, undefined, new Set(), () => {}, () => {}, "es");
  assert.match(turns.textContent, /Peticiones repetidas sin capturar: 7.*POST \/v1\/messages.*429 complete/s);
  // Sin capturas también se muestran.
  const empty = root();
  renderSessions(doc, dom(empty), [], undefined, () => {}, "es", [omission]);
  assert.match(empty.textContent, /Omisiones sin sesión/);
});

test("el detalle avisa arriba de errores, truncado y partes no interpretadas", () => {
  const block = (key: string) => ({ zone: "res", kind: "other", label: { key }, bytes: 1, preview: "x", collapsed: true, truncated: false });
  const meta = { id: "a", startedAt: "2026-01-01T10:00:00.000Z", durationMs: 5, status: 200, outcome: "client-cut" };
  const el = root();
  renderDetail(doc, dom(el), { meta, blocks: [block("incomplete"), block("unhandled"), block("raw"), block("encoded")] }, new Map(), new Map(), () => {}, () => {}, "es");
  const notices = el.all().filter((e) => e.className === "notice").map((e) => e.textContent).join("\n");
  assert.match(notices, /Cancelada/);
  assert.match(notices, /truncada/);
  assert.match(notices, /no se interpretó/);
  const ok = root();
  renderDetail(doc, dom(ok), { meta: { ...meta, outcome: "complete" }, blocks: [] }, new Map(), new Map(), () => {}, () => {}, "es");
  assert.equal(ok.all().filter((e) => e.className === "notice").length, 0);
});

test("cada sesión y cada detalle dicen con texto qué agente fue", () => {
  const list = root();
  const sessions = [{ key: "k", name: "n", agents: ["claude", "codex"], lastAt: "2026-01-01T10:00:00.000Z", count: 1, problems: 0 }];
  renderSessions(doc, dom(list), sessions, undefined, () => {});
  assert.match(list.textContent, /Claude Code.*Codex/);
  const detail = root();
  const meta = { id: "a", agent: "codex", startedAt: "2026-01-01T10:00:00.000Z", durationMs: 5 };
  renderDetail(doc, dom(detail), { meta, blocks: [] }, new Map(), new Map(), () => {}, () => {});
  assert.match(detail.textContent, /Codex/);
});

test("un fallo con HTTP 200 no dice Completa y avisa arriba", () => {
  const data = { turns: [{ number: 1, prompt: "p", durationMs: 1, requests: [request("a", { problem: true, failed: true })] }], unassigned: [] };
  const list = root();
  renderTurns(doc, dom(list), data, "a", new Set(), () => {}, () => {});
  assert.match(list.textContent, /200 · Provider error/);
  const meta = { id: "a", startedAt: "2026-01-01T10:00:00.000Z", durationMs: 5, status: 200, outcome: "complete", failed: true };
  const detail = root();
  renderDetail(doc, dom(detail), { meta, blocks: [] }, new Map(), new Map(), () => {}, () => {});
  const notices = detail.all().filter((e) => e.className === "notice");
  assert.equal(notices.length, 1);
  assert.match(notices[0]!.textContent, /Provider error/);
});
