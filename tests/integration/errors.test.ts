import assert from "node:assert/strict";
import { chmod, mkdir } from "node:fs/promises";
import net from "node:net";
import { test } from "node:test";
import { send } from "../helpers/client.ts";
import { setup } from "../helpers/proxy.ts";

test("proveedor inaccesible: 502 que identifica al proxy", async (t) => {
  const closed = net.createServer();
  await new Promise<void>((r) => closed.listen(0, "127.0.0.1", r));
  const port = (closed.address() as net.AddressInfo).port;
  await new Promise((r) => closed.close(r));
  const { proxy, lines } = await setup(t, undefined, new URL(`http://127.0.0.1:${port}`));
  const reply = await send(proxy.port, "/v1/messages", { body: "{}" });
  assert.equal(reply.status, 502);
  const body = JSON.parse(reply.body.toString());
  assert.equal(body.source, "request-proxy");
  assert.equal(body.type, "error");
  assert.match(body.error.message, /request-proxy.*ECONNREFUSED/);
  assert.match(lines.join("\n"), /ECONNREFUSED/);
});

test("sin permiso de escritura sigue reenviando y avisa", async (t) => {
  const { proxy, lines, logDir } = await setup(t);
  await mkdir(logDir);
  await chmod(logDir, 0o500);
  t.after(() => chmod(logDir, 0o700).catch(() => {}));
  assert.equal((await send(proxy.port, "/v1/messages", { body: "{}" })).status, 200);
  await proxy.idle();
  assert.match(lines.join("\n"), /captura perdida/);
  await chmod(logDir, 0o700);
});

test("WebSocket recibe 426 con aviso sin credenciales", async (t) => {
  const { proxy, lines } = await setup(t);
  const reply = await new Promise<string>((resolve, reject) => {
    const socket = net.connect(proxy.port, "127.0.0.1", () =>
      socket.write("GET /v1/x?key=SENTINEL HTTP/1.1\r\nHost: a\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n"),
    );
    let data = "";
    socket.on("data", (c) => (data += c));
    socket.on("end", () => resolve(data));
    socket.on("error", reject);
  });
  assert.match(reply, /^HTTP\/1\.1 426 /);
  assert.match(lines.join("\n"), /WebSocket.*426/);
  assert.doesNotMatch(lines.join("\n"), /SENTINEL/);
});
