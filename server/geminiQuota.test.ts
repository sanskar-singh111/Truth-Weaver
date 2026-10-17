// Tests for reading Gemini 429s. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { firstQuotaLogToday, geminiQuotaCooldown, readGeminiQuota429 } from "./geminiQuota";

const body = (quotaIds: string[], retryDelay?: string) =>
  JSON.stringify({
    error: {
      code: 429,
      message: `You exceeded your current quota.${retryDelay ? ` Please retry in ${retryDelay}.` : ""}`,
      status: "RESOURCE_EXHAUSTED",
      details: [
        { "@type": "type.googleapis.com/google.rpc.QuotaFailure", violations: quotaIds.map((quotaId) => ({ quotaId })) },
        ...(retryDelay ? [{ "@type": "type.googleapis.com/google.rpc.RetryInfo", retryDelay: `${Math.round(parseFloat(retryDelay))}s` }] : []),
      ],
    },
  });

const settings = { minuteMs: 60_000, dayRetryMs: 60 * 60_000, unknownMaxMs: 60 * 60_000 };

test("a per-day quota is tried again after an hour, whatever Google's delay", () => {
  const quota = readGeminiQuota429(body(["GenerateRequestsPerDayPerProjectPerModel-FreeTier"], "53162.4s"));
  assert.equal(quota.kind, "per_day");
  assert.equal(quota.retryDelayMs, 53_162_000);
  assert.equal(geminiQuotaCooldown(quota, settings).ms, 60 * 60_000);
});

test("a per-minute quota skips the model for about a minute", () => {
  const quota = readGeminiQuota429(body(["GenerateRequestsPerMinutePerProjectPerModel-FreeTier", "GenerateContentInputTokensPerModelPerMinute-FreeTier"], "34s"));
  assert.equal(quota.kind, "per_minute");
  assert.equal(geminiQuotaCooldown(quota, settings).ms, 60_000);
});

test("a daily quota among per-minute ones counts as per day", () => {
  const quota = readGeminiQuota429(body(["GenerateRequestsPerMinutePerProjectPerModel-FreeTier", "GenerateRequestsPerDayPerProjectPerModel-FreeTier"], "40s"));
  assert.equal(quota.kind, "per_day");
});

test("escaped quotes in an embedded body are read", () => {
  const quota = readGeminiQuota429(JSON.stringify({ message: body(["GenerateRequestsPerDayPerProjectPerModel-FreeTier"], "120s") }));
  assert.equal(quota.kind, "per_day");
  assert.equal(quota.retryDelayMs, 120_000);
});

test("an error that names no quota keeps Google's delay, capped at an hour", () => {
  const short = readGeminiQuota429("429 Too Many Requests. Please retry in 20s.");
  assert.equal(short.kind, "unknown");
  assert.equal(geminiQuotaCooldown(short, settings).ms, 20_000);
  const long = readGeminiQuota429("Please retry in 50000s.");
  assert.equal(geminiQuotaCooldown(long, settings).ms, 60 * 60_000);
  assert.equal(geminiQuotaCooldown(readGeminiQuota429("429"), settings).ms, 60 * 60_000);
});

test("a quota is logged once per model, type and day", () => {
  const seen = new Map<string, string>();
  const morning = new Date("2026-10-17T03:00:00Z");
  assert.equal(firstQuotaLogToday(seen, "model-a", "per_day", morning), true);
  assert.equal(firstQuotaLogToday(seen, "model-a", "per_day", new Date("2026-10-17T20:00:00Z")), false);
  assert.equal(firstQuotaLogToday(seen, "model-a", "per_minute", morning), true);
  assert.equal(firstQuotaLogToday(seen, "model-b", "per_day", morning), true);
  assert.equal(firstQuotaLogToday(seen, "model-a", "per_day", new Date("2026-10-18T00:30:00Z")), true);
});
