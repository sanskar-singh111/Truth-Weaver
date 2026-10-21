// Tests for the order of a video's picked claims. Run with: npm test
// The places, bodies and figures are made up.

import { test } from "node:test";
import assert from "node:assert/strict";
import { accusesSomeone, chargesSomeone, rankClaims } from "./claimRank";

const claim = (id: string, text: string, quote = "", named: unknown[] = []) => ({ id, claim: text, quote, named });

test("claims that charge someone move ahead of plain facts, each kind in the picker's order", () => {
  const picked = [
    claim("a", "400 deletion forms appeared in Rivermouth."),
    claim("b", "The Rivermouth Council's chief acknowledged the issue."),
    claim("c", "There was no reason given for removing the names."),
    claim("d", "The council's software generated fake deletion forms.", "सॉफ्टवेयर ने फर्जी फॉर्म बनाए"),
    claim("e", "About 10 lakh people went through the process."),
    claim("f", "The Valley Board forced officers to sign the forms.", "", [{ name: "Valley Board" }]),
  ];
  const ranked = rankClaims(picked).map((c) => c.id);
  assert.deepEqual(ranked, ["d", "f", "a", "b", "c", "e"]);
  // In the top 3 whatever the picker's order
  for (const order of [[...picked].reverse(), [picked[1], picked[2], picked[4], picked[0], picked[3], picked[5]]]) {
    const top = rankClaims(order).slice(0, 3).map((c) => c.id);
    assert.ok(top.includes("d") && top.includes("f"), top.join());
  }
  // Nothing charges anyone: the picker's order stays
  assert.deepEqual(rankClaims([picked[0], picked[4], picked[2]]).map((c) => c.id), ["a", "e", "c"]);
});

test("a loaded word in the English claim or the quoted Hindi words charges someone", () => {
  assert.equal(chargesSomeone(claim("x", "The vote was rigged.")), true);
  assert.equal(chargesSomeone(claim("x", "The forms were generated.", "ये फर्जी फॉर्म थे")), true);
  assert.equal(chargesSomeone(claim("x", "The bridge opened in 2011.")), false);
});

test("an accusation charges someone only when the claim names a person or body", () => {
  assert.equal(accusesSomeone(claim("x", "The Valley Board forced officers to sign the forms.")), true);
  assert.equal(accusesSomeone(claim("x", "ECI bribed the officers.")), true);
  assert.equal(accusesSomeone(claim("x", "Officers were forced to sign.", "", [{ name: "Valley Board" }])), true);
  assert.equal(accusesSomeone(claim("x", "Officers were forced to sign.", "अफसरों पर दबाव डाला गया")), false);
  assert.equal(accusesSomeone(claim("x", "पुलिस ने रिश्वत ली", "पुलिस ने रिश्वत ली", [{ name: "पुलिस" }])), true);
  // An everyday word is not an accusation
  assert.equal(accusesSomeone(claim("x", "The Valley Board said the answer lies in the forms.")), false);
});
