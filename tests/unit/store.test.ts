import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { newId, writeCapture } from "../../src/store.ts";

test("los ids del mismo milisegundo son distintos y se ordenan por hora", () => {
  const now = new Date("2026-12-21T15:04:05.123Z");
  const ids = new Set(Array.from({ length: 1000 }, () => newId(now)));
  assert.equal(ids.size, 1000);
  assert.match([...ids][0]!, /^2026-12-21T15-04-05-123Z-[0-9a-f]{6}$/);
  assert.ok(newId(now) < newId(new Date(now.getTime() + 1)));
});

test("crea la carpeta, escribe tres archivos privados y no sobrescribe", async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "rp-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const dir = path.join(root, "logs");
  const capture = (request: string) => ({
    startedAt: new Date("2026-12-21T15:04:05.123Z"),
    request,
    response: "null\n",
    document: async (id: string) => `doc ${id}`,
  });
  let n = 0;
  const ids = ["mismo", "mismo", "otro"];
  const first = await writeCapture(dir, capture("uno"), () => ids[n++]!);
  const second = await writeCapture(dir, capture("dos"), () => ids[n++]!);

  assert.deepEqual([first, second], ["mismo_sin-sesion", "otro_sin-sesion"]);
  assert.equal(await readFile(path.join(dir, "mismo_sin-sesion.request.json"), "utf8"), "uno");
  assert.equal(await readFile(path.join(dir, "otro_sin-sesion.md"), "utf8"), "doc otro_sin-sesion");
  assert.equal(await readFile(path.join(dir, "mismo_sin-sesion.response.json"), "utf8"), "null\n");
  assert.equal((await stat(dir)).mode & 0o777, 0o700);
  for (const f of ["mismo_sin-sesion.md", "mismo_sin-sesion.request.json", "mismo_sin-sesion.response.json"]) {
    assert.equal((await stat(path.join(dir, f))).mode & 0o777, 0o600);
  }
});
