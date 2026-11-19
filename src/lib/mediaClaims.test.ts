// Tests for what the report shows when its verdict follows the media's own claims. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { atomicClaimsRepeatClaims, matrixTargetClaim, sameClaim } from "./mediaClaims";

const claims = [
  { claim: "The Riverton Dam was opened by Mayor Quill in 1998." },
  { claim: "The Harbor Union held protests across the northern district." },
];

test("two wordings of one claim are the same claim; different claims are not", () => {
  assert.ok(sameClaim("Mayor Quill opened the Riverton Dam in 1998", claims[0].claim));
  assert.ok(!sameClaim("The Riverton Dam holds 40 million litres of water", claims[0].claim));
  assert.ok(!sameClaim("", claims[0].claim));
});

test("the atomic claims repeat the claim cards only when every one of them is a card's claim", () => {
  assert.ok(atomicClaimsRepeatClaims([{ claim_text: "Mayor Quill opened the Riverton Dam in 1998" }, { claim_text: "Harbor Union protests took place in the northern district" }], claims));
  // One atomic claim the cards do not have: the section adds something, so it stays
  assert.ok(!atomicClaimsRepeatClaims([{ claim_text: "Mayor Quill opened the Riverton Dam in 1998" }, { claim_text: "The dam's budget was 9 lakh crore" }], claims));
  assert.ok(!atomicClaimsRepeatClaims([], claims));
  assert.ok(!atomicClaimsRepeatClaims([{ claim_text: "Mayor Quill opened the Riverton Dam in 1998" }], []));
});

test("the matrix's target is the top media claim when the verdict follows the media's claims", () => {
  assert.equal(matrixTargetClaim({ fromMediaClaims: true, mediaClaims: claims, submittedText: "upload.jpeg" }), claims[0].claim);
  assert.equal(matrixTargetClaim({ fromMediaClaims: false, mediaClaims: claims, submittedText: "The dam opened in 1998." }), "The dam opened in 1998.");
  assert.equal(matrixTargetClaim({ fromMediaClaims: true, mediaClaims: [], submittedText: "upload.jpeg" }), "upload.jpeg");
});
