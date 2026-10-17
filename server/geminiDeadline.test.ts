// Tests for the deadlines sent to Gemini. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { GEMINI_MIN_DEADLINE_MS, geminiCallFits, geminiDeadlineMs } from "./geminiDeadline";

// What the SDK puts in the X-Server-Timeout header for a timeout in milliseconds
const headerSeconds = (timeoutMs: number) => Math.ceil(timeoutMs / 1000);

test("a short wait still sends Gemini a deadline of at least 10 s", () => {
  for (const wait of [0, 1, 5_000, 8_000, 9_999]) {
    assert.equal(geminiDeadlineMs(wait), GEMINI_MIN_DEADLINE_MS, String(wait));
    assert.ok(headerSeconds(geminiDeadlineMs(wait)) >= 10);
  }
  assert.equal(geminiDeadlineMs(Number.NaN), GEMINI_MIN_DEADLINE_MS);
});

test("a longer wait is sent as it is", () => {
  assert.equal(geminiDeadlineMs(10_000), 10_000);
  assert.equal(geminiDeadlineMs(20_000), 20_000);
  assert.equal(geminiDeadlineMs(12_345.2), 12_346);
});

test("a call is made only with 10 s or more of the budget left", () => {
  assert.equal(geminiCallFits(9_999), false);
  assert.equal(geminiCallFits(0), false);
  assert.equal(geminiCallFits(-5), false);
  assert.equal(geminiCallFits(10_000), true);
  assert.equal(geminiCallFits(45_000), true);
});
