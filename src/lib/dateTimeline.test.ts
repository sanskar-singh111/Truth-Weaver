// Tests for the report's timeline of dates. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { dayText, realDay, timelineItems } from "./dateTimeline";

const now = new Date("2026-11-23T12:00:00Z");

test("dates that name a day are read as that day, in the forms the search and the post give", () => {
  assert.equal(realDay("2026-10-09", now), "2026-10-09");
  assert.equal(realDay("2026-10-09 22:41 UTC", now), "2026-10-09");
  assert.equal(realDay("2026-10-12T00:00:00Z", now), "2026-10-12");
  assert.equal(realDay("Thu, 09 Oct 2026 07:00:00 GMT", now), "2026-10-09");
  assert.equal(realDay("Oct 9, 2026", now), "2026-10-09");
  assert.equal(realDay("9 October 2026", now), "2026-10-09");
});

test("relative, partial, impossible and future dates are left out", () => {
  for (const text of ["3 days ago", "yesterday", "October 2026", "2026", "2026-02-30", "Feb 30, 2026", "", null, "2027-01-01"]) {
    assert.equal(realDay(text as string | null, now), null, String(text));
  }
});

test("a day is written out in words", () => {
  assert.equal(dayText("2026-10-09"), "9 October 2026");
});

test("the timeline lists the post, fact-checks and sources by day, oldest first, each once", () => {
  const items = timelineItems({
    now,
    post: { postedAt: "2026-10-09 22:41 UTC", platform: "X", url: "https://example.com/post" },
    sources: [
      { date: "Oct 10, 2026", title: "Later report", publisher: "example.org", url: "https://example.org/a", number: 2 },
      { date: "2 days ago", title: "Undated", publisher: "example.net", url: "https://example.net/b", number: 3 },
      { date: "2026-10-09", title: "Same day", publisher: "example.net", url: "https://example.net/c", number: 1 },
      { date: "2026-10-10", title: "Repeat", publisher: "example.org", url: "https://example.org/a", number: 2 },
    ],
    factChecks: [
      { reviewDate: "2026-10-12T00:00:00Z", title: "Check", publisher: "Checker", url: "https://checker.example/x", rating: "False", aboutThisClaim: true },
      { reviewDate: "2026-09-01", title: "Other", publisher: "Checker", url: "https://checker.example/y", rating: "False" },
    ],
  });
  assert.deepEqual(
    items.map((i) => [i.day, i.kind, i.label]),
    [
      ["2026-09-01", "fact_check", 'Fact-check published by Checker, rated "False" (may be about a different claim)'],
      ["2026-10-09", "post", "Post published on X"],
      ["2026-10-09", "source", "Source [1] published by example.net"],
      ["2026-10-10", "source", "Source [2] published by example.org"],
      ["2026-10-12", "fact_check", 'Fact-check published by Checker, rated "False"'],
    ]
  );
});

test("with fewer than two real dates there is no timeline", () => {
  assert.deepEqual(timelineItems({ now, post: { postedAt: "2026-10-09" }, sources: [{ date: "3 days ago" }] }), []);
  assert.deepEqual(timelineItems({ now }), []);
});
