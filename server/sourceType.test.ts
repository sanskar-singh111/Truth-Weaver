// Tests for source types. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { classifySourceType, notASourceReason, onListedFactChecker, onListedNewsOrFactChecker } from "./sourceType";

test("dedicated fact-checkers are fact-checkers", () => {
  for (const url of [
    "https://quoteinvestigator.com/2020/01/01/some-quote/",
    "https://www.altnews.in/some-story/",
    "https://hindi.altnews.in/some-story/",
    "https://www.boomlive.in/fact-check/some-story",
    "https://factly.in/some-story/",
    "https://www.vishvasnews.com/viral/some-story/",
    "https://newschecker.in/fact-check/some-story",
    "https://youturn.in/factcheck/some-story.html",
  ]) {
    assert.equal(classifySourceType(url), "fact-checker", url);
  }
});

test("a fact-check desk under a news site's path is a fact-checker", () => {
  for (const url of [
    "https://www.reuters.com/fact-check/some-story-2026-10-01/",
    "https://www.indiatoday.in/fact-check/story/some-story-123",
    "https://apnews.com/hub/ap-fact-check",
    "https://timesofindia.indiatimes.com/times-fact-check/news/some-story/articleshow/1.cms",
    "https://www.theguardian.com/news/reality-check/2020/jan/01/some-story",
  ]) {
    assert.equal(classifySourceType(url), "fact-checker", url);
  }
});

test("the rest of a news site that has a desk stays news", () => {
  assert.equal(classifySourceType("https://www.reuters.com/world/some-story-2026-10-01/"), "news");
  assert.equal(classifySourceType("https://apnews.com/hub/politics"), "news");
  assert.equal(classifySourceType("https://apnews.com/hub/ap-fact-checking-elsewhere"), "news");
  assert.equal(classifySourceType("https://timesofindia.indiatimes.com/india/some-story/articleshow/1.cms"), "news");
  assert.equal(classifySourceType("https://www.reporters-collective.in/trc/some-investigation"), "news");
});

test("a fact-checker's post on a social platform is social media", () => {
  assert.equal(classifySourceType("https://x.com/altnews/status/1"), "social media");
});

test("results from the fact-check API are fact-checkers, and bad URLs are other", () => {
  assert.equal(classifySourceType("https://example.org/a", true), "fact-checker");
  assert.equal(classifySourceType("not a url"), "other");
  assert.equal(classifySourceType("https://example.org/a"), "other");
});

test("a site that rates outlets is not a fact-checker, though its name says fact check", () => {
  assert.equal(classifySourceType("https://mediabiasfactcheck.com/some-outlet/"), "other");
  assert.equal(classifySourceType("https://www.mediabiasfactcheck.com/fact-check/some-outlet/"), "other");
});

test("a Threads post is social media at either of its addresses", () => {
  assert.equal(classifySourceType("https://www.threads.com/@valleydaily/post/AbC123"), "social media");
  assert.equal(classifySourceType("https://www.threads.net/@valleydaily/post/AbC123"), "social media");
});

test("a search provider's knowledge pages and company-profile directories are never sources", () => {
  for (const url of [
    "https://www.tavily.com/knowledge/some-topic",
    "https://tavily.com/knowledge",
    "https://tracxn.com/d/companies/some-firm/__abc",
    "https://rocketreach.co/some-firm-profile_b5c",
    "https://www.cbinsights.com/company/some-firm",
    "https://www.crunchbase.com/organization/some-firm",
    "https://www.zoominfo.com/c/some-firm/123",
  ]) {
    assert.ok(notASourceReason(url), url);
  }
  for (const url of [
    "https://tavily.com/blog/some-post",
    "https://www.newsdesk.com/knowledge/some-story",
    "https://www.reuters.com/business/some-firm-raises-funds",
    "not a url",
  ]) {
    assert.equal(notASourceReason(url), null, url);
  }
});

test("prediction markets are never sources, on any of their subdomains", () => {
  for (const url of [
    "https://polymarket.com/event/some-question",
    "https://www.kalshi.com/markets/some-market",
    "https://manifold.markets/someone/will-it-happen",
    "https://news.polymarket.com/some-post",
  ]) {
    assert.equal(notASourceReason(url), "a prediction market", url);
  }
  for (const url of ["https://notpolymarket.com/event/some-question", "https://www.reuters.com/markets/some-story"]) {
    assert.equal(notASourceReason(url), null, url);
  }
});

test("review, listing, booking and coupon sites are never sources, in any country", () => {
  for (const url of [
    "https://www.yelp.com/biz/some-cafe-some-town",
    "https://m.yelp.co.uk/biz/some-cafe",
    "https://www.tripadvisor.com/Hotel_Review-g1-d2-Reviews-Some_Hotel.html",
    "https://www.tripadvisor.co.uk/Restaurant_Review-g1-d2",
    "https://www.tripadvisor.in/Attraction_Review-g1-d2",
    "https://www.booking.com/hotel/us/some-hotel.html",
    "https://www.expedia.com/Some-Hotel.h123.Hotel-Information",
    "https://www.expedia.ca/Some-Hotel.h123",
    "https://www.hotels.com/ho123/",
    "https://www.groupon.com/deals/some-spa",
    "https://www.groupon.de/deals/some-spa",
    "https://www.retailmenot.com/view/some-shop.com",
    "https://www.hotdeals.com/coupons/some-hotel-promo-codes",
    "https://www.someshopcoupons.com/store/x",
    "https://www.vouchercodes.co.uk/some-shop",
    "https://www.promocodes.com/some-shop",
  ]) {
    assert.equal(notASourceReason(url), "a review, listing, booking or coupon site", url);
  }
  for (const url of [
    "https://www.notyelp.com/biz/x",
    "https://www.reuters.com/world/some-hotel-fire",
    "https://www.example.com/booking-a-hotel-in-a-storm",
    "https://www.bookingnews.org/story",
  ]) {
    assert.equal(notASourceReason(url), null, url);
  }
});

test("real-estate listing sites are never sources; a news page about housing is", () => {
  for (const url of [
    "https://www.apartments.com/10-some-ave-sometown-ca-unit-1/abc123",
    "https://www.zillow.com/homedetails/1-Some-St-Sometown-CA-00000/1_zpid/",
    "https://www.realtor.com/realestateandhomes-detail/1-Some-St_Sometown_CA_00000",
    "https://www.99acres.com/some-flat-in-some-sector-ffid",
    "https://www.magicbricks.com/propertyDetails/some-flat",
    "https://housing.com/in/buy/resale/page/123-some-flat",
    "https://m.trulia.com/home/1-some-st",
  ]) {
    assert.equal(notASourceReason(url), "a real-estate listing site", url);
  }
  for (const url of ["https://www.reuters.com/world/housing-market-slows", "https://www.affordablehousingnews.com/story", "https://www.notzillow.com/x"]) {
    assert.equal(notASourceReason(url), null, url);
  }
});

test("a listed fact-checker's site or desk is told from a page that only says fact-check", () => {
  for (const url of ["https://factly.in/some-check", "https://english.factcrescendo.com/2026/01/01/x", "https://apnews.com/hub/ap-fact-check/some"]) {
    assert.equal(onListedFactChecker(url), true, url);
  }
  for (const url of ["https://www.example-news.com/fact-check/some", "https://notfactly.in/x", "https://apnews.com/article/x", "not a url"]) {
    assert.equal(onListedFactChecker(url), false, url);
  }
});

test("reputable outlets across regions and beats are listed news sites; archives and blogs are not", () => {
  for (const url of [
    "https://www.thenewsminute.com/a",
    "https://www.theatlantic.com/a",
    "https://www.irishtimes.com/a",
    "https://www.dawn.com/news/1",
    "https://www.theverge.com/a",
    "https://www.nature.com/articles/a",
    "https://www.defensenews.com/a",
    "https://www.statnews.com/a",
    "https://www.ndtvprofit.com/a",
  ]) {
    assert.equal(onListedNewsOrFactChecker(url), true, url);
  }
  for (const url of ["https://ghostarchive.org/varchive/a", "https://someone.blogspot.com/a", "https://news-today-24.com/a"]) {
    assert.equal(onListedNewsOrFactChecker(url), false, url);
  }
});
