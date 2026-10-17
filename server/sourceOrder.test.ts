// Tests for the order sources are shown to a model in. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { orderSources, SourceType } from "./sourceOrder";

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
