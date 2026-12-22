import assert from "node:assert/strict";
import http from "node:http";
import { test } from "node:test";
import { send } from "../helpers/client.ts";
import { setup } from "../helpers/proxy.ts";

const partial = (res: http.ServerResponse) => {
  res.writeHead(200);
  res.write("parcial");
};

/** Devuelve la petición del agente cuando ya recibió el primer trozo. */
function started(port: number) {
  return new Promise<http.ClientRequest>((resolve) => {
    const req = http.request({ host: "127.0.0.1", port, path: "/v1/messages", method: "POST", agent: false }, (res) => {
      res.on("error", () => {});
      res.once("data", () => resolve(req));
    });
    req.on("error", () => {});
    req.end("{}");
  });
}

const check = (capture: { document: string; response: unknown }, outcome: string) => {
  assert.match(capture.document, new RegExp(`outcome: ${outcome}\\n`));
  assert.deepEqual(capture.response, { _proxy: { raw: "parcial" } });
};

test("corte del proveedor", async (t) => {
  const { proxy, captures } = await setup(t, (res) => {
    partial(res);
    setTimeout(() => res.destroy(), 30);
  });
  await assert.rejects(send(proxy.port, "/v1/messages", { body: "{}" }));
  check((await captures())[0]!, "upstream-cut");
});

test("cancelación del agente", async (t) => {
  let upstreamClosed!: () => void;
  const closed = new Promise<void>((resolve) => (upstreamClosed = resolve));
  const { proxy, captures } = await setup(t, (res) => {
    partial(res);
    res.on("close", upstreamClosed);
  });
  (await started(proxy.port)).destroy();
  await closed;
  check((await captures())[0]!, "client-cut");
});

test("cierre del proxy con una respuesta en curso", async (t) => {
  const { proxy, captures } = await setup(t, partial);
  await started(proxy.port);
  await proxy.close();
  const all = await captures();
  assert.equal(all.length, 1);
  check(all[0]!, "shutdown");
});
