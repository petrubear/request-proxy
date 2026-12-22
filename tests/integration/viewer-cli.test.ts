import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { writeFile, mkdtemp, rm } from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { fileURLToPath } from "node:url";

const tsx = fileURLToPath(new URL("../../node_modules/.bin/tsx", import.meta.url));
const harness = fileURLToPath(new URL("../helpers/run-viewer.ts", import.meta.url));

async function cli(t: TestContext, argv: string[], logDir?: string) {
  const root = await mkdtemp(path.join(os.tmpdir(), "rp-ui-cli-"));
  const child = spawn(tsx, [harness, logDir ?? path.join(root, "logs"), ...argv], { detached: true });
  let output = "";
  child.stdout.on("data", (c) => (output += c));
  child.stderr.on("data", (c) => (output += c));
  const exit = once(child, "exit").then(([code]) => code as number);
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) process.kill(-child.pid!, "SIGKILL");
    await rm(root, { recursive: true, force: true });
  });
  const waitFor = async (text: RegExp) => {
    while (!text.test(output)) {
      if (child.exitCode !== null) throw new Error(`terminó sin ${text}: ${output}`);
      await new Promise((r) => setTimeout(r, 20));
    }
  };
  return { exit, waitFor, root, output: () => output };
}
const noStack = (output: string) => assert.doesNotMatch(output, /\n\s+at |node:internal/);

test("muestra la dirección y la carpeta", async (t) => {
  const run = await cli(t, ["--port", "0"]);
  await run.waitFor(/Visor en http:\/\/127\.0\.0\.1:\d+/);
  await run.waitFor(/Capturas de .*logs/);
});

test("argumentos no válidos muestran el uso", async (t) => {
  for (const argv of [["--port", "x"], ["--nada"], ["sobra"]]) {
    const run = await cli(t, argv);
    assert.equal(await run.exit, 1);
    assert.match(run.output(), /Uso: npm run ui/);
    noStack(run.output());
  }
});

test("explica un puerto ocupado", async (t) => {
  const busy = net.createServer();
  await new Promise<void>((r) => busy.listen(0, "127.0.0.1", r));
  t.after(() => busy.close());
  const run = await cli(t, ["--port", String((busy.address() as net.AddressInfo).port)]);
  assert.equal(await run.exit, 1);
  assert.match(run.output(), /está ocupado.*--port/s);
  noStack(run.output());
});

test("explica una carpeta que no se puede leer", async (t) => {
  const file = path.join(os.tmpdir(), `rp-ui-archivo-${process.pid}`);
  await writeFile(file, "");
  t.after(() => rm(file, { force: true }));
  const run = await cli(t, ["--port", "0"], file);
  assert.equal(await run.exit, 1);
  assert.match(run.output(), /No se puede leer la carpeta/);
  noStack(run.output());
});
