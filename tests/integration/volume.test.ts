import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { send } from "../helpers/client.ts";
import { setup } from "../helpers/proxy.ts";

test("100 peticiones simultáneas distintas dan 100 capturas", async (t) => {
  const { proxy, captures } = await setup(t);
  await Promise.all(Array.from({ length: 100 }, (_, i) => send(proxy.port, "/v1/messages", { body: `{"n":${i}}` })));
  const all = await captures();
  assert.equal(new Set(all.map((c) => (c.request as { n: number }).n)).size, 100);
});

test("un bucle de 1000 idénticas da 20 capturas y un registro", async (t) => {
  const { proxy, captures, upstream, logDir } = await setup(t);
  for (let i = 0; i < 1000; i++) await send(proxy.port, "/v1/messages?key=SENTINEL", { body: "{}" });
  assert.equal(upstream.requests.length, 1000);
  await proxy.close();
  assert.equal((await captures()).length, 20);
  const lines = (await readFile(path.join(logDir, "omitted.log"), "utf8")).trim().split("\n");
  assert.equal(lines.length, 1);
  assert.match(lines[0]!, /POST \/v1\/messages\?key=\[oculto\] 200 complete omitidas=980$/);
});

test("cada sesión cuenta aparte y omitted.log la nombra", async (t) => {
  const { proxy, captures, logDir } = await setup(t);
  for (const session of ["sesion-uno-completa", "sesion-dos/../<x>"]) {
    const headers = { "x-claude-code-session-id": session };
    for (let i = 0; i < 25; i++) await send(proxy.port, "/v1/messages", { headers, body: "{}" });
  }
  await proxy.close();
  assert.equal((await captures()).length, 40);
  const lines = (await readFile(path.join(logDir, "omitted.log"), "utf8")).trim().split("\n").sort();
  assert.equal(lines.length, 2);
  assert.match(lines.join("\n"), /200 complete sesion=sesion-dosx omitidas=5$/m);
  assert.match(lines.join("\n"), /200 complete sesion=sesion-uno-completa omitidas=5$/m);
});

test("formatear un body de 20 MB no detiene otro stream", async (t) => {
  // Parecido a una conversación real: historial largo y una imagen en base64.
  const messages = Array.from({ length: 4000 }, (_, i) => ({
    role: i % 2 ? "assistant" : "user",
    content: [{ type: "text", text: `turno ${i} ${"palabra ".repeat(300)}` }],
  }));
  const image = { type: "image", source: { type: "base64", data: randomBytes(8_000_000).toString("base64") } };
  const big = Buffer.from(JSON.stringify({ messages: [...messages, { role: "user", content: [image] }] }));
  assert.ok(big.length > 20_000_000);

  const { proxy, upstream, logDir } = await setup(t);
  upstream.respond((res, received) => {
    if (received.url === "/v1/messages?beta=true") return void res.end("{}");
    res.writeHead(200);
    const timer = setInterval(() => res.write("."), 10);
    res.on("close", () => clearInterval(timer));
  });

  let longest = 0;
  const ticking = await new Promise<http.ClientRequest>((resolve) => {
    const req = http.request({ host: "127.0.0.1", port: proxy.port, path: "/otro", method: "POST" }, (res) => {
      res.on("error", () => {});
      let last = 0;
      res.on("data", () => {
        const now = performance.now();
        if (last) longest = Math.max(longest, now - last);
        else resolve(req);
        last = now;
      });
    });
    req.on("error", () => {});
    req.end();
  });
  // El cliente y el proveedor simulados comparten hilo con el proxy: se mide desde
  // que la petición grande ya se entregó, es decir, durante la captura.
  await send(proxy.port, "/v1/messages?beta=true", { body: big });
  longest = 0;
  const deadline = Date.now() + 15_000;
  // El .md es el último archivo que se escribe.
  const written = async () => (await readdir(logDir).catch(() => [])).some((n) => n.endsWith(".md"));
  while (!(await written()) && Date.now() < deadline) await sleep(20);
  await sleep(50);
  assert.ok(await written(), "no se escribió la captura");
  ticking.destroy();
  t.diagnostic(`pausa máxima: ${Math.round(longest)} ms`);
  assert.ok(longest < 100, `el otro stream se detuvo ${Math.round(longest)} ms`);
});
