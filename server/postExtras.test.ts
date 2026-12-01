// Tests for what else a social post carries besides its own text. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { POST_IMAGES_MAX, REDDIT_BODY_MAX_CHARS, REDDIT_TITLE_ONLY_NOTE, redditOembedPost, redditOembedUrl, subredditOf, isOpenableLink, redditPostDate, tiktokDateFromId, isProfileLink, isRedditMediaUrl, redditImageUrls, redditLinkedPage, xAltTexts, xPhotoUrls, xFirstLink, xQuotedPost, xReplyParent, xReplyParentId } from "./postExtras";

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

const POST_URL = "https://x.com/someone/status/1800000000000000001";

test("an X post's first link is taken from its facets, else its text, skipping its own platform, profiles and itself", () => {
  const facets = (...urls: string[]) => ({ raw_text: { text: "", facets: urls.map((u) => ({ type: "url", indices: [0, 1], original: "https://t.co/x", replacement: u })) } });
  assert.equal(xFirstLink(tweet(facets("https://x.com/other/status/1", "https://news.example.test/story-about-the-bridge")), POST_URL), "https://news.example.test/story-about-the-bridge");
  assert.equal(xFirstLink(tweet({ text: "Read: https://news.example.test/a-story." }), POST_URL), "https://news.example.test/a-story");
  // Its own platform's pages, a short link to it, a profile elsewhere, or nothing at all
  assert.equal(xFirstLink(tweet(facets("https://twitter.com/someone", "https://t.co/abc", "https://www.instagram.com/someone/")), POST_URL), null);
  assert.equal(xFirstLink(tweet(), POST_URL), null);
  // A mention facet is no link
  assert.equal(xFirstLink(tweet({ raw_text: { facets: [{ type: "mention", replacement: "https://news.example.test/x" }] } }), POST_URL), null);
});

test("profiles are told from posts and articles", () => {
  for (const profile of ["https://www.youtube.com/@channelname", "https://instagram.com/name/", "https://www.facebook.com/somepage", "https://t.me/somechannel", "https://www.linkedin.com/in/someone", "https://www.reddit.com/user/someone"]) {
    assert.ok(isProfileLink(profile), profile);
  }
  for (const page of ["https://www.youtube.com/watch?v=abcdefghijk", "https://www.instagram.com/p/AbC123/", "https://news.example.test/2026/03/14/story", "https://example.test/about"]) {
    assert.ok(!isProfileLink(page), page);
  }
  assert.ok(!isOpenableLink("mailto:a@b.test", "X (Twitter)", POST_URL));
  assert.ok(!isOpenableLink(`${POST_URL}?s=20`, "Other", POST_URL));
});

const REDDIT_POST_URL = "https://www.reddit.com/r/news/comments/abc123/a_title/";

test("a Reddit link post's article is a page it links to, never media; its image and video links are media", () => {
  const linkPost = { url: "https://news.example.test/2026/03/14/story", is_self: false };
  assert.equal(redditLinkedPage(linkPost, REDDIT_POST_URL), "https://news.example.test/2026/03/14/story");
  assert.equal(isRedditMediaUrl(linkPost.url), false);
  for (const media of ["https://i.redd.it/abc.jpg", "https://v.redd.it/xyz", "https://i.imgur.com/abc.png", "https://cdn.example.test/clip.mp4"]) {
    assert.ok(isRedditMediaUrl(media), media);
    assert.equal(redditLinkedPage({ url: media }, REDDIT_POST_URL), null);
  }
  // A text post, a gallery, a link to Reddit itself, or the post's own address
  assert.equal(redditLinkedPage({ url: REDDIT_POST_URL, is_self: true }, REDDIT_POST_URL), null);
  assert.equal(redditLinkedPage({ url: "https://www.reddit.com/gallery/abc123", is_gallery: true }, REDDIT_POST_URL), null);
  assert.equal(redditLinkedPage({ url: "https://www.reddit.com/r/other/comments/zzz/x/" }, REDDIT_POST_URL), null);
  // The destination Reddit gives for a crosspost-style link wins
  assert.equal(redditLinkedPage({ url: "https://www.reddit.com/r/x/comments/1/", url_overridden_by_dest: "https://news.example.test/other" }, REDDIT_POST_URL), "https://news.example.test/other");
  assert.equal(isRedditMediaUrl(undefined), false);
});

test("up to three of an X post's photos are taken, in order", () => {
  assert.equal(POST_IMAGES_MAX, 3);
  const photos = ["a", "b", "c", "d"].map((x) => ({ url: `https://pbs.twimg.com/media/${x}.jpg` }));
  assert.deepEqual(xPhotoUrls(tweet({ media: { photos } })), photos.slice(0, 3).map((p) => p.url));
  assert.deepEqual(xPhotoUrls(tweet({ media: { photos: [{ url: "" }, photos[1]] } })), [photos[1].url]);
  assert.deepEqual(xPhotoUrls(tweet()), []);
});

test("a Reddit gallery's images come from its JSON in gallery order, up to three; else the post's own image", () => {
  const gallery = {
    is_gallery: true,
    url: "https://www.reddit.com/gallery/abc123",
    gallery_data: { items: [{ media_id: "m2" }, { media_id: "m1" }, { media_id: "bad" }, { media_id: "m3" }, { media_id: "m4" }] },
    media_metadata: {
      m1: { status: "valid", e: "Image", s: { u: "https://preview.redd.it/one.jpg?width=640&amp;s=x" } },
      m2: { status: "valid", e: "Image", s: { u: "https://preview.redd.it/two.jpg?width=640&amp;s=y" } },
      bad: { status: "failed" },
      m3: { status: "valid", e: "Image", s: { u: "https://preview.redd.it/three.jpg" } },
      m4: { status: "valid", e: "Image", s: { u: "https://preview.redd.it/four.jpg" } },
    },
  };
  assert.deepEqual(redditImageUrls(gallery), ["https://preview.redd.it/two.jpg?width=640&s=y", "https://preview.redd.it/one.jpg?width=640&s=x", "https://preview.redd.it/three.jpg"]);
  assert.deepEqual(redditImageUrls({ url: "https://i.redd.it/single.png" }), ["https://i.redd.it/single.png"]);
  assert.deepEqual(redditImageUrls({ url: "https://news.example.test/story" }), []);
  assert.deepEqual(redditImageUrls({}), []);
});

test("a TikTok video's date is read from the top 32 bits of its ID", () => {
  const id = (BigInt(1_700_000_000) * 2n ** 32n + 12_345n).toString();
  assert.equal(tiktokDateFromId(id)?.toISOString(), "2023-11-14T22:13:20.000Z");
  // Too short, not digits, too early or in the future
  assert.equal(tiktokDateFromId("12345"), null);
  assert.equal(tiktokDateFromId("abc"), null);
  assert.equal(tiktokDateFromId((BigInt(1_000_000_000) * 2n ** 32n).toString()), null);
  assert.equal(tiktokDateFromId((BigInt(Math.floor(Date.now() / 1000) + 30 * 86_400) * 2n ** 32n).toString()), null);
  assert.equal(tiktokDateFromId(undefined), null);
});

test("a Reddit post's date is read from created_utc, and its body is kept to 1,500 characters", () => {
  assert.equal(redditPostDate({ created_utc: 1_700_000_000 })?.toISOString(), "2023-11-14T22:13:20.000Z");
  assert.equal(redditPostDate({ created_utc: "1700000000.0" })?.toISOString(), "2023-11-14T22:13:20.000Z");
  assert.equal(redditPostDate({}), null);
  assert.equal(redditPostDate({ created_utc: Date.now() / 1000 + 30 * 86_400 }), null);
  assert.equal(REDDIT_BODY_MAX_CHARS, 1_500);
});

test("a Reddit post Reddit refuses is read from its oEmbed title and author", () => {
  const post = "https://www.reddit.com/r/somesub/comments/abc123/some_title/";
  assert.equal(redditOembedUrl(post), "https://www.reddit.com/oembed?url=https%3A%2F%2Fwww.reddit.com%2Fr%2Fsomesub%2Fcomments%2Fabc123%2Fsome_title%2F");
  assert.deepEqual(redditOembedPost({ type: "rich", title: "  A post's title ", author_name: "someone", provider_name: "reddit" }), { title: "A post's title", author: "someone" });
  assert.deepEqual(redditOembedPost({ title: "A title" }), { title: "A title", author: null });
  assert.equal(redditOembedPost({ author_name: "someone" }), null);
  assert.equal(redditOembedPost(null), null);
  assert.equal(subredditOf(post), "r/somesub");
  assert.equal(subredditOf("https://www.reddit.com/user/someone/"), null);
  assert.match(REDDIT_TITLE_ONLY_NOTE, /only its title and author were read/);
});
