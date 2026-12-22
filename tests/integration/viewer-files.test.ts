import assert from "node:assert/strict";
import { symlink, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { fakeId, writeFake } from "../helpers/fake-logs.ts";
import { viewer } from "../helpers/viewer.ts";

test("los tres archivos de una captura se sirven idénticos como texto", async (t) => {
  const { logDir, get } = await viewer(t);
  const id = await writeFake(logDir, { n: 1 });
  // Un byte que no es UTF-8: leerlo como texto lo cambiaría.
  const bytes = Buffer.from([0x7b, 0xff, 0x00, 0x3c, 0x7d]);
  await writeFile(path.join(logDir, `${id}.response.json`), bytes);
  for (const [name, ext] of [["md", "md"], ["request", "request.json"], ["response", "response.json"]]) {
    const res = await get(`/api/captures/${id}/files/${name}`);
    assert.equal(res.status, 200, name);
    assert.match(String(res.headers["content-type"]), /^text\/plain/);
    const { readFile } = await import("node:fs/promises");
    assert.deepEqual(res.body, await readFile(path.join(logDir, `${id}.${ext}`)), name);
  }
});

test("otro nombre, un id inválido o ausente y un enlace simbólico dan 404", async (t) => {
  const { root, logDir, get } = await viewer(t);
  const id = await writeFake(logDir, { n: 1 });
  const secret = path.join(root, "secreto");
  await writeFile(secret, "SENTINEL");
  await unlink(path.join(logDir, `${id}.md`));
  await symlink(secret, path.join(logDir, `${id}.md`));
  for (const url of [
    `/api/captures/${id}/files/md`,
    `/api/captures/${id}/files/otro`,
    `/api/captures/${id}/files/constructor`,
    `/api/captures/${id}/files`,
    `/api/captures/${fakeId(9)}/files/request`,
    `/api/captures/..%2Fsecreto/files/md`,
  ]) {
    const res = await get(url);
    assert.equal(res.status, 404, url);
    assert.ok(!res.body.toString().includes("SENTINEL"), url);
  }
});
