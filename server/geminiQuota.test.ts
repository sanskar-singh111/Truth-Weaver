// Tests for reading Gemini 429s. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { firstQuotaLogToday, geminiQuotaCooldown, msUntilPacificMidnight, readGeminiQuota429 } from "./geminiQuota";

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

test("the next midnight Pacific follows standard and daylight time", () => {
  // Winter (UTC-8): midnight Pacific is 08:00 UTC
  assert.equal(msUntilPacificMidnight(new Date("2026-01-15T07:00:00Z")), 60 * 60_000);
  assert.equal(msUntilPacificMidnight(new Date("2026-01-15T09:00:00Z")), 23 * 60 * 60_000);
  // Summer (UTC-7): midnight Pacific is 07:00 UTC
  assert.equal(msUntilPacificMidnight(new Date("2026-07-15T06:30:00Z")), 30 * 60_000);
  // On the day the clocks go forward (8 March 2026), the next midnight is 07:00 UTC on the 9th
  assert.equal(msUntilPacificMidnight(new Date("2026-03-08T09:00:00Z")), 22 * 60 * 60_000);
});

test("a model skipped until its quota resets: a per-day limit lasts until midnight Pacific, a per-minute one a minute", () => {
  const at = new Date("2026-01-15T14:00:00Z");
  const untilReset = { ...settings, untilResetFrom: at };
  const day = geminiQuotaCooldown(readGeminiQuota429(body(["GenerateRequestsPerDayPerProjectPerModel-FreeTier"], "500s")), untilReset);
  assert.equal(day.ms, 18 * 60 * 60_000);
  assert.match(day.why, /until the quota resets at midnight Pacific \(08:00 UTC\)/);
  const minute = geminiQuotaCooldown(readGeminiQuota429(body(["GenerateRequestsPerMinutePerProjectPerModel-FreeTier"], "30s")), untilReset);
  assert.equal(minute.ms, 60_000);
  // No quota type: Google's delay when it ends sooner, else the reset
  assert.equal(geminiQuotaCooldown(readGeminiQuota429("Please retry in 20s."), untilReset).ms, 20_000);
  assert.equal(geminiQuotaCooldown(readGeminiQuota429("429"), untilReset).ms, 18 * 60 * 60_000);
  // Without it, a per-day limit is still tried again after dayRetryMs
  assert.equal(geminiQuotaCooldown(readGeminiQuota429(body(["GenerateRequestsPerDayPerProjectPerModel-FreeTier"], "500s")), settings).ms, 60 * 60_000);
});
