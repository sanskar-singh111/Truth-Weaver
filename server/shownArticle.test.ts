// Tests for matching an article shown in a video to a search result. Run with: npm test
// The headlines, outlets and sites are made up for these tests.

import { test } from "node:test";
import assert from "node:assert/strict";
import { daysBetween, headlineOverlap, isoDay, matchShownArticle, outletMatches, readPublishedDate } from "./shownArticle";

const RESULTS = [
  { title: "Rivermouth dam opens to traffic after 20 years", url: "https://www.valleytimes.com/news/dam-opens", publisher: "valleytimes.com" },
  { title: "Rivermouth dam opens to traffic after 20 years - Hilltop Herald", url: "https://hilltopherald.example/dam", publisher: "hilltopherald.example" },
  { title: "Weather this weekend", url: "https://www.valleytimes.com/weather", publisher: "valleytimes.com" },
];

test("headlineOverlap counts the headline's words that a title has, ignoring short filler words", () => {
  assert.deepEqual(headlineOverlap("Dam opens to traffic", "Rivermouth dam opens to traffic"), { share: 1, matched: 3 });
  assert.equal(headlineOverlap("Dam opens to traffic", "Weather this weekend").matched, 0);
});

test("outletMatches finds the outlet in the site, the publisher or the title", () => {
  assert.equal(outletMatches("The Valley Times", RESULTS[0]), true);
  assert.equal(outletMatches("Hilltop Herald", RESULTS[0]), false);
  assert.equal(outletMatches("Hilltop Herald", RESULTS[1]), true);
  assert.equal(outletMatches("TV", RESULTS[0]), false);
});

test("matchShownArticle needs the headline's words and, when an outlet was read, that outlet", () => {
  assert.equal(matchShownArticle("Rivermouth dam opens to traffic", "The Valley Times", RESULTS), RESULTS[0]);
  assert.equal(matchShownArticle("Rivermouth dam opens to traffic", "Hilltop Herald", RESULTS), RESULTS[1]);
  assert.equal(matchShownArticle("Rivermouth dam opens to traffic", null, RESULTS), RESULTS[0]);
  // The right headline on another outlet's site is not the article shown
  assert.equal(matchShownArticle("Rivermouth dam opens to traffic", "Coastline Daily", RESULTS), null);
  assert.equal(matchShownArticle("Mayor resigns over budget row", "The Valley Times", RESULTS), null);
  assert.equal(matchShownArticle("Rivermouth dam", null, []), null);
});

test("readPublishedDate reads the date from meta tags, JSON-LD or a time element", () => {
  assert.equal(readPublishedDate('<meta property="article:published_time" content="2019-03-12T08:00:00+05:30">'), "2019-03-12");
  assert.equal(readPublishedDate('<meta content="2021-07-01" itemprop="datePublished">'), "2021-07-01");
  assert.equal(readPublishedDate('<script type="application/ld+json">{"datePublished": "2020-01-05T10:00:00Z"}</script>'), "2020-01-05");
  assert.equal(readPublishedDate('<time datetime="2018-11-30">30 Nov</time>'), "2018-11-30");
  assert.equal(readPublishedDate("<p>no date here</p>"), null);
});

test("isoDay and daysBetween read dates and count whole days", () => {
  assert.equal(isoDay("Tue, 12 Mar 2019 10:00:00 GMT"), "2019-03-12");
  assert.equal(isoDay("not a date"), null);
  assert.equal(daysBetween("2026-10-10", "2026-10-17T18:24:34Z"), 7);
  assert.equal(daysBetween(null, "2026-10-17"), null);
});
