// Tests for reading YouTube links in the report. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { youTubeNoCookieEmbed, youTubeThumbnail, youTubeVideoId } from "./youTube";

test("the video ID is read from every usual kind of YouTube link", () => {
  for (const link of [
    "https://www.youtube.com/watch?v=abcDEF12345",
    "https://m.youtube.com/watch?v=abcDEF12345&t=30s",
    "https://youtu.be/abcDEF12345?si=x",
    "https://www.youtube.com/shorts/abcDEF12345",
    "https://www.youtube.com/embed/abcDEF12345",
    "https://www.youtube-nocookie.com/embed/abcDEF12345",
    "https://www.youtube.com/live/abcDEF12345",
  ]) {
    assert.equal(youTubeVideoId(link), "abcDEF12345", link);
  }
});

test("other links, channel pages and malformed IDs give no video", () => {
  for (const link of ["https://example.com/watch?v=abcDEF12345", "https://www.youtube.com/@channel", "https://www.youtube.com/watch?v=short", "javascript:alert(1)", "", null]) {
    assert.equal(youTubeVideoId(link as string | null), null, String(link));
  }
});

test("the thumbnail comes from YouTube's image host and the player from youtube-nocookie.com", () => {
  assert.equal(youTubeThumbnail("abcDEF12345"), "https://i.ytimg.com/vi/abcDEF12345/hqdefault.jpg");
  assert.equal(youTubeNoCookieEmbed("abcDEF12345"), "https://www.youtube-nocookie.com/embed/abcDEF12345?autoplay=1&rel=0");
});
