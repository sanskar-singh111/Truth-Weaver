// Tests for the eval rules on media claims, with made-up claims. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { checkMediaClaimRules, matchesRule, mediaClaimsOf } from "./evalMediaClaims";

const response = {
  video_speech: {
    claims: [
      { id: "V1", claim: "Harbour tolls will triple from March", quote: "tolls to triple from March", transcript_line: "Harbour tolls to triple from March - Ines Calder", verdict: "Supported" },
      { id: "V2", claim: "The ferry stopped running in May", quote: "ferry stopped", transcript_line: "The ferry stopped in May", verdict: "Unverified" },
      { id: "V3", claim: "The port was sold", quote: "port sold", transcript_line: "Port sold", verdict: null },
    ],
  },
};

test("the response's media claims are read with their verdicts; none when it has no video_speech", () => {
  const claims = mediaClaimsOf(response);
  assert.deepEqual(claims.map((c) => [c.id, c.verdict]), [["V1", "Supported"], ["V2", "Unverified"], ["V3", null]]);
  assert.equal(claims[0].line, "Harbour tolls to triple from March - Ines Calder");
  assert.deepEqual(mediaClaimsOf({ video_speech: null }), []);
  assert.deepEqual(mediaClaimsOf(null), []);
});

test("a rule matches on the claim, its quote or its line, case aside; an empty rule matches nothing", () => {
  const [v1] = mediaClaimsOf(response);
  assert.equal(matchesRule(v1, { line_contains: "INES CALDER", must_not: [] }), true);
  assert.equal(matchesRule(v1, { line_contains: "tolls to triple", must_not: [] }), true);
  assert.equal(matchesRule(v1, { line_contains: "ferry", must_not: [] }), false);
  assert.equal(matchesRule(v1, { line_contains: "  ", must_not: [] }), false);
});

test("a matching claim with a forbidden verdict is a breach; another verdict, no verdict or no match is not", () => {
  const claims = mediaClaimsOf(response);
  const [tolls, ferry, port, absent] = checkMediaClaimRules(claims, [
    { line_contains: "tolls", must_not: ["Supported"] },
    { line_contains: "ferry", must_not: ["Supported"] },
    { line_contains: "port sold", must_not: ["Supported"] },
    { line_contains: "bridge", must_not: ["Supported"] },
  ]);
  assert.equal(tolls.breaches.length, 1);
  assert.match(tolls.breaches[0], /V1 .* rated Supported/);
  assert.deepEqual(ferry.matched, [{ id: "V2", verdict: "Unverified" }]);
  assert.deepEqual(ferry.breaches, []);
  assert.deepEqual(port.matched, [{ id: "V3", verdict: null }]);
  assert.deepEqual(port.breaches, []);
  assert.deepEqual(absent.matched, []);
});
