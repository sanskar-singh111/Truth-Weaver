// Tests for reading who posted a linked post. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { handleFromProfileUrl, oembedPostText, xAuthor } from "./postAuthor";

test("an X author is what the API reported, and nothing is filled in", () => {
  assert.deepEqual(xAuthor("Example User", "example_user01"), { authorName: "Example User", authorHandle: "@example_user01" });
  assert.deepEqual(xAuthor("  ", "@someone"), { authorName: undefined, authorHandle: "@someone" });
  // No placeholder name or "@x" handle, and the "i" of an x.com/i/status link is not a user
  assert.deepEqual(xAuthor(undefined, undefined), { authorName: undefined, authorHandle: undefined });
  assert.deepEqual(xAuthor(null, "i"), { authorName: undefined, authorHandle: undefined });
});

test("a handle is read only from a profile address that holds one", () => {
  assert.equal(handleFromProfileUrl("https://twitter.com/example_user01", "x"), "@example_user01");
  assert.equal(handleFromProfileUrl("https://x.com/Someone/", "x"), "@Someone");
  assert.equal(handleFromProfileUrl("https://twitter.com/i", "x"), undefined);
  assert.equal(handleFromProfileUrl("https://twitter.com/someone/status/1", "x"), undefined);
  assert.equal(handleFromProfileUrl("https://www.youtube.com/@NewsChannel", "youtube"), "@NewsChannel");
  // A channel ID or legacy user address is not a handle, and a channel's name is never made into one
  assert.equal(handleFromProfileUrl("https://www.youtube.com/channel/UCabc123", "youtube"), undefined);
  assert.equal(handleFromProfileUrl("https://www.youtube.com/user/oldname", "youtube"), undefined);
  assert.equal(handleFromProfileUrl(undefined, "youtube"), undefined);
});

test("a video post's text is its title and who published it, never a placeholder", () => {
  assert.equal(oembedPostText("Dam opens", "Valley News", "published by channel"), '"Dam opens" published by channel Valley News');
  assert.equal(oembedPostText("Dam opens", "", "by"), '"Dam opens"');
  assert.equal(oembedPostText(undefined, "Valley News", "by"), null);
});
