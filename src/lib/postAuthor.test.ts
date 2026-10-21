// Tests for who a result says posted a post. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { postAuthor } from "./postAuthor";

test("a name and handle read from the post are kept", () => {
  assert.deepEqual(postAuthor({ platform: "X (Twitter)", author: "Example User", handle: "@example_user01" }), { name: "Example User", handle: "@example_user01" });
  assert.deepEqual(postAuthor({ platform: "YouTube", author: "Valley News", handle: "@ValleyNews" }), { name: "Valley News", handle: "@ValleyNews" });
});

test("values older servers filled in are not presented as the author", () => {
  assert.deepEqual(postAuthor({ platform: "X (Twitter)", author: "X User", handle: "@x" }), { name: null, handle: null });
  assert.deepEqual(postAuthor({ platform: "YouTube", author: "YouTube Creator", handle: "@YouTube Creator" }), { name: null, handle: null });
  assert.deepEqual(postAuthor({ platform: "TikTok", author: "TikTok Creator" }), { name: null, handle: null });
  // A YouTube handle that is only "@" and the channel's name was made from it, not read
  assert.deepEqual(postAuthor({ platform: "YouTube", author: "Valley News Live", handle: "@Valley News Live" }), { name: "Valley News Live", handle: null });
});

test("nothing given is nothing shown", () => {
  assert.deepEqual(postAuthor({ author: "  ", handle: "" }), { name: null, handle: null });
  assert.deepEqual(postAuthor(null), { name: null, handle: null });
});
