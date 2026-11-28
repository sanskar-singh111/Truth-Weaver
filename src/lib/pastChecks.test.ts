// Tests for comparing a new check with the results saved in the browser. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { VerificationResult } from "../types/verification";
import { comparableWords, findPastCheck, pastCheckLine, wordOverlap, uploadedFileSha256 } from "./pastChecks";

function saved(fingerprint: string, claim: string | null, extra: Partial<VerificationResult> = {}): VerificationResult {
  return {
    fingerprint,
    status: "completed",
    submitted_claim: claim,
    is_video: false,
    engine_used: "test",
    duration_seconds: 1,
    sources: [],
    data: { overall_verdict: { verdict_label: "Supported" } as any, scores: {} as any },
    ...extra,
  } as VerificationResult;
}

test("words are compared in lower case, without punctuation, and each link is one word", () => {
  assert.deepEqual(comparableWords("The Bridge, opened  in 2024!"), ["the", "bridge", "opened", "in", "2024"]);
  assert.deepEqual(comparableWords("See https://www.example.com/a/b?x=1 now"), ["see", "now", "example.com/a/b"]);
  assert.deepEqual(comparableWords(null), []);
});

test("overlap counts shared words, and a very short text matches only when every word does", () => {
  assert.equal(wordOverlap(["a", "b", "c", "d"], ["a", "b", "c", "d"]), 1);
  assert.equal(wordOverlap(["a", "b", "c", "d"], ["a", "b", "c", "e"]), 0.75);
  assert.equal(wordOverlap(["x.com/u/status/1"], ["x.com/u/status/1"]), 1);
  assert.equal(wordOverlap(["x.com/u/status/1"], ["x.com/u/status/2"]), 0);
  assert.equal(wordOverlap(["one", "two"], ["one", "three"]), 0);
  assert.equal(wordOverlap([], ["a"]), 0);
});

test("a nearly identical claim is the same claim, a partly shared one is related, others are not matched", () => {
  const claim = "The city council approved a new bridge over the river in March 2024 after a long public debate";
  const history = [
    saved("old-1", "Weather forecast says heavy rain is expected across the northern districts tomorrow"),
    saved("old-2", claim.replace("long", "lengthy")),
  ];
  const same = findPastCheck(saved("new", claim), history);
  assert.equal(same?.kind, "same");
  assert.equal(same?.by, "text");
  assert.equal(same?.result.fingerprint, "old-2");

  const related = findPastCheck(saved("new", "The city council approved a new bridge over the river last year"), history);
  assert.equal(related?.kind, "related");

  assert.equal(findPastCheck(saved("new", "A completely different statement about football scores tonight"), history), null);
});

test("the same uploaded file is the same check whatever text came with it, and the result itself is never matched", () => {
  const withFile = (fp: string, claim: string | null, sha: string) =>
    saved(fp, claim, { backend_img_data: { sha256: sha } } as Partial<VerificationResult>);
  const history = [withFile("old", "first text here about it", "abc"), saved("other", "nothing alike at all in this")];
  const match = findPastCheck(withFile("new", null, "abc"), history);
  assert.equal(match?.by, "file");
  assert.equal(match?.kind, "same");
  assert.equal(uploadedFileSha256(history[0]), "abc");
  assert.equal(findPastCheck(withFile("old", "first text here about it", "abc"), history), null);
  assert.equal(findPastCheck(withFile("new", null, "def"), history), null);
});

test("the most overlapping saved result is picked, and the newest among equals", () => {
  const claim = "Officials said the new metro line will open to passengers in December this year";
  const history = [
    saved("newest", claim),
    saved("older", claim),
    saved("partial", "Officials said the new metro line will open soon"),
  ];
  assert.equal(findPastCheck(saved("new", claim), history)?.result.fingerprint, "newest");
});

test("a posted link is compared too when the text left it out", () => {
  const post = (fp: string, url: string) => saved(fp, "", { social_context: { post_url: url } });
  const history = [post("old", "https://x.com/someone/status/123")];
  assert.equal(findPastCheck(post("new", "https://x.com/someone/status/123?s=20"), history)?.kind, "same");
  assert.equal(findPastCheck(post("new", "https://x.com/someone/status/456"), history), null);
});

test("the card names the date and the verdict, or says earlier when no date was saved", () => {
  const match = { kind: "related" as const, by: "text" as const, overlap: 0.7, result: saved("old", "x", { checked_at: "2026-11-02T10:00:00Z" }) };
  assert.equal(pastCheckLine(match, "en-GB"), "You checked something similar on 2 Nov 2026: Supported");
  assert.equal(pastCheckLine({ ...match, kind: "same", by: "file", result: saved("old", "x") }), "You checked the same file earlier: Supported");
  assert.equal(pastCheckLine({ ...match, kind: "same", result: saved("old", "x", { is_fallback: true }) }), "You checked the same claim earlier: Not checked");
});
