// Tests for the evidence rule. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { atomicConsistency, canTieMedia, citedSourceNumbers, evidenceRuleBreach, mediaTieBreach, mentionsMedia } from "./evidenceRule";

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

test("media rule: a Supported post with media needs a source that can tie the media to the event", () => {
  const tied = (n: unknown) => ({ overall_verdict: { verdict_label: "Supported" }, media_tied_by: n });
  const canTie = (n: number) => n === 2;
  assert.equal(mediaTieBreach("Supported", tied(2), true, canTie), null);
  // No source named, a source that cannot tie it, or something that is not a number
  assert.deepEqual(mediaTieBreach("Supported", tied(0), true, canTie), { kind: "media_not_tied", named: null });
  assert.deepEqual(mediaTieBreach("Supported", {}, true, canTie), { kind: "media_not_tied", named: null });
  assert.deepEqual(mediaTieBreach("Supported", tied(1), true, canTie), { kind: "media_not_tied", named: 1 });
  assert.deepEqual(mediaTieBreach("Supported", tied("x"), true, canTie), { kind: "media_not_tied", named: null });
});

test("media rule: only Supported verdicts of posts that present media are checked", () => {
  assert.equal(mediaTieBreach("Contradicted", { media_tied_by: 0 }, true, () => false), null);
  assert.equal(mediaTieBreach("Unverified", { media_tied_by: 0 }, true, () => false), null);
  assert.equal(mediaTieBreach("Supported", { media_tied_by: 0 }, false, () => false), null);
});

test("a source ties the media only when it is about the claim and mentions the media or quotes the post", () => {
  const flood = "Floodwater reached the market in Lakeview on Monday, officials said.";
  const footage = "Footage of floodwater in the Lakeview market was filmed on Monday, the city confirmed.";
  assert.equal(canTieMedia({ text: footage, aboutClaim: true, quotesPost: false }), true);
  // About the event, but says nothing of any image or video
  assert.equal(canTieMedia({ text: flood, aboutClaim: true, quotesPost: false }), false);
  // Quotes the post, about the claim
  assert.equal(canTieMedia({ text: flood, aboutClaim: true, quotesPost: true }), true);
  // Mentions a video, but is not about the claim
  assert.equal(canTieMedia({ text: "A video of a parade in another town", aboutClaim: false, quotesPost: false }), false);
  // Other languages, whole words only
  assert.equal(mentionsMedia("बाज़ार में पानी का वीडियो सोमवार का है"), true);
  assert.equal(mentionsMedia("المقطع يظهر السوق يوم الاثنين"), true);
  assert.equal(mentionsMedia("The videographer's union met"), false);
});

test("atomic consistency: Supported only when every rated sub-claim is Supported", () => {
  const claims = (...verdicts: string[]) => verdicts.map((verdict, i) => ({ claim_id: `c${i + 1}`, verdict }));
  assert.equal(atomicConsistency("Supported", claims("Supported", "Supported")), null);
  // A true part with a false or misleading part is Mixed
  assert.deepEqual(atomicConsistency("Supported", claims("Supported", "Contradicted")), { label: "Mixed", verdicts: ["Supported", "Contradicted"] });
  assert.deepEqual(atomicConsistency("Supported", claims("Supported", "Misleading")), { label: "Mixed", verdicts: ["Supported", "Misleading"] });
  // A true part with an unchecked part, or no true part at all, is Unverified
  assert.deepEqual(atomicConsistency("Supported", claims("Supported", "Unverified")), { label: "Unverified", verdicts: ["Supported", "Unverified"] });
  assert.deepEqual(atomicConsistency("Supported", claims("Contradicted")), { label: "Unverified", verdicts: ["Contradicted"] });
  // Opinion parts and unknown labels are left out; no rated parts means nothing to check
  assert.equal(atomicConsistency("Supported", claims("Supported", "Opinion")), null);
  assert.equal(atomicConsistency("Supported", claims("Opinion", "Probably")), null);
  assert.equal(atomicConsistency("Supported", []), null);
  assert.equal(atomicConsistency("Supported", undefined), null);
  // Only an overall Supported is checked
  assert.equal(atomicConsistency("Mixed", claims("Supported", "Contradicted")), null);
  assert.equal(atomicConsistency("Contradicted", claims("Supported")), null);
});
