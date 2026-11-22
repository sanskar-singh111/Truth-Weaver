// Tests for fact-check discovery for media and the same-clip rule. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  LOW_SCORE_NOTE,
  aboutThisEvent,
  lensMatchedPage,
  mediaFactCheckQuery,
  mediaFactCheckRating,
  sameClipRule,
  sameClipTie,
  sameClipWarning,
  specificEventTerms,
  specificEventWords,
  titleNamesEventMedia,
  sightengineFinding,
  withSightengineFinding,
  type MediaFactCheck,
  LENS_FACT_CHECK_LOOKUPS_MAX,
  LENS_FACT_CHECK_NOT_READ,
  lensFactCheckLookups,
  lensPageReturned,
  lensTitleQuery,
} from "./mediaFactCheck";
import { FACT_CHECK_DOMAINS, classifySourceType } from "./sourceType";

test("the fact-checkers' list has the sites that rate viral media", () => {
  for (const domain of [
    "factcheck.afp.com", "leadstories.com", "snopes.com", "politifact.com", "factcheck.org", "boomlive.in",
    "altnews.in", "factly.in", "newschecker.in", "vishvasnews.com", "factcheck.pib.gov.in",
  ]) {
    assert.ok(FACT_CHECK_DOMAINS.includes(domain), domain);
    assert.equal(classifySourceType(`https://${domain}/some-check`), "fact-checker");
  }
});

test("the query is the event in a few words, the media's noun and the rating words", () => {
  assert.equal(
    mediaFactCheckQuery("Riverton harbour crane collapse during storm", "video"),
    "Riverton harbour crane collapse during storm video AI-generated OR fake OR old OR misleading"
  );
  // At most eight words of the event, without links, hashtags or handles
  assert.equal(
    mediaFactCheckQuery("#Breaking one two three four five six seven eight nine @someone https://example.com/x", "photo"),
    "one two three four five six seven eight photo AI-generated OR fake OR old OR misleading"
  );
  // Separators and the punctuation around words are left out; words keep their own apostrophes
  assert.equal(
    mediaFactCheckQuery("Harbour News | 'It's gone': crane falls; (storm)", "video"),
    "Harbour News It's gone crane falls storm video AI-generated OR fake OR old OR misleading"
  );
  // Oddities seen in the media put "AI-generated" first, outside the list
  assert.equal(mediaFactCheckQuery("Crane collapse", "video", ["the same man appears twice"]), "Crane collapse video AI-generated fake OR old OR misleading");
  assert.equal(mediaFactCheckQuery("Crane collapse", "video", ["  "]), "Crane collapse video AI-generated OR fake OR old OR misleading");
  assert.equal(mediaFactCheckQuery("   ", "video"), null);
});

test("a fact-checker's rating of the media is read from its words, the most telling first", () => {
  assert.equal(mediaFactCheckRating("Fact Check: Viral video of flooded runway is AI-generated"), "AI-generated");
  assert.equal(mediaFactCheckRating("This clip was made with AI and is fake"), "AI-generated");
  assert.equal(mediaFactCheckRating("Old video falsely shared as recent storm"), "old");
  assert.equal(mediaFactCheckRating("Misleading claim about the bridge"), "misleading");
  assert.equal(mediaFactCheckRating("Fake letter attributed to the mayor"), "fake");
  assert.equal(mediaFactCheckRating("What we know about the storm"), null);
});

test("a fact-check is tied to the post when it names the post, its ID or account, or Lens matched its site", () => {
  const post = { url: "https://x.com/someone/status/1234567890123", postId: "1234567890123", handle: "someone_here" };
  const page = (text: string, url = "https://factcheck.example-checker.org/a") => ({ url, text });
  assert.equal(sameClipTie(page("A post at https://x.com/someone/status/1234567890123 shared it"), post, []), "names_post");
  assert.equal(sameClipTie(page("The account @someone_here posted the clip"), post, []), "names_post");
  assert.equal(sameClipTie(page("A clip shared widely online"), post, ["https://factcheck.example-checker.org/other-page"]), "lens_match");
  // A Lens match on another site, even another of the same publisher's, does not tie it
  assert.equal(sameClipTie(page("A clip shared widely online"), post, ["https://www.example-checker.org/x", "https://news.example.com/y"]), null);
  assert.equal(sameClipTie(page("A clip shared widely online"), post, []), null);
});

test("a page dated well before the post is about an earlier event", () => {
  assert.equal(aboutThisEvent({ aboutEvent: true, pageDay: "2023-04-01", postDay: "2026-11-16" }), false);
  assert.equal(aboutThisEvent({ aboutEvent: true, pageDay: "2026-11-15", postDay: "2026-11-16" }), true);
  assert.equal(aboutThisEvent({ aboutEvent: true, pageDay: null, postDay: "2026-11-16" }), true);
  assert.equal(aboutThisEvent({ aboutEvent: false, pageDay: "2026-11-15", postDay: "2026-11-16" }), false);
});

const check = (over: Partial<MediaFactCheck> = {}): MediaFactCheck => ({
  url: "https://factcheck.example-checker.org/a",
  title: "Viral clip is AI-generated",
  publisher: "example-checker.org",
  rating: "AI-generated",
  tie: null,
  number: 4,
  ...over,
});

test("an untied fact-check of matching media keeps the verdict from Supported, with the warning", () => {
  const rule = sameClipRule("Supported", [check()], [], "video");
  assert.equal(rule.label, "Unverified");
  assert.equal(rule.warning?.text, "Fact-checkers rated a video matching this description as AI-generated. It is not confirmed to be this same clip.");
  assert.equal(rule.warning?.links[0].url, "https://factcheck.example-checker.org/a");
  // Already Unverified: unchanged, and the warning is still shown
  const unverified = sameClipRule("Unverified", [check()], [], "video");
  assert.equal(unverified.label, null);
  assert.ok(unverified.warning);
});

test("an untied fact-check cannot by itself make the verdict Misleading or Contradicted", () => {
  for (const label of ["Misleading", "Contradicted"]) {
    assert.equal(sameClipRule(label, [check()], [{ number: 4, social: false }], "video").label, "Unverified");
    // Social media refuting beside it changes nothing
    assert.equal(sameClipRule(label, [check()], [{ number: 4, social: false }, { number: 1, social: true }], "video").label, "Unverified");
    // Another source that refutes carries the verdict
    assert.equal(sameClipRule(label, [check()], [{ number: 4, social: false }, { number: 2, social: false }], "video").label, null);
  }
});

test("a fact-check that names the post, or that Lens matched, may carry Misleading or Contradicted", () => {
  for (const tie of ["names_post", "lens_match"] as const) {
    const rule = sameClipRule("Contradicted", [check({ tie })], [{ number: 4, social: false }], "video");
    assert.equal(rule.label, null);
    assert.equal(rule.warning, null);
    // But never Supported against it
    assert.equal(sameClipRule("Supported", [check({ tie })], [], "video").label, "Unverified");
  }
});

test("a fact-checker's page that gives the media no rating leaves the verdict alone", () => {
  const rule = sameClipRule("Supported", [check({ rating: null })], [], "video");
  assert.deepEqual(rule, { label: null, reason: null, warning: null });
  assert.equal(sameClipWarning("old", "photo"), "Fact-checkers rated a photo matching this description as old. It is not confirmed to be this same clip.");
});

test("the detector's key finding is written from the measured scores, and a low one says it does not show the media is real", () => {
  const low = sightengineFinding({ ai: 0, deepfake: 0.4, frames: 2 }, 40);
  assert.equal(
    low,
    `Sightengine, an automated detector, scored the highest-scoring of 2 sampled frames 0% likely AI-generated and 0.4% likely a deepfake: an automated signal, not proof; ${LOW_SCORE_NOTE}.`
  );
  const high = sightengineFinding({ ai: 82, deepfake: null, frames: null }, 40);
  assert.equal(high, "Sightengine, an automated detector, scored the media 82% likely AI-generated: an automated signal, not proof, that the media may be AI-generated or manipulated.");
  assert.ok(!high?.includes(LOW_SCORE_NOTE));
  // Nothing measured: no finding, and the model's lines stay
  assert.equal(sightengineFinding({ ai: null, deepfake: null, frames: 2 }, 40), null);
  const points = ["The event was reported [1].", "Automated Sightengine checks detected no AI-generation signals in the frames."];
  assert.deepEqual(withSightengineFinding(points, null), points);
  // A finding replaces whatever the model wrote about the detector, in any wording
  assert.deepEqual(withSightengineFinding(points, low), ["The event was reported [1].", low]);
});

test("an older fact-check of a recycled clip stays eligible when Lens matched the post's picture on that very page", () => {
  const older = "https://factcheck.example-checker.org/2023/04/flooded-terminal-clip";
  const post = { url: "https://x.com/someone/status/1234567890123", postId: "1234567890123", handle: "someone_here" };
  // Dated weeks before the post, so it is held out of the sources by date alone
  assert.equal(aboutThisEvent({ aboutEvent: true, pageDay: "2023-04-02", postDay: "2026-11-16" }), false);
  // Lens matched this page (www., a trailing slash or a query aside): it comes back in, tied by Lens
  for (const link of [older, "https://www.factcheck.example-checker.org/2023/04/flooded-terminal-clip/", `${older}?utm_source=x`]) {
    assert.ok(lensMatchedPage(older, [link]), link);
  }
  assert.equal(sameClipTie({ url: older, text: "An old clip of a flooded terminal" }, post, [older]), "lens_match");
  const rule = sameClipRule("Contradicted", [{ url: older, title: "Old clip", publisher: null, rating: "old", tie: "lens_match", number: 5 }], [{ number: 5, social: false }], "video");
  assert.equal(rule.label, null);
  // Without a match on that page (none at all, or only another page of the same site) it stays out
  assert.ok(!lensMatchedPage(older, []));
  assert.ok(!lensMatchedPage(older, ["https://factcheck.example-checker.org/2025/01/another-clip"]));
  assert.ok(!lensMatchedPage("not a url", [older]));
});

test("a page stands as a check of the post's media only when its title names the event's specific terms and a video or image", () => {
  const terms = specificEventTerms([{ en: "QRA", hi: null }, { en: "US airports", hi: null }, { en: "Riverton harbour", hi: "रिवरटन बंदरगाह" }], []);
  // Generic terms ("US airports") are left out; specific ones and their other spellings are kept
  assert.deepEqual(terms, ["QRA", "Riverton harbour", "रिवरटन बंदरगाह"]);
  assert.ok(titleNamesEventMedia({ title: "Fact Check: Video of passengers stranded after QRA ground stop is AI-generated" }, terms));
  assert.ok(titleNamesEventMedia({ title: "No rating here", ratedClaim: "Photo shows Riverton harbour flooded" }, terms));
  // A page on another event that only mentions the agency in its body, or a title with no media, or only generic words
  assert.ok(!titleNamesEventMedia({ title: "Did an airline ignore a storm warning?" }, terms));
  assert.ok(!titleNamesEventMedia({ title: "What the QRA said about funding" }, terms));
  assert.ok(!titleNamesEventMedia({ title: "Viral video of US airports is fake" }, terms));
  assert.ok(!titleNamesEventMedia({ title: null }, terms));
  // Without anchors the post's name-like words stand in, generic ones left out
  assert.deepEqual(specificEventTerms(null, ["video", "qra", "usa"]), ["qra"]);
  assert.deepEqual(specificEventTerms([], ["U.S.", "Airport"]), []);
});

test("a title that names the agency with another of its stories is not this event", () => {
  const terms = specificEventTerms([{ en: "QRA", hi: null }], []);
  const words = specificEventWords(["grounded", "flights", "cancelled", "airport", "ग्राउंडेड"]);
  assert.deepEqual(words, ["grounded", "cancelled", "ग्राउंडेड"]);
  assert.ok(titleNamesEventMedia({ title: "Video of crowds after QRA grounded all flights is AI-generated" }, terms, words));
  assert.ok(!titleNamesEventMedia({ title: "Does video show the QRA chief changing his stance on funding?" }, terms, words));
  // Only generic event words: the specific term and the media are enough
  assert.ok(titleNamesEventMedia({ title: "Does video show the QRA chief changing his stance on funding?" }, terms, specificEventWords(["flights", "airport"])));
});

test("a fact-checker's page Lens found the post's picture on is looked up only when it is the same image, on a fact-checker's site and not found already", () => {
  const isChecker = (url: string) => /^https:\/\/(www\.)?checker\.example\//.test(url);
  const pages = [
    { link: "https://checker.example/a", same_image: true, title: "A" },
    { link: "https://checker.example/b", same_image: false, title: "B" },
    { link: "https://news.example/c", same_image: true, title: "C" },
    { link: null, same_image: true, title: "D" },
    { link: "https://checker.example/e", title: "E" },
    { link: "https://www.checker.example/f/", same_image: true, title: "F" },
    { link: "https://checker.example/g", same_image: true, title: "G" },
    { link: "https://checker.example/h", same_image: true, title: "H" },
  ];
  assert.equal(LENS_FACT_CHECK_LOOKUPS_MAX, 2);
  // F was found by a search already (same page, written another way)
  const picked = lensFactCheckLookups(pages, ["https://checker.example/f"], isChecker);
  assert.deepEqual(picked.map((p) => p.title), ["A", "G"]);
  assert.deepEqual(lensFactCheckLookups(pages, [], isChecker, 5).map((p) => p.title), ["A", "F", "G", "H"]);
});

test("the lookup searches the match's title, and only the very page counts as returned", () => {
  assert.equal(lensTitleQuery("Fact Check: A Clip Is NOT From This Week ..."), "Fact Check: A Clip Is NOT From This Week");
  assert.equal(lensTitleQuery("Fact Check: A Clip Is Old…"), "Fact Check: A Clip Is Old");
  assert.equal(lensTitleQuery(" ... "), null);
  assert.equal(lensTitleQuery(null), null);
  const isChecker = (url: string) => url.startsWith("https://checker.example/") || url.startsWith("https://www.checker.example/");
  const results = [{ url: "https://checker.example/other" }, { url: "https://www.checker.example/page/" }, { url: "https://copy.example/page" }];
  assert.equal(lensPageReturned(results, "https://checker.example/page", isChecker)?.url, "https://www.checker.example/page/");
  assert.equal(lensPageReturned([{ url: "https://copy.example/page" }], "https://copy.example/page", isChecker), null);
  assert.equal(lensPageReturned([], "https://checker.example/page", isChecker), null);
  assert.equal(LENS_FACT_CHECK_NOT_READ, "Found by reverse image search; not read");
});
