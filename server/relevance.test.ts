// Tests for the relevance check on search results. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { containsWord, eventStemFound, isTitleCase, eventWordFound, isRelevantFactCheckPage, isRelevantNewsResult, isRelevantResult, monthYearFound, placeNameForms, placeNamesIn, postMonthOf, postPlaceTerms, readRelevanceTerms, RelevanceTerms, snippetSentences } from "./relevance";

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

test("a caption-search fact-check page needs an event word by its stem and the post's place or month and year", () => {
  // A made-up post: a plane crashing in the town of Millbrook, posted in March 2031; the query
  // writer gave a person as the only anchor and named the places in its neutral query
  const terms: RelevanceTerms = { anchors: [{ en: "Dana Quill", hi: null, ambiguous: false }], eventWords: ["plane", "crashing"] };
  const places = postPlaceTerms("Millbrook Ostland plane crash", "NEW FOOTAGE Plane crashing in Millbrook Ostland moments ago", terms);
  // The neutral query's places the post names, then the unambiguous anchors
  assert.deepEqual(places, ["Millbrook", "Ostland", "Dana Quill"]);
  const month = postMonthOf("2031-03-14 09:20 UTC");
  assert.deepEqual(month, { month: 2, year: 2031 });
  const post = { places, month };
  // An unrelated product's fact-check stays out, with the place and the date in its snippet or not
  assert.equal(isRelevantFactCheckPage({ title: "Fact Check: No Evidence That Scented Candles Cause Illness" }, terms, post), false);
  assert.equal(isRelevantFactCheckPage({ title: "Fact Check: Scented candles sold in Millbrook in March 2031 are safe" }, terms, post), false);
  // A fact-check of the same crash naming the county instead of the town comes in by its month and year
  const county = { title: "Fact Check: Pilot Was NOT Named In Plane That Crashed In Harlow County In March 2031" };
  assert.equal(isRelevantFactCheckPage(county, terms, post), true);
  assert.equal(isRelevantFactCheckPage(county, terms, { places, month: { month: 2, year: 2030 } }), false);
  assert.equal(isRelevantFactCheckPage(county, terms, { places, month: null }), false);
  // Or by a place the post names, or by the anchor
  assert.equal(isRelevantFactCheckPage({ title: "Video of a plane crash in Ostland is real" }, terms, post), true);
  assert.equal(isRelevantFactCheckPage({ title: "Dana Quill was not on the crashed plane" }, terms, post), true);
  // An event word alone, or the place and date alone, are not enough
  assert.equal(isRelevantFactCheckPage({ title: "Old video of a plane crash shared as new" }, terms, post), false);
});

test("event words match by stem in a fact-check page's title", () => {
  const anchors: RelevanceTerms["anchors"] = [];
  assert.equal(eventStemFound("Plane That Crashed In Harlow County", "crashing", anchors), true);
  assert.equal(eventStemFound("Planes collide over the bay", "collided", anchors), true);
  assert.equal(eventStemFound("Two trucks crash", "crashes", anchors), true);
  assert.equal(eventStemFound("Supplies dropped by air", "drop", anchors), true);
  // "plane" is not "plan" or "planned", and "crash" is not "crashpad"
  assert.equal(eventStemFound("Council planned a new park", "plane", anchors), false);
  assert.equal(eventStemFound("A crashpad review", "crash", anchors), false);
  // Words in other scripts are matched as they are
  assert.equal(eventStemFound("विमान दुर्घटना का वीडियो", "दुर्घटना", anchors), true);
});

test("the post's month and year are found in full, short or Hindi form, with the year", () => {
  const when = { month: 10, year: 2031 };
  assert.equal(monthYearFound("Crash on Nov. 1, 2031", when), true);
  assert.equal(monthYearFound("Crash in November 2031", when), true);
  assert.equal(monthYearFound("नवंबर 2031 में विमान दुर्घटना", when), true);
  assert.equal(monthYearFound("Crash in November 2030", when), false);
  assert.equal(monthYearFound("Crash in October 2031", when), false);
  assert.equal(monthYearFound("Crash on Nov 1", when), false);
});

test("a news-search result needs an event word and the post's name, place or month in its title or in one sentence of its snippet", () => {
  // A made-up post: a military helicopter landing in the town of Fernhill, posted in May 2031
  const terms: RelevanceTerms = { anchors: [{ en: "Fernhill", hi: null, ambiguous: false }, { en: "Westmark", hi: null, ambiguous: false }], eventWords: ["military", "landing", "helicopter"] };
  const post = { places: ["Fernhill"], month: { month: 4, year: 2031 } };
  // A flat to rent in the town, with "military bases" nearby in its snippet: the place alone never counts
  const flat = { title: "10 Some Ave Unit 1, Fernhill, WM 00000 - Room for Rent", snippet: "10 Some Ave has 3 military bases within 15 miles. You May Also Like." };
  assert.equal(isRelevantResult(flat, terms), true);
  assert.equal(isRelevantNewsResult(flat, terms, post), false);
  // A long page naming the state in one sentence and a seafloor landing in another
  const lab = { title: "Lab introduces deep-sea vehicle", snippet: "Built with a lab in Southern Westmark, the vehicle maps the seafloor.\nSeafloor capabilities: Landing and sampling." };
  assert.equal(isRelevantNewsResult(lab, terms, post), false);
  // A report of the event, by its title or by one sentence of its snippet, with any form of the word
  assert.equal(isRelevantNewsResult({ title: "Military helicopters landed in Fernhill on Tuesday", snippet: "" }, terms, post), true);
  assert.equal(isRelevantNewsResult({ title: "Residents startled", snippet: "Officials said. Two military helicopters were landing near Westmark homes." }, terms, post), true);
  assert.equal(isRelevantNewsResult({ title: "Helicopter landing drill in May 2031 alarms neighbours", snippet: "" }, terms, post), true);
});

test("a snippet is split into sentences and lines", () => {
  assert.deepEqual(snippetSentences("One here. Two there!\nThree - Four"), ["One here.", "Two there!", "Three", "Four"]);
  assert.deepEqual(snippetSentences("Up 3.5 per cent. Next"), ["Up 3.5 per cent.", "Next"]);
  assert.deepEqual(snippetSentences(null), []);
});

test("place names are kept as one phrase, with their shorter forms, and taken from the anchors too", () => {
  assert.deepEqual(placeNamesIn("Harlow Beach Kestria plane crash"), ["Harlow Beach", "Kestria"]);
  assert.deepEqual(placeNamesIn("New Avonford Upper Marsh Pradesh market fire"), ["New Avonford", "Upper Marsh Pradesh"]);
  assert.deepEqual(placeNameForms("West Harlow Beach"), ["West Harlow Beach", "Harlow Beach"]);
  assert.deepEqual(placeNameForms("Harlow Beach County"), ["Harlow Beach County", "Harlow Beach"]);
  assert.deepEqual(placeNameForms("New Avonford"), ["New Avonford"]);
  // A made-up post: a jet crash in "West Harlow Beach", named by the anchors only
  const terms: RelevanceTerms = { anchors: [{ en: "Skyjet", hi: null, ambiguous: false }, { en: "West Harlow Beach", hi: null, ambiguous: false }, { en: "Riverside", hi: null, ambiguous: true }], eventWords: ["crash"] };
  const places = postPlaceTerms("Skyjet crash West Harlow Beach", "Jet goes down near West Harlow Beach", terms);
  assert.deepEqual(places, ["West Harlow Beach", "Skyjet", "Harlow Beach"]);
  // "Harlow" or "Beach" alone is no place, and an ambiguous anchor is not made one
  assert.equal(places.includes("Harlow"), false);
  assert.equal(places.includes("Riverside"), false);
  // A fact-check naming "Harlow Beach County" comes in; one naming only another "Beach" does not
  const post = { places, month: null };
  assert.equal(isRelevantFactCheckPage({ title: "Fact check: pilot was not named in the crash in Harlow Beach County" }, terms, post), true);
  assert.equal(isRelevantFactCheckPage({ title: "Fact check: old video of a crash on a beach" }, terms, post), false);
});

test("in a fact-checker's title-case headline, an event word next to an anchor counts; elsewhere it does not", () => {
  // A made-up crash of a "Skyjet" plane near Harlow; fact-checkers often write headlines in title case
  const terms: RelevanceTerms = { anchors: [{ en: "Skyjet", hi: null, ambiguous: false }], eventWords: ["crash"] };
  const headline = "Fact Check: AI-Enhanced Image NOT Actual Photo of Skyjet Crash in Harlow -- Real Footage Shows Wings";
  assert.equal(isTitleCase(headline), true);
  assert.equal(isRelevantFactCheckPage({ title: headline }, terms), true);
  // The same words on a page that is not a fact-checker's are still read as a name
  assert.equal(isRelevantResult({ title: headline }, terms), false);
  assert.equal(isRelevantNewsResult({ title: "Skyjet Crash Pads - Updated Prices - 217 Reviews - Book Now" }, terms), false);
  // A sentence-case title is not title case
  assert.equal(isTitleCase("Skyjet Crash recalled by residents of the town"), false);
});
