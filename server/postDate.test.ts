// Tests for a post's or page's publication date in its searches and prompt. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { dateFromUrlPath, dateQueryTerm, pageDate, publishedPromptLines, withDateTerm, youTubePublishedDay, DATE_TERM_MONTH_MAX_DAYS } from "./postDate";
import { mediaFactCheckQuery } from "./mediaFactCheck";

test("the day a URL's path gives", () => {
  assert.equal(dateFromUrlPath("https://news.example/video/feed/2024/6/30/crowds-cheer-the-winners"), "2024-06-30");
  assert.equal(dateFromUrlPath("https://news.example/2026/11/13/world/harbour-storm"), "2026-11-13");
  assert.equal(dateFromUrlPath("https://paper.example/world/2025-03-04/harbour-reopens.html"), "2025-03-04");
  assert.equal(dateFromUrlPath("https://paper.example/archive/20230105/story"), "2023-01-05");
  // No whole day, an impossible day, or numbers that are an id
  assert.equal(dateFromUrlPath("https://paper.example/2024/06/harbour-reopens"), null);
  assert.equal(dateFromUrlPath("https://paper.example/2024/2/30/story"), null);
  assert.equal(dateFromUrlPath("https://paper.example/story/133380823.cms"), null);
  assert.equal(dateFromUrlPath("not a url"), null);
});

test("a page's date: its metadata first, then its address", () => {
  const html = `<head><meta property="article:published_time" content="2024-07-01T09:15:00Z"></head>`;
  assert.deepEqual(pageDate(html, "https://news.example/2024/6/30/story"), { day: "2024-07-01", from: "page" });
  assert.deepEqual(pageDate("<head><title>A headline</title></head>", "https://news.example/2024/6/30/story"), { day: "2024-06-30", from: "url" });
  assert.deepEqual(pageDate(null, "https://news.example/2024/6/30/story"), { day: "2024-06-30", from: "url" });
  assert.equal(pageDate("<p>no date</p>", "https://news.example/story"), null);
});

test("a YouTube watch page's upload date", () => {
  // The day as YouTube writes it, in the time zone it gives
  assert.equal(youTubePublishedDay(`<meta itemprop="datePublished" content="2026-11-18T22:03:41-08:00">`), "2026-11-18");
  assert.equal(youTubePublishedDay(`<meta content="2026-11-18" itemprop="uploadDate">`), "2026-11-18");
  assert.equal(youTubePublishedDay(`{"microformat":{"playerMicroformatRenderer":{"publishDate":"2026-10-02T04:00:00-07:00"}}}`), "2026-10-02");
  assert.equal(youTubePublishedDay("<html>nothing</html>"), null);
});

test("a recent post's searches name its month and year, an older one's its year", () => {
  const now = new Date("2026-11-22T12:00:00Z");
  assert.equal(dateQueryTerm("2026-10-16 03:59 UTC", now), "October 2026");
  assert.equal(dateQueryTerm("2026-11-22", now), "November 2026");
  assert.equal(dateQueryTerm("2024-06-30", now), "2024");
  // The month is named up to DATE_TERM_MONTH_MAX_DAYS before the run
  const edge = new Date(now.getTime() - DATE_TERM_MONTH_MAX_DAYS * 86_400_000).toISOString().slice(0, 10);
  assert.match(dateQueryTerm(edge, now) ?? "", /^[A-Z][a-z]+ 2025$/);
  const dayBefore = new Date(now.getTime() - (DATE_TERM_MONTH_MAX_DAYS + 1) * 86_400_000).toISOString().slice(0, 10);
  assert.equal(dateQueryTerm(dayBefore, now), "2025");
  assert.equal(dateQueryTerm(null, now), null);
  assert.equal(dateQueryTerm("not a date", now), null);
});

test("the date term is added to a query unless it already names that year", () => {
  assert.equal(withDateTerm("Crowds cheer as the home side is crowned champions", "2024"), "Crowds cheer as the home side is crowned champions 2024");
  assert.equal(withDateTerm("Harbour crane collapse October 2026", "October 2026"), "Harbour crane collapse October 2026");
  assert.equal(withDateTerm("Harbour crane collapse 2026", "October 2026"), "Harbour crane collapse 2026");
  // A longer number is not the year
  assert.equal(withDateTerm("Flight 20245 diverted", "2024"), "Flight 20245 diverted 2024");
  assert.equal(withDateTerm("Harbour crane collapse", null), "Harbour crane collapse");
  assert.equal(withDateTerm("  ", "2024"), "  ");
});

test("the media fact-check query puts the date after the event", () => {
  assert.equal(
    mediaFactCheckQuery("Riverton harbour crane collapse", "video", [], "October 2026"),
    "Riverton harbour crane collapse October 2026 video AI-generated OR fake OR old OR misleading"
  );
  assert.equal(mediaFactCheckQuery("Riverton harbour crane collapse", "photo"), "Riverton harbour crane collapse photo AI-generated OR fake OR old OR misleading");
});

test("the prompt says to judge the claim as of the publication date", () => {
  assert.equal(
    publishedPromptLines("2024-06-30"),
    "- Published: 2024-06-30\n  Judge the claim as of that date: later events can't support or contradict it.\n"
  );
});
