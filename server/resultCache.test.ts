// Tests for the in-memory cache of upload results. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { createResultCache, notCacheableReason, uploadCacheKey, UPLOAD_PLACEHOLDER } from "./resultCache";

const upload = "data:image/jpeg;base64,AAAABBBB";
const result = (extra: object = {}) => ({ data: { overall_verdict: { verdict_label: "Supported" } }, media_preview: upload, social_context: { media_preview_url: upload }, ...extra });

test("the key changes with the file, its type, and the text and link sent with it", () => {
  const base = { fileSha256: "a".repeat(64), mime: "image/jpeg", claimText: "", url: "" };
  const key = uploadCacheKey(base);
  assert.equal(uploadCacheKey({ ...base, claimText: "  " }), key);
  assert.notEqual(uploadCacheKey({ ...base, fileSha256: "b".repeat(64) }), key);
  assert.notEqual(uploadCacheKey({ ...base, mime: "image/png" }), key);
  assert.notEqual(uploadCacheKey({ ...base, claimText: "The dam burst." }), key);
  assert.notEqual(uploadCacheKey({ ...base, url: "https://valleytimes.example/a" }), key);
});

test("a kept result holds no copy of the file, and gets the new upload's back on a hit", () => {
  let now = 0;
  const cache = createResultCache({ now: () => now });
  assert.equal(cache.set("k", result(), upload), true);
  // What is kept has the placeholder, not the file
  assert.equal(cache.stats().entries, 1);
  assert.ok(cache.stats().bytes < 200);
  const hit = cache.get("k", upload);
  assert.equal(hit?.result.media_preview, upload);
  assert.equal(hit?.result.social_context.media_preview_url, upload);
  // With no preview for the new upload, the field is left out
  const bare = cache.get("k", null);
  assert.equal("media_preview" in (bare?.result ?? {}), false);
  assert.notEqual(JSON.stringify(bare?.result).includes(UPLOAD_PLACEHOLDER), true);
});

test("results expire after 24 hours, and the oldest go first past the caps", () => {
  let now = 0;
  const cache = createResultCache({ now: () => now, maxEntries: 2, maxBytes: 10_000 });
  cache.set("a", result(), upload);
  now = 1000;
  cache.set("b", result(), upload);
  cache.set("c", result(), upload);
  assert.equal(cache.get("a", upload), null);
  assert.ok(cache.get("b", upload));
  now = 24 * 60 * 60 * 1000 + 1000;
  assert.equal(cache.get("b", upload), null);

  const small = createResultCache({ maxBytes: 50 });
  assert.equal(small.set("x", { text: "y".repeat(100) }, null), false);
  assert.equal(small.stats().entries, 0);
});

test("only complete results are kept", () => {
  assert.equal(notCacheableReason(result()), null);
  assert.match(notCacheableReason(result({ is_fallback: true })) ?? "", /no model answered/);
  assert.match(notCacheableReason(result({ search_grounding: { status: "limit_reached" } })) ?? "", /search limit/);
  assert.match(notCacheableReason(result({ video_speech: { status: "timed_out" } })) ?? "", /timed out/);
  assert.match(notCacheableReason(result({ visual_notes: { status: "failed", media: "uploaded_image" } })) ?? "", /text was not read/);
  assert.equal(notCacheableReason(result({ visual_notes: { status: "failed", media: "post_image" } })), null);
});
