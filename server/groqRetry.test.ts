// Tests for Groq's one wait and retry after every model answered 429. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { GROQ_RETRY_MAX_WAIT_MS, durationMs, groqResetMs, groqRetryWait } from "./groqRetry";

const headers = (values: Record<string, string>) => ({ get: (name: string) => values[name] ?? null });

test("Groq's reset durations are read in its own formats", () => {
  assert.equal(durationMs("7.66s"), 7660);
  assert.equal(durationMs("1m2.5s"), 62_500);
  assert.equal(durationMs("450ms"), 450);
  assert.equal(durationMs("2m"), 120_000);
  assert.equal(durationMs(""), null);
  assert.equal(durationMs("soon"), null);
});

test("the wait comes from retry-after, else the sooner reset header, else the message", () => {
  assert.equal(groqResetMs(headers({ "retry-after": "9", "x-ratelimit-reset-tokens": "2s" })), 9000);
  assert.equal(groqResetMs(headers({ "x-ratelimit-reset-tokens": "7.66s", "x-ratelimit-reset-requests": "1m2s" })), 7660);
  assert.equal(groqResetMs(headers({}), "Rate limit reached ... Please try again in 20.237142857s. Need more tokens?"), 20_237);
  assert.equal(groqResetMs(headers({}), "no hint here"), null);
});

const limits = { maxWaitMs: GROQ_RETRY_MAX_WAIT_MS, budgetLeftMs: 90_000, minCallMs: 15_000 };

test("Groq is tried once more after the soonest reset when every model answered 429", () => {
  assert.equal(groqRetryWait([{ model: "a", waitMs: 9_660 }, { model: "b", waitMs: 5_100 }, { model: "c", waitMs: 8_000 }], limits), 5_100);
  // A model cooling down after a 429 counts as one
  assert.equal(groqRetryWait([{ model: "a", waitMs: 0 }, { model: "b", waitMs: 3_000 }], limits), 0);
});

test("no retry when a model failed some other way, the reset is too far off, or the budget is short", () => {
  assert.equal(groqRetryWait([{ model: "a", waitMs: 5_000 }, { model: "b", waitMs: null }], limits), null);
  assert.equal(groqRetryWait([{ model: "a", waitMs: 21_000 }, { model: "b", waitMs: 25_000 }], limits), null);
  assert.equal(groqRetryWait([{ model: "a", waitMs: 10_000 }], { ...limits, budgetLeftMs: 20_000 }), null);
  assert.equal(groqRetryWait([], limits), null);
});
