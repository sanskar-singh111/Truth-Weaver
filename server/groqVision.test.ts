// Tests for the Groq vision fallback's limits. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { GROQ_VISION_MAX_REQUEST_BYTES, GROQ_VISION_MODEL, groqVisionOutputRoom, groqVisionSkipReason } from "./groqVision";

test("the vision request's output room is what the per-minute limit leaves after the image and the prompt", () => {
  assert.equal(GROQ_VISION_MODEL, "qwen/qwen3.8-27b");
  assert.equal(groqVisionOutputRoom({ promptTokens: 2_000, images: 1, tpmLimit: 8_000, margin: 300, maxTokens: 4_000 }), 3_652);
  assert.equal(groqVisionOutputRoom({ promptTokens: 500, images: 1, tpmLimit: 8_000, margin: 300, maxTokens: 4_000 }), 4_000);
  assert.ok(groqVisionOutputRoom({ promptTokens: 6_000, images: 1, tpmLimit: 8_000, margin: 300, maxTokens: 4_000 }) < 0);
});

test("Groq reads one uploaded image only, within its request size and token limit", () => {
  const ok = { media: "uploaded_image", images: 1, requestBytes: 1_000_000, outputRoom: 3_000 };
  assert.equal(groqVisionSkipReason(ok), null);
  assert.match(groqVisionSkipReason({ ...ok, media: "video_frames" }) ?? "", /an image's text only/);
  assert.match(groqVisionSkipReason({ ...ok, media: "post_image" }) ?? "", /an image's text only/);
  // A post's image whose news-like text is read for claims, like an uploaded one
  assert.equal(groqVisionSkipReason({ ...ok, media: "post_image_text" }), null);
  assert.match(groqVisionSkipReason({ ...ok, images: 2 }) ?? "", /one image/);
  assert.match(groqVisionSkipReason({ ...ok, requestBytes: GROQ_VISION_MAX_REQUEST_BYTES + 1 }) ?? "", /20 MB request limit/);
  assert.match(groqVisionSkipReason({ ...ok, outputRoom: 400 }) ?? "", /per-minute token limit leaves 400 tokens/);
});
