// Tests for the verdict JSON schema setting. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "crypto";
import { DEFAULT_GEMINI_JSON_SCHEMA_MODELS, geminiSchemaModels, VERDICT_JSON_SCHEMA, verdictJsonSchema } from "./verdictSchema";
import { geminiAnswerPrompt } from "./systemPrompt";

test("the setting lists models; unset gives the default list, empty gives none", () => {
  assert.deepEqual(geminiSchemaModels(undefined), DEFAULT_GEMINI_JSON_SCHEMA_MODELS);
  assert.deepEqual(geminiSchemaModels(""), []);
  assert.deepEqual(geminiSchemaModels(" model-a , ,model-b "), ["model-a", "model-b"]);
});

test("the schema requires every top-level field the prompt's schema has, in its order", () => {
  assert.deepEqual(VERDICT_JSON_SCHEMA.required, [
    "overall_verdict",
    "scores",
    "key_points",
    "what_could_change",
    "context_limitations_significance",
    "atomic_claims",
    "text_audit",
    "relevant_fact_checks",
    "media_tied_by",
    "video_claims",
    "post_text_is_opinion",
    "speaker_attribution",
    "sources",
  ]);
});

// Fingerprints of the schema and the Gemini system prompt as they were before "know_more" (made
// from those versions with sha256 over JSON.stringify(schema) and over the prompt text). The
// prompt's fingerprint was renewed when its rule on the post's own details gained the "content
// being checked" sentence (see server/checkedContent.ts); nothing of know_more was in it.
const SCHEMA_BEFORE_KNOW_MORE_SHA256 = "80f4f23070bcf7783464f5b5a185712e8ecb0a66185fe9460c03189d3bcc0929";
const PROMPT_BEFORE_KNOW_MORE_SHA256 = "413a42e482bbf946161d77a7e411c48a713a0b39a86a4542eef39ae0082ad57f";
const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");

test("with Know more off, Gemini's schema and prompt are exactly those from before the feature", () => {
  assert.equal(verdictJsonSchema(false), VERDICT_JSON_SCHEMA);
  assert.equal(sha256(JSON.stringify(verdictJsonSchema(false))), SCHEMA_BEFORE_KNOW_MORE_SHA256);
  assert.ok(!("know_more" in VERDICT_JSON_SCHEMA.properties));
  const prompt = geminiAnswerPrompt(false);
  assert.equal(sha256(prompt), PROMPT_BEFORE_KNOW_MORE_SHA256);
  assert.ok(prompt.includes("Your whole answer must stay under 650 tokens"));
  assert.ok(!prompt.includes("know_more"));
});

test("with Know more on, the schema adds know_more after what_could_change, with no item limit", () => {
  const schema = verdictJsonSchema(true);
  const keys = Object.keys(schema.properties);
  assert.equal(keys.indexOf("know_more"), keys.indexOf("what_could_change") + 1);
  assert.deepEqual(schema.required, keys);
  // An item limit made Gemini refuse the whole schema as too complex
  assert.deepEqual((schema.properties as any).know_more, { type: "array", items: { type: "string" } });
  // Everything else is the schema without it
  const { know_more, ...rest } = schema.properties as any;
  assert.deepEqual(rest, VERDICT_JSON_SCHEMA.properties);
  assert.ok(geminiAnswerPrompt(true).includes('"know_more": ['));
  assert.ok(geminiAnswerPrompt(true).includes("under 1,000 tokens"));
});
