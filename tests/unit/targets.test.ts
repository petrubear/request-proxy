import assert from "node:assert/strict";
import { test } from "node:test";
import { claude } from "../../src/targets.ts";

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
