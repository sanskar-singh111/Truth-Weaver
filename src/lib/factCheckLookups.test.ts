import { test } from "node:test";
import assert from "node:assert/strict";
import { countClaimLookups, describeClaimLookups, otherFactChecksLines, unlookedClaimsText } from "./factCheckLookups";

test("the lookups sent for a video's claims are counted, with the entries they returned", () => {
  const claims = [
    { fact_check: { status: "none_found", hits: 0 } },
    { fact_check: { status: "found", hits: 2 } },
    { fact_check: { status: "error", hits: 0 } },
    { fact_check: null },
    { fact_check: { status: "not_configured", hits: 0 } },
    {},
  ];
  const count = countClaimLookups(claims);
  assert.deepEqual(count, { lookups: 3, answered: 2, failed: 1, entries: 2 });
  assert.equal(describeClaimLookups(count!), "2 entries from 3 lookups of the video's claims (1 failed)");
  assert.equal(describeClaimLookups({ lookups: 1, answered: 1, failed: 0, entries: 1 }), "1 entry from 1 lookup of the video's claims");
  assert.equal(describeClaimLookups({ lookups: 2, answered: 2, failed: 0, entries: 0 }, "audio file"), "0 entries from 2 lookups of the audio file's claims");
});

test("no lookup sent is null, not zero", () => {
  assert.equal(countClaimLookups(undefined), null);
  assert.equal(countClaimLookups([]), null);
  assert.equal(countClaimLookups([{ fact_check: { status: "not_configured", hits: 0 } }]), null);
});

test("claims that exist but were not looked up are said so, never called a request with no text", () => {
  assert.equal(unlookedClaimsText([]), null);
  assert.equal(unlookedClaimsText([{ fact_check: { status: "found", hits: 1 } }, {}], "image"), null);
  assert.equal(
    unlookedClaimsText([{ fact_check: null }, {}], "image"),
    "No lookup for the post as a whole, which had no text, and none of the image's 2 claims was looked up on its own."
  );
  assert.equal(
    unlookedClaimsText([{ fact_check: { status: "not_configured", hits: 0 } }], "image"),
    "No lookup for the post as a whole, which had no text, and none of the image's 1 claim was looked up on its own: the Fact Check API is not configured on this server."
  );
});

test("the other fact-checks are counted by where each came from", () => {
  const api = { found_by: undefined };
  const media = { found_by: "media_fact_check_search" };
  assert.deepEqual(otherFactChecksLines([api, media, media, media, media, media], true), [
    "1 returned by Google's Fact Check API that the answering model did not judge to review this claim.",
    "5 found by a search of fact-checkers' sites for this media are about a different or earlier event, so they are listed here and not used as a source.",
  ]);
  assert.deepEqual(otherFactChecksLines([media], true), [
    "1 found by a search of fact-checkers' sites for this media is about a different or earlier event, so it is listed here and not used as a source.",
  ]);
  assert.deepEqual(otherFactChecksLines([api, api], false), ["2 returned by Google's Fact Check API by keyword search. No model checked which of them review this claim."]);
  assert.deepEqual(otherFactChecksLines([], true), []);
});

test("fact-checkers' pages Google Lens matched are counted on their own, and never as sources", () => {
  const lens = { found_by: "reverse_image_search" };
  const media = { found_by: "media_fact_check_search" };
  assert.deepEqual(otherFactChecksLines([lens], true), [
    "1 page of fact-checkers matched by Google Lens, whose matches can be loose: it is listed here and not used as a source.",
  ]);
  const lines = otherFactChecksLines([lens, lens, media], false);
  assert.equal(lines.length, 2);
  assert.equal(lines[1], "2 pages of fact-checkers matched by Google Lens, whose matches can be loose: they are listed here and not used as a source.");
  assert.ok(!lines.some((l) => /Fact Check API/.test(l)));
});
