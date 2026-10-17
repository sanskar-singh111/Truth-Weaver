// Tests for the relevance check on search results. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { containsWord, isRelevantResult, readRelevanceTerms, RelevanceTerms } from "./relevance";

// The lists a query writer could give for a post saying a student "in allen" was shot
const terms: RelevanceTerms = {
  anchors: [
    { en: "ALLEN", hi: "एलन", ambiguous: true },
    { en: "Kota", hi: "कोटा", ambiguous: false },
  ],
  eventWords: ["shot", "gun", "pistol", "fight", "clash", "गोली", "बंदूक", "पिस्तौल", "झगड़ा", "मारपीट"],
};
const relevant = (title: string, t: RelevanceTerms = terms) => isRelevantResult({ title }, t);

test("a result with an unambiguous anchor and an event word is relevant, in either script", () => {
  assert.equal(relevant("Kota Coaching Center Clash : दो छात्रों में झगड़ा, एक ने दूसरे पर खिलौना बंदूक से सिर पर मारा...मुकदमा दर्ज"), true);
  assert.equal(
    relevant("Watch Viral Video: Student Pulls 'Pistol' At Kota's ALLEN Coaching Centre, Brutal Clash Erupts Over Girl Dispute"),
    true
  );
});

test("one ambiguous anchor is not enough, and an anchor without an event word is not enough", () => {
  assert.equal(relevant("Allen HS Student Fatally Shot at Party; Shooter At-Large: PD"), false);
  // "shooting" is not the whole word "shot"
  assert.equal(relevant("Arrest made in shooting of Allen High School sophomore"), false);
  assert.equal(relevant("Kota student suicides: why the coaching hub keeps losing young lives"), false);
});

test("two different ambiguous anchors count; two spellings of one anchor count once", () => {
  const twoAmbiguous: RelevanceTerms = {
    anchors: [
      { en: "ALLEN", hi: "एलन", ambiguous: true },
      { en: "Sabal", hi: "सबल", ambiguous: true },
    ],
    eventWords: ["clash"],
  };
  assert.equal(relevant("Clash at ALLEN's Sabal campus", twoAmbiguous), true);
  assert.equal(relevant("ALLEN (एलन) clash reported", twoAmbiguous), false);
});

test("without event words the anchors alone decide", () => {
  const anchorsOnly: RelevanceTerms = { anchors: terms.anchors, eventWords: [] };
  assert.equal(relevant("Kota student suicides: why the coaching hub keeps losing young lives", anchorsOnly), true);
  assert.equal(relevant("Allen HS Student Fatally Shot at Party", anchorsOnly), false);
});

test("matches whole words without case, and either encoding of a Hindi nukta letter", () => {
  assert.equal(containsWord("Clash in KOTA today", "kota"), true);
  assert.equal(containsWord("Kotambe village", "Kota"), false);
  // ड़ written as one code point (U+095C) and as ड + nukta (U+0921 U+093C)
  const composed = "ड़";
  const decomposed = "ड़";
  assert.equal(containsWord(`दो छात्रों में झग${composed}ा हुआ`, `झग${decomposed}ा`), true);
  assert.equal(containsWord(`झग${decomposed}ा`, `झग${composed}ा`), true);
  // A Hindi word is not matched inside a longer word (a vowel sign after it is part of the word)
  assert.equal(containsWord("गोलीबारी", "गोली"), false);
});

test("reads anchors and event words from the query writer's JSON, or null without anchors", () => {
  const read = readRelevanceTerms({
    anchors: [{ en: "ALLEN", hi: "एलन", ambiguous: true }, { en: "#Kota", hi: "कोटा", ambiguous: false }, { en: "allen" }, { hi: "" }],
    event_words: ["clash", "Clash", "", 3, "झगड़ा"],
  });
  assert.deepEqual(read, {
    anchors: [
      { en: "ALLEN", hi: "एलन", ambiguous: true },
      { en: "Kota", hi: "कोटा", ambiguous: false },
    ],
    eventWords: ["clash", "झगड़ा"],
    dropped: [],
  });
  assert.equal(readRelevanceTerms({ key_names: ["ALLEN"] }), null);
  assert.equal(readRelevanceTerms(null), null);
});

test("drops event words that are anchors in any spelling, and words for people or roles", () => {
  const read = readRelevanceTerms({
    anchors: [
      { en: "ALLEN", hi: "एलन", ambiguous: true },
      { en: "Kota", hi: "कोटा", ambiguous: false },
    ],
    event_words: ["shot", "Allen", "कोटा", "student", "Classmate", "police", "छात्र", "सहपाठी", "पुलिस", "teacher", "women", "gun", "झगड़ा"],
  });
  assert.deepEqual(read?.eventWords, ["shot", "gun", "झगड़ा"]);
  assert.deepEqual(read?.dropped, ["Allen", "कोटा", "student", "Classmate", "police", "छात्र", "सहपाठी", "पुलिस", "teacher", "women"]);
});
