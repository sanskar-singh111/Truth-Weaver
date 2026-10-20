// Tests for spotting Instagram links. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { firstInstagramUrl, isInstagramHost, isInstagramUrl, withoutInstagramUrls } from "./instagram";

test("Instagram's hosts and their subdomains are recognised, look-alikes are not", () => {
  for (const host of ["instagram.com", "www.instagram.com", "m.instagram.com", "INSTAGRAM.COM", "instagr.am", "www.instagram.com."]) assert.ok(isInstagramHost(host), host);
  for (const host of ["notinstagram.com", "instagram.com.example.org", "example.com", "instagram-fan.net"]) assert.equal(isInstagramHost(host), false, host);
});

test("an Instagram link is found in a URL or in text, and taken out of text", () => {
  assert.ok(isInstagramUrl("https://www.instagram.com/reel/AbC123/?igsh=xyz"));
  assert.equal(isInstagramUrl("not a url"), false);
  assert.equal(isInstagramUrl(""), false);
  assert.equal(firstInstagramUrl("Is this true? https://example.org/a https://instagr.am/p/XyZ"), "https://instagr.am/p/XyZ");
  assert.equal(firstInstagramUrl("https://example.org/a"), null);
  assert.equal(withoutInstagramUrls("Is this true? https://www.instagram.com/reel/AbC123/ see https://example.org/a"), "Is this true? see https://example.org/a");
});
