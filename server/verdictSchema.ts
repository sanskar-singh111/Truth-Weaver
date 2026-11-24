// The answering model's JSON as a JSON Schema, for Gemini's structured output
// (`responseJsonSchema`). It follows the JSON SCHEMA section of FACT_CHECK_SYSTEM_PROMPT in
// server/systemPrompt.ts: change both together. With KNOW_MORE_ENABLED, Gemini gets
// verdictJsonSchema(true) instead, which adds "know_more" (see geminiSystemPrompt). With it, Gemini can only write JSON of this shape, so an
// answer cannot be cut into two objects or carry a label outside the six.
//
// It is sent only to the models GEMINI_JSON_SCHEMA_MODELS names (see geminiSchemaModels), since
// a model that refused the schema would refuse every request.

import { VIDEO_CLAIMS_MAX } from "./videoSpeech";

const VERDICT_LABELS = ["Supported", "Contradicted", "Misleading", "Unverified", "Mixed", "Opinion"];

const text = { type: "string" };
const percent = { type: "integer", minimum: 0, maximum: 100 };
const object = (properties: Record<string, unknown>) => ({ type: "object", properties, required: Object.keys(properties) });

export const VERDICT_JSON_SCHEMA = object({
  overall_verdict: object({
    verdict_label: { type: "string", enum: VERDICT_LABELS },
    scope: text,
    what_is_confirmed: text,
    what_is_disputed_or_needs_context: text,
    what_remains_unknown: text,
    takeaway: text,
  }),
  scores: object({
    claim_support_percent: percent,
    evidence_quality_percent: percent,
    source_independence_percent: percent,
    overall_confidence_percent: percent,
    confidence_rationale: text,
  }),
  key_points: { type: "array", items: text, maxItems: 3 },
  what_could_change: { type: "array", items: text, minItems: 2, maxItems: 4 },
  context_limitations_significance: object({ context: text, limitations: text, significance: text }),
  atomic_claims: {
    type: "array",
    maxItems: 3,
    items: object({
      claim_id: text,
      claim_text: text,
      verdict: { type: "string", enum: ["Supported", "Contradicted", "Misleading", "Unverified", "Opinion"] },
      reasoning: text,
    }),
  },
  text_audit: object({
    has_inaccuracies: { type: "boolean" },
    incorrect_segments: {
      type: "array",
      items: object({ segment_text: text, issue: text, verdict: { type: "string", enum: ["Contradicted", "Misleading"] } }),
    },
  }),
  relevant_fact_checks: { type: "array", items: { type: "integer" } },
  media_tied_by: { type: "integer", minimum: 0 },
  video_claims: {
    type: "array",
    maxItems: VIDEO_CLAIMS_MAX,
    items: object({
      claim_id: text,
      verdict: { type: "string", enum: ["Supported", "Contradicted", "Misleading", "Unverified"] },
      reasoning: text,
      relevant_sources: { type: "array", items: { type: "integer" } },
      shown_article_says_claim: { type: "string", enum: ["yes", "partly", "no", "unclear", "not_found"] },
      shown_article_older: { type: "string", enum: ["yes", "no", "unclear", "not_found"] },
      tied_by: { type: "integer", minimum: 0 },
    }),
  },
  post_text_is_opinion: { type: "boolean" },
  speaker_attribution: object({ speaker: text, tied_by: { type: "integer", minimum: 0 } }),
  sources: {
    type: "array",
    maxItems: 6,
    items: object({ n: { type: "integer" }, stance: { type: "string", enum: ["supports", "refutes", "neutral", "unclear"] } }),
  },
});

// "know_more", only with KNOW_MORE_ENABLED. No maxItems: with one, Gemini refused the whole schema
// (HTTP 400, "too many states for serving"). The server keeps at most five points (see server/knowMore.ts).
const KNOW_MORE_FIELD = { type: "array", items: text };

/**
 * The schema Gemini's answer is held to: VERDICT_JSON_SCHEMA as it is when "know_more" is off, and
 * with "know_more" after "what_could_change" (in its properties and its required list) when on
 */
export function verdictJsonSchema(knowMore: boolean) {
  if (!knowMore) return VERDICT_JSON_SCHEMA;
  const properties: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(VERDICT_JSON_SCHEMA.properties)) {
    properties[key] = value;
    if (key === "what_could_change") properties.know_more = KNOW_MORE_FIELD;
  }
  return { ...VERDICT_JSON_SCHEMA, properties, required: Object.keys(properties) };
}

// The models the schema is sent to when GEMINI_JSON_SCHEMA_MODELS is not set: only those tested
// with it. gemini-3.5-flash-lite answered a test request with it on 18 October 2026; the other
// Gemini models were at their daily quota and could not be tested.
export const DEFAULT_GEMINI_JSON_SCHEMA_MODELS = ["gemini-3.5-flash-lite"];

/**
 * The Gemini models the schema is sent to: GEMINI_JSON_SCHEMA_MODELS as a comma-separated list
 * when it is set (empty turns the schema off for every model), else the default list.
 */
export function geminiSchemaModels(setting: string | undefined): string[] {
  if (setting === undefined) return DEFAULT_GEMINI_JSON_SCHEMA_MODELS;
  return setting
    .split(",")
    .map((m) => m.trim())
    .filter(Boolean);
}
