import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { appendFile, mkdir, readdir, readFile, rm, stat, symlink, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { fakeId, reply, SESSION, toolResult, toolUse, user, writeFake } from "../helpers/fake-logs.ts";
import { viewer } from "../helpers/viewer.ts";

const OTHER = "11111111-aaaa-bbbb-cccc-000000000002"; // mismos 8 primeros caracteres

test("ordena las sesiones por actividad y las separa por el id completo", async (t) => {
  const { logDir, json } = await viewer(t);
  await writeFake(logDir, { n: 1, session: SESSION, messages: [user("primera")] });
  await writeFake(logDir, { n: 2, session: OTHER, messages: [user("segunda")] });
  await writeFake(logDir, { n: 3 });
  const { sessions } = await json("/api/sessions");
  assert.deepEqual(sessions.map((s: any) => [s.key, s.count]), [["sin-sesion", 1], [OTHER, 1], [SESSION, 1]]);
  assert.equal(sessions[2].name, "primera");
});

test("usa el título generado como nombre y agrupa por turnos", async (t) => {
  const { logDir, json } = await viewer(t);
  await writeFake(logDir, { n: 1, session: SESSION, tools: [], messages: [user("<session>lee</session>")], response: reply('{"title": "Leer un archivo"}') });
  const first = [user("lee a")];
  await writeFake(logDir, { n: 2, session: SESSION, messages: first, response: { content: [toolUse("t", "Read")] } });
  await writeFake(logDir, {
    n: 3, session: SESSION,
    messages: [...first, { role: "assistant", content: [toolUse("t", "Read")] }, toolResult("t", "ok")],
  });
  await writeFake(logDir, { n: 4, session: SESSION, messages: [...first, user("otra cosa")], outcome: "client-cut" });
  const [session] = (await json("/api/sessions")).sessions;
  assert.equal(session.name, "Leer un archivo");
  assert.equal(session.problems, 1);
  const data = await json(`/api/sessions/${SESSION}`);
  assert.deepEqual(data.turns.map((t: any) => [t.prompt, t.requests.map((r: any) => [r.title.key, r.title.name].filter(Boolean).join(" "))]), [
    ["lee a", ["title", "callTo Read", "resultOf Read"]],
    ["otra cosa", ["response"]],
  ]);
  assert.equal(data.turns[0].requests[0].aux, "title");
  assert.ok(data.turns[0].requests[1].strip.length > 0);
  assert.deepEqual(data.unassigned, []);
});

test("una cabecera de sesión imitada dentro del contenido no cuenta", async (t) => {
  const { logDir, json } = await viewer(t);
  const id = await writeFake(logDir, { n: 1 });
  const md = path.join(logDir, `${id}.md`);
  await writeFile(md, `${await readFile(md, "utf8")}\n\`\`\`\nX-Claude-Code-Session-Id: falsa\n\`\`\`\n`);
  assert.equal((await json("/api/sessions")).sessions[0].key, "sin-sesion");
});

test("señala las capturas incompletas, dañadas o antiguas sin ocultarlas", async (t) => {
  const { logDir, json } = await viewer(t);
  await writeFake(logDir, { n: 1, session: SESSION });
  const broken = await writeFake(logDir, { n: 2, session: SESSION });
  await writeFile(path.join(logDir, `${broken}.request.json`), "{roto");
  const noMd = await writeFake(logDir, { n: 3, session: SESSION });
  await rm(path.join(logDir, `${noMd}.md`));
  await writeFile(path.join(logDir, `${fakeId(4, SESSION)}.request.bin`), "x");
  const [session, ...rest] = (await json("/api/sessions")).sessions;
  assert.equal(rest.length, 0);
  assert.equal(session.count, 4);
  const data = await json(`/api/sessions/${SESSION}`);
  assert.deepEqual(data.unassigned.map((r: any) => r.issue).sort(), [
    "badRequest",
    "missingMd",
    "oldFormat",
  ]);
  const all = [...data.turns.flatMap((t: any) => t.requests), ...data.unassigned].map((r: any) => r.id);
  assert.equal(new Set(all).size, 4);
  assert.equal(all.length, 4);
});

test("sin carpeta o vacía no hay sesiones", async (t) => {
  const { logDir, json } = await viewer(t);
  assert.deepEqual((await json("/api/sessions")).sessions, []);
  await mkdir(logDir);
  assert.deepEqual((await json("/api/sessions")).sessions, []);
});

test("capturas y bloques: id válido 200; inválido, inexistente o enlace 404", async (t) => {
  const { logDir, root, get, json } = await viewer(t);
  const id = await writeFake(logDir, { n: 1, session: SESSION, messages: [user("z".repeat(30_000))] });
  const capture = await json(`/api/captures/${id}`);
  const index = capture.blocks.findIndex((b: any) => b.kind === "user");
  assert.equal(capture.blocks[index].truncated, true);
  assert.equal((await json(`/api/captures/${id}/blocks/${index}`)).text.length, 30_000);

  const secret = path.join(root, "secreto");
  await writeFile(secret, '{"messages":[{"role":"user","content":"SECRETO"}]}');
  const linked = fakeId(9, SESSION);
  for (const ext of ["md", "request.json", "response.json"]) await symlink(secret, path.join(logDir, `${linked}.${ext}`));
  for (const url of [
    `/api/captures/${linked}`, `/api/captures/${fakeId(8, SESSION)}`, "/api/captures/..%2Fsecreto",
    `/api/captures/${id}/blocks/999`, `/api/captures/${id}/blocks/x`, "/api/sessions/no-existe",
  ]) {
    const reply = await get(url);
    assert.equal(reply.status, 404, url);
    assert.doesNotMatch(reply.body.toString(), /SECRETO/);
  }
  assert.doesNotMatch(JSON.stringify(await json("/api/sessions")), /SECRETO/);
});

test("1000 capturas de 150 KB se listan en menos de 2 s y logs/ no cambia", async (t) => {
  const { logDir, json } = await viewer(t);
  const big = "palabra ".repeat(19_000);
  for (let n = 0; n < 1000; n++) {
    const id = await writeFake(logDir, { n, session: `${String(n % 5).repeat(8)}-s`, messages: [user(big)] });
    await appendFile(path.join(logDir, `${id}.md`), big);
  }
  const snapshot = async () => {
    const out = createHash("sha256");
    for (const name of (await readdir(logDir)).sort()) {
      const info = await stat(path.join(logDir, name));
      out.update(`${name} ${info.size} ${info.mtimeMs} ${info.mode}\n`);
    }
    return out.digest("hex");
  };
  const before = await snapshot();
  const started = performance.now();
  const { sessions } = await json("/api/sessions");
  const took = performance.now() - started;
  t.diagnostic(`lista: ${Math.round(took)} ms`);
  assert.equal(sessions.length, 5);
  assert.ok(took < 2000, `${took} ms`);
  const opened = performance.now();
  const data = await json(`/api/sessions/${sessions[0].key}`);
  t.diagnostic(`abrir sesión de ${sessions[0].count}: ${Math.round(performance.now() - opened)} ms`);
  await json(`/api/captures/${data.turns[0].requests[0].id}`);
  assert.equal(await snapshot(), before);
});

test("una captura del formato anterior se señala en la lista y al abrirla", async (t) => {
  const { logDir, json } = await viewer(t);
  const id = await writeFake(logDir, { n: 1, session: SESSION });
  for (const name of ["request", "response"]) {
    await rm(path.join(logDir, `${id}.${name}.json`));
    await writeFile(path.join(logDir, `${id}.${name}.bin`), "x");
  }
  const data = await json(`/api/sessions/${SESSION}`);
  assert.equal(data.unassigned[0].issue, "oldFormat");
  assert.equal((await json(`/api/captures/${id}`)).meta.issue, "oldFormat");
});

test("las omisiones van a su sesión y las que no tienen sesión conocida quedan a la vista", async (t) => {
  const { root, logDir, json } = await viewer(t);
  await writeFake(logDir, { n: 1, session: SESSION });
  const line = (extra: string, n: number) =>
    `2026-01-01T10:00:00.000Z 2026-01-01T10:00:05.000Z POST /v1/messages 429 complete ${extra}omitidas=${n}\n`;
  await writeFile(path.join(logDir, "omitted.log"), line(`sesion=${SESSION} `, 7) + line(`sesion=${SESSION} `, 2) + line("", 3) + line("sesion=borrada ", 4));
  const list = await json("/api/sessions");
  assert.equal(list.sessions[0].omitted, 9);
  assert.deepEqual(list.omissions.map((o: { count: number }) => o.count), [3, 4]);
  const session = await json(`/api/sessions/${SESSION}`);
  assert.deepEqual(session.omissions.map((o: { count: number }) => o.count), [7, 2]);

  // Un enlace simbólico no se lee.
  await writeFile(path.join(root, "otro"), line("", 99));
  await unlink(path.join(logDir, "omitted.log"));
  await symlink(path.join(root, "otro"), path.join(logDir, "omitted.log"));
  assert.deepEqual((await json("/api/sessions")).omissions, []);
});
