// Tests for the backup tiers' part-by-part check of a Supported claim. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BACKUP_PARTS_INSTRUCTION,
  BACKUP_PARTS_NOTICE,
  MAX_JUDGED_PARTS,
  QUOTE_MAX_WORDS,
  capQuote,
  MAX_QUOTES_PER_PART,
  judgeInput,
  JUDGE_INSTRUCTION,
  quoteForm,
  applyToAnswer,
  claimElements,
  finishCheck,
  prepareCheck,
  quoteInSource,
  readJudgeAnswer,
  readSupportedParts,
  supportedClaims,
  type JudgeOutcome,
} from "./backupCheck";

const CLAIM = "The Dunmore council approved the Kestrel Bridge on the condition that no trucks will use it for five years.";
const SOURCE_1 = "The Dunmore council on Tuesday approved the Kestrel Bridge, a new crossing over the river.";
const SOURCE_2 = "Under the approval, no trucks will use the Kestrel Bridge for five years, the council said.";
const texts: Record<number, string> = { 1: SOURCE_1, 2: SOURCE_2 };
const sourceTexts = (n: number) => (texts[n] ? [texts[n]] : []);
const claims = [{ id: "overall", text: CLAIM }];

const fullParts = [
  { claim: "overall", part: "The Dunmore council approved the Kestrel Bridge", source: 1, quote: "The Dunmore council on Tuesday approved the Kestrel Bridge" },
  { claim: "overall", part: "on the condition that no trucks will use it", source: 2, quote: "Under the approval, no trucks will use the Kestrel Bridge" },
  { claim: "overall", part: "for five years", source: 2, quote: "for five years, the council said" },
];
const yesTo = (...n: number[]): JudgeOutcome => ({ kind: "answered", yes: new Set(n), who: "Groq (judge)" });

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

test("a claim passes when every part is quoted from its source, covers every element and the judge says yes", () => {
  const prepared = prepareCheck(claims, fullParts, sourceTexts);
  assert.equal(prepared.toJudge.length, 3);
  const result = finishCheck("Tier 2 Groq", "model-a", prepared, yesTo(1, 2, 3));
  assert.equal(result.allOk, true);
  assert.equal(result.claims[0].parts, 3);
});

test("a judge's no, a failed judge call, a missing judge or too many parts leave the claim unshown", () => {
  const prepared = prepareCheck(claims, fullParts, sourceTexts);
  assert.equal(finishCheck("t", "m", prepared, yesTo(1, 2)).allOk, false);
  const failed = finishCheck("t", "m", prepared, { kind: "failed", why: "HTTP 429", who: "Groq (judge)" });
  assert.equal(failed.allOk, false);
  assert.match(failed.claims[0].why ?? "", /429/);
  assert.equal(finishCheck("t", "m", prepared, null).allOk, false);
  const many = Array.from({ length: MAX_JUDGED_PARTS + 1 }, () => fullParts[0]);
  const tooMany = prepareCheck(claims, [...many, ...fullParts.slice(1)], sourceTexts);
  assert.equal(finishCheck("t", "m", tooMany, yesTo(...tooMany.toJudge.map((p) => p.n))).allOk, false);
});

test("a condition, duration or name no part states leaves the claim unshown, even when every quote is good", () => {
  const withoutCondition = [fullParts[0], fullParts[2]];
  const result = finishCheck("t", "m", prepareCheck(claims, withoutCondition, sourceTexts), yesTo(1, 2));
  assert.equal(result.allOk, false);
  assert.match(result.claims[0].why ?? "", /negation|condition/);
  const withoutDuration = [fullParts[0], fullParts[1]];
  assert.equal(finishCheck("t", "m", prepareCheck(claims, withoutDuration, sourceTexts), yesTo(1, 2)).allOk, false);
  // An element counts only in a part whose quote passed: a judged "no" does not show it
  assert.equal(finishCheck("t", "m", prepareCheck(claims, fullParts, sourceTexts), yesTo(1, 3)).claims[0].ok, false);
});

test("a missing quote, a quote not in its source, or no numbered source fails before any judge", () => {
  for (const bad of [
    { ...fullParts[1], quote: "" },
    { ...fullParts[1], quote: "trucks are banned from the bridge" },
    { ...fullParts[1], source: 9 },
    { ...fullParts[1], source: null },
  ]) {
    const prepared = prepareCheck(claims, [fullParts[0], bad, fullParts[2]], sourceTexts);
    assert.equal(prepared.toJudge.length, 2);
    assert.equal(finishCheck("t", "m", prepared, yesTo(1, 2)).allOk, false);
  }
  assert.equal(finishCheck("t", "m", prepareCheck(claims, [], sourceTexts), null).claims[0].why, "no part was listed with a quote");
});

test("a part listed under another claim's id belongs to that claim only; one with no known id to all", () => {
  const two = [...claims, { id: "c1", text: "The Dunmore council approved the Kestrel Bridge" }];
  const parts = [...fullParts, { claim: "c1", part: "The Dunmore council approved the Kestrel Bridge", source: 1, quote: "made-up words" }];
  const result = finishCheck("t", "m", prepareCheck(two, parts, sourceTexts), yesTo(1, 2, 3));
  assert.equal(result.claims.find((c) => c.id === "c1")?.ok, false);
  assert.equal(result.claims.find((c) => c.id === "overall")?.ok, true);
  assert.equal(result.allOk, false);
  const unknown = finishCheck("t", "m", prepareCheck(two, [...fullParts, { ...parts[3], claim: "zz" }], sourceTexts), yesTo(1, 2, 3));
  assert.ok(unknown.claims.every((c) => !c.ok));
});

test("the judge's answer is used only when it rates every part", () => {
  const items = prepareCheck(claims, fullParts, sourceTexts).toJudge;
  assert.deepEqual([...(readJudgeAnswer('{"answers":[{"n":1,"states":"yes"},{"n":2,"states":"no"},{"n":3,"states":"YES"}]}', items) ?? [])], [1, 3]);
  assert.equal(readJudgeAnswer('{"answers":[{"n":1,"states":"yes"}]}', items), null);
  assert.equal(readJudgeAnswer("not json", items), null);
});

test("the Supported claims of an answer are found, and the failed ones made Unverified with the notice", () => {
  const parsed: any = {
    overall_verdict: { verdict_label: "Supported" },
    atomic_claims: [
      { claim_id: "c1", claim_text: "The council approved the bridge", verdict: "Supported", reasoning: "Reported [1]." },
      { claim_id: "c2", claim_text: "Trucks are kept off it", verdict: "Unverified" },
    ],
    video_claims: [{ claim_id: "v1", verdict: "Supported" }],
    supported_parts: [{ claim: "c1", part: "approved", source: "[1]", quote: "approved the bridge" }, { part: "" }],
  };
  const found = supportedClaims(parsed, CLAIM, (id) => (id === "V1" ? "A video claim" : null));
  assert.deepEqual(found.map((c) => c.id), ["overall", "c1", "V1"]);
  assert.deepEqual(readSupportedParts(parsed), [{ claim: "c1", part: "approved", source: 1, quotes: [{ source: 1, text: "approved the bridge" }] }]);
  applyToAnswer(parsed, { tier: "t", model: "m", judge: null, allOk: false, claims: [
    { id: "overall", text: CLAIM, parts: 0, ok: false, why: "x" },
    { id: "c1", text: "", parts: 1, ok: false, why: "x" },
    { id: "V1", text: "", parts: 0, ok: true, why: null },
  ] });
  assert.equal(parsed.atomic_claims[0].verdict, "Unverified");
  assert.equal(parsed.atomic_claims[0].reasoning, `${BACKUP_PARTS_NOTICE} Reported [1].`);
  assert.equal(parsed.atomic_claims[1].verdict, "Unverified");
  assert.equal(parsed.video_claims[0].verdict, "Supported");
  // Nothing Supported: nothing to check
  assert.deepEqual(supportedClaims({ overall_verdict: { verdict_label: "Contradicted" } }, CLAIM, () => null), []);
});

test("the backup prompt asks for each part with a word-for-word quote, conditions, durations and negations included", () => {
  assert.match(BACKUP_PARTS_INSTRUCTION, /"supported_parts"/);
  assert.match(BACKUP_PARTS_INSTRUCTION, /≤25 words copied exactly from source n, in its language>" or a list of ≤3 such pieces/);
  assert.match(BACKUP_PARTS_INSTRUCTION, /each condition, duration, negation, number, name and place/);
  assert.match(BACKUP_PARTS_INSTRUCTION, /only if .* is "Supported"/);
  assert.match(BACKUP_PARTS_INSTRUCTION, /Else omit the key/);
  // Short, since it comes out of the answer's own output room within Groq's budget
  // No longer than it was before quotes could come in pieces (537 characters)
  assert.ok(BACKUP_PARTS_INSTRUCTION.length <= 537, `${BACKUP_PARTS_INSTRUCTION.length} chars`);
  assert.equal(BACKUP_PARTS_NOTICE, "The backup model's Supported was not shown, part by part, by a quoted source.");
});

test("a quote is checked and judged on its first 25 words only", () => {
  assert.equal(QUOTE_MAX_WORDS, 25);
  const words = Array.from({ length: 30 }, (_v, i) => `word${i + 1}`);
  const source = `Intro. ${words.join(" ")} Outro.`;
  const longQuote = `"${words.join(" ")} and words the source does not have"`;
  assert.equal(capQuote(longQuote), words.slice(0, 25).join(" "));
  const prepared = prepareCheck([{ id: "overall", text: "A claim" }], [{ claim: "overall", part: "a part", source: 1, quote: longQuote }], (n) => (n === 1 ? [source] : []));
  assert.equal(prepared.toJudge.length, 1);
  assert.deepEqual(prepared.toJudge[0].quotes, [words.slice(0, 25).join(" ")]);
  // Changed words within the first 25 still fail
  const changed = prepareCheck([{ id: "overall", text: "A claim" }], [{ claim: "overall", part: "a part", source: 1, quote: `word1 wordX ${words.slice(2).join(" ")}` }], (n) => (n === 1 ? [source] : []));
  assert.equal(changed.toJudge.length, 0);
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

test("a part may be shown by up to three pieces of quotes, each checked on its own and judged together", () => {
  const source1 = "Police detained more than 700 people, including party leaders Asha Verne, Tomas Quill and Rina Bose, on Friday.";
  const source2 = "Among those held in the capital was Tomas Quill.";
  const texts = (n: number) => (n === 1 ? [source1] : n === 2 ? [source2] : []);
  const claim = [{ id: "overall", text: "More than 700 protesters, including Asha Verne and Tomas Quill, were detained" }];
  const parsed = {
    supported_parts: [
      { claim: "overall", part: "including Asha Verne and Tomas Quill", source: 1, quote: ["including party leaders Asha Verne", { source: 2, quote: "was Tomas Quill" }] },
      { claim: "overall", part: "more than 700 were detained", source: 1, quote: "Police detained more than 700 people" },
    ],
  };
  const parts = readSupportedParts(parsed);
  assert.deepEqual(parts[0].quotes, [{ source: 1, text: "including party leaders Asha Verne" }, { source: 2, text: "was Tomas Quill" }]);
  const prepared = prepareCheck(claim, parts, texts);
  assert.equal(prepared.toJudge.length, 2);
  assert.deepEqual(prepared.toJudge[0].quotes, ["including party leaders Asha Verne", "was Tomas Quill"]);
  assert.match(judgeInput(prepared.toJudge), /Quotes, read together: "including party leaders Asha Verne" \.\.\. "was Tomas Quill"/);
  assert.equal(finishCheck("t", "m", prepared, { kind: "answered", yes: new Set([1, 2]), who: "j" }).allOk, true);
  // One piece not word for word, or too short, fails the whole part
  for (const bad of ["including Asha Verne and Tomas Quill", "Quill"]) {
    const p = prepareCheck(claim, [{ ...parts[0], quotes: [parts[0].quotes![0], { source: 2, text: bad }] }], texts);
    assert.equal(p.toJudge.length, 0);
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
  const result = finishCheck("t", "m", prepareCheck(claimsHere, fullParts, sourceTexts), yesTo(1, 2, 3));
  const ok = Object.fromEntries(result.claims.map((c) => [c.id, c.ok]));
  assert.deepEqual(ok, { overall: true, c1: true, c2: false, c3: false });
  assert.match(result.claims.find((c) => c.id === "c2")?.why ?? "", /number "12"/);
  assert.equal(result.claims.find((c) => c.id === "c1")?.parts, 0);
  // A part the judge rejected still fails the claim it was filed under, even when others cover it
  const rejected = finishCheck("t", "m", prepareCheck(claimsHere.slice(0, 2), [...fullParts, { claim: "c1", part: "approved the bridge", source: 1, quote: "council on Tuesday approved the Kestrel Bridge" }], sourceTexts), yesTo(1, 2, 3));
  assert.equal(rejected.claims.find((c) => c.id === "c1")?.ok, false);
  // No part passed at all: nothing is shown
  const none = finishCheck("t", "m", prepareCheck(claimsHere.slice(0, 2), fullParts, sourceTexts), yesTo());
  assert.ok(none.claims.every((c) => !c.ok));
});

test("a part is written in the claim's language and its quote stays in the source's: the judge says whether they match", () => {
  assert.match(BACKUP_PARTS_INSTRUCTION, /"part": "<a few words, in the claim's language>"/);
  assert.match(BACKUP_PARTS_INSTRUCTION, /copied exactly from source n, in its language/);
  assert.match(JUDGE_INSTRUCTION, /The part and the quote may be in different languages/);
  const claimHere = [{ id: "overall", text: "A body was found in a bedroom in Riverton" }];
  const hindiSource = "रिवरटन में एक घर के बेडरूम में शव मिला, पुलिस ने बताया।";
  const parts = [{ claim: "overall", part: "a body was found in a bedroom in Riverton", source: 1, quote: "रिवरटन में एक घर के बेडरूम में शव मिला" }];
  const prepared = prepareCheck(claimHere, parts, (n) => (n === 1 ? [hindiSource] : []));
  // The Hindi quote is in its Hindi source word for word; the English part carries the claim's place name
  assert.equal(prepared.toJudge.length, 1);
  assert.equal(finishCheck("t", "m", prepared, yesTo(1)).allOk, true);
  // The judge's no still fails it
  assert.equal(finishCheck("t", "m", prepared, yesTo()).allOk, false);
  // A part that does not carry the place name in the claim's language does not show it
  const hindiPart = prepareCheck(claimHere, [{ ...parts[0], part: "रिवरटन में बेडरूम में शव मिला" }], (n) => (n === 1 ? [hindiSource] : []));
  assert.equal(finishCheck("t", "m", hindiPart, yesTo(1)).allOk, false);
});
