// Tests for what else a social post carries besides its own text. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { xAltTexts, xQuotedPost, xReplyParent, xReplyParentId } from "./postExtras";

// FxTwitter's answer for a post, in the shape its API gives
const tweet = (extra: Record<string, unknown> = {}) => ({
  id: "1800000000000000001",
  url: "https://x.com/someone/status/1800000000000000001",
  text: "Look at this",
  author: { name: "Someone", screen_name: "someone" },
  replying_to: null,
  replying_to_status: null,
  ...extra,
});

test("a quoted post is read with its text, author, address and first photo; none without a quote", () => {
  const quoting = tweet({
    quote: {
      text: "The bridge opens on Monday.",
      url: "https://x.com/cityhall/status/1799999999999999999",
      author: { name: "City Hall", screen_name: "cityhall" },
      media: { photos: [{ url: "https://pbs.twimg.com/media/a.jpg" }, { url: "https://pbs.twimg.com/media/b.jpg" }] },
    },
  });
  assert.deepEqual(xQuotedPost(quoting), {
    text: "The bridge opens on Monday.",
    author: "@cityhall",
    url: "https://x.com/cityhall/status/1799999999999999999",
    imageUrl: "https://pbs.twimg.com/media/a.jpg",
  });
  assert.equal(xQuotedPost(tweet()), null);
  assert.equal(xQuotedPost(tweet({ quote: { text: "  " } })), null);
  assert.equal(xQuotedPost(tweet({ quote: { text: "No media", author: { name: "Only A Name" } } }))?.author, "Only A Name");
});

test("a reply's parent ID is read from the v1 or the v2 field, and only a post ID counts", () => {
  assert.equal(xReplyParentId(tweet()), null);
  assert.equal(xReplyParentId(tweet({ replying_to: "cityhall", replying_to_status: "1799999999999999999" })), "1799999999999999999");
  assert.equal(xReplyParentId(tweet({ replying_to: { screen_name: "cityhall", status: "1799999999999999998" } })), "1799999999999999998");
  assert.equal(xReplyParentId(tweet({ replying_to_status: "../profile" })), null);
  assert.deepEqual(xReplyParent({ text: "Parent text", author: { screen_name: "cityhall" }, url: "https://x.com/cityhall/status/1" }), {
    text: "Parent text",
    author: "@cityhall",
    url: "https://x.com/cityhall/status/1",
  });
  assert.equal(xReplyParent({ text: "" }), null);
  assert.equal(xReplyParent(undefined), null);
});

test("alt text is read from each photo, in order, without empty ones or repeats", () => {
  const withAlt = tweet({ media: { photos: [{ url: "a", altText: "A bridge at dusk" }, { url: "b", altText: "" }, { url: "c" }, { url: "d", altText: "A bridge at dusk" }, { url: "e", alt_text: "The crowd" }] } });
  assert.deepEqual(xAltTexts(withAlt), ["A bridge at dusk", "The crowd"]);
  assert.deepEqual(xAltTexts(tweet()), []);
});
