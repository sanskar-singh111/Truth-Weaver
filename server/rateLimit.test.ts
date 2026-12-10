// Tests for the /api/verify limits. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { createRateLimiter, knowMoreAskRateLimitConfigFromEnv, knowMoreRateLimitConfigFromEnv, rateLimitConfigFromEnv, RateLimitConfig } from "./rateLimit";

const base: RateLimitConfig = { perMinute: 3, perDay: 10, globalPerDay: 25, disabled: false, stateFile: null };

function clock(start: string) {
  let t = Date.parse(start);
  return { now: () => t, advance: (ms: number) => (t += ms) };
}

test("allows 3 a minute per IP, then refuses with the wait until the oldest request is a minute old", () => {
  const c = clock("2026-10-15T10:00:00Z");
  const limiter = createRateLimiter(base, c.now);
  for (let i = 0; i < 3; i++) {
    assert.equal(limiter.check("1.1.1.1").allowed, true);
    c.advance(10_000);
  }
  const refused = limiter.check("1.1.1.1");
  assert.equal(refused.allowed, false);
  assert.equal(!refused.allowed && refused.limit, "per_minute");
  assert.equal(!refused.allowed && refused.retryAfterSeconds, 30);
  // Another IP is unaffected
  assert.equal(limiter.check("2.2.2.2").allowed, true);
  c.advance(30_000);
  assert.equal(limiter.check("1.1.1.1").allowed, true);
});

test("allows 10 a day per IP, until 00:00 UTC", () => {
  const c = clock("2026-10-15T22:00:00Z");
  const limiter = createRateLimiter(base, c.now);
  for (let i = 0; i < 10; i++) {
    assert.equal(limiter.check("1.1.1.1").allowed, true, `request ${i + 1}`);
    c.advance(61_000);
  }
  const refused = limiter.check("1.1.1.1");
  assert.equal(!refused.allowed && refused.limit, "per_day");
  c.advance(2 * 3600_000);
  assert.equal(limiter.check("1.1.1.1").allowed, true);
});

test("caps the whole server at 25 a day across IPs", () => {
  const c = clock("2026-10-15T08:00:00Z");
  const limiter = createRateLimiter(base, c.now);
  for (let i = 0; i < 25; i++) assert.equal(limiter.check(`10.0.0.${i}`).allowed, true);
  const refused = limiter.check("10.0.1.1");
  assert.equal(!refused.allowed && refused.limit, "global_per_day");
  assert.equal(!refused.allowed && refused.retryAfterSeconds, 16 * 3600);
});

test("refused requests are not counted", () => {
  const c = clock("2026-10-15T08:00:00Z");
  const limiter = createRateLimiter({ ...base, perMinute: 1 }, c.now);
  assert.equal(limiter.check("1.1.1.1").allowed, true);
  for (let i = 0; i < 20; i++) assert.equal(limiter.check("1.1.1.1").allowed, false);
  c.advance(60_000);
  assert.equal(limiter.check("1.1.1.1").allowed, true);
});

test("local addresses are limited like any other; only the switch turns the limits off", () => {
  const limiter = createRateLimiter(base);
  for (let i = 0; i < 3; i++) limiter.check("127.0.0.1");
  assert.equal(limiter.check("127.0.0.1").allowed, false);
  assert.equal(limiter.check("::1").allowed, true);
  const off = createRateLimiter({ ...base, disabled: true });
  for (let i = 0; i < 100; i++) assert.equal(off.check("127.0.0.1").allowed, true);
});

test("reads the limits from the environment, with the documented defaults", () => {
  const d = rateLimitConfigFromEnv({});
  assert.deepEqual([d.perMinute, d.perDay, d.globalPerDay, d.disabled], [3, 10, 25, false]);
  const e = rateLimitConfigFromEnv({
    VERIFY_RATE_LIMIT_PER_MINUTE: "5",
    VERIFY_RATE_LIMIT_PER_DAY: "50",
    VERIFY_GLOBAL_LIMIT_PER_DAY: "200",
    VERIFY_RATE_LIMITS_DISABLED: "true",
  });
  assert.deepEqual([e.perMinute, e.perDay, e.globalPerDay, e.disabled], [5, 50, 200, true]);
  assert.equal(rateLimitConfigFromEnv({ VERIFY_RATE_LIMITS_DISABLED: "0" }).disabled, false);
});

test("the background points limit has its own per-IP allowance, words and switch, and no state file", () => {
  const config = knowMoreRateLimitConfigFromEnv({ KNOW_MORE_RATE_LIMIT_PER_MINUTE: "2", KNOW_MORE_RATE_LIMIT_PER_DAY: "4" });
  assert.equal(config.perMinute, 2);
  assert.equal(config.perDay, 4);
  assert.equal(config.stateFile, null);
  assert.equal(config.disabled, false);
  assert.equal(knowMoreRateLimitConfigFromEnv({}).perMinute, 3);
  assert.equal(knowMoreRateLimitConfigFromEnv({}).perDay, 20);
  assert.equal(knowMoreRateLimitConfigFromEnv({ VERIFY_RATE_LIMITS_DISABLED: "true" }).disabled, true);
  const c = clock("2026-10-15T10:00:00Z");
  const limiter = createRateLimiter(config, c.now);
  assert.equal(limiter.check("1.1.1.1").allowed, true);
  assert.equal(limiter.check("1.1.1.1").allowed, true);
  const refused = limiter.check("1.1.1.1");
  assert.equal(refused.allowed, false);
  assert.match(refused.message ?? "", /^Too many background point requests in a row: the limit is 2 a minute/);
});

test("the follow-up question limit has its own per-IP allowance of 15 a day, apart from the others", () => {
  const defaults = knowMoreAskRateLimitConfigFromEnv({});
  assert.equal(defaults.perDay, 15);
  assert.equal(defaults.perMinute, 5);
  assert.equal(defaults.stateFile, null);
  assert.equal(knowMoreAskRateLimitConfigFromEnv({ VERIFY_RATE_LIMITS_DISABLED: "true" }).disabled, true);
  // The background points' settings do not change it
  assert.equal(knowMoreAskRateLimitConfigFromEnv({ KNOW_MORE_RATE_LIMIT_PER_DAY: "2" }).perDay, 15);
  const c = clock("2026-10-15T10:00:00Z");
  const limiter = createRateLimiter(knowMoreAskRateLimitConfigFromEnv({ KNOW_MORE_ASK_RATE_LIMIT_PER_MINUTE: "100" }), c.now);
  for (let i = 0; i < 15; i++) assert.equal(limiter.check("1.1.1.1").allowed, true);
  const refused = limiter.check("1.1.1.1");
  assert.equal(refused.allowed, false);
  assert.equal(refused.limit, "per_day");
  assert.match(refused.message ?? "", /^You have used all 15 of today's questions about checks/);
  // Another IP has its own allowance
  assert.equal(limiter.check("2.2.2.2").allowed, true);
});
