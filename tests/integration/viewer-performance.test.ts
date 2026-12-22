import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { SESSION, user, writeFake } from "../helpers/fake-logs.ts";
import { viewer } from "../helpers/viewer.ts";

/** Todo lo que pide el navegador al abrir una petición y sus tres vistas. */
async function open(t: TestContext, bytes: number, limitMs: number) {
  const { logDir, get } = await viewer(t);
  const id = await writeFake(logDir, { n: 1, session: SESSION, messages: [user("a".repeat(bytes))] });
  for (const url of [
    `/api/captures/${id}`,
    `/api/captures/${id}/blocks/1`,
    `/api/captures/${id}/files/md`,
    `/api/captures/${id}/files/request`,
  ]) {
    const start = performance.now();
    assert.equal((await get(url)).status, 200, url);
    const ms = performance.now() - start;
    t.diagnostic(`${url.replace(id, "<id>")}: ${Math.round(ms)} ms`);
    assert.ok(ms < limitMs, `${url} tardó ${Math.round(ms)} ms`);
  }
}

test("una captura de 1 MB abre en menos de 1 s", (t) => open(t, 1_000_000, 1000));
test("una captura de 20 MB abre en menos de 5 s", (t) => open(t, 20_000_000, 5000));

test("medición: abrir una sesión con 1000 capturas", async (t) => {
  const { logDir, get } = await viewer(t);
  const history = "palabra ".repeat(18_000);
  for (let n = 0; n < 1000; n++) {
    await writeFake(logDir, { n, session: SESSION, messages: [user(history), user(`turno ${n >> 3}`)] });
  }
  for (const attempt of ["primera", "repetida"]) {
    const start = performance.now();
    assert.equal((await get(`/api/sessions/${SESSION}`)).status, 200);
    t.diagnostic(`${attempt}: ${Math.round(performance.now() - start)} ms`);
  }
});
