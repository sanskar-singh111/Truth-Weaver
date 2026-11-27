// Tests for the backup tiers' part-by-part check of a Supported, Contradicted or Misleading claim. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BACKUP_PARTS_NOTICE,
  QUOTE_MAX_WORDS,
  capQuote,
  MAX_QUOTES_PER_PART,
  VERIFY_INSTRUCTION,
  VERIFY_INPUT_MAX_TOKENS,
  VERIFY_OUTPUT_MAX_TOKENS,
  quoteForm,
  applyToAnswer,
  claimElements,
  finishCheck,
  prepareCheck,
  quoteInSource,
  readVerifyAnswer,
  ELLIPSIS_PIECE_MIN_WORDS,
  ellipsisPieces,
  QUOTE_LOG_CHARS,
  hasDenialWord,
  describeParts,
  checkedClaims,
  backupNotice,
  overallFailure,
  verifyInput,
  verifyModelOrder,
  type QuotedPart,
  type VerifyOutcome,
} from "./backupCheck";

const CLAIM = "The Dunmore council approved the Kestrel Bridge on the condition that no trucks will use it for five years.";
const SOURCE_1 = "The Dunmore council on Tuesday approved the Kestrel Bridge, a new crossing over the river.";
const SOURCE_2 = "Under the approval, no trucks will use the Kestrel Bridge for five years, the council said.";
const texts: Record<number, string> = { 1: SOURCE_1, 2: SOURCE_2 };
const sourceTexts = (n: number) => (texts[n] ? [texts[n]] : []);
const claims = [{ id: "overall", text: CLAIM }];

const fullParts: QuotedPart[] = [
  { claim: "overall", part: "The Dunmore council approved the Kestrel Bridge", source: 1, quote: "The Dunmore council on Tuesday approved the Kestrel Bridge", states: true },
  { claim: "overall", part: "on the condition that no trucks will use it", source: 2, quote: "Under the approval, no trucks will use the Kestrel Bridge", states: true },
  { claim: "overall", part: "for five years", source: 2, quote: "for five years, the council said", states: true },
];
const answered: VerifyOutcome = { kind: "answered", who: "Groq (verifier)" };
// The parts with the verifier's "no" on the ones at these indexes
const sayNo = (parts: QuotedPart[], ...indexes: number[]) => parts.map((p, i) => (indexes.includes(i) ? { ...p, states: false } : p));
const check = (claimList: typeof claims, parts: QuotedPart[], outcome: VerifyOutcome = answered, textsOf = sourceTexts) =>
  finishCheck("Tier 2 Groq", "model-a", prepareCheck(claimList, parts, textsOf), outcome);

test("a claim's conditions, durations, negations, quantifiers, numbers and names are each an element", () => {
  const kinds = claimElements(CLAIM).map((e) => `${e.kind}:${e.text}`);
  for (const expected of ["name:dunmore", "name:kestrel", "name:bridge", "number:5", "negation:negation", "condition:condition", "duration:year"]) {
    assert.ok(kinds.includes(expected), `${expected} in ${kinds.join(", ")}`);
  }
  const quantified = claimElements("Officials said they won't allow any vehicle on the road.").map((e) => `${e.kind}:${e.text}`);
  assert.ok(quantified.includes("negation:negation"));
  assert.ok(quantified.includes("quantifier:any"));
  // Links, hashtags and handles name no part
  assert.deepEqual(claimElements("Look at this #Breaking @SomeAccount https://example.com/x").map((e) => e.kind), []);
});

test("a quote counts only when it is in its source word for word, case and spacing aside", () => {
  assert.ok(quoteInSource("the dunmore  COUNCIL on tuesday approved", [SOURCE_1]));
  assert.ok(quoteInSource("“no trucks will use the Kestrel Bridge…”", [SOURCE_2]));
  assert.ok(!quoteInSource("The council approved the bridge", [SOURCE_1]));
  assert.ok(!quoteInSource("approved", [SOURCE_1]));
  assert.ok(!quoteInSource("", [SOURCE_1]));
});

test("a claim passes when every part is quoted from its source, covers every element and the verifier says yes", () => {
  const result = check(claims, fullParts);
  assert.equal(result.allOk, true);
  assert.equal(result.claims[0].parts, 3);
  assert.equal(result.verifier, "Groq (verifier)");
});

test("the verifier's no or a failed verify call leaves the claim unshown", () => {
  assert.equal(check(claims, sayNo(fullParts, 2)).allOk, false);
  assert.match(check(claims, sayNo(fullParts, 2)).claims[0].why ?? "", /verifier said its quotes do not state part "for five years"/);
  // No "states" at all counts as no
  assert.equal(check(claims, fullParts.map(({ states, ...p }) => p)).allOk, false);
  for (const why of ["HTTP 429", "timed out after 15s", "its answer was not the JSON asked for"]) {
    const failed = check(claims, fullParts, { kind: "failed", why, who: "Groq (verifier)" });
    assert.equal(failed.allOk, false);
    assert.ok(failed.claims.every((c) => !c.ok && (c.why ?? "").includes(why)));
  }
});

test("a condition, duration or name no part states leaves the claim unshown, even when every quote is good", () => {
  const result = check(claims, [fullParts[0], fullParts[2]]);
  assert.equal(result.allOk, false);
  assert.match(result.claims[0].why ?? "", /negation|condition/);
  assert.equal(check(claims, [fullParts[0], fullParts[1]]).allOk, false);
  // An element counts only in a part that passed: one the verifier said no to does not show it
  assert.equal(check(claims, sayNo(fullParts, 1)).claims[0].ok, false);
});

test("a missing quote, a quote not in its source, or no numbered source fails the part, whatever the verifier said", () => {
  for (const bad of [
    { ...fullParts[1], quote: "" },
    { ...fullParts[1], quote: "trucks are banned from the bridge" },
    { ...fullParts[1], source: 9 },
    { ...fullParts[1], source: null },
  ]) {
    const prepared = prepareCheck(claims, [fullParts[0], bad, fullParts[2]], sourceTexts);
    assert.deepEqual(prepared.parts.map((row) => row.failed === null), [true, false, true]);
    assert.equal(finishCheck("t", "m", prepared, answered).allOk, false);
  }
  assert.equal(check(claims, []).claims[0].why, "no part was listed with a quote");
});

test("a part listed under another claim's id belongs to that claim only; one with no known id to all", () => {
  const two = [...claims, { id: "c1", text: "The Dunmore council approved the Kestrel Bridge" }];
  const parts = [...fullParts, { claim: "c1", part: "The Dunmore council approved the Kestrel Bridge", source: 1, quote: "made-up words", states: true }];
  const result = check(two, parts);
  assert.equal(result.claims.find((c) => c.id === "c1")?.ok, false);
  assert.equal(result.claims.find((c) => c.id === "overall")?.ok, true);
  assert.equal(result.allOk, false);
  const unknown = check(two, [...fullParts, { ...parts[3], claim: "zz" }]);
  assert.ok(unknown.claims.every((c) => !c.ok));
});

test("the verifier's answer is read claim by claim, and anything but the JSON asked for is no answer", () => {
  const text =
    'Here: {"claims": [{"claim": "overall", "parts": [' +
    '{"part": "council approved the bridge", "quotes": [{"source": 1, "quote": "approved the Kestrel Bridge"}], "states": "YES"},' +
    '{"part": "for five years", "quotes": [{"source": "[2]", "quote": "for five years"}, "the council said"], "states": "no"},' +
    '{"part": ""}]}, {"claim": "c1", "parts": [{"part": "no trucks", "quotes": [], "states": "no"}]}, {"claim": "c2"}]}';
  const parts = readVerifyAnswer(text);
  assert.ok(parts);
  assert.deepEqual(
    parts!.map((p) => [p.claim, p.part, p.states, p.quotes]),
    [
      ["overall", "council approved the bridge", true, [{ source: 1, text: "approved the Kestrel Bridge" }]],
      ["overall", "for five years", false, [{ source: 2, text: "for five years" }, { source: null, text: "the council said" }]],
      ["c1", "no trucks", false, []],
    ]
  );
  assert.equal(readVerifyAnswer("not json"), null);
  assert.equal(readVerifyAnswer('{"answers": []}'), null);
  assert.equal(readVerifyAnswer('{"claims": [{"claim": "overall", "parts": [{"part": "x"'), null);
});

test("the verify call goes to another backup model: the preferred one unless it answered, never a skipped one", () => {
  const models = ["model-a", "model-b", "model-c"];
  assert.deepEqual(verifyModelOrder(models, "model-a", "model-b"), ["model-b", "model-c"]);
  assert.deepEqual(verifyModelOrder(models, "model-b", "model-b"), ["model-a", "model-c"]);
  // A video-claim prompt skips what its answer skipped
  assert.deepEqual(verifyModelOrder(models, "model-b", "model-b", ["model-a"]), ["model-c"]);
  assert.deepEqual(verifyModelOrder(models, "model-c", "model-b", ["model-a"]), ["model-b"]);
  // An answer from another provider: every model, the preferred first
  assert.deepEqual(verifyModelOrder(models, "", "model-b"), ["model-b", "model-a", "model-c"]);
  // When the preferred model answered, the one named to follow it goes first, then the rest
  assert.deepEqual(verifyModelOrder(models, "model-b", "model-b", [], "model-c"), ["model-c", "model-a"]);
  assert.deepEqual(verifyModelOrder(models, "model-b", "model-b", ["model-a"], "model-c"), ["model-c"]);
  // It changes nothing when another model answered
  assert.deepEqual(verifyModelOrder(models, "model-a", "model-b", [], "model-c"), ["model-b", "model-c"]);
});

test("the verify input has the claims and the numbered sources, cut to fit its token cap", () => {
  const estimate = (t: string) => Math.ceil(t.length / 4);
  const small = verifyInput([{ id: "overall", text: CLAIM }, { id: "V1", text: "A video claim" }], [
    { n: 1, label: "Example News", text: SOURCE_1 },
    { n: 2, label: null, text: `  ${SOURCE_2}\n` },
    { n: 3, label: "Empty", text: " " },
  ], estimate);
  assert.ok(small);
  assert.equal(small!.cutTo, null);
  assert.equal(small!.sources, 2);
  assert.match(small!.input, /^CLAIMS:\n\[overall\] rated Supported: "The Dunmore council/);
  assert.match(small!.input, /\[V1\] rated Supported: "A video claim"/);
  assert.match(small!.input, new RegExp(`\\[1\\] Example News: ${SOURCE_1.slice(0, 30)}`));
  assert.match(small!.input, new RegExp(`\\[2\\] ${SOURCE_2.slice(0, 30)}`));
  assert.doesNotMatch(small!.input, /Empty/);
  // Long sources are cut to one length so that all of it fits
  const long = Array.from({ length: 6 }, (_v, i) => ({ n: i + 1, label: `Pub ${i + 1}`, text: `${SOURCE_1} `.repeat(30) }));
  const cut = verifyInput(claims, long, estimate);
  assert.ok(cut);
  assert.equal(cut!.sources, 6);
  assert.ok(cut!.cutTo !== null);
  assert.ok(estimate(VERIFY_INSTRUCTION + cut!.input) <= VERIFY_INPUT_MAX_TOKENS);
  // Nothing fits: no input
  assert.equal(verifyInput(claims, long, estimate, 10), null);
  assert.equal(VERIFY_INPUT_MAX_TOKENS, 3000);
  assert.equal(VERIFY_OUTPUT_MAX_TOKENS, 1_000);
});

test("the verify instruction asks for parts in the claim's language and exact quotes in the source's, with yes or no", () => {
  assert.match(VERIFY_INSTRUCTION, /each condition, duration, negation, number, name and place as a part of its own/);
  assert.match(VERIFY_INSTRUCTION, /in the claim's language/);
  assert.match(VERIFY_INSTRUCTION, /up to 3 quotes, each copied exactly from one numbered source, unchanged and in the source's language/);
  assert.match(VERIFY_INSTRUCTION, /at most 25/);
  assert.match(VERIFY_INSTRUCTION, /"states": "yes" \| "no"/);
  assert.match(VERIFY_INSTRUCTION, /"shows": "states" \| "contradicts" \| "context"/);
  // "states" says whether the quotes do what "shows" says: a contradicting quote gets "yes"
  assert.match(VERIFY_INSTRUCTION, /for "shows": "contradicts", "states" is "yes" when the quotes say the opposite of the part/);
});

test("the Supported claims of an answer are found, and the failed ones made Unverified with the notice", () => {
  const parsed: any = {
    overall_verdict: { verdict_label: "Supported" },
    atomic_claims: [
      { claim_id: "c1", claim_text: "The council approved the bridge", verdict: "Supported", reasoning: "Reported [1]." },
      { claim_id: "c2", claim_text: "Trucks are kept off it", verdict: "Unverified" },
    ],
    video_claims: [{ claim_id: "v1", verdict: "Supported" }],
  };
  const found = checkedClaims(parsed, CLAIM, (id) => (id === "V1" ? "A video claim" : null));
  assert.deepEqual(found.map((c) => c.id), ["overall", "c1", "V1"]);
  applyToAnswer(parsed, { tier: "t", model: "m", verifier: null, allOk: false, claims: [
    { id: "overall", text: CLAIM, verdict: "Supported", parts: 0, ok: false, why: "x" },
    { id: "c1", text: "", verdict: "Supported", parts: 1, ok: false, why: "x" },
    { id: "V1", text: "", verdict: "Supported", parts: 0, ok: true, why: null },
  ] });
  assert.equal(parsed.atomic_claims[0].verdict, "Unverified");
  assert.equal(parsed.atomic_claims[0].reasoning, `${BACKUP_PARTS_NOTICE} Reported [1].`);
  assert.equal(parsed.atomic_claims[1].verdict, "Unverified");
  assert.equal(parsed.video_claims[0].verdict, "Supported");
  // Nothing Supported, Contradicted or Misleading: nothing to check
  assert.deepEqual(checkedClaims({ overall_verdict: { verdict_label: "Unverified" } }, CLAIM, () => null), []);
});

test("a quote is checked on its first 25 words only", () => {
  assert.equal(QUOTE_MAX_WORDS, 25);
  const words = Array.from({ length: 30 }, (_v, i) => `word${i + 1}`);
  const source = `Intro. ${words.join(" ")} Outro.`;
  const longQuote = `"${words.join(" ")} and words the source does not have"`;
  assert.equal(capQuote(longQuote), words.slice(0, 25).join(" "));
  const prepared = prepareCheck([{ id: "overall", text: "A claim" }], [{ claim: "overall", part: "a part", source: 1, quote: longQuote, states: true }], (n) => (n === 1 ? [source] : []));
  assert.equal(prepared.parts[0].failed, null);
  // Changed words within the first 25 still fail
  const changed = prepareCheck([{ id: "overall", text: "A claim" }], [{ claim: "overall", part: "a part", source: 1, quote: `word1 wordX ${words.slice(2).join(" ")}`, states: true }], (n) => (n === 1 ? [source] : []));
  assert.notEqual(changed.parts[0].failed, null);
});

test("quotes and sources are compared after hyphens, dashes, quote marks and spaces are made one form", () => {
  const source = "Kota: A 16-year-old aspirant was injured \u2014 police said the \u201cclash\u201d began at 9\u00A0pm.";
  // A model's U+2011 non-breaking hyphens
  assert.ok(quoteInSource("A 16\u2011year\u2011old aspirant was injured", [source]));
  // Other dashes, the minus sign, curly and straight quote marks, other spaces, case
  assert.ok(quoteInSource("injured - police said the \"clash\" began", [source]));
  assert.ok(quoteInSource("injured \u2013 police said the \u2018clash\u2019 began".replace(/\u2018|\u2019/g, '"'), [source]));
  assert.ok(quoteInSource("BEGAN AT 9 PM", [source]));
  assert.ok(quoteInSource("a 16\u2212year\u2212old aspirant", [source]));
  // Invisible characters inside a word are left out on either side
  assert.ok(quoteInSource("as\u00ADpi\u200Brant was injured", [source]));
  assert.equal(quoteForm("A\u00A0B\u2009C\u3000D"), "a b c d");
  // Different words still fail
  assert.ok(!quoteInSource("A 16-year-old student was injured", [source]));
});

test("a part may be shown by up to three pieces of quotes, each checked on its own", () => {
  const source1 = "Police detained more than 700 people, including party leaders Asha Verne, Tomas Quill and Rina Bose, on Friday.";
  const source2 = "Among those held in the capital was Tomas Quill.";
  const texts = (n: number) => (n === 1 ? [source1] : n === 2 ? [source2] : []);
  const claim = [{ id: "overall", text: "More than 700 protesters, including Asha Verne and Tomas Quill, were detained" }];
  const parts = readVerifyAnswer(
    JSON.stringify({
      claims: [
        {
          claim: "overall",
          parts: [
            { part: "including Asha Verne and Tomas Quill", quotes: [{ source: 1, quote: "including party leaders Asha Verne" }, { source: 2, quote: "was Tomas Quill" }], states: "yes" },
            { part: "more than 700 were detained", quotes: [{ source: 1, quote: "Police detained more than 700 people" }], states: "yes" },
          ],
        },
      ],
    })
  )!;
  assert.deepEqual(parts[0].quotes, [{ source: 1, text: "including party leaders Asha Verne" }, { source: 2, text: "was Tomas Quill" }]);
  const prepared = prepareCheck(claim, parts, texts);
  assert.ok(prepared.parts.every((row) => row.failed === null));
  assert.equal(finishCheck("t", "m", prepared, answered).allOk, true);
  // One piece not word for word, or too short, fails the whole part
  for (const bad of ["including Asha Verne and Tomas Quill", "Quill"]) {
    const p = prepareCheck(claim, [{ ...parts[0], quotes: [parts[0].quotes![0], { source: 2, text: bad }] }], texts);
    assert.notEqual(p.parts[0].failed, null);
  }
  // More than three pieces fails it
  assert.equal(MAX_QUOTES_PER_PART, 3);
  const four = prepareCheck(claim, [{ ...parts[1], quotes: Array.from({ length: 4 }, () => ({ source: 1, text: "Police detained more than 700 people" })) }], texts);
  assert.match(four.parts[0].failed ?? "", /more than 3/);
});

test("each claim's elements are checked against one pool of every part that passed, whatever claim it was filed under", () => {
  const claimsHere = [
    { id: "overall", text: CLAIM },
    // A sub-claim with no parts of its own, all of whose elements the overall claim's parts show
    { id: "c1", text: "The Dunmore council approved the Kestrel Bridge" },
    // One with an element no part shows
    { id: "c2", text: "The Dunmore council approved the Kestrel Bridge for 12 years" },
    // One with nothing to check
    { id: "c3", text: "it was approved" },
  ];
  const result = check(claimsHere, fullParts);
  const ok = Object.fromEntries(result.claims.map((c) => [c.id, c.ok]));
  assert.deepEqual(ok, { overall: true, c1: true, c2: false, c3: false });
  assert.match(result.claims.find((c) => c.id === "c2")?.why ?? "", /number "12"/);
  assert.equal(result.claims.find((c) => c.id === "c1")?.parts, 0);
  // A part the verifier said no to still fails the claim it was filed under, even when others cover it
  const rejected = check(claimsHere.slice(0, 2), [...fullParts, { claim: "c1", part: "approved the bridge", source: 1, quote: "council on Tuesday approved the Kestrel Bridge", states: false }]);
  assert.equal(rejected.claims.find((c) => c.id === "c1")?.ok, false);
  // No part passed at all: nothing is shown
  const none = check(claimsHere.slice(0, 2), sayNo(fullParts, 0, 1, 2));
  assert.ok(none.claims.every((c) => !c.ok));
});

test("a part is written in the claim's language and its quote stays in the source's", () => {
  const claimHere = [{ id: "overall", text: "A body was found in a bedroom in Riverton" }];
  const hindiSource = "रिवरटन में एक घर के बेडरूम में शव मिला, पुलिस ने बताया।";
  const textsHere = (n: number) => (n === 1 ? [hindiSource] : []);
  const parts: QuotedPart[] = [{ claim: "overall", part: "a body was found in a bedroom in Riverton", source: 1, quote: "रिवरटन में एक घर के बेडरूम में शव मिला", states: true }];
  // The Hindi quote is in its Hindi source word for word; the English part carries the claim's place name
  assert.equal(check(claimHere, parts, answered, textsHere).allOk, true);
  // The verifier's no still fails it
  assert.equal(check(claimHere, sayNo(parts, 0), answered, textsHere).allOk, false);
  // A part that does not carry the place name in the claim's language does not show it
  assert.equal(check(claimHere, [{ ...parts[0], part: "रिवरटन में बेडरूम में शव मिला" }], answered, textsHere).allOk, false);
});

// ------------------------------------------------------------------------------
// Contradicted and Misleading
// ------------------------------------------------------------------------------

const C_CLAIM = "The Dunmore council approved the Kestrel Bridge for five years.";
const C_SOURCE_1 = "The Dunmore council approved the Kestrel Bridge on Tuesday.";
const C_SOURCE_2 = "The approval of the Kestrel Bridge runs for two years, not five years, the council said.";
const cTexts: Record<number, string> = { 1: C_SOURCE_1, 2: C_SOURCE_2 };
const cSourceTexts = (n: number) => (cTexts[n] ? [cTexts[n]] : []);
const contradictedParts: QuotedPart[] = [
  { claim: "overall", part: "The Dunmore council approved the Kestrel Bridge", source: 1, quote: "The Dunmore council approved the Kestrel Bridge", shows: "states", states: true },
  { claim: "overall", part: "for five years", source: 2, quote: "runs for two years, not five years", shows: "contradicts", relation: "opposite", states: true },
];

test("a backup answer's Contradicted and Misleading claims are checked with their verdicts; video claims only when Supported", () => {
  const parsed: any = {
    overall_verdict: { verdict_label: "Misleading" },
    atomic_claims: [
      { claim_id: "c1", claim_text: "One thing", verdict: "Contradicted" },
      { claim_id: "c2", claim_text: "Another thing", verdict: "Misleading" },
      { claim_id: "c3", claim_text: "A third", verdict: "Unverified" },
    ],
    video_claims: [{ claim_id: "V1", verdict: "Contradicted" }, { claim_id: "V2", verdict: "Supported" }],
  };
  const found = checkedClaims(parsed, C_CLAIM, (id) => `video claim ${id}`);
  assert.deepEqual(found.map((c) => `${c.id}:${c.verdict}`), ["overall:Misleading", "c1:Contradicted", "c2:Misleading", "V2:Supported"]);
});

test("the verify input names each claim's verdict", () => {
  const built = verifyInput([{ id: "overall", text: C_CLAIM, verdict: "Contradicted" }, { id: "c1", text: "x y" }], [{ n: 1, label: null, text: C_SOURCE_1 }], (t) => Math.ceil(t.length / 4));
  assert.match(built!.input, /\[overall\] rated Contradicted: "/);
  assert.match(built!.input, /\[c1\] rated Supported: "/);
});

test("a Contradicted claim passes when its parts are quoted word for word and one of them is contradicted", () => {
  const claimsHere = [{ id: "overall", text: C_CLAIM, verdict: "Contradicted" as const }];
  const ok = finishCheck("t", "m", prepareCheck(claimsHere, contradictedParts, cSourceTexts), answered);
  assert.equal(ok.allOk, true, ok.claims[0].why ?? "");
  // Every part merely stated: nothing shows the contradiction
  const noContradiction = finishCheck("t", "m", prepareCheck(claimsHere, contradictedParts.map((p) => ({ ...p, shows: "states" as const })), cSourceTexts), answered);
  assert.equal(noContradiction.allOk, false);
  assert.match(noContradiction.claims[0].why ?? "", /contradict/);
  // The contradicting quote is not in its source word for word
  const changed = finishCheck("t", "m", prepareCheck(claimsHere, [contradictedParts[0], { ...contradictedParts[1], quote: "runs for only two years" }], cSourceTexts), answered);
  assert.equal(changed.allOk, false);
  // The verifier's no
  assert.equal(finishCheck("t", "m", prepareCheck(claimsHere, sayNo(contradictedParts, 1), cSourceTexts), answered).allOk, false);
  // A contradicted part that carries none of the claim's elements is not about this claim
  const uncovered = finishCheck("t", "m", prepareCheck(claimsHere, [contradictedParts[0], { ...contradictedParts[1], part: "for that long" }], cSourceTexts), answered);
  assert.equal(uncovered.allOk, false);
  assert.match(uncovered.claims[0].why ?? "", /no part about it is contradicted/);
  // A part no source states (a false claim's) goes unquoted and does not fail it
  const unquoted = finishCheck("t", "m", prepareCheck(claimsHere, [{ claim: "overall", part: "The Dunmore council approved the Kestrel Bridge", source: null, quotes: [], shows: "states", states: false }, contradictedParts[1]], cSourceTexts), answered);
  assert.equal(unquoted.allOk, true, unquoted.claims[0].why ?? "");
  // A quote that is not in its source word for word fails it, even on another part
  const misquoted = finishCheck("t", "m", prepareCheck(claimsHere, [{ ...contradictedParts[0], quote: "The council approved the bridge on Monday" }, contradictedParts[1]], cSourceTexts), answered);
  assert.equal(misquoted.allOk, false);
  assert.match(misquoted.claims[0].why ?? "", /word for word/);
  // A failed verify call
  assert.equal(finishCheck("t", "m", prepareCheck(claimsHere, contradictedParts, cSourceTexts), { kind: "failed", why: "timeout", who: null }).allOk, false);
});

test("a Misleading claim needs a part whose quotes give the context it leaves out", () => {
  const claimsHere = [{ id: "overall", text: C_CLAIM, verdict: "Misleading" as const }];
  const withContext = [contradictedParts[0], { ...contradictedParts[1], shows: "context" as const }];
  assert.equal(finishCheck("t", "m", prepareCheck(claimsHere, withContext, cSourceTexts), answered).allOk, true);
  // Quotes that only state it show no missing context
  const stated = finishCheck("t", "m", prepareCheck(claimsHere, withContext.map((p) => ({ ...p, shows: "states" as const })), cSourceTexts), answered);
  assert.equal(stated.allOk, false);
  assert.match(stated.claims[0].why ?? "", /context/);
  // A part shown false makes the claim at least misleading: a valid contradiction shows it too
  assert.equal(finishCheck("t", "m", prepareCheck(claimsHere, contradictedParts, cSourceTexts), answered).allOk, true);
});

test("a contradicting part never shows a Supported claim, and a Supported claim's parts only state", () => {
  const claimsHere = [{ id: "overall", text: C_CLAIM }];
  const result = finishCheck("t", "m", prepareCheck(claimsHere, contradictedParts, cSourceTexts), answered);
  assert.equal(result.allOk, false);
  // A contradicting part filed under another (Contradicted) claim does not cover a Supported claim's elements
  const two = [
    { id: "c1", text: "The Dunmore council approved the Kestrel Bridge", verdict: "Supported" as const },
    { id: "c2", text: "for five years", verdict: "Contradicted" as const },
  ];
  const parts: QuotedPart[] = [{ ...contradictedParts[0], claim: "c1" }, { ...contradictedParts[1], claim: "c2" }];
  const both = finishCheck("t", "m", prepareCheck(two, parts, cSourceTexts), answered);
  assert.deepEqual(both.claims.map((c) => c.ok), [true, true]);
});

test("the verifier's shows is read, and anything it does not name is states", () => {
  const parts = readVerifyAnswer(
    JSON.stringify({ claims: [{ claim: "overall", parts: [
      { part: "a", quotes: [], shows: "contradicts", states: "yes" },
      { part: "b", quotes: [], shows: "Context", states: "yes" },
      { part: "c", quotes: [], states: "yes" },
      { part: "d", quotes: [], shows: "something", states: "no" },
    ] }] })
  )!;
  assert.deepEqual(parts.map((p) => p.shows), ["contradicts", "context", "states", "states"]);
});

test("for an old post, a source quoted for the claim's verdict must be about the post's time", () => {
  const claimsHere = [{ id: "overall", text: C_CLAIM, verdict: "Contradicted" as const }];
  const prepared = prepareCheck(claimsHere, contradictedParts, cSourceTexts);
  // Only source 2 holds the contradiction: it alone counts for the time
  const sameAs2 = finishCheck("t", "m", prepared, answered, { postDay: "2025-01-01", sameTime: (n) => n === 2 });
  assert.equal(sameAs2.allOk, true);
  const sameAs1 = finishCheck("t", "m", prepared, answered, { postDay: "2025-01-01", sameTime: (n) => n === 1 });
  assert.equal(sameAs1.allOk, false);
  assert.match(sameAs1.claims[0].why ?? "", /about the post's time \(2025-01-01\)/);
  // The same for Supported
  const supported = finishCheck("t", "m", prepareCheck([{ id: "overall", text: CLAIM }], fullParts, sourceTexts), answered, { postDay: "2025-01-01", sameTime: () => false });
  assert.equal(supported.allOk, false);
});

test("a failed claim is made Unverified with the notice for its own verdict, and the overall verdict falls with it", () => {
  assert.equal(backupNotice("Misleading"), "The backup model's Misleading was not shown, part by part, by a quoted source.");
  assert.equal(BACKUP_PARTS_NOTICE, backupNotice("Supported"));
  const parsed: any = {
    overall_verdict: { verdict_label: "Contradicted" },
    atomic_claims: [
      { claim_id: "c1", claim_text: "x", verdict: "Contradicted", reasoning: "Said [2]." },
      { claim_id: "c2", claim_text: "y", verdict: "Supported" },
    ],
  };
  const result = {
    tier: "t", model: "m", verifier: "v", allOk: false,
    claims: [
      { id: "overall", text: "o", verdict: "Contradicted" as const, parts: 2, ok: true, why: null },
      { id: "c1", text: "x", verdict: "Contradicted" as const, parts: 1, ok: false, why: "no part's quotes contradict it" },
      { id: "c2", text: "y", verdict: "Supported" as const, parts: 1, ok: true, why: null },
    ],
  };
  applyToAnswer(parsed, result);
  assert.equal(parsed.atomic_claims[0].verdict, "Unverified");
  assert.equal(parsed.atomic_claims[0].reasoning, `${backupNotice("Contradicted")} Said [2].`);
  assert.equal(parsed.atomic_claims[1].verdict, "Supported");
  // A Contradicted claim failed: the overall Contradicted falls, with that notice
  const fall = overallFailure(result, "Contradicted");
  assert.equal(fall?.notice, backupNotice("Contradicted"));
  assert.deepEqual(fall?.failed.map((c) => c.id), ["c1"]);
  // A failed claim of another verdict leaves the overall verdict standing
  const otherVerdict = { ...result, claims: [result.claims[0], { ...result.claims[2], ok: false, why: "x" }] };
  assert.equal(overallFailure(otherVerdict, "Contradicted"), null);
  // The overall claim's own failure always fails it; nothing to check or a verdict not covered leaves it
  assert.notEqual(overallFailure({ ...result, claims: [{ ...result.claims[0], ok: false, why: "x" }] }, "Contradicted"), null);
  assert.equal(overallFailure(null, "Contradicted"), null);
  assert.equal(overallFailure(result, "Unverified"), null);
});

// ------------------------------------------------------------------------------
// The relation of a contradicting or context quote to its part
// ------------------------------------------------------------------------------

test("the verifier's relation is read, and anything not on the list is none", () => {
  const parts = readVerifyAnswer(
    JSON.stringify({ claims: [{ claim: "overall", parts: [
      { part: "a", quotes: [], shows: "contradicts", relation: "opposite", states: "yes" },
      { part: "b", quotes: [], shows: "contradicts", relation: "Official denial or fact-check", states: "yes" },
      { part: "c", quotes: [], shows: "contradicts", relation: "related_only", states: "yes" },
      { part: "d", quotes: [], shows: "contradicts", relation: "maybe", states: "yes" },
      { part: "e", quotes: [], shows: "states", states: "yes" },
    ] }] })
  )!;
  assert.deepEqual(parts.map((p) => p.relation), ["opposite", "official_denial_or_factcheck", "related_only", null, null]);
  assert.match(VERIFY_INSTRUCTION, /"relation": "opposite" \| "official_denial_or_factcheck" \| "related_only"/);
  assert.match(VERIFY_INSTRUCTION, /lowers the risk of a condition does not contradict a claim that it cures it/);
});

const CURE_CLAIM = "Drinking two cups of hibiscus water a day cures kidney stones completely.";
const RISK_SOURCE = "A cohort study found that people who drank hibiscus water had a lower risk of kidney stones.";
const DENIAL_SOURCE = "The national health ministry said the claim that hibiscus water cures kidney stones is false.";
const cureTexts = (n: number) => (n === 1 ? [RISK_SOURCE] : n === 2 ? [DENIAL_SOURCE] : []);
const cureClaims = [{ id: "overall", text: CURE_CLAIM, verdict: "Contradicted" as const }];
const curePart = (source: number, quote: string, relation: QuotedPart["relation"]): QuotedPart => ({
  claim: "overall", part: "two cups of hibiscus water a day cure kidney stones", source, quote, shows: "contradicts", relation, states: true,
});

test("a quote only related to the part does not show a Contradicted claim, however the verifier marks it", () => {
  // A source about lower risk, quoted word for word, does not contradict a claim of a cure
  const related = finishCheck("t", "m", prepareCheck(cureClaims, [curePart(1, "had a lower risk of kidney stones", "related_only")], cureTexts), answered);
  assert.equal(related.allOk, false);
  assert.match(related.claims[0].why ?? "", /only related to it/);
  // A contradicting part with no relation counts for nothing either
  const none = finishCheck("t", "m", prepareCheck(cureClaims, [curePart(1, "had a lower risk of kidney stones", null)], cureTexts), answered);
  assert.equal(none.allOk, false);
  assert.match(none.claims[0].why ?? "", /given no relation/);
});

test("an official denial or fact-check, or a quote saying the opposite, shows it", () => {
  const denied = finishCheck("t", "m", prepareCheck(cureClaims, [curePart(2, "the claim that hibiscus water cures kidney stones is false", "official_denial_or_factcheck")], cureTexts), answered);
  assert.equal(denied.allOk, true, denied.claims[0].why ?? "");
  // A related-only part beside one that shows it does not stop it
  const both = finishCheck(
    "t", "m",
    prepareCheck(cureClaims, [curePart(1, "had a lower risk of kidney stones", "related_only"), curePart(2, "the claim that hibiscus water cures kidney stones is false", "official_denial_or_factcheck")], cureTexts),
    answered
  );
  assert.equal(both.allOk, true, both.claims[0].why ?? "");
  // The other checks still apply: a denial quote that is not word for word fails it
  const misquoted = finishCheck("t", "m", prepareCheck(cureClaims, [curePart(2, "the ministry denied that hibiscus water cures stones", "official_denial_or_factcheck")], cureTexts), answered);
  assert.equal(misquoted.allOk, false);
  // A Supported claim's parts need no relation
  assert.equal(check(claims, fullParts).allOk, true);
});

test("a Misleading claim's context part needs one of the two relations as well", () => {
  const misleading = [{ id: "overall", text: CURE_CLAIM, verdict: "Misleading" as const }];
  const contextPart = (relation: QuotedPart["relation"]) => ({ ...curePart(2, "the claim that hibiscus water cures kidney stones is false", relation), shows: "context" as const });
  assert.equal(finishCheck("t", "m", prepareCheck(misleading, [contextPart("official_denial_or_factcheck")], cureTexts), answered).allOk, true);
  assert.equal(finishCheck("t", "m", prepareCheck(misleading, [contextPart("related_only")], cureTexts), answered).allOk, false);
});

test("each part's log line carries its relation and its quotes, each cut to 200 characters", () => {
  const long = `${"word ".repeat(60)}end`;
  const textsHere = (n: number) => (n === 1 ? [long] : n === 2 ? [DENIAL_SOURCE] : []);
  const parts: QuotedPart[] = [
    curePart(2, "the claim that hibiscus water cures kidney stones is false", "official_denial_or_factcheck"),
    { claim: "overall", part: "two cups a day", source: 1, quotes: [{ source: 1, text: long }], shows: "states", states: false },
  ];
  const prepared = prepareCheck(cureClaims, parts, textsHere);
  const result = finishCheck("Tier 2 Groq", "m", prepared, answered);
  const lines = describeParts(result, prepared);
  assert.match(lines[0], /shows contradicts \| relation official_denial_or_factcheck \| yes \| \[2\] "the claim that hibiscus water cures kidney stones is false" \| passed/);
  // A stated part shows no relation; a long quote is cut
  assert.doesNotMatch(lines[1], /relation/);
  assert.equal(QUOTE_LOG_CHARS, 200);
  const shown = lines[1].match(/\[1\] "([^"]*)"/)![1];
  assert.equal(shown.length, 200);
});

test("a Misleading claim takes a contradicted part on the same checks; a Contradicted one still needs one", () => {
  const misleading = [{ id: "overall", text: CURE_CLAIM, verdict: "Misleading" as const }];
  const denial = curePart(2, "the claim that hibiscus water cures kidney stones is false", "official_denial_or_factcheck");
  assert.equal(finishCheck("t", "m", prepareCheck(misleading, [denial], cureTexts), answered).allOk, true);
  // Still not on a related-only quote, a quote not word for word, or a source about another time
  assert.equal(finishCheck("t", "m", prepareCheck(misleading, [curePart(1, "had a lower risk of kidney stones", "related_only")], cureTexts), answered).allOk, false);
  assert.equal(finishCheck("t", "m", prepareCheck(misleading, [curePart(2, "the ministry says hibiscus water is false", "official_denial_or_factcheck")], cureTexts), answered).allOk, false);
  assert.equal(finishCheck("t", "m", prepareCheck(misleading, [denial], cureTexts), answered, { postDay: "2025-01-01", sameTime: () => false }).allOk, false);
  // A Contradicted claim does not take a context part
  const contradicted = [{ id: "overall", text: CURE_CLAIM, verdict: "Contradicted" as const }];
  assert.equal(finishCheck("t", "m", prepareCheck(contradicted, [{ ...denial, shows: "context" }], cureTexts), answered).allOk, false);
  assert.match(VERIFY_INSTRUCTION, /only for a claim rated Contradicted or Misleading/);
});

test("an official denial or fact-check counts only when one of its quotes carries a denial or rating word", () => {
  for (const q of ["The claim is FALSE.", "Officials denied the report", "it is not  true", "There is no such order", "a baseless rumour", "debunked by fact-checkers",
    "यह दावा #फर्जी है", "यह दावा फ़र्ज़ी है", "यह खबर गलत है", "भ्रामक दावा", "फेक न्यूज़", "झूठा दावा"]) {
    assert.ok(hasDenialWord(q), q);
  }
  for (const q of ["A falsetto singer performed", "Hibiscus water cures kidney stones", "The ministry issued a statement", "undeniable progress"]) {
    assert.ok(!hasDenialWord(q), q);
  }
  // A fact-check's quote that only restates the claim fails that part, even marked as a denial
  const restating = "hibiscus water cures kidney stones";
  const textsHere = (n: number) => (n === 3 ? [`A viral post says ${restating}. Our verdict: False.`] : cureTexts(n));
  const restated = finishCheck("t", "m", prepareCheck(cureClaims, [curePart(3, `A viral post says ${restating}`, "official_denial_or_factcheck")], textsHere), answered);
  assert.equal(restated.allOk, false);
  assert.match(restated.claims[0].why ?? "", /no denial or rating word/);
  // The same part with the rating among its quotes counts
  const withRating: QuotedPart = { ...curePart(3, `A viral post says ${restating}`, "official_denial_or_factcheck"), quote: undefined, quotes: [{ source: 3, text: `A viral post says ${restating}` }, { source: 3, text: "Our verdict: False." }] };
  assert.equal(finishCheck("t", "m", prepareCheck(cureClaims, [withRating], textsHere), answered).allOk, true);
  // A part given as the opposite needs no such word (the code takes the verifier's relation on it)
  const opposite = finishCheck("t", "m", prepareCheck(cureClaims, [curePart(1, "had a lower risk of kidney stones", "opposite")], cureTexts), answered);
  assert.equal(opposite.allOk, true);
});

// ------------------------------------------------------------------------------
// Quotes shortened with "...", and quotes under the wrong source number
// ------------------------------------------------------------------------------

const LANTERN = "A viral message claimed that the Marlow lantern festival would be cancelled this year. The organisers said the claim is false and the festival goes ahead on Friday.";

test("a quote shortened with an ellipsis is checked piece by piece, in order, each of at least 3 words", () => {
  assert.equal(ELLIPSIS_PIECE_MIN_WORDS, 3);
  assert.deepEqual(ellipsisPieces("“A viral message claimed … would be cancelled this year...”"), ["a viral message claimed", "would be cancelled this year"]);
  // Both pieces word for word and in the source's order
  assert.ok(quoteInSource("A viral message claimed ... would be cancelled this year", [LANTERN]));
  assert.ok(quoteInSource("A viral message claimed … the claim is false", [LANTERN]));
  // Out of order, a piece not in the source, or a piece under 3 words
  assert.ok(!quoteInSource("the claim is false ... A viral message claimed", [LANTERN]));
  assert.ok(!quoteInSource("A viral message claimed ... would be postponed this year", [LANTERN]));
  assert.ok(!quoteInSource("A viral message claimed ... is false", [LANTERN]));
  // Pieces must be in one source, not spread over two
  assert.ok(!quoteInSource("A viral message claimed ... goes ahead on Saturday", [LANTERN, "The parade goes ahead on Saturday."]));
  // Marks at the ends only are not a split, as before
  assert.ok(quoteInSource("...the festival goes ahead on Friday...", [LANTERN]));
  assert.match(VERIFY_INSTRUCTION, /Never shorten a quote with "\.\.\." or "…": give the words you need as separate quotes instead/);
});

test("a part whose quote has an ellipsis passes only when its pieces do", () => {
  const claimHere = [{ id: "overall", text: "The Marlow lantern festival was cancelled this year.", verdict: "Contradicted" as const }];
  const textsHere = (n: number) => (n === 1 ? [LANTERN] : []);
  const part = (quote: string): QuotedPart => ({ claim: "overall", part: "Marlow lantern festival cancelled", source: 1, quote, shows: "contradicts", relation: "official_denial_or_factcheck", states: true });
  assert.equal(finishCheck("t", "m", prepareCheck(claimHere, [part("Marlow lantern festival would be cancelled ... the claim is false")], textsHere), answered).allOk, true);
  assert.equal(finishCheck("t", "m", prepareCheck(claimHere, [part("the claim is false ... Marlow lantern festival would be cancelled")], textsHere), answered).allOk, false);
});

test("a quote under the wrong source number counts under the source it is in, and the change is logged", () => {
  const claimHere = [{ id: "overall", text: "The Marlow lantern festival was cancelled this year.", verdict: "Contradicted" as const }];
  const textsHere = (n: number) => (n === 1 ? ["The Marlow council met on Tuesday to discuss parking."] : n === 2 ? [LANTERN] : []);
  const wrong: QuotedPart = { claim: "overall", part: "Marlow lantern festival cancelled", source: 1, quote: "The organisers said the claim is false", shows: "contradicts", relation: "official_denial_or_factcheck", states: true };
  const prepared = prepareCheck(claimHere, [wrong], textsHere, [1, 2]);
  assert.equal(prepared.parts[0].failed, null);
  assert.deepEqual(prepared.corrections, [{ part: "Marlow lantern festival cancelled", from: 1, to: 2 }]);
  // The part now names the source the quote is in, for the time-match rule as well; the verifier's answer is left as it was
  assert.equal(prepared.parts[0].part.quotes?.[0].source, 2);
  assert.equal(wrong.source, 1);
  const onlyTwoIsSameTime = finishCheck("t", "m", prepared, answered, { postDay: "2025-01-01", sameTime: (n) => n === 2 });
  assert.equal(onlyTwoIsSameTime.allOk, true, onlyTwoIsSameTime.claims[0].why ?? "");
  const result = finishCheck("Tier 2 Groq", "m", prepared, answered);
  assert.match(describeParts(result, prepared)[0], /source corrected for part "Marlow lantern festival cancelled": the quote is not in \[1\] but is word for word in \[2\], so it counts under \[2\]/);
  // In no source the answer saw: it still fails, under the number it named
  const nowhere = prepareCheck(claimHere, [{ ...wrong, quote: "The organisers called the claim a hoax" }], textsHere, [1, 2]);
  assert.match(nowhere.parts[0].failed ?? "", /not in source \[1\] word for word/);
  assert.deepEqual(nowhere.corrections, []);
  // Without the list of sources nothing is corrected, as before
  assert.notEqual(prepareCheck(claimHere, [wrong], textsHere).parts[0].failed, null);
});
