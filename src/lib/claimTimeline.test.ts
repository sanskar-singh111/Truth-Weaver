// Tests for the claim timeline's layout. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { clock, timelineRows, timelineSeconds } from "./claimTimeline";

test("a time reads as m:ss", () => {
  assert.equal(clock(0), "0:00");
  assert.equal(clock(6.58), "0:07");
  assert.equal(clock(83.99), "1:24");
  assert.equal(clock(-2), "0:00");
});

test("the timeline is as long as the video, else as long as its last claim", () => {
  const claims = [
    { id: "V1", start: 13.9, end: 19.5, verdict: "Unverified" },
    { id: "V2", start: 0, end: 6.5, verdict: "Supported" },
  ];
  assert.equal(timelineSeconds(claims, 83.99), 83.99);
  assert.equal(timelineSeconds(claims, null), 19.5);
  assert.equal(timelineSeconds(claims, 0), 19.5);
  assert.equal(timelineSeconds([], undefined), null);
});

test("claims are placed in the order they are said, with the label on the roomier side", () => {
  const rows = timelineRows(
    [
      { id: "V1", start: 13.9, end: 19.5, verdict: "Unverified" },
      { id: "V2", start: 0, end: 6.5, verdict: "Supported" },
      { id: "V7", start: 58.2, end: 62, verdict: null },
    ],
    84
  );
  assert.deepEqual(
    rows.map((r) => [r.claim.id, Math.round(r.percent), r.labelSide]),
    [
      ["V2", 0, "right"],
      ["V1", 17, "right"],
      ["V7", 69, "left"],
    ]
  );
});

test("a claim timed past the video's length stays on the timeline", () => {
  const [row] = timelineRows([{ id: "V1", start: 90, end: 95, verdict: "Supported" }], 84);
  assert.equal(row.percent, 100);
  assert.equal(row.labelSide, "left");
});
