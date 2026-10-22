// Tests for the report's media wording. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { claimsBasisNote, noFlagText } from "./mediaFacts";

const result = (label: string, extra: { is_fallback?: boolean; media_check_only?: boolean } = {}) =>
  ({ ...extra, data: { overall_verdict: { verdict_label: label } } }) as any;

test("a media check never says what the text was rated", () => {
  const check = noFlagText(result("Unverified", { media_check_only: true }));
  assert.equal(check.badge, "Media check");
  assert.doesNotMatch(check.summary, /Rated|overall/);
  assert.match(noFlagText(result("Unverified")).summary, /^Rated Unverified overall\./);
  assert.equal(noFlagText(result("Supported")).badge, "Accurate");
  assert.equal(noFlagText(result("Opinion")).badge, "Opinion");
  assert.equal(noFlagText(result("Unverified", { is_fallback: true, media_check_only: true })).badge, "Not checked");
});

test("the verdict's basis names the media its claims were found in", () => {
  assert.equal(claimsBasisNote(undefined), "Rated on the claims made in the video");
  assert.equal(claimsBasisNote("image"), "Rated on the claims made in the image");
  assert.equal(claimsBasisNote("audio"), "Rated on the claims made in the audio file");
});
