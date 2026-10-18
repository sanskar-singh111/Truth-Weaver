// Tests for the evidence rule. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { citedSourceNumbers, evidenceRuleBreach, mediaTieBreach } from "./evidenceRule";

const citations = [
  { number: 1, source_type: "social media" },
  { number: 2, source_type: "news" },
  { number: 3, source_type: "social media" },
];

const answer = (takeaway: string, keyPoints: string[] = []) => ({
  overall_verdict: { verdict_label: "Contradicted", takeaway },
  key_points: keyPoints,
});

test("citation numbers are read from every text field, single and grouped", () => {
  const data = {
    overall_verdict: { takeaway: "A [1] and B [2, 4]." },
    key_points: ["C [5]"],
    atomic_claims: [{ reasoning: "D [6]" }],
    text_audit: { incorrect_segments: [{ issue: "E [7]" }] },
  };
  assert.deepEqual([...citedSourceNumbers(data)].sort((a, b) => a - b), [1, 2, 4, 5, 6, 7]);
});

test("a decisive verdict resting only on what the video frames show is a breach", () => {
  const data = answer("The video's frames show a crowd on a street, not what the post claims.");
  assert.deepEqual(evidenceRuleBreach("Contradicted", data, citations), { kind: "nothing_cited" });
});

test("a decisive verdict citing only social media is a breach", () => {
  const data = answer("The frames show a crowd [1], as another post says [3].");
  assert.deepEqual(evidenceRuleBreach("Misleading", data, citations), { kind: "only_social", cited: [1, 3] });
});

test("a decisive verdict citing a news source passes, whatever the media showed", () => {
  const data = answer("The frames show a crowd; a report dates the gathering to a year earlier [2].");
  assert.equal(evidenceRuleBreach("Contradicted", data, citations), null);
});

test("with no sources given, a decisive verdict is a breach", () => {
  assert.deepEqual(evidenceRuleBreach("Supported", answer("The image shows the event."), []), { kind: "no_sources" });
});

test("Unverified and Opinion are never breaches", () => {
  const data = answer("The video's frames show a crowd.");
  assert.equal(evidenceRuleBreach("Unverified", data, citations), null);
  assert.equal(evidenceRuleBreach("Opinion", data, citations), null);
});

test("media rule: a Supported post with media needs a numbered source, not social media, that ties the media to the event", () => {
  const tied = (n: unknown) => ({ overall_verdict: { verdict_label: "Supported" }, media_tied_by: n });
  // Source 2 (news) says the footage is from the event
  assert.equal(mediaTieBreach("Supported", tied(2), citations, true), null);
  // No source ties it: reports that the flood happened are not enough
  assert.deepEqual(mediaTieBreach("Supported", tied(0), citations, true), { kind: "media_not_tied", named: null });
  assert.deepEqual(mediaTieBreach("Supported", {}, citations, true), { kind: "media_not_tied", named: null });
  // A social media post, or a number that was never given, does not count
  assert.deepEqual(mediaTieBreach("Supported", tied(1), citations, true), { kind: "media_not_tied", named: 1 });
  assert.deepEqual(mediaTieBreach("Supported", tied(9), citations, true), { kind: "media_not_tied", named: 9 });
  assert.deepEqual(mediaTieBreach("Supported", tied("x"), citations, true), { kind: "media_not_tied", named: null });
});

test("media rule: only Supported verdicts of posts that present media are checked", () => {
  assert.equal(mediaTieBreach("Contradicted", { media_tied_by: 0 }, citations, true), null);
  assert.equal(mediaTieBreach("Unverified", { media_tied_by: 0 }, citations, true), null);
  assert.equal(mediaTieBreach("Supported", { media_tied_by: 0 }, citations, false), null);
});
