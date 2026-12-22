import assert from "node:assert/strict";
import { test } from "node:test";
import { paintText, renderDetail, SHOWN } from "../../src/viewer/public/render.js";
import { buttons, doc, dom, El, root } from "../helpers/fake-dom.ts";

const meta = { id: "a", startedAt: "2026-01-01T10:00:00.000Z", durationMs: 5, status: 200, outcome: "complete" };
const blocks = [{ zone: "res", kind: "text", label: { key: "reply" }, bytes: 4, preview: "BLOQUE", collapsed: false, truncated: false }];

function paint(over: Record<string, unknown> = {}) {
  const calls: string[] = [];
  const queue: (() => void)[] = [];
  const views = {
    view: "visual", files: {}, shown: new Set<string>(),
    onView: (v: string) => calls.push(`view ${v}`), onShowAll: (n: string) => calls.push(`all ${n}`),
    schedule: (fn: () => void) => void queue.push(fn),
    ...over,
  };
  const el = root();
  const run = () => {
    while (queue.length) queue.shift()!();
  };
  renderDetail(doc, dom(el), { meta, blocks }, new Map(), new Map(), () => {}, () => {}, "es", views as never);
  return { el, calls, run, queue };
}
const pressed = (el: El) => buttons(el).filter((b) => b.attributes["aria-pressed"] !== undefined);
const content = (el: El) => el.all().filter((e) => e.className === "chunk").map((e) => e.textContent);

test("hay tres vistas y se elige con botones", () => {
  const { el, calls } = paint();
  const [visual, text, raw] = pressed(el);
  assert.deepEqual([visual, text, raw].map((b) => b!.textContent), ["Visual", "Texto", "Raw"]);
  assert.deepEqual([visual, text, raw].map((b) => b!.attributes["aria-pressed"]), ["true", "false", "false"]);
  assert.match(el.textContent, /BLOQUE/);
  raw!.onclick!();
  assert.deepEqual(calls, ["view raw"]);
});

test("Texto muestra el documento y Raw los dos JSON, sin los bloques", () => {
  const files = { md: "# DOC", request: '{"a":1}', response: '{"b":2}' };
  const text = paint({ view: "text", files }).el;
  assert.match(text.textContent, /# DOC/);
  assert.ok(!text.textContent.includes("BLOQUE"));
  const raw = paint({ view: "raw", files }).el;
  assert.match(raw.textContent, /request\.json.*\{"a":1\}.*response\.json.*\{"b":2\}/s);
});

test("un archivo ausente no oculta el otro y el pendiente avisa que carga", () => {
  const raw = paint({ view: "raw", files: { request: null, response: "RESTO" } }).el;
  assert.match(raw.textContent, /No disponible.*RESTO/s);
  assert.equal(pressed(raw).length, 3);
  assert.match(paint({ view: "text" }).el.textContent, /Cargando/);
});

test("lo grande muestra el principio y ver completo lo pinta entero por partes", () => {
  const big = `${"línea\n".repeat(60_000)}FINAL`;
  const first = paint({ view: "text", files: { md: big } });
  assert.equal(content(first.el).join("").length <= SHOWN, true);
  const more = buttons(first.el).at(-1)!;
  assert.equal(more.textContent, "Ver completo");
  more.onclick!();
  assert.deepEqual(first.calls, ["all md"]);

  const all = paint({ view: "text", files: { md: big }, shown: new Set(["md"]) });
  assert.ok(content(all.el).length === 1 && all.queue.length === 1, "el resto queda para después");
  all.run();
  assert.ok(content(all.el).length > 1);
  assert.equal(content(all.el).join("\n"), big);
});

test("sin saltos de línea no parte un par suplente ni pierde texto", () => {
  const text = "a" + "😀".repeat(100_000);
  const el = new El("div");
  paintText(doc, dom(el), text, (fn: () => void) => fn());
  const chunks = content(el);
  assert.equal(chunks.join(""), text);
  assert.ok(chunks.every((c) => Buffer.from(c).toString() === c));
});

test("un pintado retirado de la página se detiene", () => {
  const el = new El("div") as El & { isConnected?: boolean };
  const queue: (() => void)[] = [];
  paintText(doc, dom(el), "x".repeat(500_000), (fn: () => void) => void queue.push(fn));
  el.isConnected = false;
  queue.shift()!();
  assert.equal(queue.length, 0);
  assert.equal(content(el).length, 1);
});
