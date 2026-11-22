// Tests for the report's media wording. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { claimsBasisNote, imageTextNote, noFlagText, POST_NOT_READ_LABEL, verdictDisplayLabel } from "./mediaFacts";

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

test("an image's notes say claims were picked from its text only when some were", () => {
  assert.equal(imageTextNote(9, { claims: [{}, {}], claim_picker: "Groq (openai/gpt-oss-20b)" }), "with 9 lines of its text, which the claims below were picked from.");
  assert.equal(imageTextNote(9, { claims: [], claim_picker: null }), "with 9 lines of its text. No claims were picked from it: the reason is under \u201CClaims made in the image\u201D.");
  assert.equal(imageTextNote(1, null), "with 1 line of its text. No claims were picked from it: the reason is under \u201CClaims made in the image\u201D.");
  assert.equal(imageTextNote(4, { claims: [{}], claim_picker: null }), "with 4 lines of its text. No model picked claims from it: only who says what in it is checked below.");
  assert.equal(imageTextNote(0, null), "and no text could be read in it.");
});

test("a result whose post could not be read is labelled so, not with a verdict", () => {
  const notRead = { is_fallback: true, fallback_reason: "post_unavailable", data: { overall_verdict: { verdict_label: "Unverified" } } } as any;
  assert.equal(verdictDisplayLabel(notRead), POST_NOT_READ_LABEL);
  assert.equal(verdictDisplayLabel({ ...notRead, fallback_reason: "no_evidence" }), "Not checked");
  assert.equal(verdictDisplayLabel(result("Contradicted")), "Contradicted");
});
