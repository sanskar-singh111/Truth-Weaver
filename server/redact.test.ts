// Tests for keeping keys out of logs and responses. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { collectSecrets, redactSecrets, redactJson } from "./redact";

test("redacts the values of key-like environment variables, including comma-separated pools", () => {
  const secrets = collectSecrets({
    TAVILY_API_KEYS: "first-made-up-value-123,second-made-up-value-456",
    SIGHTENGINE_API_SECRET: "'quoted-made-up-secret'",
    FORCE_TIER: "2",
    VERIFY_RATE_LIMITS_DISABLED: "true",
    PATH: "/usr/bin",
  });
  assert.deepEqual(secrets.sort(), ["first-made-up-value-123", "quoted-made-up-secret", "second-made-up-value-456"]);
  assert.equal(redactSecrets("failed with second-made-up-value-456 in the URL", secrets), "failed with [redacted] in the URL");
});

test("redacts provider key shapes even when they are not in the environment", () => {
  const made = (prefix: string, n: number) => prefix + "x".repeat(n);
  const text = `a ${made("AIza", 35)} b ${made("gsk_", 40)} c ${made("sk-or-v1-", 40)} d ${made("tvly-", 30)} e Bearer ${made("t", 30)}`;
  assert.equal(redactSecrets(text, []), "a [redacted] b [redacted] c [redacted] d [redacted] e [redacted]");
});

test("redacts strings anywhere in a JSON response and leaves other values alone", () => {
  const secrets = ["made-up-secret-value"];
  const out = redactJson({ ok: true, n: 3, nested: { detail: "HTTP 401: key made-up-secret-value is invalid" }, list: ["fine"] }, secrets);
  assert.deepEqual(out, { ok: true, n: 3, nested: { detail: "HTTP 401: key [redacted] is invalid" }, list: ["fine"] });
});
