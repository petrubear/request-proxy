import assert from "node:assert/strict";
import { test } from "node:test";
import { HIDDEN, redactHeaders, redactPath } from "../../src/redact.ts";

test("oculta credenciales de cabeceras", () => {
  const names = [
    "Authorization", "proxy-authorization", "cookie", "set-cookie", "x-api-key",
    "chatgpt-account-id", "x-amz-security-token", "api-key", "client-secret",
  ];
  const out = redactHeaders(names.flatMap((n) => [n, "SENTINEL"]));
  assert.deepEqual(out.map(([n]) => n), names);
  assert.ok(out.every(([, v]) => v === "[oculto]"));
});

test("conserva cabeceras duplicadas y las de limites de tokens", () => {
  const out = redactHeaders(["x-a", "1", "x-a", "2", "anthropic-ratelimit-tokens-remaining", "99"]);
  assert.deepEqual(out, [["x-a", "1"], ["x-a", "2"], ["anthropic-ratelimit-tokens-remaining", "99"]]);
});

test("oculta los valores de la query salvo beta", () => {
  assert.equal(redactPath("/v1/messages?beta=true&key=SENTINEL"), "/v1/messages?beta=true&key=[oculto]");
  assert.equal(redactPath("/v1/messages?SENTINEL"), "/v1/messages?[oculto]");
  assert.equal(redactPath("/v1/messages"), "/v1/messages");
});

test("oculta el estado de turno de Codex en petición y respuesta", () => {
  assert.deepEqual(redactHeaders(["x-codex-turn-state", "SENTINEL", "session-id", "abc"]), [
    ["x-codex-turn-state", HIDDEN],
    ["session-id", "abc"],
  ]);
});
