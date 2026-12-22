import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import { checkRequirements } from "../../src/app.ts";
import { fakeUpstream } from "../helpers/fake-upstream.ts";

const tsx = fileURLToPath(new URL("../../node_modules/.bin/tsx", import.meta.url));
const harness = fileURLToPath(new URL("../helpers/run-cli.ts", import.meta.url));

async function cli(t: TestContext, argv: string[], upstreamUrl = "http://127.0.0.1:9", uiPort?: number) {
  const logDir = await mkdtemp(path.join(os.tmpdir(), "rp-cli-"));
  const env = { ...process.env, ...(uiPort !== undefined && { UI_PORT: String(uiPort) }) };
  const child = spawn(tsx, [harness, logDir, upstreamUrl, ...argv], { detached: true, env });
  let output = "";
  child.stdout.on("data", (c) => (output += c));
  child.stderr.on("data", (c) => (output += c));
  const exit = once(child, "exit").then(([code]) => code as number);
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) process.kill(-child.pid!, "SIGKILL");
    await rm(logDir, { recursive: true, force: true });
  });
  const waitFor = async (text: RegExp) => {
    while (!text.test(output)) {
      if (child.exitCode !== null) throw new Error(`terminó sin ${text}: ${output}`);
      await new Promise((r) => setTimeout(r, 20));
    }
    return output.match(text)!;
  };
  return { child, exit, logDir, waitFor, output: () => output };
}

const noStack = (output: string) => assert.doesNotMatch(output, /\n\s+at |node:internal/);

for (const argv of [["otro"], ["claude", "codex"], ["constructor"], ["claude", "--nada"], ["claude", "--port", "abc"]]) {
  test(`muestra el uso con [${argv.join(" ")}]`, async (t) => {
    const run = await cli(t, argv);
    assert.equal(await run.exit, 1);
    assert.match(run.output(), /Uso: npm start -- \[claude\|codex\|codex-api\]/);
    noStack(run.output());
  });
}

test("al arrancar muestra dirección, carpeta y orden de lanzamiento", async (t) => {
  const run = await cli(t, ["claude", "--port", "0"]);
  const [, url] = await run.waitFor(/escuchando en (http:\/\/127\.0\.0\.1:\d+)/);
  await run.waitFor(new RegExp(`ANTHROPIC_BASE_URL=${url} ENABLE_TOOL_SEARCH=true claude`));
  assert.match(run.output(), new RegExp(`Capturas en ${run.logDir}`));
});

for (const [name, path] of [["codex", "/backend-api/codex"], ["codex-api", "/openai/v1"]]) {
  test(`${name} arranca y muestra su orden de lanzamiento`, async (t) => {
    const run = await cli(t, [name!, "--port", "0"]);
    const [, url] = await run.waitFor(/escuchando en (http:\/\/127\.0\.0\.1:\d+)/);
    await run.waitFor(new RegExp(`codex -c openai_base_url='${url}${path}'`));
  });
}

test("sin destino atiende a todos y muestra las tres órdenes", async (t) => {
  const run = await cli(t, ["--port", "0"]);
  const [, url] = await run.waitFor(/escuchando en (http:\/\/127\.0\.0\.1:\d+)/);
  await run.waitFor(new RegExp(`ANTHROPIC_BASE_URL=${url} `));
  await run.waitFor(new RegExp(`openai_base_url='${url}/backend-api/codex'`));
  await run.waitFor(new RegExp(`openai_base_url='${url}/openai/v1'`));
});

test("un puerto ocupado se explica y sugiere --port", async (t) => {
  const busy = net.createServer();
  await new Promise<void>((r) => busy.listen(0, "127.0.0.1", r));
  t.after(() => busy.close());
  const port = (busy.address() as net.AddressInfo).port;
  const run = await cli(t, ["codex", "--port", String(port)]);
  assert.equal(await run.exit, 1);
  assert.match(run.output(), new RegExp(`puerto ${port} está ocupado.*-- codex --port`, "s"));
  noStack(run.output());
});

const VIEWER = /Visor en (http:\/\/127\.0\.0\.1:\d+)/;
const answers = (url: string) => fetch(`${url}/api/sessions`).then((r) => r.status, () => 0);

test("el visor se levanta con el proxy y se cierra con él", async (t) => {
  const run = await cli(t, ["claude", "--port", "0"], undefined, 0);
  const [, url] = await run.waitFor(VIEWER);
  assert.equal(await answers(url!), 200);
  // Solo al proxy: el visor no debe quedar huérfano.
  run.child.kill("SIGTERM");
  await run.exit;
  for (let i = 0; i < 100 && (await answers(url!)); i++) await new Promise((r) => setTimeout(r, 20));
  assert.equal(await answers(url!), 0);
});

test("con el puerto del visor ocupado el proxy sigue en marcha", async (t) => {
  const busy = net.createServer();
  await new Promise<void>((r) => busy.listen(0, "127.0.0.1", r));
  t.after(() => busy.close());
  const run = await cli(t, ["claude", "--port", "0"], undefined, (busy.address() as net.AddressInfo).port);
  await run.waitFor(/El puerto \d+ está ocupado/);
  const [, port] = await run.waitFor(/escuchando en http:\/\/127\.0\.0\.1:(\d+)/);
  const status = await new Promise((resolve) => http.get({ host: "127.0.0.1", port, agent: false }, (res) => resolve(res.statusCode)));
  assert.equal(status, 502); // contesta el proxy: el proveedor simulado no existe
  assert.equal(run.child.exitCode, null);
});

test("--no-ui arranca solo el proxy", async (t) => {
  const run = await cli(t, ["claude", "--port", "0", "--no-ui"], undefined, 0);
  await run.waitFor(/ENABLE_TOOL_SEARCH/);
  await new Promise((r) => setTimeout(r, 500));
  assert.doesNotMatch(run.output(), /Visor en/);
});

test("exige Node 22.15 con zstd", () => {
  const zstd = { zstdDecompress: () => {} };
  assert.equal(checkRequirements("22.15.0", zstd), undefined);
  assert.equal(checkRequirements("26.0.0", zstd), undefined);
  assert.match(checkRequirements("22.14.9", zstd)!, /22\.15/);
  assert.match(checkRequirements("26.0.0", {})!, /zstd/);
});

test("Ctrl+C guarda la respuesta en curso y termina", async (t) => {
  const upstream = await fakeUpstream((res) => {
    res.writeHead(200);
    res.write("parcial");
  });
  t.after(() => upstream.close());
  const run = await cli(t, ["claude", "--port", "0"], upstream.url.href);
  const [, port] = await run.waitFor(/127\.0\.0\.1:(\d+)/);
  await new Promise<void>((resolve) => {
    const req = http.request({ host: "127.0.0.1", port, path: "/v1/messages", method: "POST", agent: false }, (res) => {
      res.on("error", () => {});
      res.once("data", () => resolve());
    });
    req.on("error", () => {});
    req.end("{}");
  });
  // A todo el grupo, como hace la terminal.
  process.kill(-run.child.pid!, "SIGINT");
  await run.exit;
  const md = (await readdir(run.logDir)).find((n) => n.endsWith(".md"));
  assert.ok(md, `sin captura: ${run.output()}`);
  assert.match(await readFile(path.join(run.logDir, md), "utf8"), /outcome: shutdown/);
});
