// Tests for the YouTube link's thumbnail. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { isYouTubeThumbnailUrl, youTubeThumbnailUrl } from "./youTubeLink";

test("only a video's own thumbnail address on i.ytimg.com counts as a YouTube thumbnail", () => {
  assert.ok(isYouTubeThumbnailUrl("https://i.ytimg.com/vi/Ab3_dEf-9hZ/hqdefault.jpg"));
  assert.ok(isYouTubeThumbnailUrl("https://i.ytimg.com/vi/Ab3_dEf-9hZ/hq2.jpg"));
  assert.ok(!isYouTubeThumbnailUrl("http://i.ytimg.com/vi/Ab3_dEf-9hZ/hqdefault.jpg"));
  assert.ok(!isYouTubeThumbnailUrl("https://img.example.com/vi/Ab3_dEf-9hZ/hqdefault.jpg"));
  assert.ok(!isYouTubeThumbnailUrl("https://i.ytimg.com/vi/short/hqdefault.jpg"));
  assert.ok(!isYouTubeThumbnailUrl("https://www.youtube.com/embed/Ab3_dEf-9hZ"));
  assert.ok(!isYouTubeThumbnailUrl(null));
});

test("the oEmbed thumbnail is used when it is this video's, else the standard one for its ID", () => {
  assert.equal(youTubeThumbnailUrl("Ab3_dEf-9hZ", "https://i.ytimg.com/vi/Ab3_dEf-9hZ/hq2.jpg"), "https://i.ytimg.com/vi/Ab3_dEf-9hZ/hq2.jpg");
  assert.equal(youTubeThumbnailUrl("Ab3_dEf-9hZ", "https://i.ytimg.com/vi/Zz3_dEf-9hZ/hq2.jpg"), "https://i.ytimg.com/vi/Ab3_dEf-9hZ/hqdefault.jpg");
  assert.equal(youTubeThumbnailUrl("Ab3_dEf-9hZ", "https://elsewhere.example/thumb.jpg"), "https://i.ytimg.com/vi/Ab3_dEf-9hZ/hqdefault.jpg");
  assert.equal(youTubeThumbnailUrl("Ab3_dEf-9hZ", undefined), "https://i.ytimg.com/vi/Ab3_dEf-9hZ/hqdefault.jpg");
  assert.equal(youTubeThumbnailUrl(null, "https://i.ytimg.com/vi/Ab3_dEf-9hZ/hq2.jpg"), null);
  assert.equal(youTubeThumbnailUrl("not-an-id", undefined), null);
});
