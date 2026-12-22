import assert from "node:assert/strict";
import http from "node:http";
import os from "node:os";
import net from "node:net";
import { test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import zlib from "node:zlib";
import { send } from "../helpers/client.ts";
import { setup } from "../helpers/proxy.ts";

test("cabeceras y body llegan intactos al proveedor", async (t) => {
  const { proxy, upstream } = await setup(t);
  const body = Buffer.from([0x00, 0xff, 0x7b, 0x7d]);
  await send(proxy.port, "/v1/messages?beta=true", {
    headers: { authorization: "Bearer abc", "accept-encoding": "gzip, br", "x-doble": ["1", "2"] },
    body,
  });
  const got = upstream.requests[0]!;
  assert.equal(got.url, "/v1/messages?beta=true");
  assert.deepEqual(got.body, body);
  assert.equal(got.headers.authorization, "Bearer abc");
  assert.equal(got.headers["accept-encoding"], "gzip, br");
  assert.equal(got.headers["content-length"], "4");
  assert.equal(got.headers.host, upstream.url.host);
  assert.equal(got.rawHeaders.filter((h) => h === "x-doble").length, 2);
});

test("un body sin content-length llega completo", async (t) => {
  const { proxy, upstream } = await setup(t);
  await new Promise<void>((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port: proxy.port, path: "/v1/messages", method: "POST" }, (res) => {
      res.resume();
      res.on("end", resolve);
    });
    req.on("error", reject);
    req.write("parte uno,");
    req.end("parte dos");
  });
  assert.equal(upstream.requests[0]!.body.toString(), "parte uno,parte dos");
});

test("la respuesta comprimida llega byte a byte con sus cabeceras", async (t) => {
  const compressed = zlib.gzipSync("hola ".repeat(100));
  const { proxy } = await setup(t, (res) => {
    res.writeHead(429, [
      "content-encoding", "gzip", "content-length", String(compressed.length),
      "set-cookie", "a=1", "set-cookie", "b=2",
    ]);
    res.end(compressed);
  });
  const reply = await send(proxy.port, "/v1/messages");
  assert.equal(reply.status, 429);
  assert.deepEqual(reply.body, compressed);
  assert.equal(reply.headers["content-encoding"], "gzip");
  assert.deepEqual(reply.headers["set-cookie"], ["a=1", "b=2"]);
});

test("el primer trozo llega antes de que termine la respuesta", async (t) => {
  let release!: () => void;
  const { proxy } = await setup(t, (res) => {
    res.writeHead(200, { "content-type": "text/event-stream" });
    res.write("uno");
    release = () => res.end("dos");
  });
  const started = performance.now();
  const chunks: string[] = [];
  await new Promise<void>((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port: proxy.port, path: "/v1/messages", method: "POST" }, (res) => {
      res.once("data", () => {
        // El proveedor no envia "dos" hasta que el cliente ya tiene "uno".
        assert.ok(performance.now() - started < 100);
        release();
      });
      res.on("data", (c) => chunks.push(String(c)));
      res.on("end", resolve);
    });
    req.on("error", reject);
    req.end();
  });
  assert.equal(chunks.join(""), "unodos");
});

test("escucha solo en 127.0.0.1", async (t) => {
  const { proxy } = await setup(t);
  const other = Object.values(os.networkInterfaces())
    .flat()
    .find((i) => i && i.family === "IPv4" && !i.internal)?.address;
  if (!other) return t.skip("sin otra interfaz de red");
  await assert.rejects(
    new Promise((resolve, reject) => {
      const socket = net.connect({ host: other, port: proxy.port, timeout: 1000 }, () => resolve(socket.end()));
      socket.on("error", reject);
      socket.on("timeout", () => reject(new Error("timeout")));
    }),
  );
});

test("un agente lento frena al proveedor y luego recibe todo", async (t) => {
  const chunk = Buffer.alloc(1024 * 1024, "x");
  const total = 64;
  let written = 0;
  const { proxy } = await setup(t, (res) => {
    res.writeHead(200);
    const pump = () => {
      while (written < total) {
        written++;
        if (!res.write(chunk)) return void res.once("drain", pump);
      }
      res.end();
    };
    pump();
  });
  const res = await new Promise<http.IncomingMessage>((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port: proxy.port, path: "/v1/messages", method: "POST" }, resolve);
    req.on("error", reject);
    req.end();
  });
  res.pause();
  await sleep(500);
  assert.ok(written < total, `el proveedor envio ${written} MB sin que nadie leyera`);
  let received = 0;
  res.on("data", (c: Buffer) => (received += c.length));
  res.resume();
  await new Promise((resolve) => res.on("end", resolve));
  assert.equal(received, total * chunk.length);
});

test("sigue atendiendo tras una cancelacion y un corte del proveedor", async (t) => {
  let aborted = false;
  const { proxy, upstream } = await setup(t, (res) => {
    res.writeHead(200);
    res.write("parcial");
    res.on("close", () => (aborted = true));
  });
  await new Promise<void>((resolve) => {
    const req = http.request({ host: "127.0.0.1", port: proxy.port, path: "/v1/messages", method: "POST" }, (res) => {
      res.once("data", () => {
        req.destroy();
        resolve();
      });
    });
    req.on("error", () => {});
    req.end();
  });
  await sleep(100);
  assert.ok(aborted, "la cancelacion del agente llega al proveedor");

  upstream.respond((res) => {
    res.writeHead(200);
    res.write("parcial");
    setImmediate(() => res.destroy());
  });
  await assert.rejects(send(proxy.port, "/v1/messages"), "un corte no parece una respuesta completa");

  upstream.respond((res) => res.socket!.destroy());
  assert.equal((await send(proxy.port, "/v1/messages")).status, 502);

  upstream.respond((res) => res.end("bien"));
  assert.equal((await send(proxy.port, "/v1/messages")).body.toString(), "bien");
});
