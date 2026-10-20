// Tests for provider cooldowns. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { cooldownAfterFailure, createCooldowns } from "./cooldowns";

const MINUTE = 60_000;
// The Gemini tier's policy as server.ts sets it, and a tier without a growing cooldown
const GEMINI = { maxMs: 10 * MINUTE, overload: { firstCooldownMs: MINUTE, timeoutCooldownMs: 10 * MINUTE } };
const PLAIN = { maxMs: 10 * MINUTE };

// A clock the test moves by hand
function clock(start = 1_000_000) {
  let t = start;
  return { now: () => t, advance: (ms: number) => (t += ms) };
}

test("a Gemini model that timed out is skipped on every key for 10 minutes, then tried again", () => {
  const time = clock();
  const cooldowns = createCooldowns(time.now);
  const cooled = cooldowns.coolAfterFailure("gemini", "model-a", 2, "timeout", "a timeout", GEMINI);
  assert.equal(cooled.ms, 10 * MINUTE);
  for (const key of [0, 1]) assert.equal(cooldowns.active("gemini", "model-a", key)?.reason, "a timeout");
  time.advance(10 * MINUTE - 1_000);
  assert.equal(cooldowns.active("gemini", "model-a", 0)?.secondsLeft, 1);
  time.advance(1_000);
  assert.equal(cooldowns.active("gemini", "model-a", 0), null);
  assert.equal(cooldowns.active("gemini", "model-a", 1), null);
  // Another model is not touched
  assert.equal(cooldowns.active("gemini", "model-b", 0), null);
});

test("every Gemini timeout is 10 minutes, whatever came before; a 5xx still starts at a minute and doubles", () => {
  assert.equal(cooldownAfterFailure("timeout", 0, GEMINI), 10 * MINUTE);
  assert.equal(cooldownAfterFailure("timeout", 3, GEMINI), 10 * MINUTE);
  assert.equal(cooldownAfterFailure("overload", 0, GEMINI), MINUTE);
  assert.equal(cooldownAfterFailure("overload", 2, GEMINI), 4 * MINUTE);
  assert.equal(cooldownAfterFailure("overload", 9, GEMINI), 10 * MINUTE);
  // The timeout cooldown is a setting
  assert.equal(cooldownAfterFailure("timeout", 0, { ...GEMINI, overload: { ...GEMINI.overload, timeoutCooldownMs: 3 * MINUTE } }), 3 * MINUTE);
  // Without a timeout setting a timeout counts as a 5xx
  assert.equal(cooldownAfterFailure("timeout", 1, { maxMs: 10 * MINUTE, overload: { firstCooldownMs: MINUTE } }), 2 * MINUTE);
  // A tier without a growing cooldown uses its one cooldown for both
  assert.equal(cooldownAfterFailure("timeout", 0, PLAIN), 10 * MINUTE);
  assert.equal(cooldownAfterFailure("overload", 4, PLAIN), 10 * MINUTE);
});

test("a key already cooling down for longer keeps that cooldown, and an answer resets the count", () => {
  const time = clock();
  const cooldowns = createCooldowns(time.now);
  // A daily-quota 429 on key 0 for an hour
  cooldowns.set("gemini", "model-a", 0, 60 * MINUTE, "a per-day 429");
  cooldowns.coolAfterFailure("gemini", "model-a", 2, "timeout", "a timeout", GEMINI);
  assert.equal(cooldowns.active("gemini", "model-a", 0)?.reason, "a per-day 429");
  assert.equal(cooldowns.active("gemini", "model-a", 1)?.reason, "a timeout");
  // Two 5xx cooldowns in a row double; after an answer the next one is the first again
  assert.equal(cooldowns.coolAfterFailure("gemini", "model-b", 1, "overload", "HTTP 503", GEMINI).ms, MINUTE);
  assert.equal(cooldowns.coolAfterFailure("gemini", "model-b", 1, "overload", "HTTP 503", GEMINI).ms, 2 * MINUTE);
  cooldowns.answered("gemini", "model-b");
  assert.equal(cooldowns.coolAfterFailure("gemini", "model-b", 1, "overload", "HTTP 503", GEMINI).ms, MINUTE);
});
