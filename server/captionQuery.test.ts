// Tests for the caption query (a post's own words as a search query). Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { captionQueryText } from "./captionQuery";

test("takes out links, handles and hashtags, and trims punctuation from each word", () => {
  assert.equal(
    captionQueryText(`"Look at this," says @someone — the bridge in Lakeview fell today!! #breaking https://t.co/abc123 pic.twitter.com/xyz`),
    "Look at this says the bridge in Lakeview fell today"
  );
  assert.equal(captionQueryText("www.example.com/story Flooded street, river burst its banks 🌊🌊"), "Flooded street river burst its banks");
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
