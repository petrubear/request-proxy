import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { send } from "../helpers/client.ts";
import { setup } from "../helpers/proxy.ts";

test("las credenciales no quedan en ningún archivo ni en consola", async (t) => {
  const { proxy, upstream, lines, logDir } = await setup(t, (res) => {
    res.writeHead(200, { "set-cookie": "s=SENTINEL-SET" });
    res.end("{}");
  });
  const headers = {
    authorization: "Bearer SENTINEL-AUTH",
    cookie: "c=SENTINEL-COOKIE",
    "x-api-key": "SENTINEL-KEY",
    "x-amz-security-token": "SENTINEL-TOKEN",
    "x-claude-code-session-id": "abc-123",
  };
  const paths = ["/v1/messages?key=SENTINEL-URL", "/v1/otra?access_token=SENTINEL-OTHER"];
  for (const p of paths) for (let i = 0; i < 25; i++) await send(proxy.port, p, { headers, body: "{}" });

  assert.equal(upstream.requests[0]!.headers.authorization, "Bearer SENTINEL-AUTH");
  assert.equal(upstream.requests[0]!.url, paths[0]);
  await proxy.close();
  const names = await readdir(logDir);
  assert.match(await readFile(path.join(logDir, "omitted.log"), "utf8"), / sesion=abc-123 omitidas=/);
  const written = await Promise.all(names.map((n) => readFile(path.join(logDir, n), "utf8")));
  assert.doesNotMatch([...names, ...written, ...lines].join("\n"), /SENTINEL/);
});
