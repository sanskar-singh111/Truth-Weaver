// Tests for the deadlines sent to Gemini. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { GEMINI_MIN_DEADLINE_MS, geminiCallFits, geminiDeadlineMs, geminiModelDeadline } from "./geminiDeadline";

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

test("the models before the reliable one leave it its reserve of the tier's time", () => {
  const models = ["big-3", "big-2", "big-1", "lite"];
  const tierDeadline = 100_000;
  // Before the reliable model: the deadline less the reserve
  for (const model of ["big-3", "big-2", "big-1"]) assert.equal(geminiModelDeadline(model, models, "lite", tierDeadline, 25_000, true), 75_000, model);
  // The reliable model gets the whole deadline
  assert.equal(geminiModelDeadline("lite", models, "lite", tierDeadline, 25_000, true), 100_000);
  // When the reliable model is cooling down on every key, nothing is kept back for it
  assert.equal(geminiModelDeadline("big-1", models, "lite", tierDeadline, 25_000, false), 100_000);
  // A model after it, or one not in the list, is not held back; a negative reserve counts as none
  assert.equal(geminiModelDeadline("after", [...models, "after"], "lite", tierDeadline, 25_000, true), 100_000);
  assert.equal(geminiModelDeadline("other", models, "lite", tierDeadline, 25_000, true), 100_000);
  assert.equal(geminiModelDeadline("big-3", models, "lite", tierDeadline, -5, true), 100_000);
});

test("with the reserve, the reliable model still gets a call after a slow model runs out its share", () => {
  // 45 s of the tier are left when the slower models start; a 40 s call limit; 25 s reserved
  const now = 0;
  const tierDeadline = now + 45_000;
  const share = (model: string) => Math.min(40_000, geminiModelDeadline(model, ["slow", "lite"], "lite", tierDeadline, 25_000, true) - now);
  assert.equal(share("slow"), 20_000);
  // After the slow model's 20 s timeout, 25 s are left for the reliable model
  const afterSlow = Math.min(40_000, geminiModelDeadline("lite", ["slow", "lite"], "lite", tierDeadline, 25_000, true) - (now + 20_000));
  assert.equal(afterSlow, 25_000);
  assert.ok(geminiCallFits(afterSlow));
});
