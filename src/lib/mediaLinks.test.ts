// Tests for the client's media link helpers. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { directXVideoUrl } from "./mediaLinks";

test("only an https link on video.twimg.com is played straight from X", () => {
  const mp4 = "https://video.twimg.com/amplify_video/1/vid/avc1/720x1280/abc.mp4?tag=14";
  assert.equal(directXVideoUrl(mp4), mp4);
  assert.equal(directXVideoUrl("http://video.twimg.com/a.mp4"), null);
  assert.equal(directXVideoUrl("https://pbs.twimg.com/a.jpg"), null);
  assert.equal(directXVideoUrl("https://video.twimg.com.example.com/a.mp4"), null);
  assert.equal(directXVideoUrl("https://video.twimg.com:8443/a.mp4"), null);
  assert.equal(directXVideoUrl("/api/stream-proxy?url=x"), null);
  assert.equal(directXVideoUrl(null), null);
});
