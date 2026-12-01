// Tests for the overall deadline of one check. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CHECK_DEADLINE_DEFAULT_MS,
  CHECK_TOO_LONG_MESSAGE,
  CheckTooLongError,
  checkAborted,
  checkDeadlineMs,
  checkSignal,
  runWithCheckDeadline,
  withCheckSignal,
} from "./checkDeadline";

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

test("the deadline comes from its setting, with a default of about 150 s", () => {
  assert.equal(checkDeadlineMs(undefined), CHECK_DEADLINE_DEFAULT_MS);
  assert.equal(checkDeadlineMs(""), CHECK_DEADLINE_DEFAULT_MS);
  assert.equal(checkDeadlineMs("abc"), CHECK_DEADLINE_DEFAULT_MS);
  assert.equal(checkDeadlineMs("-5"), CHECK_DEADLINE_DEFAULT_MS);
  assert.equal(checkDeadlineMs(" 90000 "), 90_000);
  assert.ok(CHECK_DEADLINE_DEFAULT_MS >= 120_000 && CHECK_DEADLINE_DEFAULT_MS <= 150_000);
});

test("a check that ends in time gives its value, and its signal is never fired", async () => {
  let seen: AbortSignal | undefined;
  const value = await runWithCheckDeadline(200, async () => {
    seen = checkSignal();
    await wait(10);
    return "answered";
  });
  assert.equal(value, "answered");
  assert.ok(seen);
  await wait(250);
  assert.equal(seen?.aborted, false);
  assert.equal(checkSignal(), undefined);
});

test("a check that runs past its deadline stops being waited for, fires its signal and says to try again", async () => {
  let callSignal: AbortSignal | undefined;
  let abortedInside = false;
  const started = Date.now();
  const hung = runWithCheckDeadline(50, async () => {
    // A call that never ends on its own: its own timeout is far off, the check's signal ends it
    callSignal = withCheckSignal(AbortSignal.timeout(60_000));
    await new Promise((_, reject) => callSignal!.addEventListener("abort", () => reject(callSignal!.reason)));
    return "never";
  }).catch((err) => err);
  const err = await hung;
  assert.ok(err instanceof CheckTooLongError);
  assert.equal(err.message, CHECK_TOO_LONG_MESSAGE);
  assert.equal(err.message, "This check took too long; please try again.");
  assert.ok(Date.now() - started < 1_000);
  assert.equal(callSignal?.aborted, true);
  // Later steps of the same check see that its deadline has passed
  await runWithCheckDeadline(30, async () => {
    await wait(60);
    abortedInside = checkAborted();
    return null;
  }).catch(() => null);
  await wait(50);
  assert.equal(abortedInside, true);
});

test("an error from the check itself passes through unchanged", async () => {
  await assert.rejects(runWithCheckDeadline(200, async () => { throw new Error("broken"); }), /broken/);
});

test("outside a check a call keeps its own signal", () => {
  const own = AbortSignal.timeout(1_000);
  assert.equal(withCheckSignal(own), own);
  assert.equal(checkAborted(), false);
});
