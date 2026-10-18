// Tests for the relevance check on search results. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { containsWord, isRelevantResult, readRelevanceTerms, RelevanceTerms } from "./relevance";

// The lists a query writer could give for a made-up post saying a fire broke out "at riverside"
const terms: RelevanceTerms = {
  anchors: [
    { en: "Riverside", hi: "रिवरसाइड", ambiguous: true },
    { en: "Lakeview", hi: "लेकव्यू", ambiguous: false },
  ],
  eventWords: ["fire", "blaze", "smoke", "burned", "आग", "धुआं", "लपटें"],
};
const relevant = (title: string, t: RelevanceTerms = terms) => isRelevantResult({ title }, t);

test("a result with an unambiguous anchor and an event word is relevant, in either script", () => {
  assert.equal(relevant("लेकव्यू बाज़ार में आग: दो दुकानें जलीं, दमकल ने काबू पाया"), true);
  assert.equal(relevant("Watch: Huge Blaze At Lakeview's Riverside Mall, Shoppers Evacuated"), true);
});

test("one ambiguous anchor is not enough, and an anchor without an event word is not enough", () => {
  assert.equal(relevant("Riverside High fire drill draws praise from parents"), false);
  // "firefighters" is not the whole word "fire"
  assert.equal(relevant("Lakeview firefighters honoured at a ceremony"), false);
  assert.equal(relevant("Lakeview council approves a new budget for parks"), false);
});

test("two different ambiguous anchors count; two spellings of one anchor count once", () => {
  const twoAmbiguous: RelevanceTerms = {
    anchors: [
      { en: "Riverside", hi: "रिवरसाइड", ambiguous: true },
      { en: "Oakwood", hi: "ओकवुड", ambiguous: true },
    ],
    eventWords: ["blaze"],
  };
  assert.equal(relevant("Blaze at Riverside's Oakwood campus", twoAmbiguous), true);
  assert.equal(relevant("Riverside (रिवरसाइड) blaze reported", twoAmbiguous), false);
});

test("without event words the anchors alone decide", () => {
  const anchorsOnly: RelevanceTerms = { anchors: terms.anchors, eventWords: [] };
  assert.equal(relevant("Lakeview council approves a new budget for parks", anchorsOnly), true);
  assert.equal(relevant("Riverside High fire drill draws praise from parents", anchorsOnly), false);
});

test("matches whole words without case, and either encoding of a Hindi nukta letter", () => {
  assert.equal(containsWord("Fire in LAKEVIEW today", "lakeview"), true);
  assert.equal(containsWord("Lakeviewer village", "Lakeview"), false);
  // ड़ written as one code point (U+095C) and as ड + nukta (U+0921 U+093C)
  const composed = "\u095C";
  const decomposed = "\u0921\u093C";
  assert.equal(containsWord(`स${composed}क पर आग लगी`, `स${decomposed}क`), true);
  assert.equal(containsWord(`स${decomposed}क`, `स${composed}क`), true);
  // A Hindi word is not matched inside a longer word, whether a letter or a vowel sign follows it
  assert.equal(containsWord("आगजनी", "आग"), false);
  assert.equal(containsWord("घर जली", "जल"), false);
});

test("reads anchors and event words from the query writer's JSON, or null without anchors", () => {
  const read = readRelevanceTerms({
    anchors: [{ en: "Riverside", hi: "रिवरसाइड", ambiguous: true }, { en: "#Lakeview", hi: "लेकव्यू", ambiguous: false }, { en: "riverside" }, { hi: "" }],
    event_words: ["blaze", "Blaze", "", 3, "आग"],
  });
  assert.deepEqual(read, {
    anchors: [
      { en: "Riverside", hi: "रिवरसाइड", ambiguous: true },
      { en: "Lakeview", hi: "लेकव्यू", ambiguous: false },
    ],
    eventWords: ["blaze", "आग"],
    dropped: [],
  });
  assert.equal(readRelevanceTerms({ key_names: ["Riverside"] }), null);
  assert.equal(readRelevanceTerms(null), null);
});

test("drops event words that are anchors in any spelling, and words for people or roles", () => {
  const read = readRelevanceTerms({
    anchors: [
      { en: "Riverside", hi: "रिवरसाइड", ambiguous: true },
      { en: "Lakeview", hi: "लेकव्यू", ambiguous: false },
    ],
    event_words: ["fire", "Riverside", "लेकव्यू", "student", "Classmate", "police", "छात्र", "सहपाठी", "पुलिस", "teacher", "women", "smoke", "आग"],
  });
  assert.deepEqual(read?.eventWords, ["fire", "smoke", "आग"]);
  assert.deepEqual(read?.dropped, ["Riverside", "लेकव्यू", "student", "Classmate", "police", "छात्र", "सहपाठी", "पुलिस", "teacher", "women"]);
});
