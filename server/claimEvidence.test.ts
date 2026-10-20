// Tests for the evidence a small prompt is given for a video's claims. Run with: npm test
// The places, figures and sites are made up.

import { test } from "node:test";
import assert from "node:assert/strict";
import { claimWords, pickClaimSources, sourceScore, textAround } from "./claimEvidence";

const DAM = { id: "V1", claim: "The Rivermouth dam holds 90 million litres of water.", query: "Rivermouth dam capacity 90 million litres" };
const BRIDGE = { id: "V2", claim: "The Harbour bridge opened in 2011.", query: "Harbour bridge opening 2011" };

const sources = [
  { url: "a", text: "Weather today: rain across the valley and the coast." },
  { url: "b", text: "The Harbour bridge, opened to traffic in 2011, carries 40,000 cars a day." },
  { url: "c", text: "Rivermouth dam: the reservoir holds 90 million litres, engineers said." },
  { url: "d", text: "A guide to the Rivermouth riverside walk and its cafes." },
  { url: "e", text: "Officials said the Rivermouth dam capacity is 60 million litres, not 90 million." },
];
const textOf = (s: { url: string; text: string }) => s.text;

test("a claim's words are its names, key words and numbers, without filler words", () => {
  const words = claimWords(DAM);
  for (const w of ["rivermouth", "dam", "holds", "90", "million", "litres", "water", "capacity"]) assert.ok(words.includes(w), w);
  for (const w of ["the", "of"]) assert.ok(!words.includes(w), w);
});

test("a source scores by the claim's words it holds, a number counting twice", () => {
  const words = claimWords(DAM);
  assert.ok(sourceScore(sources[2].text, words) > sourceScore(sources[3].text, words));
  assert.equal(sourceScore(sources[0].text, words), 0);
  // Whole words only: "dam" is not found in "damage"
  assert.equal(sourceScore("Storm damage reported", ["dam"]), 0);
});

test("each claim gets its 2 best sources; one picked twice is listed once with both claims", () => {
  const picks = pickClaimSources([DAM, BRIDGE], sources, textOf, 2);
  const byUrl = Object.fromEntries(picks.map((p) => [p.source.url, p.claimIds]));
  assert.deepEqual(byUrl.c, ["V1"]);
  assert.deepEqual(byUrl.e, ["V1"]);
  assert.deepEqual(byUrl.b, ["V2"]);
  // The weather report shares no word with either claim and is never picked
  assert.equal(byUrl.a, undefined);
  // A source that two claims pick is listed once
  const both = pickClaimSources([DAM, { ...DAM, id: "V3" }], sources, textOf, 1);
  assert.equal(both.length, 1);
  assert.deepEqual(both[0].claimIds, ["V1", "V3"]);
  // One per claim when asked for one
  assert.equal(pickClaimSources([BRIDGE], sources, textOf, 1).length, 1);
});

test("a source's text is cut to the stretch around the claim's words, at word boundaries", () => {
  const long =
    "The valley council met on Monday to discuss parking fees, school buses and a new library wing. ".repeat(4) +
    "Engineers confirmed the Rivermouth dam holds 90 million litres after the spring rains. " +
    "Later the council moved on to the budget for street lights and the summer fair. ".repeat(4);
  const cut = textAround(long, claimWords(DAM), 250);
  assert.ok(cut.includes("Rivermouth dam holds 90 million litres"), cut);
  assert.ok(cut.replace(/…/g, "").length <= 250, String(cut.length));
  assert.ok(cut.startsWith("…") && cut.endsWith("…"));
  // It starts at a whole word
  assert.match(cut, /^…[A-Za-z]/);
  assert.ok(long.includes(cut.replace(/^…|…$/g, "")));
  // A short text is kept whole; a text without the words starts at its beginning
  assert.equal(textAround("Short text.", ["dam"], 250), "Short text.");
  assert.ok(textAround(long, ["bridge"], 100).startsWith("The valley council"));
});
