import assert from "node:assert/strict";
import net from "node:net";
import os from "node:os";
import { test } from "node:test";
import { viewer } from "../helpers/viewer.ts";

test("sirve la página y sus recursos con las cabeceras de seguridad", async (t) => {
  const { get } = await viewer(t);
  const types = { "/": "text/html", "/app.js": "text/javascript", "/render.js": "text/javascript", "/i18n.js": "text/javascript", "/refresh.js": "text/javascript", "/theme.css": "text/css" };
  for (const [url, type] of Object.entries(types)) {
    const reply = await get(url);
    assert.equal(reply.status, 200, url);
    assert.ok(reply.headers["content-type"]!.startsWith(type), url);
  }
  for (const url of ["/", "/api/sessions", "/no-existe"]) {
    const { headers } = await get(url);
    assert.match(String(headers["content-security-policy"]), /default-src 'none'/);
    assert.match(String(headers["content-security-policy"]), /frame-ancestors 'none'/);
    assert.equal(headers["x-content-type-options"], "nosniff");
    assert.equal(headers["cache-control"], "no-store");
    assert.equal(headers["access-control-allow-origin"], undefined);
  }
});

test("rechaza Host, Origin y Sec-Fetch-Site ajenos", async (t) => {
  const { get, server } = await viewer(t);
  const host = `127.0.0.1:${server.port}`;
  const ok = async (h: Record<string, string>) => assert.equal((await get("/api/sessions", h)).status, 200, JSON.stringify(h));
  const no = async (h: Record<string, string>) => assert.equal((await get("/api/sessions", h)).status, 403, JSON.stringify(h));
  await ok({ host });
  await ok({ host: `localhost:${server.port}` });
  await ok({ host, origin: `http://${host}`, "sec-fetch-site": "same-origin" });
  await ok({ host, "sec-fetch-site": "none" });
  await no({ host: "evil.example" });
  await no({ host: "127.0.0.1" });
  await no({ host, origin: "http://evil.example" });
  await no({ host, origin: "null" });
  await no({ host, "sec-fetch-site": "cross-site" });
  await no({ host, "sec-fetch-site": "same-site" });
});

test("solo GET y HEAD, y sin salir de los estáticos", async (t) => {
  const { get } = await viewer(t);
  for (const method of ["POST", "PUT", "DELETE", "OPTIONS"]) {
    assert.equal((await get("/api/sessions", {}, method)).status, 405, method);
  }
  assert.equal((await get("/", {}, "HEAD")).status, 200);
  for (const url of ["/../package.json", "/..%2fpackage.json", "/app.js/../../cli.ts", "/public/app.js"]) {
    assert.equal((await get(url)).status, 404, url);
  }
});

test("escucha solo en 127.0.0.1", async (t) => {
  const { server } = await viewer(t);
  const other = Object.values(os.networkInterfaces()).flat().find((i) => i?.family === "IPv4" && !i.internal)?.address;
  if (!other) return t.skip("sin otra interfaz de red");
  await assert.rejects(new Promise((resolve, reject) => {
    const socket = net.connect({ host: other, port: server.port, timeout: 1000 }, () => resolve(socket.end()));
    socket.on("error", reject);
    socket.on("timeout", () => reject(new Error("timeout")));
  }));
});
