// Tests for the spelling of names in search queries, with made-up names. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { applySpelling, readSpellingFixes, spellingRetryQuery, spellWrittenFields } from "./spelling";

const TEXT = "Water shortage in Marlowhaven is because of Tessaria.";
const names = (...pairs: Array<[string, string]>) => ({ names: pairs.map(([written, correct]) => ({ written, kind: "place", known_for: "a port town", famous: false, correct })) });

test("a misspelled name in the text is kept with its correct spelling", () => {
  assert.deepEqual(readSpellingFixes(names(["Marlowhaven", "Marlohaven"]), TEXT), [{ written: "Marlowhaven", correct: "Marlohaven" }]);
  // Two letters swapped, and a name of two words written as one
  assert.equal(readSpellingFixes(names(["Quilmarsh", "Quimlarsh"]), "Quilmarsh floods").length, 1);
  assert.equal(readSpellingFixes(names(["Elmwick Hrbour", "Elmwick Harbour"]), "Fire at Elmwick Hrbour today").length, 1);
});

test("a correction that is another name, not in the text, or no change is dropped", () => {
  assert.deepEqual(readSpellingFixes(names(["Tessaria", "Bellmora"]), TEXT), []);
  assert.deepEqual(readSpellingFixes(names(["Bellmorra", "Bellmora"]), TEXT), []);
  assert.deepEqual(readSpellingFixes(names(["tessaria", "Tessaria"]), TEXT), []);
  // Part of a longer word is not the name
  assert.deepEqual(readSpellingFixes(names(["Marlow", "Marlo"]), TEXT), []);
  // A short name one letter away may be another place
  assert.deepEqual(readSpellingFixes(names(["Orav", "Oraq"]), "Talks in Orav"), []);
  for (const bad of [null, undefined, {}, { names: "x" }, { names: [null, { written: 3, correct: "x" }] }]) assert.deepEqual(readSpellingFixes(bad, TEXT), []);
});

test("a person's name is corrected only when the person is famous, and no name the model cannot place is", () => {
  const text = "Orvella Quinsby met Tessarian officials";
  const person = { written: "Orvella Quinsby", kind: "person", known_for: "a politician", correct: "Orvella Quinby" };
  assert.deepEqual(readSpellingFixes({ names: [{ ...person, famous: false }] }, text), []);
  assert.deepEqual(readSpellingFixes({ names: [person] }, text), []);
  assert.deepEqual(readSpellingFixes({ names: [{ ...person, famous: true }] }, text), [{ written: "Orvella Quinsby", correct: "Orvella Quinby" }]);
  assert.deepEqual(readSpellingFixes({ names: [{ ...person, famous: true, known_for: " " }] }, text), []);
  assert.deepEqual(readSpellingFixes({ names: [{ ...person, famous: true, kind: undefined }] }, text), []);
});

test("corrections go into a query as whole words, whatever the case, and leave the claim alone", () => {
  const fixes = readSpellingFixes(names(["Marlowhaven", "Marlohaven"]), TEXT);
  assert.equal(applySpelling("marlowhaven water, Marlowhaven's ferry, Marlowhavenport", fixes), "Marlohaven water, Marlohaven's ferry, Marlowhavenport");
  const claim = TEXT;
  assert.equal(applySpelling(claim, fixes), "Water shortage in Marlohaven is because of Tessaria.");
  assert.equal(claim, "Water shortage in Marlowhaven is because of Tessaria.");
  assert.equal(applySpelling(claim, []), claim);
});

test("every English field of a written query gets the correct spelling", () => {
  const fixes = [{ written: "Marlowhaven", correct: "Marlohaven" }];
  const spelled = spellWrittenFields(
    { query: "Marlowhaven water shortage", second_query: "", neutral_query: "Marlowhaven water supply", anchors: [{ en: "Marlowhaven", hi: "मार्लोहेवन", ambiguous: false }, null], event_words: ["shortage"], india_related: true },
    fixes
  );
  assert.equal(spelled.query, "Marlohaven water shortage");
  assert.equal(spelled.neutral_query, "Marlohaven water supply");
  assert.deepEqual(spelled.anchors, [{ en: "Marlohaven", hi: "मार्लोहेवन", ambiguous: false }, null]);
  assert.deepEqual(spelled.event_words, ["shortage"]);
  assert.equal(spelled.india_related, true);
});

test("the retry searches the correct spelling in words the first search did not use, and only after a correction", () => {
  const fixes = [{ written: "Marlowhaven", correct: "Marlohaven" }];
  const searched = "Marlohaven water shortage";
  assert.equal(spellingRetryQuery({ fixes, searched, neutralQuery: "Marlowhaven water supply", text: TEXT }), "Marlohaven water supply");
  // The neutral query is the first query in another order: the claim's own words go instead
  assert.equal(spellingRetryQuery({ fixes, searched, neutralQuery: "water shortage Marlohaven", text: TEXT }), "Water shortage in Marlohaven is because of Tessaria.");
  assert.equal(spellingRetryQuery({ fixes, searched, neutralQuery: null, text: searched }), null);
  assert.equal(spellingRetryQuery({ fixes, searched, neutralQuery: null, text: `${TEXT} ${"word ".repeat(30)}` }), null);
  assert.equal(spellingRetryQuery({ fixes: [], searched, neutralQuery: "Marlohaven water supply", text: TEXT }), null);
});
