// Tests for the report's reverse image search line. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { NOT_CHECKED_SAME, lensSummary } from "./lensSummary";
import type { ReverseImage } from "../types/verification";

const base: ReverseImage = { status: "found", reason: null, engine: "SerpAPI google_lens (exact_matches)", image_url: null, matches: 120, note: "" };

test("the line counts similar images, says they were not checked, and never calls them exact", () => {
  assert.equal(lensSummary(base), "120 similar images found by Google Lens. Not checked to be the same image.");
  assert.equal(lensSummary({ ...base, matches: 1 }), "1 similar image found by Google Lens. Not checked to be the same image.");
  assert.doesNotMatch(lensSummary(base), /exact/i);
  assert.equal(NOT_CHECKED_SAME, "Not checked to be the same image.");
  assert.equal(lensSummary({ ...base, status: "no_matches", matches: 0 }), "No similar image was found by Google Lens.");
  assert.match(lensSummary({ ...base, status: "skipped", reason: "No key." }), /^Not searched: No key\./);
});

test("a result saved with an earliest dated match shows no date and no match", () => {
  const saved = {
    ...base,
    status: "no_dated_match",
    earliest: { title: "Old page", link: "https://a.example/old", source: "A", date_text: "Jun 1, 2015", date: "2015-06-01", approximate: false },
  } as unknown as ReverseImage;
  const line = lensSummary(saved);
  assert.equal(line, "120 similar images found by Google Lens. Not checked to be the same image.");
  assert.doesNotMatch(line, /2015|Old page|earliest/i);
});
