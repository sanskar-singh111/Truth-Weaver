// Tests for the "Know more" points kept from a Gemini answer. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { KNOW_MORE_MAX, KNOW_MORE_MAX_CHARS, knowMoreDrop, knowMorePoints } from "./knowMore";
import { citedSourceNumbers } from "./evidenceRule";

const known = new Set([1, 2, 3, 4]);

test("a point is kept when it ends with the numbers of sources the model was given", () => {
  assert.equal(knowMoreDrop("The port opened in 2019 [2].", known), null);
  assert.equal(knowMoreDrop("The port opened in 2019 [2][4]", known), null);
  assert.equal(knowMoreDrop("The port opened in 2019. [1, 3]", known), null);
});

test("a point with no citation, or one only in the middle, is dropped", () => {
  assert.equal(knowMoreDrop("The port opened in 2019.", known), "no_citation");
  assert.equal(knowMoreDrop("The port [2] opened in 2019.", known), "no_citation");
});

test("a point citing a number that is not a given source is dropped, even beside a real one", () => {
  assert.equal(knowMoreDrop("The port opened in 2019 [7].", known), "unknown_source");
  assert.equal(knowMoreDrop("The port opened in 2019 [2][9].", known), "unknown_source");
  assert.equal(knowMoreDrop("Its owner [9] built it in 2019 [2].", known), "unknown_source");
});

test("empty, non-text and overlong points are dropped", () => {
  assert.equal(knowMoreDrop("   ", known), "not_text");
  assert.equal(knowMoreDrop(42, known), "not_text");
  assert.equal(knowMoreDrop(`${"x".repeat(KNOW_MORE_MAX_CHARS)} [1].`, known), "too_long");
});

test("the kept points are counted by why the others were dropped, in the model's order", () => {
  const kept = knowMorePoints(["A [1].", "B.", "C [8].", "A [1].", "D [2][3]."], known);
  assert.deepEqual(kept.points, ["A [1].", "D [2][3]."]);
  assert.deepEqual(kept.dropped, { no_citation: 1, unknown_source: 1, repeat: 1 });
});

test("at most five points are kept", () => {
  const kept = knowMorePoints(Array.from({ length: 7 }, (_, i) => `Point ${i} [1].`), known);
  assert.equal(kept.points?.length, KNOW_MORE_MAX);
});

test("when no point survives, or the field is missing, there are no points and the section is hidden", () => {
  assert.equal(knowMorePoints(["No source here."], known).points, null);
  assert.equal(knowMorePoints(undefined, known).points, null);
  assert.equal(knowMorePoints("not a list", known).points, null);
});

test("the verdict checks never read the background points' citations", () => {
  const cited = citedSourceNumbers({ overall_verdict: { takeaway: "False [2]." }, know_more: ["Background [3]."], what_could_change: ["A record [4]."] });
  assert.deepEqual([...cited], [2]);
});
