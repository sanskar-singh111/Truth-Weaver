// Tests for the compact system prompt of answers that rate a video's claims. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { COMPACT_VIDEO_SYSTEM_PROMPT, FACT_CHECK_SYSTEM_PROMPT, compactVideoSystemPrompt } from "./systemPrompt";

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
