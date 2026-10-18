// Tests for the in-memory search cache. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { createSearchCache, normalizeQuery, searchCacheKey } from "./searchCache";

test("normalizeQuery ignores case, spacing, letter forms and outer punctuation", () => {
  assert.equal(normalizeQuery('  "Dam  Opens  To Traffic?" '), "dam opens to traffic");
  assert.equal(normalizeQuery("ＤＡＭ opens"), "dam opens");
  assert.notEqual(normalizeQuery("dam opens"), normalizeQuery("dam closes"));
});

test("the key separates providers and options that change the answer, in any order", () => {
  const a = searchCacheKey("Tavily", "Dam opens", { maxResults: 10, news: { timeRange: "week" } });
  assert.equal(a, searchCacheKey("Tavily", "dam  opens ", { news: { timeRange: "week" }, maxResults: 10 }));
  assert.notEqual(a, searchCacheKey("SerpAPI", "dam opens", { maxResults: 10, news: { timeRange: "week" } }));
  assert.notEqual(a, searchCacheKey("Tavily", "dam opens", { maxResults: 10 }));
});

test("a stored answer comes back within 24 hours, and not after", () => {
  let now = 0;
  const cache = createSearchCache({}, () => now);
  cache.set("k", { results: [{ url: "https://valleytimes.example/a" }] });
  now = 23 * 60 * 60_000;
  assert.deepEqual(cache.get("k"), { results: [{ url: "https://valleytimes.example/a" }] });
  now = 24 * 60 * 60_000;
  assert.equal(cache.get("k"), undefined);
  assert.equal(cache.size(), 0);
});

test("a hit is a copy: changing it does not change the cache", () => {
  const cache = createSearchCache();
  cache.set("k", { results: [{ title: "Dam opens" }] });
  const first = cache.get<{ results: Array<{ title: string; page_excerpt?: string }> }>("k")!;
  first.results[0].page_excerpt = "added by a caller";
  assert.deepEqual(cache.get("k"), { results: [{ title: "Dam opens" }] });
});

test("the least recently used entries go first when the entry or byte cap is passed", () => {
  const cache = createSearchCache({ maxEntries: 2 });
  cache.set("a", 1);
  cache.set("b", 2);
  cache.get("a");
  cache.set("c", 3);
  assert.equal(cache.get("b"), undefined);
  assert.equal(cache.get("a"), 1);
  assert.equal(cache.get("c"), 3);

  const small = createSearchCache({ maxBytes: 100 });
  small.set("x", "a".repeat(30));
  small.set("y", "b".repeat(30));
  assert.equal(small.get("x"), undefined);
  assert.equal(small.get("y"), "b".repeat(30));
  assert.ok(small.bytes() <= 100);
  // One answer larger than the whole cap is not stored
  small.set("z", "c".repeat(200));
  assert.equal(small.get("z"), undefined);
  assert.equal(small.get("y"), "b".repeat(30));
});
