import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { createProxy } from "../../src/server.ts";
import { send } from "../helpers/client.ts";
import { fakeUpstream } from "../helpers/fake-upstream.ts";

test("un mismo proxy envía cada agente solo a su proveedor y lo captura como suyo", async (t) => {
  const upstreams = { claude: await fakeUpstream(), codex: await fakeUpstream(), "codex-api": await fakeUpstream() };
  const logDir = await mkdtemp(path.join(os.tmpdir(), "rp-route-"));
  const proxy = await createProxy({
    logDir,
    port: 0,
    upstream: (target) => upstreams[target.name as keyof typeof upstreams].url,
    log: () => {},
  });
  t.after(async () => {
    await proxy.close();
    await Promise.all(Object.values(upstreams).map((u) => u.close()));
    await rm(logDir, { recursive: true, force: true });
  });
  const calls = [
    ["/v1/messages", { "x-claude-code-session-id": "aaaa1111" }],
    ["/backend-api/codex/responses", { "session-id": "bbbb2222" }],
    ["/openai/v1/responses?beta=1", { "session-id": "cccc3333" }],
  ] as const;
  for (const [url, headers] of calls) await send(proxy.port, url, { headers: { ...headers }, body: "{}" });
  await proxy.idle();

  assert.deepEqual(upstreams.claude.requests.map((r) => r.url), ["/v1/messages"]);
  assert.deepEqual(upstreams.codex.requests.map((r) => r.url), ["/backend-api/codex/responses"]);
  assert.deepEqual(upstreams["codex-api"].requests.map((r) => r.url), ["/v1/responses?beta=1"]);
  const names = (await readdir(logDir)).filter((n) => n.endsWith(".md")).sort();
  const docs = await Promise.all(names.map((n) => readFile(path.join(logDir, n), "utf8")));
  assert.deepEqual(docs.map((d) => /^target: (.*)$/m.exec(d)![1]), ["claude", "codex", "codex-api"]);
  assert.deepEqual(names.map((n) => n.slice(-11, -3)), ["aaaa1111", "bbbb2222", "cccc3333"]);
});
