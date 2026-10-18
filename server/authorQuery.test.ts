// Tests for keeping the posting account's name out of search queries. Run with: npm test
// The names and handles are made up for these tests.

import { test } from "node:test";
import assert from "node:assert/strict";
import { authorTerms, mentionsAuthor, removeTerms } from "./authorQuery";

test("authorTerms gives the display name without emoji or bracketed parts, and the handle", () => {
  assert.deepEqual(authorTerms({ name: "Kiran 🇮🇳", handle: "@KiranSpeaks" }), ["@KiranSpeaks", "KiranSpeaks", "Kiran"]);
  assert.deepEqual(authorTerms({ name: "Dr. Meera Rao (Official)", handle: null }), ["Dr. Meera Rao"]);
  assert.deepEqual(authorTerms({ name: "Arun Das | Party Worker" }), ["Arun Das"]);
  assert.deepEqual(authorTerms({ name: "🙂", handle: "ab" }), []);
});

test("removeTerms takes out whole words only, without case", () => {
  assert.equal(removeTerms("Kiran slide show October 2026", ["Kiran"]), "slide show October 2026");
  assert.equal(removeTerms("kiran's slide show", ["Kiran"]), "slide show");
  // A longer word that starts with the name stays
  assert.equal(removeTerms("Kirana store prices", ["Kiran"]), "Kirana store prices");
  assert.equal(removeTerms("@KiranSpeaks video on dams", ["@KiranSpeaks", "KiranSpeaks"]), "video on dams");
  assert.equal(removeTerms("Dr. Meera Rao award", ["Dr. Meera Rao"]), "award");
});

test("mentionsAuthor is true only when a text names the author", () => {
  const author = { name: "Kiran", handle: "@KiranSpeaks" };
  assert.equal(mentionsAuthor(["10/10 for the person who made that slide show"], author), false);
  assert.equal(mentionsAuthor(["Kiran was given the award", null], author), true);
  assert.equal(mentionsAuthor(["as @KiranSpeaks said yesterday"], author), true);
});
