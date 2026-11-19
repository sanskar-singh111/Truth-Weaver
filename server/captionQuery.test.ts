// Tests for the caption query (a post's own words as a search query). Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { captionQueryText, captionResultsToAdd, quotesCaption } from "./captionQuery";

test("takes out links, handles and hashtags, and trims punctuation from each word", () => {
  assert.equal(
    captionQueryText(`"Look at this," says @someone — the bridge in Lakeview fell today!! #breaking https://t.co/abc123 pic.twitter.com/xyz`),
    "Look at this says the bridge in Lakeview fell today"
  );
  assert.equal(captionQueryText("www.example.com/story Flooded street, the river rose overnight 🌊🌊"), "Flooded street the river rose overnight");
});

test("keeps Devanagari words whole, vowel signs included, and drops the danda", () => {
  assert.equal(captionQueryText("नदी का पानी गाँव में घुस गया। #बाढ़ @handle"), "नदी का पानी गाँव में घुस गया");
});

test("cuts to the first 15 words", () => {
  const words = Array.from({ length: 20 }, (_, i) => `word${i + 1}`);
  assert.equal(captionQueryText(words.join(" ")), words.slice(0, 15).join(" "));
});

test("gives null when fewer than three words are left", () => {
  assert.equal(captionQueryText("#tag @user https://example.com"), null);
  assert.equal(captionQueryText("Wow!! 😮 #viral"), null);
  assert.equal(captionQueryText("Just two"), null);
});

test("a result quotes the caption when it has four of its words in a row", () => {
  const caption = "the bridge in Lakeview fell today after the storm";
  assert.equal(quotesCaption('Fact check: posts claiming "The bridge in Lakeview fell today" share an old clip', caption), true);
  assert.equal(quotesCaption("Old clip of a bridge falling is not from Lakeview", caption), false);
  // Whole words only, and a caption of three words must appear whole
  assert.equal(quotesCaption("bridges in Lakeview fell", "bridge in Lakeview fell"), false);
  assert.equal(quotesCaption("Is the river rising? No.", "the river rising"), true);
  assert.equal(quotesCaption("نهر يفيض في المدينة القديمة اليوم", "نهر يفيض في المدينة"), true);
});

test("caption-search results are added only when they quote the post or pass the relevance check", () => {
  const results = [
    { url: "https://factchecker.example/a", quotes: true, relevant: false },
    { url: "https://factchecker.example/b", quotes: false, relevant: true },
    { url: "https://factchecker.example/c", quotes: false, relevant: false },
  ];
  const { kept, dropped } = captionResultsToAdd(results, (r) => r.quotes, (r) => r.relevant);
  assert.deepEqual(kept.map((r) => r.url), ["https://factchecker.example/a", "https://factchecker.example/b"]);
  assert.deepEqual(dropped.map((r) => r.url), ["https://factchecker.example/c"]);
});
