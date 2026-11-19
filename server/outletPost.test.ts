// Tests for the checks that a source is about a news outlet's own post. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { aboutPostFirst, accountIsOutlet, carriesPostMedia, headlinesMatch, mediaIdsInHtml, outletOwnPost, postMediaId } from "./outletPost";
import { canTieMedia, mediaTieBreach } from "./evidenceRule";

test("a post's video or post ID is read from YouTube and X addresses only", () => {
  assert.equal(postMediaId("https://www.youtube.com/shorts/Ab3_dEf-9hZ"), "Ab3_dEf-9hZ");
  assert.equal(postMediaId("https://www.youtube.com/watch?feature=share&v=Ab3_dEf-9hZ"), "Ab3_dEf-9hZ");
  assert.equal(postMediaId("https://youtu.be/Ab3_dEf-9hZ?si=x"), "Ab3_dEf-9hZ");
  assert.equal(postMediaId("https://x.com/SomeOutlet/status/1850000000000000001"), "1850000000000000001");
  assert.equal(postMediaId("https://twitter.com/i/web/status/1850000000000000001"), "1850000000000000001");
  assert.equal(postMediaId("https://example.com/news/story-123"), null);
  assert.equal(postMediaId(undefined), null);
});

test("the videos and posts a page embeds or links are listed once each", () => {
  const html =
    '<iframe src="https://www.youtube.com/embed/Ab3_dEf-9hZ?rel=0"></iframe>' +
    '<a href="https://www.youtube.com/watch?v=Ab3_dEf-9hZ">again</a>' +
    '<blockquote><a href="https://twitter.com/SomeOutlet/status/1850000000000000001">post</a></blockquote>' +
    '<a href="https://www.youtube.com/channel/UCxxxxxxxxxxxxxxxxxxxxxx">a channel, not a video</a>';
  assert.deepEqual(mediaIdsInHtml(html), ["Ab3_dEf-9hZ", "1850000000000000001"]);
  assert.deepEqual(mediaIdsInHtml("<p>no media</p>"), []);
});

test("a source carries the post's media when its text or its page has the post's ID", () => {
  assert.ok(carriesPostMedia("Watch: https://youtu.be/Ab3_dEf-9hZ", [], "Ab3_dEf-9hZ"));
  assert.ok(carriesPostMedia("A story with no link", ["zzzzzzzzzzz", "Ab3_dEf-9hZ"], "Ab3_dEf-9hZ"));
  // Another video, an ID that is only part of a longer token, or no ID at all
  assert.ok(!carriesPostMedia("https://youtu.be/Zz3_dEf-9hZ", ["Zz3_dEf-9hZ"], "Ab3_dEf-9hZ"));
  assert.ok(!carriesPostMedia("xAb3_dEf-9hZx", null, "Ab3_dEf-9hZ"));
  assert.ok(!carriesPostMedia("1850000000000000001", ["1850000000000000001"], null));
});

test("an account is an outlet's official account only when its handle is the site's name", () => {
  assert.ok(accountIsOutlet("@NewsDesk", "https://www.newsdesk.com/india/story-1"));
  assert.ok(accountIsOutlet("@the_daily", "https://thedaily.in/story"));
  assert.ok(accountIsOutlet("@citytimes", "https://citytimes.bigpaper.com/story"));
  assert.ok(accountIsOutlet("@NewsDesk", "https://hindi.newsdesk.com/story"));
  // A look-alike handle, a handle that is a generic part of the address, a short handle, no handle
  assert.ok(!accountIsOutlet("@newsdesk_live", "https://www.newsdesk.com/story"));
  assert.ok(!accountIsOutlet("@newsdesk24", "https://www.newsdesk.com/story"));
  assert.ok(!accountIsOutlet("@news", "https://news.example.com/story"));
  assert.ok(!accountIsOutlet("@com", "https://www.newsdesk.com/story"));
  assert.ok(!accountIsOutlet("@nd", "https://nd.com/story"));
  assert.ok(!accountIsOutlet(undefined, "https://www.newsdesk.com/story"));
  assert.ok(!accountIsOutlet("@newsdesk", "not a url"));
});

test("headlines match when most words of one are in the other, either way round", () => {
  assert.ok(headlinesMatch("Guards Detain Man For Forcing Entry Into Airport Terminal", "Guards detain man for forcing entry into airport terminal, video shows"));
  // A longer post text whose headline is the source's title
  assert.ok(headlinesMatch("Guards detain man for forcing entry into airport terminal. More on our site, follow for updates every hour", "Guards Detain Man Forcing Entry Airport Terminal"));
  assert.ok(!headlinesMatch("Guards detain man at airport terminal", "Flood waters rise in the river valley after heavy rain"));
  assert.ok(!headlinesMatch("", "Anything at all here"));
});

const post = { handle: "@NewsDesk", headline: "Guards Detain Man For Forcing Entry Into Airport Terminal" };
const outletReport = { url: "https://www.newsdesk.com/india/guards-detain-man-123", title: "Guards Detain Man For Forcing Entry Into Airport Terminal" };

test("the outlet's own post ties to the outlet's report of the same story", () => {
  assert.ok(outletOwnPost(post, outletReport));
  // Another outlet's report of the same story, or the outlet's report of another story
  assert.ok(!outletOwnPost(post, { ...outletReport, url: "https://www.otherpaper.com/story" }));
  assert.ok(!outletOwnPost(post, { ...outletReport, title: "Floods close the river road for a week" }));
});

test("a look-alike channel named after an outlet does not tie to that outlet's report", () => {
  // Display name "NewsDesk", but the handle is not the outlet's
  assert.ok(!outletOwnPost({ handle: "@newsdesk_news_live", headline: post.headline }, outletReport));
  // No handle at all: a display name alone is never enough
  assert.ok(!outletOwnPost({ handle: undefined, headline: post.headline }, outletReport));
});

test("a source about the post itself can tie its media, and keeps a Supported verdict the model named no source for", () => {
  const base = { text: "Guards detain man at airport", isFactChecker: false, passesRelevance: true, quotesPost: false, namesAccount: false };
  assert.equal(canTieMedia(base), false);
  assert.equal(canTieMedia({ ...base, isAboutPostItself: true }), true);
  const data = { media_tied_by: 0 };
  assert.equal(mediaTieBreach("Supported", data, true, () => false, 2), null);
  assert.deepEqual(mediaTieBreach("Supported", data, true, () => false, null), { kind: "media_not_tied", named: null });
});

test("sources about the post itself come first, so a tier given only the first few still sees them", () => {
  const sources = ["a", "b", "outlet", "c"];
  assert.deepEqual(aboutPostFirst(sources, (s) => s === "outlet").slice(0, 2), ["outlet", "a"]);
  assert.deepEqual(aboutPostFirst(sources, () => false), sources);
});
