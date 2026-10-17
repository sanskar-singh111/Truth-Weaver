// Tests for the date limits of the news search. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { describeNewsWindow, newsWindowAroundPost, newsWindowForClaimDate } from "./newsWindow";

const now = new Date("2026-10-17T12:00:00Z");

test("a post's window runs from five days before the day it was posted to two days after", () => {
  assert.deepEqual(newsWindowAroundPost("2026-10-16 20:22 UTC"), { startDate: "2026-10-11", endDate: "2026-10-18" });
  assert.equal(newsWindowAroundPost(undefined), null);
  assert.equal(newsWindowAroundPost("not a date"), null);
});

test("a day the claim names gives a week on each side, in any of the usual forms", () => {
  const expected = { startDate: "2026-10-01", endDate: "2026-10-15" };
  assert.deepEqual(newsWindowForClaimDate("A protest in Delhi scheduled for 8 October 2026.", now), expected);
  assert.deepEqual(newsWindowForClaimDate("Missiles hit the airport on October 8, 2026", now), expected);
  assert.deepEqual(newsWindowForClaimDate("Reported on 2026-10-08", now), expected);
  assert.deepEqual(newsWindowForClaimDate("8th Oct 2026 strike", now), expected);
});

test("a month and year gives the month plus a week; a year alone gives the year", () => {
  assert.deepEqual(newsWindowForClaimDate("Houthi missiles struck the airport in October 2026.", now), {
    startDate: "2026-10-01",
    endDate: "2026-11-07",
  });
  assert.deepEqual(newsWindowForClaimDate("कोटा में अक्टूबर 2026 में झगड़ा", now), { startDate: "2026-10-01", endDate: "2026-11-07" });
  assert.deepEqual(newsWindowForClaimDate("The 2019 floods in Kerala", now), { startDate: "2019-01-01", endDate: "2019-12-31" });
});

test("no date or an implausible year gives null; an impossible day gives its month", () => {
  assert.equal(newsWindowForClaimDate("Muslim persons banned at some garba events", now), null);
  assert.equal(newsWindowForClaimDate("The march may go ahead", now), null);
  assert.equal(newsWindowForClaimDate("Flight 1066 landed", now), null);
  assert.equal(newsWindowForClaimDate("A 2099 prophecy", now), null);
  // An impossible day falls back to its month
  assert.deepEqual(newsWindowForClaimDate("Deadline 31 February 2026", now), { startDate: "2026-02-01", endDate: "2026-03-07" });
});

test("describes a window for the log", () => {
  assert.equal(describeNewsWindow({ timeRange: "year" }), "the last 12 months");
  assert.equal(describeNewsWindow({ startDate: "2026-10-11", endDate: "2026-10-18" }), "2026-10-11 to 2026-10-18");
});
