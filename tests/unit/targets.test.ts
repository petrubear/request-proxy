import assert from "node:assert/strict";
import { test } from "node:test";
import { claude, codex, codexApi, routeTarget, TARGETS } from "../../src/targets.ts";

test("claude apunta a Anthropic y lanza contra la direccion local", () => {
  assert.equal(claude.upstream.href, "https://api.anthropic.com/");
  assert.equal(
    claude.launchCommand("http://127.0.0.1:8787"),
    "ANTHROPIC_BASE_URL=http://127.0.0.1:8787 ENABLE_TOOL_SEARCH=true claude",
  );
});

test("solo captura la generacion de mensajes", () => {
  assert.ok(claude.isCapturable("POST", "/v1/messages?beta=true"));
  assert.ok(!claude.isCapturable("POST", "/v1/messages/count_tokens"));
  assert.ok(!claude.isCapturable("GET", "/v1/messages"));
  assert.ok(!claude.isCapturable("POST", "/api/event?path=/v1/messages"));
});

test("codex usa la suscripción contra chatgpt.com y codex-api la clave contra OpenAI", () => {
  assert.equal(codex.upstream.href, "https://chatgpt.com/");
  assert.equal(codexApi.upstream.href, "https://api.openai.com/");
  const base = "http://127.0.0.1:8787";
  assert.equal(codex.launchCommand(base), `codex -c openai_base_url='${base}/backend-api/codex'`);
  assert.equal(codexApi.launchCommand(base), `codex -c openai_base_url='${base}/openai/v1'`);
  assert.deepEqual(Object.keys(TARGETS), ["claude", "codex", "codex-api"]);
});

test("codex captura las respuestas y su compactación", () => {
  for (const target of [codex, codexApi]) {
    assert.ok(target.isCapturable("POST", "/backend-api/codex/responses"));
    assert.ok(target.isCapturable("POST", "/v1/responses?beta=1"));
    assert.ok(target.isCapturable("POST", "/v1/responses/compact"));
    assert.ok(!target.isCapturable("GET", "/v1/responses"));
    assert.ok(!target.isCapturable("POST", "/v1/messages"));
    assert.ok(!target.isCapturable("POST", "/backend-api/codex/analytics-events/events"));
  }
});

test("codex identifica la sesión con session-id", () => {
  assert.equal(codex.sessionHeader, "session-id");
  assert.equal(codexApi.sessionHeader, "session-id");
});

test("sin destino fijo decide solo la ruta", () => {
  assert.equal(routeTarget("/v1/messages?beta=true"), claude);
  assert.equal(routeTarget("/v1/models"), claude);
  assert.equal(routeTarget("/api/event"), claude);
  assert.equal(routeTarget("/backend-api/codex/responses"), codex);
  assert.equal(routeTarget("/openai/v1/responses"), codexApi);
  assert.equal(routeTarget("/openai-otra"), claude);
});
