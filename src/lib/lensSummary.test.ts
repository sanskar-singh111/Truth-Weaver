// Tests for the report's reverse image search line. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { NONE_CHECKED_SAME, lensSummary } from "./lensSummary";
import type { ReverseImage } from "../types/verification";

const base: ReverseImage = { status: "found", reason: null, engine: "SerpAPI google_lens (exact_matches)", image_url: null, matches: 120, earliest: null, note: "" };
const match = { title: "A page", link: "https://example.org/a", source: "Example", date_text: "Mar 3, 2021", date: "2021-03-03", approximate: false };

test("the count is of similar images, never of exact matches", () => {
  const s = lensSummary({ ...base, status: "no_dated_match" });
  assert.equal(s.count, "120 similar images found by Google Lens.");
  assert.doesNotMatch(s.count, /exact/i);
  assert.equal(lensSummary({ ...base, matches: 1, status: "no_dated_match" }).count, "1 similar image found by Google Lens.");
  assert.equal(lensSummary({ ...base, matches: 0, status: "no_matches" }).count, "No similar image was found by Google Lens.");
  assert.match(lensSummary({ ...base, status: "skipped", reason: "No key." }).count, /^Not searched: No key\./);
});

test("an earliest match is shown with its date only when it was checked to be the same image", () => {
  const same = lensSummary({ ...base, earliest: { ...match, same_image: true, distance: 2 }, same_image_checked: 10, same_image_found: 3 });
  assert.equal(same.earliest?.date, "2021-03-03");
  assert.equal(same.noSameImage, null);
  // Not checked (a result saved before the check), or checked and another picture: no date
  for (const earliest of [match, { ...match, same_image: false }]) {
    const s = lensSummary({ ...base, earliest });
    assert.equal(s.earliest, null);
    assert.equal(s.noSameImage, NONE_CHECKED_SAME);
  }
  assert.equal(NONE_CHECKED_SAME, "None was checked to be the same image.");
  // Same images found, none dated
  assert.match(lensSummary({ ...base, status: "no_dated_match", same_image_found: 2 }).noSameImage ?? "", /has a date/);
});
