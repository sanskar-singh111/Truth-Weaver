// Tests for the compact system prompt of answers that rate a video's claims. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { COMPACT_VIDEO_SYSTEM_PROMPT, FACT_CHECK_SYSTEM_PROMPT, GEMINI_SYSTEM_PROMPT, compactVideoSystemPrompt, geminiSystemPrompt } from "./systemPrompt";

test("the compact prompt keeps the labels, the judge-only rule and the output format", () => {
  const compact = COMPACT_VIDEO_SYSTEM_PROMPT;
  for (const label of ["Supported", "Misleading", "Contradicted", "Mixed", "Unverified", "Opinion"]) assert.ok(compact.includes(`- "${label}":`), label);
  assert.ok(compact.includes("- Judge only what the claim states."));
  assert.ok(compact.includes("REPLY LANGUAGE:") && compact.includes("OUTPUT LENGTH (HARD LIMIT):"));
  for (const key of ['"overall_verdict"', '"video_claims"', '"relevant_sources"', '"sources"', '"atomic_claims"']) assert.ok(compact.includes(key), key);
  assert.ok(compact.includes('"video_claims": an empty array, unless the user message lists CLAIMS MADE IN THE VIDEO'));
});

test("the compact prompt leaves out the rules code enforces, and is under half the full one", () => {
  const compact = COMPACT_VIDEO_SYSTEM_PROMPT;
  for (const left of ["CRITICAL MEDIA FORENSIC RULES", "A FACT-CHECK OF A DIFFERENT CLAIM", "NO EVIDENCE IS NOT THE SAME AS FALSE", "PHASE 1", "ties this media to that event", '"relevant_fact_checks": a fact-check found by keyword', '"speaker_attribution": when the post']) {
    assert.ok(!compact.includes(left), left);
  }
  assert.ok(compact.length < FACT_CHECK_SYSTEM_PROMPT.length / 2, `${compact.length} of ${FACT_CHECK_SYSTEM_PROMPT.length}`);
});

test("a change to the full prompt that removes a part the compact one needs is caught", () => {
  assert.throws(() => compactVideoSystemPrompt(FACT_CHECK_SYSTEM_PROMPT.replace("JSON SCHEMA:", "SCHEMA:")), /marker not found/);
});

test("both answering prompts carry the loaded-words rule", () => {
  for (const prompt of [FACT_CHECK_SYSTEM_PROMPT, COMPACT_VIDEO_SYSTEM_PROMPT]) {
    assert.ok(prompt.includes("- Loaded words: when a claim calls something fake, a fraud, illegal, deliberate, a conspiracy, a scam or rigged"));
    assert.ok(prompt.includes("फर्जी"));
  }
});

test("both answering prompts say a claim is Contradicted only when a source states the opposite", () => {
  for (const prompt of [FACT_CHECK_SYSTEM_PROMPT, COMPACT_VIDEO_SYSTEM_PROMPT]) {
    assert.match(prompt, /only when a numbered source states the opposite of what the claim asserts/);
    assert.match(prompt, /does not mention something, or reports other details of the event, is not a contradiction: the claim is then "Unverified"/);
  }
});

test("both answering prompts say a claim is Supported only when the sources state every part of it", () => {
  for (const prompt of [FACT_CHECK_SYSTEM_PROMPT, COMPACT_VIDEO_SYSTEM_PROMPT]) {
    assert.match(prompt, /is "Supported" only when the numbered sources state every part of it/);
    assert.match(prompt, /When the sources state one part and none states another, the claim is "Unverified"; when a source contradicts one part, it is "Mixed"/);
  }
});

test("only the Gemini prompt asks for know_more, after what_could_change, with room for it", () => {
  assert.ok(!FACT_CHECK_SYSTEM_PROMPT.includes("know_more"));
  assert.ok(!COMPACT_VIDEO_SYSTEM_PROMPT.includes("know_more"));
  const schema = GEMINI_SYSTEM_PROMPT.slice(GEMINI_SYSTEM_PROMPT.indexOf("JSON SCHEMA:"));
  assert.ok(schema.indexOf('"what_could_change": [') < schema.indexOf('"know_more": ['));
  assert.ok(schema.indexOf('"know_more": [') < schema.indexOf('"context_limitations_significance"'));
  assert.match(GEMINI_SYSTEM_PROMPT, /"know_more": 3 to 5 short points of background/);
  assert.match(GEMINI_SYSTEM_PROMPT, /under 1,000 tokens/);
  // Each point carries a word-for-word quote that must hold its details
  assert.ok(schema.includes('ends with the number of the one source it comes from, like [2]> || <at most 30 words copied word for word'));
  assert.match(GEMINI_SYSTEM_PROMPT, /Every name, date, number, place and reason in the point must appear in that quote/);
  assert.ok(!GEMINI_SYSTEM_PROMPT.includes("under 650 tokens"));
  // Everything else is the full prompt
  assert.ok(GEMINI_SYSTEM_PROMPT.startsWith(FACT_CHECK_SYSTEM_PROMPT.slice(0, FACT_CHECK_SYSTEM_PROMPT.indexOf("OUTPUT LENGTH"))));
});

test("a change to the full prompt that removes a part the Gemini one needs is caught", () => {
  assert.throws(() => geminiSystemPrompt(FACT_CHECK_SYSTEM_PROMPT.replace("under 650 tokens", "under 600 tokens")), /marker not found/);
  assert.throws(() => geminiSystemPrompt(FACT_CHECK_SYSTEM_PROMPT.replace('  "what_could_change": [', '  "could_change": [')), /marker not found/);
});
