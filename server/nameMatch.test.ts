// Tests for matching names across scripts and spellings. Run with: npm test
// The names are made up for these tests, apart from common place names used as spelling pairs.

import { test } from "node:test";
import assert from "node:assert/strict";
import { allowedDistance, editDistance, sameName, skeleton, textHasName } from "./nameMatch";

test("Devanagari spelling noise and the Latin form reduce to the same name", () => {
  assert.equal(sameName("वेस्ट बंगॉल", "वेस्ट बंगाल"), true);
  assert.equal(sameName("वेस्ट बंगाल", "West Bengal"), true);
  assert.equal(sameName("वेस्ट बंगॉल", "West Bengal"), true);
  assert.equal(sameName("वेस्ट बेंगौल", "West Bengal"), true);
  assert.equal(sameName("महराश्टरा", "Maharashtra"), true);
  assert.equal(sameName("अडानी", "Adani"), true);
  assert.equal(sameName("गुजराच", "Gujarat"), true);
});

test("different names stay different", () => {
  assert.equal(sameName("Bihar", "Bengal"), false);
  assert.equal(sameName("Kerala", "Karnataka"), false);
  assert.equal(sameName("Pune", "Punjab"), false);
  assert.equal(sameName("आंध्र प्रदेश", "West Bengal"), false);
  assert.equal(sameName("Andhra Pradesh", "Arunachal Pradesh"), false);
  // Short names must match exactly
  assert.equal(sameName("Goa", "Gaya"), false);
});

test("textHasName finds a name in a sentence, also when the transcript splits it", () => {
  assert.equal(textHasName("यार वेस्ट बंगॉल के ऐसे क्या ही हालात", "West Bengal"), true);
  assert.equal(textHasName("महराश्टरा 9 लाख करोड करनाट का 6 लाख करोड", "Karnataka"), true);
  assert.equal(textHasName("States give land for 99 paise", "West Bengal"), false);
  assert.equal(textHasName("", "West Bengal"), false);
});

test("skeleton and distances", () => {
  assert.equal(skeleton("बंगाल"), skeleton("बंगॉल"));
  assert.equal(skeleton("Calcutta"), "klkt");
  assert.equal(skeleton("कलकत्ता"), "klkt");
  assert.equal(editDistance("vstbngl", "vstbgl"), 1);
  assert.equal(allowedDistance(3), 0);
  assert.equal(allowedDistance(8), 2);
});
