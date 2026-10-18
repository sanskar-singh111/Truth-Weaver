// Tests for the Fact Check API queries. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { factCheckKeywordQuery, factCheckQueries } from "./factCheckQuery";
import type { RelevanceTerms } from "./relevance";

const terms: RelevanceTerms = {
  anchors: [
    { en: "Lakeview", hi: "लेकव्यू", ambiguous: false },
    { en: "Harbour Bridge", hi: null, ambiguous: false },
    { en: null, hi: "नदी", ambiguous: false },
  ],
  eventWords: ["आग", "collapse", "fire"],
};

test("the keyword query is the anchors' English names, with an event word when there is one anchor", () => {
  assert.equal(factCheckKeywordQuery(terms), "Lakeview Harbour Bridge");
  assert.equal(factCheckKeywordQuery({ anchors: [terms.anchors[0]], eventWords: ["आग", "collapse"] }), "Lakeview collapse");
  assert.equal(factCheckKeywordQuery({ anchors: [terms.anchors[2]], eventWords: ["fire"] }), null);
  assert.equal(factCheckKeywordQuery(null), null);
});

test("sends the neutral query and the keyword query, at most two, without repeats", () => {
  assert.deepEqual(factCheckQueries({ neutralQuery: "Lakeview bridge collapse", searchQuery: "Lakeview bridge collapse October 2026", relevance: terms }), [
    "Lakeview bridge collapse",
    "Lakeview Harbour Bridge",
  ]);
  // Without a neutral query, the search query; without anchors, one query
  assert.deepEqual(factCheckQueries({ neutralQuery: null, searchQuery: "The bridge in Lakeview fell today.", relevance: null }), ["The bridge in Lakeview fell today."]);
  assert.deepEqual(factCheckQueries({ neutralQuery: "lakeview harbour bridge", searchQuery: "x", relevance: terms }), ["lakeview harbour bridge"]);
});
