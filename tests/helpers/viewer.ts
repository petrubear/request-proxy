import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { TestContext } from "node:test";
import { createViewer } from "../../src/viewer/server.ts";
import { send } from "./client.ts";

export async function viewer(t: TestContext) {
  const root = await mkdtemp(path.join(os.tmpdir(), "rp-ui-"));
  const logDir = path.join(root, "logs");
  const server = await createViewer({ logDir, port: 0, log: () => {} });
  t.after(async () => {
    await server.close();
    await rm(root, { recursive: true, force: true });
  });
  const get = (url: string, headers: Record<string, string> = {}, method = "GET") =>
    send(server.port, url, { method, headers });
  const json = async (url: string) => JSON.parse((await get(url)).body.toString());
  return { server, root, logDir, get, json };
}
