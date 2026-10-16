// Tests for the media proxy's signed links. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { createMediaLinkSigner, mediaProxySecret } from "./mediaLinks";

const VIDEO = "https://video.twimg.com/amplify_video/1/vid/avc1/720x1280/a.mp4?tag=14";

function parts(link: string) {
  const q = new URL(link, "http://app.test").searchParams;
  return { url: q.get("url"), exp: q.get("exp"), sig: q.get("sig") };
}

test("a link the server signed is accepted until it expires", () => {
  let t = Date.parse("2026-10-16T10:00:00Z");
  const signer = createMediaLinkSigner("made-up-test-secret", 2 * 3600_000, () => t);
  const p = parts(signer.sign(VIDEO));
  assert.equal(p.url, VIDEO);
  assert.equal(signer.verify(p.url, p.exp, p.sig), "ok");
  t += 2 * 3600_000 - 1000;
  assert.equal(signer.verify(p.url, p.exp, p.sig), "ok");
  t += 2000;
  assert.equal(signer.verify(p.url, p.exp, p.sig), "expired");
});

test("unsigned, altered and foreign links are refused", () => {
  const signer = createMediaLinkSigner("made-up-test-secret");
  const p = parts(signer.sign(VIDEO));
  assert.equal(signer.verify(VIDEO, undefined, undefined), "missing");
  assert.equal(signer.verify(VIDEO.replace("a.mp4", "b.mp4"), p.exp, p.sig), "invalid");
  assert.equal(signer.verify(p.url, String(Number(p.exp) + 3600), p.sig), "invalid");
  assert.equal(signer.verify(p.url, p.exp, p.sig!.slice(0, -2) + "AA"), "invalid");
  assert.equal(signer.verify(p.url, "soon", p.sig), "invalid");
  // Signed with another secret (another server, or this one before a restart without a set secret)
  const other = parts(createMediaLinkSigner("another-made-up-secret").sign(VIDEO));
  assert.equal(signer.verify(other.url, other.exp, other.sig), "invalid");
});

test("uses MEDIA_PROXY_SECRET when set, and a random secret otherwise", () => {
  assert.deepEqual(mediaProxySecret({ MEDIA_PROXY_SECRET: "configured-made-up-secret" }), { secret: "configured-made-up-secret", generated: false });
  const a = mediaProxySecret({});
  const b = mediaProxySecret({});
  assert.equal(a.generated, true);
  assert.equal(a.secret.length, 64);
  assert.notEqual(a.secret, b.secret);
});
