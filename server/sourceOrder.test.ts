// Tests for the order sources are shown to a model in. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { addOnTop, assembleSources, fitSourcesToLimit, orderSources, pickPagesToRead, SourceType, keepWithReserved, rankAboveNews } from "./sourceOrder";

interface Fake {
  id: string;
  type: SourceType;
  score?: number | null;
  relevant: boolean;
  extra: boolean;
}

const options = (withRelevance: boolean) => ({
  typeOf: (s: Fake) => s.type,
  isRelevant: withRelevance ? (s: Fake) => s.relevant : null,
  isExtra: (s: Fake) => s.extra,
});
const ids = (list: Fake[]) => list.map((s) => s.id);

// A first search with two on-topic reports and an extra news search with off-topic news
const sources: Fake[] = [
  { id: "first-other-relevant", type: "other", score: 0.9, relevant: true, extra: false },
  { id: "first-news-relevant", type: "news", score: 0.5, relevant: true, extra: false },
  { id: "first-news-offtopic", type: "news", score: 0.7, relevant: false, extra: false },
  { id: "extra-news-offtopic-a", type: "news", score: 0.95, relevant: false, extra: true },
  { id: "extra-news-offtopic-b", type: "news", score: null, relevant: false, extra: true },
  { id: "extra-official-relevant", type: "official", score: 0.2, relevant: true, extra: true },
  { id: "first-social-offtopic", type: "social media", score: 0.99, relevant: false, extra: false },
];

test("relevant results lead, then failing first-search results, then failing extra-search results", () => {
  assert.deepEqual(ids(orderSources(sources, options(true))), [
    "extra-official-relevant",
    "first-news-relevant",
    "first-other-relevant",
    "first-news-offtopic",
    "first-social-offtopic",
    "extra-news-offtopic-a",
    "extra-news-offtopic-b",
  ]);
});

test("without a relevance check, type order then score", () => {
  assert.deepEqual(ids(orderSources(sources, options(false))), [
    "extra-official-relevant",
    "extra-news-offtopic-a",
    "first-news-offtopic",
    "first-news-relevant",
    "extra-news-offtopic-b",
    "first-other-relevant",
    "first-social-offtopic",
  ]);
});

test("results without a score follow scored ones of their type, in the order they arrived", () => {
  const unscored: Fake[] = [
    { id: "a", type: "news", score: null, relevant: true, extra: false },
    { id: "b", type: "news", score: 0.1, relevant: true, extra: false },
    { id: "c", type: "news", score: null, relevant: true, extra: false },
  ];
  assert.deepEqual(ids(orderSources(unscored, options(true))), ["b", "a", "c"]);
});

// The mainstream fallback only adds: a first search of six results typed "other", the one
// with the answer scored lowest, and a fallback news search of six results typed "news"
test("the mainstream fallback adds at most two news results and never displaces a first-search result", () => {
  const first: Fake[] = [0.9, 0.8, 0.7, 0.6, 0.5, 0.1].map((score, i) => ({
    id: i === 5 ? "first-with-the-answer" : `first-${i}`,
    type: "other",
    score,
    relevant: false,
    extra: false,
  }));
  const fallback: Fake[] = [0.7, 0.95, 0.3, 0.8, 0.5, 0.6].map((score, i) => ({ id: `fallback-${i}`, type: "news", score, relevant: false, extra: true }));
  const { kept, added } = assembleSources(first, fallback, {
    ...options(false),
    maxSources: 6,
    maxAdded: 2,
    isSame: (a, b) => a.id === b.id,
  });
  assert.deepEqual(ids(kept).sort(), ids(first).sort());
  assert.ok(ids(kept).includes("first-with-the-answer"));
  assert.deepEqual(ids(added), ["fallback-1", "fallback-3"]);
});

test("added fallback results: relevant first, never social media or a source already kept", () => {
  const kept: Fake[] = [{ id: "same", type: "other", score: 0.5, relevant: true, extra: false }];
  const fallback: Fake[] = [
    { id: "same", type: "news", score: 0.99, relevant: true, extra: true },
    { id: "video", type: "social media", score: 0.98, relevant: true, extra: true },
    { id: "news-high", type: "news", score: 0.9, relevant: false, extra: true },
    { id: "news-relevant", type: "news", score: 0.2, relevant: true, extra: true },
    { id: "official", type: "official", score: 0.4, relevant: false, extra: true },
  ];
  const { added } = assembleSources(kept, fallback, { ...options(true), maxSources: 6, maxAdded: 2, isSame: (a, b) => a.id === b.id });
  assert.deepEqual(ids(added), ["news-relevant", "news-high"]);
});

test("adds candidates on top in their own order, skipping any already listed, up to the limit", () => {
  const same = (a: { url: string }, b: { url: string }) => a.url === b.url;
  const listed = [{ url: "a" }, { url: "b" }];
  const candidates = [{ url: "b" }, { url: "c" }, { url: "c" }, { url: "d" }, { url: "e" }];
  assert.deepEqual(addOnTop(listed, candidates, 2, same), [{ url: "c" }, { url: "d" }]);
  assert.deepEqual(addOnTop(listed, candidates, 0, same), []);
  assert.deepEqual(listed, [{ url: "a" }, { url: "b" }]);
});

test("pages to read: sources about the claim, fact-checkers first, then news, up to the limit", () => {
  type S = { url: string; type: SourceType; about: boolean };
  const sources: S[] = [
    { url: "news-1", type: "news", about: true },
    { url: "other", type: "other", about: true },
    { url: "fc-off-topic", type: "fact-checker", about: false },
    { url: "news-2", type: "news", about: true },
    { url: "fc-1", type: "fact-checker", about: true },
  ];
  const pick = (max: number) => pickPagesToRead(sources, (s) => s.type, (s) => s.about, max).map((s) => s.url);
  assert.deepEqual(pick(2), ["fc-1", "news-1"]);
  assert.deepEqual(pick(5), ["fc-1", "news-1", "news-2"]);
});

test("up to the reserved number of a post's own outlet's pages keep a place past the limit, in order", () => {
  const ordered = ["a", "b", "c", "d", "e", "f", "own1", "g", "own2", "own3"];
  const own = (s: string) => s.startsWith("own");
  assert.deepEqual(keepWithReserved(ordered, 6, own, 2), {
    kept: ["a", "b", "c", "d", "own1", "own2"],
    leftOut: ["e", "f", "g", "own3"],
  });
  // Already within the limit: nothing moves
  assert.deepEqual(keepWithReserved(["own1", "a", "b"], 6, own, 2).kept, ["own1", "a", "b"]);
  // No reserved source, or none reserved
  assert.deepEqual(keepWithReserved(ordered.slice(0, 8), 6, () => false, 2).kept, ["a", "b", "c", "d", "e", "f"]);
  assert.deepEqual(keepWithReserved(ordered, 6, own, 0).kept, ["a", "b", "c", "d", "e", "f"]);
});

test("over the source limit, failing sources go first, then the others, and fact-check pages about the event last", () => {
  type Listed = { url: string; tier: 0 | 1 | 2 | 3 };
  const listed: Listed[] = [
    { url: "news-a", tier: 1 },
    { url: "failing-b", tier: 0 },
    { url: "factcheck-c", tier: 2 },
    { url: "outlet-d", tier: 3 },
    { url: "other-e", tier: 1 },
    { url: "factcheck-f", tier: 2 },
    { url: "exact-g", tier: 1 },
  ];
  const urls = (xs: Listed[]) => xs.map((x) => x.url);
  const tier = (s: Listed) => s.tier;
  // Everything fits: nothing is dropped
  assert.deepEqual(urls(fitSourcesToLimit(listed, 7, tier).kept), urls(listed));
  // One too many: the failing source goes
  assert.deepEqual(urls(fitSourcesToLimit(listed, 6, tier).dropped), ["failing-b"]);
  // Three too many: then the other sources, the last first; the fact-checks stay
  const three = fitSourcesToLimit(listed, 4, tier);
  assert.deepEqual(urls(three.dropped), ["failing-b", "other-e", "exact-g"]);
  assert.deepEqual(urls(three.kept), ["news-a", "factcheck-c", "outlet-d", "factcheck-f"]);
  // Only when nothing else is left does a fact-check go, the last first; the outlet's page never
  assert.deepEqual(urls(fitSourcesToLimit(listed, 2, tier).kept), ["factcheck-c", "outlet-d"]);
  assert.deepEqual(urls(fitSourcesToLimit(listed, 0, tier).kept), ["outlet-d"]);
});

test("relevant exact-text and fact-check pages rank above news-search results; nothing moves without one ahead", () => {
  type Listed = { id: string; above: boolean };
  const src = (id: string, above = false): Listed => ({ id, above });
  const listed = [src("first-1"), src("news-1"), src("news-2"), src("first-2"), src("exact-1", true), src("factcheck-1", true)];
  const isNews = (s: Listed) => s.id.startsWith("news");
  const above = (s: Listed) => s.above;
  assert.deepEqual(rankAboveNews(listed, above, isNews).map((s) => s.id), ["first-1", "exact-1", "factcheck-1", "news-1", "news-2", "first-2"]);
  const noNews = [src("first-1"), src("exact-1", true), src("first-2")];
  assert.deepEqual(rankAboveNews(noNews, above, isNews).map((s) => s.id), ["first-1", "exact-1", "first-2"]);
  const alreadyAhead = [src("exact-1", true), src("news-1")];
  assert.deepEqual(rankAboveNews(alreadyAhead, above, isNews).map((s) => s.id), ["exact-1", "news-1"]);
});
