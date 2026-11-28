// Tests for the browser's image fingerprint (dHash) and the near-match lookup. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { VerificationResult } from "../types/verification";
import { dHashFromGrey, findNearImage, greyCells, hashDistance, isFlatHash, nearImageLine, NEAR_IMAGE_MAX_DISTANCE } from "./imageHash";

function upload(fingerprint: string, sha: string, dhash: string | undefined, extra: Partial<VerificationResult> = {}): VerificationResult {
  return {
    fingerprint,
    status: "completed",
    is_video: false,
    engine_used: "test",
    duration_seconds: 1,
    sources: [],
    image_dhash: dhash,
    backend_img_data: { sha256: sha },
    data: { overall_verdict: { verdict_label: "Misleading" } as any, scores: {} as any },
    ...extra,
  } as VerificationResult;
}

// Flips the lowest `n` bits of a 16-hex-digit hash
function flipBits(hash: string, n: number): string {
  const value = BigInt(`0x${hash}`) ^ ((1n << BigInt(n)) - 1n);
  return value.toString(16).padStart(16, "0");
}

test("each bit says whether a cell is brighter than the one to its right", () => {
  // Every row falls from left to right: all 64 bits set
  const falling = Array.from({ length: 72 }, (_, i) => 100 - (i % 9));
  assert.equal(dHashFromGrey(falling), "ffffffffffffffff");
  // Every row rises: none set
  const rising = Array.from({ length: 72 }, (_, i) => i % 9);
  assert.equal(dHashFromGrey(rising), "0000000000000000");
  // Only the first row falls: its 8 bits come first
  const firstRow = Array.from({ length: 72 }, (_, i) => (i < 9 ? 100 - i : i % 9));
  assert.equal(dHashFromGrey(firstRow), "ff00000000000000");
  assert.throws(() => dHashFromGrey([1, 2, 3]));
});

test("cells are the grey average of their pixels", () => {
  // A 9 x 8 canvas of 1-pixel cells: grey from each pixel's red, green and blue
  const rgba = new Array(72 * 4).fill(0);
  rgba[0] = 255;
  rgba[1] = 255;
  rgba[2] = 255;
  const cells = greyCells(rgba, 1);
  assert.equal(cells.length, 72);
  assert.ok(Math.abs(cells[0] - 255) < 1e-9);
  assert.equal(cells[1], 0);
});

test("distance counts differing bits, and is null for anything that is not a hash", () => {
  assert.equal(hashDistance("0000000000000000", "0000000000000000"), 0);
  assert.equal(hashDistance("0000000000000000", "ffffffffffffffff"), 64);
  assert.equal(hashDistance("0123456789abcdef", flipBits("0123456789abcdef", 5)), 5);
  assert.equal(hashDistance("0123", "0123"), null);
  assert.equal(hashDistance(null, "0000000000000000"), null);
});

test("a nearly flat image's hash is not used", () => {
  assert.equal(isFlatHash("0000000000000000"), true);
  assert.equal(isFlatHash("0000000000000007"), true);
  assert.equal(isFlatHash("ffffffffffffffff"), true);
  assert.equal(isFlatHash("f10e62e1c5acccdc"), false);
});

test("a close image that is another file is matched; the same file, a far image or a flat one is not", () => {
  const hash = "f10e62e1c5acccdc";
  const history = [
    upload("far", "s1", flipBits(hash, NEAR_IMAGE_MAX_DISTANCE + 5)),
    upload("near", "s2", flipBits(hash, 6)),
    upload("nearer", "s3", flipBits(hash, 2)),
    upload("no-hash", "s4", undefined),
  ];
  const match = findNearImage(upload("new", "s9", hash), history);
  assert.equal(match?.result.fingerprint, "nearer");
  assert.equal(match?.distance, 2);

  // The same file is the same check (src/lib/pastChecks.ts), not a near match
  assert.equal(findNearImage(upload("new", "s3", flipBits(hash, 2)), [history[2]]), null);
  assert.equal(findNearImage(upload("new", "s9", hash), [history[0]]), null);
  assert.equal(findNearImage(upload("new", "s9", "0000000000000000"), [upload("old", "s1", "0000000000000001")]), null);
  assert.equal(findNearImage(upload("new", "s9", undefined), history), null);
  assert.equal(findNearImage(upload("near", "s2", flipBits(hash, 6)), [history[1]]), null);
});

test("the card names the date and the earlier verdict", () => {
  const old = upload("old", "s1", "f10e62e1c5acccdc", { checked_at: "2026-11-02T10:00:00Z" });
  assert.equal(
    nearImageLine({ distance: 3, result: old }, "en-GB"),
    "A very similar image was checked on 2 Nov 2026 (Misleading). This one may be edited: compare them."
  );
  assert.equal(
    nearImageLine({ distance: 3, result: upload("old", "s1", "f10e62e1c5acccdc") }),
    "A very similar image was checked earlier (Misleading). This one may be edited: compare them."
  );
});
