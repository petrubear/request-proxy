import assert from "node:assert/strict";
import { test } from "node:test";
import { parseOmitted } from "../../src/viewer/omitted.ts";

const when = "2026-01-01T10:00:00.000Z 2026-01-01T10:00:05.000Z";
const base = { from: "2026-01-01T10:00:00.000Z", to: "2026-01-01T10:00:05.000Z", method: "POST" };

test("lee líneas nuevas y antiguas e ignora las dañadas", () => {
  const text = [
    `${when} POST /v1/messages?beta=true 429 complete sesion=abc-1 omitidas=7`,
    `${when} POST /v1/messages 200 complete omitidas=3`,
    `${when} POST /v1/messages sin respuesta upstream-error sesion=abc-1 omitidas=2`,
    "basura",
    `${when} POST /v1/messages 200 complete omitidas=`,
    `${when} POST /v1/messages 200 complete sesion=abc-1`,
    "",
  ].join("\n");
  assert.deepEqual(parseOmitted(text), [
    { ...base, path: "/v1/messages?beta=true", status: "429 complete", session: "abc-1", count: 7 },
    { ...base, path: "/v1/messages", status: "200 complete", session: undefined, count: 3 },
    { ...base, path: "/v1/messages", status: "sin respuesta upstream-error", session: "abc-1", count: 2 },
  ]);
});
