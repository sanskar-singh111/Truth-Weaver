// Tests for the per-call limit every model call runs under. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { CallTimeoutError, timeoutDetail, withCallTimeout } from "./callTimeout";
import { runWithCheckDeadline } from "./checkDeadline";

test("a call that never returns is given up at its limit, with the limit and the time it took", async () => {
  let seen: AbortSignal | null = null;
  const started = Date.now();
  const err = await withCallTimeout(60, (signal) => {
    seen = signal;
    return new Promise<never>(() => {});
  }).catch((e) => e);
  assert.ok(err instanceof CallTimeoutError);
  assert.equal(err.name, "TimeoutError");
  assert.equal(err.limitMs, 60);
  assert.ok(err.elapsedMs >= 50 && Date.now() - started < 1_000);
  assert.match(err.message, /^timed out: limit 0\.1s, \d+\.\ds elapsed$/);
  assert.equal((seen as AbortSignal | null)?.aborted, true);
});

test("a call that settles in time passes its value or its error through", async () => {
  assert.equal(await withCallTimeout(500, async () => "answer"), "answer");
  await assert.rejects(withCallTimeout(500, async () => { throw new Error("HTTP 503"); }), /HTTP 503/);
  // A call that throws before it starts is an error, not a timeout
  await assert.rejects(withCallTimeout(500, () => { throw new Error("bad input"); }), /bad input/);
});

test("the call's signal is also aborted when the check's deadline passes", async () => {
  let seen: AbortSignal | null = null;
  await runWithCheckDeadline(40, () =>
    withCallTimeout(60_000, (signal) => {
      seen = signal;
      return new Promise<never>(() => {});
    })
  ).catch(() => null);
  assert.equal((seen as AbortSignal | null)?.aborted, true);
});

test("the timeout line states both times", () => {
  assert.equal(timeoutDetail(20_000, 571_234), "timed out: limit 20.0s, 571.2s elapsed");
});
