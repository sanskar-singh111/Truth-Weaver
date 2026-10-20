// Tests for the transcript highlight. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { falseClaimsByLine, highlightLine } from "./transcriptHighlight";

test("a false claim's quoted words are highlighted in its line, the rest is not", () => {
  const line = "They say the Rivermouth dam holds 90 million litres, which nobody checked.";
  assert.deepEqual(highlightLine(line, { id: "V2", quote: "the rivermouth dam holds 90 million litres" }), [
    { text: "They say " },
    { text: "the Rivermouth dam holds 90 million litres", claimId: "V2" },
    { text: ", which nobody checked." },
  ]);
  // The whole line when the quote is at its start and end
  assert.deepEqual(highlightLine("बांध 1998 में बना", { id: "V1", quote: "बांध 1998 में बना" }), [{ text: "बांध 1998 में बना", claimId: "V1" }]);
});

test("without a quote the line holds, or with none, the whole line is highlighted", () => {
  assert.deepEqual(highlightLine("The dam opened in 1998.", { id: "V1", quote: "a bridge" }), [{ text: "The dam opened in 1998.", claimId: "V1" }]);
  assert.deepEqual(highlightLine("The dam opened in 1998.", { id: "V1" }), [{ text: "The dam opened in 1998.", claimId: "V1" }]);
});

test("only claims rated Contradicted or Misleading are highlighted, one per line", () => {
  const byLine = falseClaimsByLine([
    { id: "V1", segment: 2, verdict: "Supported" },
    { id: "V2", segment: 4, verdict: "Contradicted" },
    { id: "V3", segment: 6, verdict: "Misleading" },
    { id: "V4", segment: 7, verdict: "Unverified" },
    { id: "V5", segment: 8, verdict: null },
  ]);
  assert.deepEqual([...byLine.entries()].map(([line, c]) => [line, c.id]), [
    [4, "V2"],
    [6, "V3"],
  ]);
});
