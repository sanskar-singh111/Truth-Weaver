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
