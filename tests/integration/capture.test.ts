import assert from "node:assert/strict";
import { test } from "node:test";
import { send } from "../helpers/client.ts";
import { setup } from "../helpers/proxy.ts";

const body = JSON.stringify({ model: "m", messages: [{ role: "user", content: "hola proxy" }] });

test("guarda md, request.json y response.json sin credenciales", async (t) => {
  const answer = JSON.stringify({ content: [{ type: "text", text: "hola humano" }] });
  const { proxy, captures, lines } = await setup(t, (res) => {
    res.writeHead(200, { "content-type": "application/json", "set-cookie": "s=SENTINEL-RES" });
    res.end(answer);
  });
  await send(proxy.port, "/v1/messages?key=SENTINEL-URL", {
    headers: { authorization: "Bearer SENTINEL-AUTH", cookie: "c=SENTINEL-COOKIE", "x-api-key": "SENTINEL-KEY" },
    body,
  });
  const [capture, ...rest] = await captures();
  assert.equal(rest.length, 0);
  assert.deepEqual(capture!.request, JSON.parse(body));
  assert.deepEqual(capture!.response, JSON.parse(answer));
  assert.match(capture!.document, new RegExp(`^---\\nid: ${capture!.id}\\ntarget: claude\\n`));
  assert.match(capture!.document, /status: 200\noutcome: complete\n---/);
  assert.match(capture!.document, /hola proxy/);
  assert.match(capture!.document, /hola humano/);
  assert.doesNotMatch(capture!.document + lines.join("\n"), /SENTINEL/);
});

test("el conteo de tokens se reenvia sin capturar", async (t) => {
  const { proxy, upstream, captures, lines } = await setup(t);
  await send(proxy.port, "/v1/messages/count_tokens", { body });
  assert.equal(upstream.requests.length, 1);
  assert.equal((await captures()).length, 0);
  assert.match(lines.join("\n"), /count_tokens.*no capturada/);
});

test("un error del proveedor se captura con su estado", async (t) => {
  const { proxy, captures } = await setup(t, (res) => {
    res.writeHead(401);
    res.end('{"type":"error","error":{"message":"clave no valida"}}');
  });
  await send(proxy.port, "/v1/messages", { body });
  const [capture] = await captures();
  assert.match(capture!.document, /status: 401/);
  assert.match(capture!.document, /clave no valida/);
});

test("una respuesta cortada nunca se guarda como completa", async (t) => {
  const { proxy, captures } = await setup(t, (res) => {
    res.writeHead(200);
    res.write("parcial");
    setTimeout(() => res.destroy(), 30);
  });
  await assert.rejects(send(proxy.port, "/v1/messages", { body }));
  const [capture] = await captures();
  assert.match(capture!.document, /outcome: upstream-cut/);
  assert.deepEqual(capture!.response, { _proxy: { raw: "parcial" } });
});

test("si no se puede escribir, el reenvio sigue y se avisa", async (t) => {
  const { writeFile } = await import("node:fs/promises");
  const { createProxy } = await import("../../src/server.ts");
  const { claude } = await import("../../src/targets.ts");
  const { upstream } = await setup(t);
  const lines: string[] = [];
  const os = await import("node:os");
  const file = `${os.tmpdir()}/rp-no-es-carpeta-${process.pid}`;
  await writeFile(file, "");
  const proxy = await createProxy({ target: claude, logDir: file, port: 0, upstream: upstream.url, log: (l) => lines.push(l) });
  t.after(async () => {
    await proxy.close();
    await (await import("node:fs/promises")).rm(file, { force: true });
  });
  assert.equal((await send(proxy.port, "/v1/messages", { body })).status, 200);
  await proxy.idle();
  assert.match(lines.join("\n"), /captura perdida/);
});

test("sin respuesta del proveedor, el estado queda vacio", async (t) => {
  const { proxy, captures } = await setup(t, (res) => res.socket!.destroy());
  assert.equal((await send(proxy.port, "/v1/messages", { body })).status, 502);
  const [capture] = await captures();
  assert.match(capture!.document, /status: \noutcome: upstream-error/);
  assert.equal(capture!.response, null);
});

test("el nombre de los archivos termina en la sesion, saneada", async (t) => {
  const { proxy, captures } = await setup(t);
  const sendAs = (session?: string) =>
    send(proxy.port, "/v1/messages", { body, headers: session ? { "x-claude-code-session-id": session } : {} });
  await sendAs("64175175-793d-48be-a24b-92998ce66d7a");
  await sendAs("../../x");
  await sendAs();
  const ids = (await captures()).map((c) => c.id.split("_")[1]).sort();
  assert.deepEqual(ids, ["64175175", "sin-sesion", "x"]);
});
