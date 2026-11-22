// Tests for the time-match rule. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { describeTimeMatch, sameTimeAs, timeMatchCheck, TIME_MATCH_MIN_POST_AGE_DAYS, type TimeMatchSource } from "./timeMatch";

const now = new Date("2026-11-22T10:00:00Z");
const source = (number: number, stance: string | null, extra: Partial<TimeMatchSource> = {}): TimeMatchSource => ({
  number,
  stance,
  date: null,
  url: `https://news.example/story-${number}`,
  title: "Home side crowned champions after final",
  text: "The home side won the final.",
  ...extra,
});

test("a source is about the post's time when dated within 30 days or naming its year", () => {
  assert.equal(sameTimeAs({ date: "2024-07-10", url: "https://x.example/a", title: null, text: "" }, "2024-06-30").same, true);
  assert.equal(sameTimeAs({ date: "Sun, 30 Jun 2024 12:00:00 GMT", url: "https://x.example/a", title: null, text: "" }, "2024-06-30").same, true);
  assert.equal(sameTimeAs({ date: "2026-03-08", url: "https://x.example/a", title: null, text: "" }, "2024-06-30").same, false);
  // The date in its address counts when the result gave none
  assert.equal(sameTimeAs({ date: null, url: "https://x.example/2024/7/1/a", title: null, text: "" }, "2024-06-30").same, true);
  // Its title or text naming the year
  assert.equal(sameTimeAs({ date: "2026-03-08", url: "https://x.example/a", title: "The 2024 final, two years on", text: "" }, "2024-06-30").same, true);
  assert.equal(sameTimeAs({ date: null, url: "https://x.example/a", title: null, text: "Won in 2024." }, "2024-06-30").same, true);
  // A longer number is not the year
  assert.equal(sameTimeAs({ date: null, url: "https://x.example/a", title: "Order 120245", text: "" }, "2024-06-30").same, false);
});

test("a Contradicted verdict about an old post needs a refuting source about its time", () => {
  const otherTime = [source(1, "refutes", { date: "2026-03-08" }), source(2, "refutes", { date: "2026-03-09" })];
  const check = timeMatchCheck({ verdict: "Contradicted", postDate: "2024-06-30", now, sources: otherTime });
  assert.equal(check?.label, "Unverified");
  assert.equal(check?.stance, "refutes");
  assert.equal(check?.checked.length, 2);
  // One refuting source about the post's time keeps it
  const kept = timeMatchCheck({ verdict: "Misleading", postDate: "2024-06-30", now, sources: [...otherTime, source(3, "refutes", { text: "In June 2024 the side won." })] });
  assert.equal(kept?.label, null);
  assert.equal(kept?.matched?.number, 3);
  // A supporting source about the post's time does not keep a Contradicted verdict
  const wrongStance = timeMatchCheck({ verdict: "Contradicted", postDate: "2024-06-30", now, sources: [...otherTime, source(3, "supports", { date: "2024-06-30" })] });
  assert.equal(wrongStance?.label, "Unverified");
});

test("a Supported verdict about an old post needs a supporting source about its time", () => {
  const otherTime = timeMatchCheck({ verdict: "Supported", postDate: "2024-06-30", now, sources: [source(1, "supports", { date: "2026-03-08" }), source(2, "neutral", { date: "2024-06-30" })] });
  assert.equal(otherTime?.label, "Unverified");
  assert.equal(otherTime?.stance, "supports");
  const kept = timeMatchCheck({ verdict: "Supported", postDate: "2024-06-30 18:00 UTC", now, sources: [source(1, "supports", { date: "2024-06-29" })] });
  assert.equal(kept?.label, null);
});

test("without any stance, every relied-on source counts for the verdict's stance", () => {
  const check = timeMatchCheck({ verdict: "Supported", postDate: "2024-06-30", now, sources: [source(1, null, { date: "2024-06-30" })] });
  assert.equal(check?.label, null);
  assert.match(describeTimeMatch(check!, false), /it gave no stances/);
});

test("the rule does not apply to recent posts, unknown dates or other verdicts", () => {
  const sources = [source(1, "refutes", { date: "2020-01-01" })];
  const recent = new Date(now.getTime() - (TIME_MATCH_MIN_POST_AGE_DAYS - 1) * 86_400_000).toISOString().slice(0, 10);
  assert.equal(timeMatchCheck({ verdict: "Contradicted", postDate: recent, now, sources }), null);
  const old = new Date(now.getTime() - TIME_MATCH_MIN_POST_AGE_DAYS * 86_400_000).toISOString().slice(0, 10);
  assert.notEqual(timeMatchCheck({ verdict: "Contradicted", postDate: old, now, sources }), null);
  assert.equal(timeMatchCheck({ verdict: "Contradicted", postDate: null, now, sources }), null);
  for (const verdict of ["Mixed", "Unverified", "Opinion"]) assert.equal(timeMatchCheck({ verdict, postDate: "2024-06-30", now, sources }), null);
});

test("no source at all fails the check", () => {
  const check = timeMatchCheck({ verdict: "Contradicted", postDate: "2024-06-30", now, sources: [] });
  assert.equal(check?.label, "Unverified");
  assert.match(describeTimeMatch(check!, false), /time; none\. None is/);
});

test("a Misleading verdict counts a time-matched source that supports or refutes", () => {
  const otherTime = source(1, "refutes", { date: "2026-03-08" });
  // A supporting source about the post's time keeps Misleading: the facts hold, the framing does not
  const kept = timeMatchCheck({ verdict: "Misleading", postDate: "2024-06-30", now, sources: [otherTime, source(2, "supports", { date: "2024-07-02" })] });
  assert.equal(kept?.label, null);
  assert.equal(kept?.matched?.number, 2);
  assert.deepEqual(kept?.accepted, ["supports", "refutes"]);
  assert.match(describeTimeMatch(kept!, true), /with stance "supports" or "refutes"/);
  // A neutral source does not count, nor does one about another time
  const neutral = timeMatchCheck({ verdict: "Misleading", postDate: "2024-06-30", now, sources: [otherTime, source(2, "neutral", { date: "2024-06-30" })] });
  assert.equal(neutral?.label, "Unverified");
  // Contradicted and Supported still need their own stance
  const contradicted = timeMatchCheck({ verdict: "Contradicted", postDate: "2024-06-30", now, sources: [otherTime, source(2, "supports", { date: "2024-07-02" })] });
  assert.equal(contradicted?.label, "Unverified");
  assert.deepEqual(contradicted?.accepted, ["refutes"]);
  const supported = timeMatchCheck({ verdict: "Supported", postDate: "2024-06-30", now, sources: [source(1, "refutes", { date: "2024-06-30" })] });
  assert.equal(supported?.label, "Unverified");
});
