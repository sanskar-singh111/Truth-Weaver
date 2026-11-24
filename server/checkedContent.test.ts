// Tests for the content being checked, which is never a source. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CHECKED_CONTENT_HEADING,
  CHECKED_CONTENT_LIMITS_BACKUP,
  CHECKED_CONTENT_LIMITS_FULL,
  checkedContentBlock,
  checkedContentKeys,
  contentUrlKey,
  isCheckedContentUrl,
  keepNumberedSources,
} from "./checkedContent";
import { evidenceRuleBreach } from "./evidenceRule";

const ARTICLE = "https://www.example-news.test/city/2026/03/14/bridge-opens-to-traffic";

test("the block lists each item with no source number and says it is not a source", () => {
  const block = checkedContentBlock([
    { kind: "post_text", text: "The new bridge opens today." },
    { kind: "quoted_post", text: "Bridge opening set for Monday", author: "@cityhall", url: "https://x.com/cityhall/status/1234567890" },
    { kind: "alt_text", text: "A bridge at dusk" },
    { kind: "linked_page", text: "" },
  ]);
  assert.ok(block.includes(`${CHECKED_CONTENT_HEADING}:`));
  assert.match(block, /- Post text: "The new bridge opens today\."/);
  assert.match(block, /- Post it quotes \(by @cityhall, at https:\/\/x\.com\/cityhall\/status\/1234567890\): "Bridge opening set for Monday"/);
  assert.match(block, /Alt text/);
  // An item with no text is left out, and nothing in the block is numbered
  assert.doesNotMatch(block, /Page the post links to/);
  assert.doesNotMatch(block, /\[\d+\]/);
  assert.match(block, /never cite it, never count it as support or refutation/);
  // Nothing to show: no block
  assert.equal(checkedContentBlock([]), "");
  assert.equal(checkedContentBlock([{ kind: "article_body", text: "  " }]), "");
});

test("an article's body is cut to the tier's length; the post's own text never is", () => {
  const body = "word ".repeat(1_000);
  const full = checkedContentBlock([{ kind: "article_body", text: body }], CHECKED_CONTENT_LIMITS_FULL);
  const backup = checkedContentBlock([{ kind: "article_body", text: body }], CHECKED_CONTENT_LIMITS_BACKUP);
  const quoted = (block: string) => block.match(/: "([^"]*)"/)![1];
  assert.ok(quoted(full).length <= CHECKED_CONTENT_LIMITS_FULL.body + 1 && quoted(full).length > 1_000);
  assert.ok(quoted(backup).length <= CHECKED_CONTENT_LIMITS_BACKUP.body + 1 && quoted(backup).length > 400);
  assert.equal(CHECKED_CONTENT_LIMITS_FULL.body, 1_500);
  assert.equal(CHECKED_CONTENT_LIMITS_BACKUP.body, 600);
  const post = checkedContentBlock([{ kind: "post_text", text: body }], CHECKED_CONTENT_LIMITS_BACKUP);
  assert.ok(quoted(post).length > 4_000);
});

test("addresses are compared without www, amp, query, fragment or a trailing slash, and posts by their ID", () => {
  assert.equal(contentUrlKey(ARTICLE), contentUrlKey("https://example-news.test/city/2026/03/14/bridge-opens-to-traffic/?utm_source=x#top"));
  assert.equal(contentUrlKey(ARTICLE), contentUrlKey("https://amp.example-news.test/city/2026/03/14/bridge-opens-to-traffic/amp/"));
  assert.notEqual(contentUrlKey(ARTICLE), contentUrlKey("https://www.example-news.test/city/2026/03/14/another-story"));
  assert.equal(contentUrlKey("https://twitter.com/a/status/1234567890"), contentUrlKey("https://x.com/i/web/status/1234567890?s=20"));
  assert.equal(contentUrlKey("not a url"), null);
  const keys = checkedContentKeys([ARTICLE, null, "https://youtu.be/abcdefghijk"]);
  assert.ok(isCheckedContentUrl("https://www.youtube.com/watch?v=abcdefghijk", keys));
  assert.ok(!isCheckedContentUrl("https://www.example-news.test/other", keys));
  assert.ok(!isCheckedContentUrl(undefined, keys));
});

test("the model's sources entries that name no numbered source, or the content being checked, are dropped", () => {
  const urls: Record<number, string> = { 1: "https://wire.test/report", 2: ARTICLE };
  const keys = checkedContentKeys([ARTICLE]);
  const { kept, dropped } = keepNumberedSources(
    [{ n: 1, stance: "supports" }, { n: 2, stance: "supports" }, { n: 9, stance: "supports" }, { n: "post", stance: "supports" }],
    (n) => urls[n] ?? null,
    keys
  );
  assert.deepEqual(kept.map((e) => e.n), [1]);
  assert.deepEqual(dropped, [2, 9, 0]);
});

test("when the only support is the claim's own article, the answer cannot be Supported", () => {
  // The search for the article's claim found the article itself and nothing else
  const keys = checkedContentKeys([ARTICLE]);
  const found = [{ url: "https://example-news.test/city/2026/03/14/bridge-opens-to-traffic?ref=search", source_type: "news" }];
  const sources = found.filter((r) => !isCheckedContentUrl(r.url, keys));
  assert.equal(sources.length, 0);
  // The model's answer leans on it anyway: with no numbered source, the evidence rule breaks
  const citations = sources.map((s, i) => ({ number: i + 1, source_type: s.source_type }));
  const answer = { overall_verdict: { verdict_label: "Supported", takeaway: "The bridge opened, as the article says [1]." } };
  assert.deepEqual(evidenceRuleBreach("Supported", answer, citations), { kind: "no_sources" });
  // And its "sources" entry for the article is dropped
  assert.deepEqual(keepNumberedSources([{ n: 1, stance: "supports" }], () => ARTICLE, keys).kept, []);
});

test("a post text with a backup length is cut to it for the backup tiers only", () => {
  const text = `A title - ${"body ".repeat(400)}`;
  const item = { kind: "post_text" as const, text, backupMaxChars: 610 };
  const quoted = (block: string) => block.match(/: "([^"]*)"/)![1];
  assert.equal(quoted(checkedContentBlock([item], CHECKED_CONTENT_LIMITS_FULL)), text.replace(/\s+/g, " ").trim());
  assert.ok(quoted(checkedContentBlock([item], CHECKED_CONTENT_LIMITS_BACKUP)).length <= 611);
});
