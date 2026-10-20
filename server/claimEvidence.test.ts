// Tests for the evidence a small prompt is given for a video's claims. Run with: npm test
// The places, figures and sites are made up.

import { test } from "node:test";
import assert from "node:assert/strict";
import { claimWords, deniesInHeadline, keepSearchResults, pickClaimSources, sourceScore, textAround, withBothSides } from "./claimEvidence";
import type { SourceType } from "./sourceOrder";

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

// A claim about the dam, and sources of each type and side; every one shares most of its words
type Typed = { url: string; title: string; text: string; type: SourceType };
const DAM_SOURCES: Typed[] = [
  { url: "blog1", type: "other", title: "Rivermouth dam holds 90 million litres", text: "Rivermouth dam holds 90 million litres of water, the blog says." },
  { url: "blog2", type: "other", title: "Inside the Rivermouth dam", text: "The Rivermouth dam holds 90 million litres of water." },
  { url: "news1", type: "news", title: "Rivermouth dam reaches capacity", text: "The Rivermouth dam capacity of 90 million litres was reached." },
  { url: "gov1", type: "official", title: "Rivermouth dam fact sheet", text: "Rivermouth dam: capacity 90 million litres." },
  { url: "deny1", type: "other", title: "Fake: Rivermouth dam does not hold 90 million litres", text: "Rivermouth dam holds 60 million litres, not 90 million." },
  { url: "post1", type: "social media", title: "Rivermouth dam!!", text: "Rivermouth dam holds 90 million litres of water #wow" },
];
const typed = { typeOf: (s: Typed) => s.type, titleOf: (s: Typed) => s.title };
const typedText = (s: Typed) => `${s.title} ${s.text}`;

test("fact-checkers, official sites and news about the claim come before other sites and social media", () => {
  const agree = DAM_SOURCES.filter((s) => s.url !== "deny1");
  const picked = pickClaimSources([DAM], agree, typedText, 2, typed).map((p) => p.source.url);
  assert.deepEqual(picked.sort(), ["gov1", "news1"]);
  // Without types, the best scores win, as before
  const untyped = pickClaimSources([DAM], agree, typedText, 2).map((p) => p.source.url);
  assert.ok(untyped.includes("blog1") || untyped.includes("post1"), untyped.join());
});

test("a preferred type that barely touches the claim does not push out a source about it", () => {
  const weak: Typed = { url: "news2", type: "news", title: "Weekend in the valley", text: "Water levels were normal this week." };
  const picked = pickClaimSources([DAM], [DAM_SOURCES[0], DAM_SOURCES[1], weak], typedText, 2, typed).map((p) => p.source.url);
  assert.deepEqual(picked, ["blog1", "blog2"]);
});

test("when some headlines deny what others report, a claim gets at least one of each", () => {
  const picked = pickClaimSources([DAM], DAM_SOURCES, typedText, 2, typed).map((p) => p.source.url);
  assert.equal(picked.length, 2);
  assert.ok(picked.includes("deny1"), picked.join());
  assert.ok(picked.some((u) => u === "news1" || u === "gov1"), picked.join());
  // Only deniers among the preferred: one report that does not deny still gets in
  const denyNews: Typed = { url: "deny2", type: "news", title: "Rivermouth dam claim is false, officials say", text: "Rivermouth dam holds 60 million litres, not 90 million, officials said." };
  const denyCheck: Typed = { url: "deny3", type: "fact-checker", title: "Fact check: the Rivermouth dam figure", text: "The Rivermouth dam holds 60 million litres; the 90 million litres claim is wrong." };
  const mostlyDenials = pickClaimSources([DAM], [denyNews, denyCheck, DAM_SOURCES[0]], typedText, 2, typed).map((p) => p.source.url);
  assert.ok(mostlyDenials.includes("blog1"), mostlyDenials.join());
  // With one place there is no room for both sides: the best source is kept
  assert.equal(pickClaimSources([DAM], DAM_SOURCES, typedText, 1, typed).length, 1);
});

test("a denial in a headline is read in English and Hindi, a quoted denial in the text is not", () => {
  for (const title of ["'Fake news': officer rejects claim", "Claim is false", "Officer fact checks viral claim", "No such order was issued", "वायरल दावा फर्जी है", "भ्रामक है यह वीडियो"]) {
    assert.equal(deniesInHeadline(title), true, title);
  }
  for (const title of ["Officer confirms 85,000 forms", "Rebuttal ends up confirming the figures", "Factory output rises", "Falsetto singers gather"]) {
    assert.equal(deniesInHeadline(title), false, title);
  }
});

test("a denial found by the claim's own search counts as about it, though it words things differently", () => {
  const officer = { id: "V2", claim: "The Chief Engineer of Rivermouth acknowledged the leak", query: "Chief Engineer Rivermouth acknowledged dam leak" };
  const reports: Typed[] = [
    { url: "r1", type: "other", title: "Chief Engineer of Rivermouth acknowledges dam leak", text: "The Chief Engineer of Rivermouth acknowledged the dam leak on Monday." },
    { url: "r2", type: "other", title: "Rivermouth Chief Engineer on the dam leak", text: "The Chief Engineer of Rivermouth acknowledged a leak at the dam." },
  ];
  const denial: Typed = { url: "d1", type: "other", title: "Fake news: RCE rejects leak claim", text: "The RCE said there is no leak at the dam." };
  const words = claimWords(officer);
  assert.ok(sourceScore(`${denial.title} ${denial.text}`, words) * 2 < sourceScore(`${reports[0].title} ${reports[0].text}`, words));
  const ownSearch = (s: Typed) => (s.url === "d1" ? ["V2"] : []);
  const picked = pickClaimSources([officer], [...reports, denial], typedText, 2, { ...typed, foundFor: ownSearch }).map((p) => p.source.url);
  assert.deepEqual(picked, ["r1", "d1"]);
  // Found by another claim's search only, it is not about this one
  const notOwn = pickClaimSources([officer], [...reports, denial], typedText, 2, { ...typed, foundFor: () => ["V9"] }).map((p) => p.source.url);
  assert.deepEqual(notOwn, ["r1", "r2"]);
});

test("a claim's own search keeps preferred types first, in search order, and both sides", () => {
  const results = [
    { url: "o1", type: "other" as SourceType, title: "Report one" },
    { url: "o2", type: "other" as SourceType, title: "Report two" },
    { url: "n1", type: "news" as SourceType, title: "News report" },
    { url: "o3", type: "other" as SourceType, title: "Report three" },
    { url: "d1", type: "other" as SourceType, title: "'Fake news': officer rejects the report" },
  ];
  const kept = keepSearchResults(results, 3, (r) => r.type, (r) => r.title).map((r) => r.url);
  assert.deepEqual(kept, ["n1", "o1", "d1"]);
  // No denial among the results: preferred first, then the search's order
  assert.deepEqual(keepSearchResults(results.slice(0, 4), 3, (r) => r.type, (r) => r.title).map((r) => r.url), ["n1", "o1", "o2"]);
  assert.deepEqual(keepSearchResults([], 3, (r: { type: SourceType }) => r.type, () => ""), []);
});

test("withBothSides swaps the last place only when a side is missing", () => {
  const isDenial = (x: string) => x.startsWith("d");
  assert.deepEqual(withBothSides(["a", "b", "d"], 2, isDenial), ["a", "d"]);
  assert.deepEqual(withBothSides(["d1", "d2", "a"], 2, isDenial), ["d1", "a"]);
  assert.deepEqual(withBothSides(["a", "d", "b"], 2, isDenial), ["a", "d"]);
  assert.deepEqual(withBothSides(["a", "b", "d"], 1, isDenial), ["a"]);
  // An item that is not eligible does not take a place
  assert.deepEqual(withBothSides(["a", "b", "d"], 2, isDenial, (x) => x !== "d"), ["a", "b"]);
});
