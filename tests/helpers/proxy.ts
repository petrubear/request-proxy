import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { TestContext } from "node:test";
import { createProxy } from "../../src/server.ts";
import { claude } from "../../src/targets.ts";
import { fakeUpstream, type Responder } from "./fake-upstream.ts";

/** Proxy contra un proveedor simulado, con carpeta de capturas temporal. */
export async function setup(t: TestContext, responder?: Responder, upstreamUrl?: URL) {
  const upstream = await fakeUpstream(responder);
  const root = await mkdtemp(path.join(os.tmpdir(), "rp-"));
  const logDir = path.join(root, "logs");
  const lines: string[] = [];
  const proxy = await createProxy({
    target: claude,
    logDir,
    port: 0,
    upstream: upstreamUrl ?? upstream.url,
    log: (line) => lines.push(line),
  });
  t.after(async () => {
    await proxy.close();
    await upstream.close();
    await rm(root, { recursive: true, force: true });
  });

  async function captures() {
    await proxy.idle();
    const names = await readdir(logDir).catch(() => [] as string[]);
    return Promise.all(
      names
        .filter((n) => n.endsWith(".md"))
        .sort()
        .map(async (n) => {
          const base = path.join(logDir, n.slice(0, -3));
          return {
            id: n.slice(0, -3),
            document: await readFile(`${base}.md`, "utf8"),
            request: JSON.parse(await readFile(`${base}.request.json`, "utf8")),
            response: JSON.parse(await readFile(`${base}.response.json`, "utf8")),
          };
        }),
    );
  }
  return { proxy, upstream, lines, captures, logDir };
}
