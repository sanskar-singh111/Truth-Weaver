// Tests for the claim picker's instructions. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { AUDIO_CLAIM_PICKER_INSTRUCTION, CLAIM_PICKER_INSTRUCTION, IMAGE_CLAIM_PICKER_INSTRUCTION, ONE_THING_RULE } from "./claimPicker";

test("every claim picker is told to split a sentence that joins two facts into one claim each", () => {
  for (const instruction of [CLAIM_PICKER_INSTRUCTION, AUDIO_CLAIM_PICKER_INSTRUCTION, IMAGE_CLAIM_PICKER_INSTRUCTION]) {
    assert.ok(instruction.includes(ONE_THING_RULE));
  }
  assert.match(ONE_THING_RULE, /One claim states one thing: who did what, where and when/);
  assert.match(ONE_THING_RULE, /pick each fact as its own claim/);
  assert.match(ONE_THING_RULE, /never put two facts in one claim/);
  // Two points put to one person are two claims too
  assert.match(ONE_THING_RULE, /Words put to one person that make two points .* give one claim per point: "X said A" and "X urged B"/);
  for (const instruction of [CLAIM_PICKER_INSTRUCTION, IMAGE_CLAIM_PICKER_INSTRUCTION]) assert.match(instruction, /at most 30 words that states one fact/);
});

test("the audio picker is the video one with the audio file named", () => {
  assert.ok(AUDIO_CLAIM_PICKER_INSTRUCTION.includes("in an audio file's speech"));
  assert.ok(AUDIO_CLAIM_PICKER_INSTRUCTION.includes("the ones the audio file's message rests on"));
});

test("the image picker keeps words put to a named person as that person's words", () => {
  assert.match(IMAGE_CLAIM_PICKER_INSTRUCTION, /Words a line puts to a named person \(a headline or caption ending in "- <name>"/);
  assert.match(IMAGE_CLAIM_PICKER_INSTRUCTION, /each claim from them says the person said them \("<name> said that \.\.\."\)/);
  assert.match(IMAGE_CLAIM_PICKER_INSTRUCTION, /never leave the person out/);
});

