// Tests for why an X post could not be read. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { X_POST_GONE_REASON, X_POST_NOT_RETURNED_REASON, xPostUnavailableReason } from "./postUnavailable";

test("a post every FxTwitter endpoint answers 404 for is said to be gone", () => {
  assert.equal(xPostUnavailableReason([404, 404]), X_POST_GONE_REASON);
  assert.equal(xPostUnavailableReason([404]), X_POST_GONE_REASON);
});

test("any other failure says only that no reader returned it", () => {
  assert.equal(xPostUnavailableReason([404, 500]), X_POST_NOT_RETURNED_REASON);
  assert.equal(xPostUnavailableReason([null, 404]), X_POST_NOT_RETURNED_REASON);
  assert.equal(xPostUnavailableReason([]), X_POST_NOT_RETURNED_REASON);
});
