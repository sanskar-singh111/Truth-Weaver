// Tests for the claims the report's summary shows. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { postedText, summaryClaims, verdictCounts } from "./claimSummary";

test("a video's claims are summarised before the model's atomic claims, in their ranked order", () => {
  const set = summaryClaims({
    videoClaims: [
      { id: "V1", claim: "ECI software generated fake forms", verdict: "Unverified" },
      { id: "V2", claim: "85,854 forms appeared", verdict: "Supported" },
    ],
    atomicClaims: [{ claim_text: "c1", verdict: "Supported" }],
  });
  assert.equal(set?.kind, "video");
  assert.deepEqual(set?.claims.map((c) => c.videoId), ["V1", "V2"]);
});

test("without video claims the atomic claims are used, and with neither there is no summary", () => {
  const set = summaryClaims({ videoClaims: [], atomicClaims: [{ claim_text: "c1", verdict: "Contradicted" }, { claim_text: "  ", verdict: "Supported" }, { claim_text: "c3" }] });
  assert.equal(set?.kind, "atomic");
  assert.deepEqual(set?.claims, [
    { videoId: null, text: "c1", verdict: "Contradicted" },
    { videoId: null, text: "c3", verdict: null },
  ]);
  assert.equal(summaryClaims({ videoClaims: null, atomicClaims: [] }), null);
});

test("verdicts are counted with the ones that say a claim is wrong first, and claims not rated last", () => {
  assert.deepEqual(
    verdictCounts([{ verdict: "Supported" }, { verdict: null }, { verdict: "Unverified" }, { verdict: "Contradicted" }, { verdict: "Supported" }, { verdict: "Partly" }]),
    [
      { verdict: "Contradicted", count: 1 },
      { verdict: "Supported", count: 2 },
      { verdict: "Unverified", count: 1 },
      { verdict: "Partly", count: 1 },
      { verdict: "Not rated", count: 1 },
    ]
  );
  assert.deepEqual(verdictCounts([]), []);
});

test("a post's date is written out, and any other text is left as it is", () => {
  assert.equal(postedText("2026-10-16 03:59 UTC"), "16 October 2026, 03:59 UTC");
  assert.equal(postedText("2026-10-09"), "9 October 2026");
  assert.equal(postedText("yesterday"), "yesterday");
  assert.equal(postedText("2026-13-01"), "2026-13-01");
});
