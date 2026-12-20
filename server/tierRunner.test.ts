// Tests for the cascade's tier runner and its per-call limits. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { createCooldowns } from "./cooldowns";
import { createTierRunner, type AttemptOutcome, type TierSpec } from "./tierRunner";
import { CHECK_DEADLINE_DEFAULT_MS, runWithCheckDeadline } from "./checkDeadline";

const PER_CALL_MS = 150;

function spec(attempt: TierSpec<string>["attempt"], models = ["hangs", "answers"]): TierSpec<string> {
  return {
    label: "Test tier",
    provider: "test",
    models,
    modelId: (m) => m,
    keys: ["key-1"],
    callTimeoutMs: PER_CALL_MS,
    timeLeft: () => PER_CALL_MS,
    rateLimitCooldownMs: 60_000,
    overload: { retryDelayMs: 10, firstCooldownMs: 60_000, timeoutCooldownMs: 600_000 },
    attempt,
  };
}

// Captures what the runner logs while `run` runs
async function logged<T>(run: () => Promise<T>): Promise<{ value: T; lines: string[] }> {
  const lines: string[] = [];
  const original = console.info;
  console.info = (...args: unknown[]) => void lines.push(args.map(String).join(" "));
  try {
    return { value: await run(), lines };
  } finally {
    console.info = original;
  }
}

test("a model call that never returns is ended at its limit, its model cooled down, and the next model answers well within the check's deadline", async () => {
  const cooldowns = createCooldowns();
  const runTier = createTierRunner({ cooldowns, overloadCooldownMs: 600_000 });
  let hungSignal: AbortSignal | null = null;
  const started = Date.now();
  const { value, lines } = await logged(() =>
    runWithCheckDeadline(CHECK_DEADLINE_DEFAULT_MS, () =>
      runTier(
        spec(async (model, _key, _timeoutMs, _shorter, signal): Promise<AttemptOutcome> => {
          if (model === "hangs") {
            hungSignal = signal;
            // Never settles, and ignores its signal, as an SDK whose own timeout did not fire
            return new Promise<AttemptOutcome>(() => {});
          }
          return { kind: "ok", parsed: { verdict: "answered" } };
        })
      )
    )
  );
  const elapsed = Date.now() - started;
  assert.equal(value?.model, "answers");
  assert.deepEqual(value?.parsed, { verdict: "answered" });
  // Moved on after about the per-call limit, far inside the check's deadline
  assert.ok(elapsed >= PER_CALL_MS - 20, `took ${elapsed} ms`);
  assert.ok(elapsed < PER_CALL_MS + 1_000, `took ${elapsed} ms`);
  assert.ok(elapsed < CHECK_DEADLINE_DEFAULT_MS / 100);
  // The hung call's signal was aborted
  assert.equal((hungSignal as AbortSignal | null)?.aborted, true);
  // The model that hung is cooling down; the one that answered is not
  assert.ok(cooldowns.active("test", "hangs", 0));
  assert.equal(cooldowns.active("test", "answers", 0), null);
  // The log gives both the configured limit and the time the call took
  const timeoutLine = lines.find((l) => l.includes("hangs") && l.includes("TIMEOUT"));
  assert.ok(timeoutLine, lines.join("\n"));
  assert.match(timeoutLine!, /limit 0\.1s/);
  assert.match(timeoutLine!, /\d+\.\ds elapsed/);
  assert.match(timeoutLine!, /next model \(answers\)/);
});

test("a call that answers in time is not cut off, and its model is not cooled down", async () => {
  const cooldowns = createCooldowns();
  const runTier = createTierRunner({ cooldowns, overloadCooldownMs: 600_000 });
  const { value } = await logged(() =>
    runTier(
      spec(async () => {
        await new Promise((resolve) => setTimeout(resolve, 20));
        return { kind: "ok", parsed: { ok: true } };
      }, ["quick"])
    )
  );
  assert.equal(value?.model, "quick");
  assert.equal(cooldowns.active("test", "quick", 0), null);
});

test("when every model hangs, the tier gives up after each one's limit, not the SDK's", async () => {
  const cooldowns = createCooldowns();
  const runTier = createTierRunner({ cooldowns, overloadCooldownMs: 600_000 });
  const started = Date.now();
  const { value } = await logged(() => runTier(spec(() => new Promise<AttemptOutcome>(() => {}), ["a", "b"])));
  assert.equal(value, null);
  assert.ok(Date.now() - started < 2 * PER_CALL_MS + 1_000);
  assert.ok(cooldowns.active("test", "a", 0));
  assert.ok(cooldowns.active("test", "b", 0));
});

test("a query-writer timeout cools that model for the query writer only: the answer tier still uses the same model", async () => {
  const { DIRECT_CALL_TIMEOUT_COOLDOWN_MS, coolAfterDirectTimeout, directCallCooling } = await import("./callTimeout");
  const cooldowns = createCooldowns();
  const runTier = createTierRunner({ cooldowns, overloadCooldownMs: 600_000 });
  // The query writer's call to "shared-model" timed out
  coolAfterDirectTimeout(cooldowns, "groq", "query writer", "shared-model", 1);
  // The query writer skips it for about a minute; other purposes and the answer tier do not
  const own = directCallCooling(cooldowns, "groq", "query writer", "shared-model", 0);
  assert.ok(own && own.secondsLeft <= DIRECT_CALL_TIMEOUT_COOLDOWN_MS / 1000 && own.secondsLeft > 0);
  assert.equal(directCallCooling(cooldowns, "groq", "verifier", "shared-model", 0), null);
  assert.equal(cooldowns.active("groq", "shared-model", 0), null);
  const { value, lines } = await logged(() =>
    runTier({
      ...spec(async () => ({ kind: "ok", parsed: { verdict: "answered" } }), ["shared-model"]),
      provider: "groq",
    })
  );
  assert.equal(value?.model, "shared-model");
  assert.ok(!lines.some((l) => l.includes("skipped")), lines.join("\n"));
  // A 429 is a quota, shared by every purpose
  cooldowns.set("groq", "shared-model", 0, 60_000, "HTTP 429");
  assert.ok(directCallCooling(cooldowns, "groq", "verifier", "shared-model", 0));
});

test("a model with a long skip after a 503 is not retried: it is skipped on every key for that long, and the reason is logged on each skip", async () => {
  let now = 1_000_000;
  const cooldowns = createCooldowns(() => now);
  const runTier = createTierRunner({ cooldowns, overloadCooldownMs: 600_000 });
  const calls: string[] = [];
  const tier = {
    ...spec(async (model): Promise<AttemptOutcome> => {
      calls.push(model);
      if (model === "busy") return { kind: "http", status: 503, detail: "HTTP 503: high demand" };
      return { kind: "ok", parsed: { verdict: "answered" } };
    }, ["busy", "answers"]),
    keys: ["key-1", "key-2"],
    skipAfterFailureMs: (model: string) => (model === "busy" ? 30 * 60_000 : null),
  };
  const first = await logged(() => runTier(tier));
  assert.equal(first.value?.model, "answers");
  // One call to the busy model: no retry, and the next model answered
  assert.deepEqual(calls, ["busy", "answers"]);
  assert.ok(first.lines.some((l) => l.includes("skipping busy on all 2 key(s) for 30 min")), first.lines.join("\n"));
  assert.equal(cooldowns.active("test", "busy", 0)?.secondsLeft, 1800);
  assert.equal(cooldowns.active("test", "busy", 1)?.secondsLeft, 1800);
  // 29 minutes later it is still skipped, with its reason in the log line
  now += 29 * 60_000;
  calls.length = 0;
  const second = await logged(() => runTier(tier));
  assert.deepEqual(calls, ["answers"]);
  assert.ok(second.lines.some((l) => l.includes("| busy | key #1 | skipped: cooling down for another 60s after HTTP 503 (skipped for 30 min after a 503, not retried)")), second.lines.join("\n"));
  // After 30 minutes it is tried again
  now += 60_000;
  calls.length = 0;
  await logged(() => runTier(tier));
  assert.equal(calls[0], "busy");
});

test("a model without a long skip is still retried once after a 503", async () => {
  const cooldowns = createCooldowns();
  const runTier = createTierRunner({ cooldowns, overloadCooldownMs: 600_000 });
  const calls: string[] = [];
  await logged(() =>
    runTier({
      ...spec(async (model): Promise<AttemptOutcome> => {
        calls.push(model);
        return model === "busy" ? { kind: "http", status: 503, detail: "HTTP 503: high demand" } : { kind: "ok", parsed: {} };
      }, ["busy", "answers"]),
      skipAfterFailureMs: (model: string) => (model === "other" ? 30 * 60_000 : null),
    })
  );
  assert.deepEqual(calls, ["busy", "busy", "answers"]);
  assert.equal(cooldowns.active("test", "busy", 0)?.secondsLeft, 60);
});

test("a 429 cooldown chosen by the tier is logged with its reason on each later skip", async () => {
  const cooldowns = createCooldowns();
  const runTier = createTierRunner({ cooldowns, overloadCooldownMs: 600_000 });
  const tier = spec(async (model): Promise<AttemptOutcome> =>
    model === "limited"
      ? { kind: "http", status: 429, detail: "HTTP 429: quota", cooldown: { ms: 5 * 60 * 60_000, why: "per-day limit, skipped until the quota resets at midnight Pacific (08:00 UTC)" } }
      : { kind: "ok", parsed: {} }, ["limited", "answers"]);
  await logged(() => runTier(tier));
  const { lines } = await logged(() => runTier(tier));
  assert.ok(
    lines.some((l) => l.includes("| limited | key #1 | skipped: cooling down for another 18000s after HTTP 429 (per-day limit, skipped until the quota resets at midnight Pacific (08:00 UTC))")),
    lines.join("\n")
  );
});

test("a model with its own shorter call limit is ended at that limit; the next model keeps the tier's limit", async () => {
  const cooldowns = createCooldowns();
  const runTier = createTierRunner({ cooldowns, overloadCooldownMs: 600_000 });
  const limits: Record<string, number> = {};
  const started = Date.now();
  const { value, lines } = await logged(() =>
    runTier({
      ...spec(async (model, _key, timeoutMs): Promise<AttemptOutcome> => {
        limits[model] = timeoutMs;
        if (model === "slow") return new Promise<AttemptOutcome>(() => {});
        return { kind: "ok", parsed: {} };
      }, ["slow", "answers"]),
      callLimitMs: (model: string) => (model === "slow" ? 40 : null),
    })
  );
  assert.equal(value?.model, "answers");
  assert.deepEqual(limits, { slow: 40, answers: PER_CALL_MS });
  assert.ok(Date.now() - started < PER_CALL_MS, `took ${Date.now() - started} ms`);
  assert.ok(lines.some((l) => l.includes("| slow |") && l.includes("the 0.04s per-call limit for this model")), lines.join("\n"));
});

test("a model's own limit longer than the tier's does not lengthen its calls", async () => {
  const cooldowns = createCooldowns();
  const runTier = createTierRunner({ cooldowns, overloadCooldownMs: 600_000 });
  let given = 0;
  await logged(() =>
    runTier({
      ...spec(async (_model, _key, timeoutMs): Promise<AttemptOutcome> => {
        given = timeoutMs;
        return { kind: "ok", parsed: {} };
      }, ["one"]),
      callLimitMs: () => 10 * PER_CALL_MS,
    })
  );
  assert.equal(given, PER_CALL_MS);
});

test("a timeout of a model with a long skip skips it on every key for that long, with the reason logged; another model's timeout keeps the usual cooldown", async () => {
  let now = 1_000_000;
  const cooldowns = createCooldowns(() => now);
  const runTier = createTierRunner({ cooldowns, overloadCooldownMs: 600_000 });
  const calls: string[] = [];
  const tier = {
    ...spec(async (model): Promise<AttemptOutcome> => {
      calls.push(model);
      if (model === "answers") return { kind: "ok", parsed: {} };
      return new Promise<AttemptOutcome>(() => {});
    }, ["slow", "plain", "answers"]),
    keys: ["key-1", "key-2"],
    callLimitMs: (model: string) => (model === "slow" ? 30 : null),
    skipAfterFailureMs: (model: string) => (model === "slow" ? 30 * 60_000 : null),
  };
  const first = await logged(() => runTier(tier));
  assert.equal(first.value?.model, "answers");
  // Each model that timed out was tried once, on the first key only
  assert.deepEqual(calls, ["slow", "plain", "answers"]);
  assert.ok(first.lines.some((l) => l.includes("| slow |") && l.includes("skipping slow on all 2 key(s) for 30 min")), first.lines.join("\n"));
  assert.equal(cooldowns.active("test", "slow", 0)?.secondsLeft, 1800);
  assert.equal(cooldowns.active("test", "slow", 1)?.secondsLeft, 1800);
  // The model without a long skip keeps the tier's timeout cooldown
  assert.equal(cooldowns.active("test", "plain", 0)?.secondsLeft, 600);
  // 29 minutes later the slow model is still skipped, and the log says why
  now += 29 * 60_000;
  calls.length = 0;
  const second = await logged(() => runTier(tier));
  assert.ok(!calls.includes("slow"), calls.join(","));
  assert.ok(
    second.lines.some((l) => l.includes("| slow | key #1 | skipped: cooling down for another 60s after a timeout (skipped for 30 min after a timeout)")),
    second.lines.join("\n")
  );
  // After 30 minutes it is tried again
  now += 60_000;
  calls.length = 0;
  await logged(() => runTier(tier));
  assert.equal(calls[0], "slow");
});

test("a timeout cut short by the request budget does not start a long skip", async () => {
  const cooldowns = createCooldowns();
  const runTier = createTierRunner({ cooldowns, overloadCooldownMs: 600_000 });
  await logged(() =>
    runTier({
      ...spec(async (model): Promise<AttemptOutcome> => (model === "slow" ? new Promise<AttemptOutcome>(() => {}) : { kind: "ok", parsed: {} }), ["slow", "answers"]),
      // A tier limit of 20 s and a model limit of 15 s, but only 30 ms of the budget left
      callTimeoutMs: 20_000,
      timeLeft: () => 30,
      callLimitMs: () => 15_000,
      skipAfterFailureMs: () => 30 * 60_000,
    })
  );
  assert.equal(cooldowns.active("test", "slow", 0), null);
});
