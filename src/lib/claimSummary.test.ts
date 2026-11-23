// Tests for how the report writes a post's date. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { postedText } from "./claimSummary";

test("a post's date is written out, and any other text is left as it is", () => {
  assert.equal(postedText("2026-10-16 03:59 UTC"), "16 October 2026, 03:59 UTC");
  assert.equal(postedText("2026-10-09"), "9 October 2026");
  assert.equal(postedText("yesterday"), "yesterday");
  assert.equal(postedText("2026-13-01"), "2026-13-01");
});
