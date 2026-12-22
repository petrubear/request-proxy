import assert from "node:assert/strict";
import { test } from "node:test";
import { createBurstGuard, type Episode } from "../../src/burst.ts";

function guard() {
  const episodes: Episode[] = [];
  const starts: string[] = [];
  const g = createBurstGuard({ onStart: (i) => starts.push(i.path), onEnd: (e) => episodes.push(e) });
  return { g, episodes, starts };
}
const info = { method: "POST", path: "/v1/messages", status: "429 complete" };
const hit = (g: ReturnType<typeof guard>["g"], at: number, key = "a") => g.omit(key, info, at);

test("omite a partir de la 21 mientras dure el bucle, sin reiniciarse a los 2 s", () => {
  const { g, episodes, starts } = guard();
  const omitted = Array.from({ length: 100 }, (_, i) => hit(g, i * 50)).filter(Boolean).length;
  assert.equal(omitted, 80); // 5 s de bucle
  assert.equal(starts.length, 1);
  g.sweep(4950 + 1999);
  assert.equal(episodes.length, 0);
  g.sweep(4950 + 2000);
  assert.deepEqual(episodes, [{ ...info, first: 0, last: 4950, omitted: 80 }]);
});

test("otra clave intercalada no reinicia la cuenta", () => {
  const { g } = guard();
  for (let i = 0; i < 20; i++) {
    hit(g, i * 10);
    assert.equal(hit(g, i * 10, `otra-${i}`), false);
  }
  assert.equal(hit(g, 200), true);
});

test("tras 2 s en calma vuelve a capturar, aunque nadie haya barrido", () => {
  const { g, episodes } = guard();
  for (let i = 0; i < 25; i++) hit(g, i);
  assert.equal(hit(g, 24 + 2000), false);
  assert.equal(episodes[0]!.omitted, 5);
});

test("el uso normal no se omite y flush cierra lo abierto", () => {
  const { g, episodes } = guard();
  for (let i = 0; i < 200; i++) assert.equal(hit(g, i * 101), false);
  for (let i = 0; i < 30; i++) hit(g, 100_000 + i, "b");
  g.flush();
  g.flush();
  assert.equal(episodes.length, 1);
  assert.equal(episodes[0]!.omitted, 10);
});

test("el episodio conserva la sesión", () => {
  const { g, episodes } = guard();
  for (let i = 0; i < 21; i++) g.omit("k", { ...info, session: "s1" }, i);
  g.flush();
  assert.equal(episodes[0]!.session, "s1");
});
