// Tests for the verdict JSON schema setting. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_GEMINI_JSON_SCHEMA_MODELS, geminiSchemaModels, VERDICT_JSON_SCHEMA } from "./verdictSchema";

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
    "know_more",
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

test("know_more has no item limit, which made Gemini refuse the whole schema as too complex", () => {
  assert.deepEqual((VERDICT_JSON_SCHEMA.properties as any).know_more, { type: "array", items: { type: "string" } });
});
