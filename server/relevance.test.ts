// Tests for the relevance check on search results. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { containsWord, eventWordFound, isRelevantFactCheckPage, isRelevantResult, readRelevanceTerms, RelevanceTerms } from "./relevance";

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

// A made-up claim of a military landing in a town named Larkmoor, which also has a ferry
// terminal and a hotel chain called "Larkmoor Landing"
const landing: RelevanceTerms = {
  anchors: [
    { en: "Larkmoor", hi: "लार्कमूर", ambiguous: false },
    { en: "Bay City", hi: null, ambiguous: false },
  ],
  eventWords: ["military", "landing", "drill", "सैन्य"],
};

test("an event word that is only part of a name with the anchor in it does not count", () => {
  assert.equal(relevant("LARKMOOR LANDING SUITES - Updated 2026 - 217 Reviews - Book now", landing), false);
  assert.equal(relevant("Larkmoor Landing Coupons: 35% off this month", landing), false);
  assert.equal(relevant("Larkmoor Landing - Wikipedia", landing), false);
  // An event word before the anchor, in the same name
  assert.equal(relevant("Drill Larkmoor hardware store opening hours", landing), false);
});

test("an event word apart from the anchor's name, or in lower case next to it, still counts", () => {
  assert.equal(relevant("Military landing in Larkmoor was a training flight, officials say", landing), true);
  assert.equal(relevant("Larkmoor Military Landing Video Is Old Footage", landing), true);
  assert.equal(relevant("Video of a larkmoor landing by helicopters circulates again", landing), true);
  assert.equal(relevant("Larkmoor, Landing: residents describe the noise", landing), true);
  assert.equal(relevant("लार्कमूर में सैन्य विमान उतरे", landing), true);
});

test("an event word inside a multi-word anchor does not count, whatever its case", () => {
  const bay: RelevanceTerms = { anchors: [{ en: "Bay City", hi: null, ambiguous: false }], eventWords: ["city", "flood"] };
  assert.equal(relevant("Bay City council meets on Tuesday", bay), false);
  assert.equal(relevant("bay city flood waters recede", bay), true);
  assert.equal(eventWordFound("bay city council", "city", bay.anchors), false);
  assert.equal(eventWordFound("Bay City council moves to another city hall", "city", bay.anchors), true);
});

test("a fact-checker's page is judged by its title and rated claim, never by a snippet that lists its other fact-checks", () => {
  const crash: RelevanceTerms = { anchors: [{ en: "Millbrook", hi: null, ambiguous: false }, { en: "Ostland", hi: null, ambiguous: true }], eventWords: ["crash", "plane"] };
  const listing = "Fact Check: Singer Was NOT on Plane That Crashed in Millbrook -- All 6 Victims Identified. Fact Check. Nov 3";
  // About an unrelated product: the snippet's other headline does not make it relevant
  assert.equal(isRelevantResult({ title: "Fact Check: No Evidence That Scented Candles Cause Illness", snippet: `Plane crash near Millbrook. ${listing}` }, crash), true);
  assert.equal(isRelevantFactCheckPage({ title: "Fact Check: No Evidence That Scented Candles Cause Illness" }, crash), false);
  assert.equal(isRelevantFactCheckPage({ title: "Fact Check: No Evidence That Scented Candles Cause Illness", ratedClaim: "" }, crash), false);
  // Generic words alone in the title do not count either
  assert.equal(isRelevantFactCheckPage({ title: "Fact Check: Viral video of a crash is old" }, crash), false);
  // Its own title, or the claim it rates, naming the place and the event does
  assert.equal(isRelevantFactCheckPage({ title: "Video does not show the plane crash in Millbrook" }, crash), true);
  assert.equal(isRelevantFactCheckPage({ title: "Old clip shared out of context", ratedClaim: "Footage shows a plane crash in Millbrook" }, crash), true);
});
