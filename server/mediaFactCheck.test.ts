// Tests for fact-check discovery for media and the same-clip rule. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  LOW_SCORE_NOTE,
  aboutThisEvent,
  lensMatchedPage,
  mediaFactCheckQuery,
  mediaFactCheckRating,
  aboutMediaPage,
  mediaRatingOf,
  mediaTieRule,
  mergeSameClipWarnings,
  similarMediaWarning,
  sameClipRule,
  sameClipTie,
  sameClipWarning,
  specificEventTerms,
  specificEventWords,
  titleNamesEventMedia,
  sightengineFinding,
  withSightengineFinding,
  type MediaFactCheck,
  type MediaTieSource,
  LENS_FACT_CHECK_LOOKUPS_MAX,
  LENS_FACT_CHECK_NOT_READ,
  LENS_MATCH_NOTE,
  lensFactCheckLookups,
  lensPageReturned,
  lensTitleQuery,
  ratesClaimOrMedia,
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

test("a fact-check is tied to the post only when it names the post, its ID or account; Lens never ties one", () => {
  const post = { url: "https://x.com/someone/status/1234567890123", postId: "1234567890123", handle: "someone_here" };
  const page = (text: string, url = "https://factcheck.example-checker.org/a") => ({ url, text });
  assert.equal(sameClipTie(page("A post at https://x.com/someone/status/1234567890123 shared it"), post), "names_post");
  assert.equal(sameClipTie(page("The account @someone_here posted the clip"), post), "names_post");
  assert.equal(sameClipTie(page("A clip shared widely online"), post), null);
  // The tie takes no Lens input at all
  assert.equal(sameClipTie.length, 2);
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

test("a fact-check that names the post may carry Misleading or Contradicted", () => {
  for (const tie of ["names_post"] as const) {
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

test("a page matches another address of the very same page, www., a trailing slash or a query aside", () => {
  const page = "https://factcheck.example-checker.org/2023/04/flooded-terminal-clip";
  for (const link of [page, "https://www.factcheck.example-checker.org/2023/04/flooded-terminal-clip/", `${page}?utm_source=x`]) {
    assert.ok(lensMatchedPage(page, [link]), link);
  }
  assert.ok(!lensMatchedPage(page, []));
  assert.ok(!lensMatchedPage(page, ["https://factcheck.example-checker.org/2025/01/another-clip"]));
  assert.ok(!lensMatchedPage("not a url", [page]));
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

test("a fact-checker's page Lens matched is looked up only when its address is readable, on a fact-checker's site, its title passes the gate, and no search found it", () => {
  const isChecker = (url: string) => /^https:\/\/(www\.)?checker\.example\//.test(url);
  const titlePasses = (title: string | null) => Boolean(title && /bridge collapse video/i.test(title));
  const pages = [
    { link: "https://checker.example/a", title: "Fact check: Bridge collapse video is old" },
    { link: "https://checker.example/b", title: "Fact check: a different story" },
    { link: "https://news.example/c", title: "Bridge collapse video report" },
    // A redirect link that could not be resolved: no address
    { link: null, title: "Fact check: Bridge collapse video is AI-generated" },
    { link: "https://www.checker.example/f/", title: "Bridge collapse video: what we know" },
    { link: "https://checker.example/g", title: "Bridge collapse video is fake" },
    { link: "https://checker.example/h", title: "Bridge collapse video, again" },
  ];
  assert.equal(LENS_FACT_CHECK_LOOKUPS_MAX, 2);
  // F was found by a search already (the same page, written another way)
  assert.deepEqual(lensFactCheckLookups(pages, ["https://checker.example/f"], isChecker, titlePasses).map((p) => p.link), ["https://checker.example/a", "https://checker.example/g"]);
  assert.deepEqual(lensFactCheckLookups(pages, [], isChecker, titlePasses, 5).map((p) => p.link), [
    "https://checker.example/a",
    "https://www.checker.example/f/",
    "https://checker.example/g",
    "https://checker.example/h",
  ]);
});

test("a page found only through Google Lens shows the warning with its note but never changes the verdict", () => {
  assert.equal(LENS_MATCH_NOTE, "Matched by Google Lens; Lens matches can be loose.");
  const lens = check({ number: null, warning_only: true, note: LENS_MATCH_NOTE });
  for (const label of ["Supported", "Contradicted", "Misleading", "Unverified"]) {
    const rule = sameClipRule(label, [lens], [{ number: 4, social: false }], "video");
    assert.equal(rule.label, null, label);
    assert.equal(rule.reason, null);
    assert.equal(rule.warning?.links[0].note, LENS_MATCH_NOTE);
    assert.match(rule.warning?.text ?? "", /not confirmed to be this same clip/);
  }
  // Beside a page a search found, only that page can change the verdict
  const rule = sameClipRule("Supported", [lens, check({ url: "https://checker.example/searched" })], [], "video");
  assert.equal(rule.label, "Unverified");
  assert.equal(rule.warning?.links.length, 2);
  assert.equal(rule.warning?.links.find((l) => l.url === "https://checker.example/searched")?.note, undefined);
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

const tieSource = (over: Partial<MediaTieSource> = {}): MediaTieSource => ({
  number: 1,
  url: "https://checker.example.org/similar-clip",
  title: "Video of a family quarrel shared with a false story",
  publisher: "checker.example.org",
  fact_checker: true,
  about_media: true,
  media_rating: "false",
  tied: false,
  ...over,
});

test("a fact-checker's page rates media only when it is a fact-checker that mentions a video or image and gives a rating", () => {
  assert.equal(mediaRatingOf({ isFactChecker: true, text: "An old video is shared as footage of the event" }), "old");
  assert.equal(mediaRatingOf({ isFactChecker: true, text: "The minister's statement is false" }), null);
  assert.equal(mediaRatingOf({ isFactChecker: false, text: "This video is fake" }), null);
  assert.equal(mediaRatingOf({ isFactChecker: true, text: "A video of the parade in the capital" }), null);
});

test("Contradicted or Misleading resting only on untied fact-checks of media becomes Unverified, with the warning", () => {
  const sources = [tieSource(), tieSource({ number: 2, url: "https://other.example.net/clip", media_rating: "misleading" })];
  for (const label of ["Contradicted", "Misleading"]) {
    const rule = mediaTieRule(label, [{ number: 1, social: false }, { number: 2, social: false }], sources);
    assert.equal(rule.label, "Unverified");
    assert.equal(rule.warning?.text, "Fact-checkers rated similar media as false. It is not confirmed to be this same clip.");
    assert.deepEqual(rule.warning?.links.map((l) => l.url), ["https://checker.example.org/similar-clip", "https://other.example.net/clip"]);
    assert.ok(rule.reason?.startsWith(similarMediaWarning("false")));
    assert.match(rule.log, /changed to Unverified/);
  }
  // Social media beside them neither carries nor blocks the change
  assert.equal(mediaTieRule("Contradicted", [{ number: 1, social: false }, { number: 9, social: true }], sources).label, "Unverified");
});

test("one tied fact-check of media keeps the verdict", () => {
  const rule = mediaTieRule("Contradicted", [{ number: 1, social: false }, { number: 2, social: false }], [tieSource(), tieSource({ number: 2, tied: true })]);
  assert.equal(rule.label, null);
  assert.equal(rule.warning, null);
  assert.match(rule.log, /tied to this media/);
});

test("a source that is not a fact-checker's page, contradicting the text itself, keeps the verdict", () => {
  const news = tieSource({ number: 3, url: "https://news.example.com/report", fact_checker: false, about_media: false, media_rating: null });
  const rule = mediaTieRule("Misleading", [{ number: 1, social: false }, { number: 3, social: false }], [tieSource(), news]);
  assert.equal(rule.label, null);
  assert.match(rule.log, /\[3\] is not a fact-checker's page/);
});

test("a fact-checker's page about the media with no rating stated counts, and can never keep the verdict as the text's contradiction", () => {
  const unrated = tieSource({ number: 2, url: "https://checker.example.org/going-viral-as", media_rating: null });
  // Alone, or beside a rated one: neither is tied, so the verdict is Unverified
  const alone = mediaTieRule("Contradicted", [{ number: 2, social: false }], [unrated]);
  assert.equal(alone.label, "Unverified");
  assert.equal(alone.warning?.text, "Fact-checkers checked similar media. It is not confirmed to be this same clip.");
  assert.equal(alone.warning?.links[0].rating, "");
  const both = mediaTieRule("Misleading", [{ number: 1, social: false }, { number: 2, social: false }], [tieSource(), unrated]);
  assert.equal(both.label, "Unverified");
  assert.equal(both.warning?.text, similarMediaWarning("false"));
  // A fact-checker's page about something else beside it does not keep the verdict either
  const textCheck = tieSource({ number: 4, url: "https://checker.example.org/quote-check", about_media: false, media_rating: null });
  assert.equal(mediaTieRule("Contradicted", [{ number: 2, social: false }, { number: 4, social: false }], [unrated, textCheck]).label, "Unverified");
  // With no page about media at all, the rule does not apply
  assert.equal(mediaTieRule("Contradicted", [{ number: 4, social: false }], [textCheck]).label, null);
  // A tied unrated page keeps it
  assert.equal(mediaTieRule("Contradicted", [{ number: 2, social: false }], [{ ...unrated, tied: true }]).label, null);
});

test("a listed fact-checker's page whose title or description is about a video or image is about media, rated or not", () => {
  const page = (over: Partial<Parameters<typeof aboutMediaPage>[0]> = {}) =>
    aboutMediaPage({ isFactChecker: true, onListedFactChecker: true, text: "", titleOrDescription: "", ...over });
  for (const title of ["A video of a quarrel is going around as something else", "This photo is from another city", "Old clip resurfaces", "Viral claim about a wedding", "Footage from a different year"]) {
    assert.equal(page({ text: title, titleOrDescription: title }), true, title);
  }
  assert.equal(page({ text: "The minister never said this", titleOrDescription: "The minister never said this" }), false);
  // Not on a listed fact-checker's site: only a stated rating of media counts
  assert.equal(page({ onListedFactChecker: false, text: "Viral clip of a wedding", titleOrDescription: "Viral clip of a wedding" }), false);
  assert.equal(page({ onListedFactChecker: false, text: "This viral video is fake", titleOrDescription: "This viral video is fake" }), true);
  assert.equal(page({ isFactChecker: false, onListedFactChecker: false, text: "This video is fake", titleOrDescription: "This video is fake" }), false);
});

test("the media-tie rule leaves other verdicts, and verdicts resting on nothing, alone", () => {
  for (const label of ["Supported", "Unverified", "Mixed", null]) assert.equal(mediaTieRule(label, [{ number: 1, social: false }], [tieSource()]).label, null);
  assert.equal(mediaTieRule("Contradicted", [], [tieSource()]).label, null);
  assert.equal(mediaTieRule("Contradicted", [{ number: 1, social: true }], [tieSource()]).label, null);
});

test("two same-clip warnings merge into one box, each link once", () => {
  const a = { text: "earlier", links: [{ url: "https://a.example/1" }, { url: "https://b.example/2" }] };
  const b = { text: "later", links: [{ url: "https://b.example/2" }, { url: "https://c.example/3" }] };
  assert.deepEqual(mergeSameClipWarnings(a, b), { text: "later", links: [{ url: "https://b.example/2" }, { url: "https://c.example/3" }, { url: "https://a.example/1" }] });
  assert.equal(mergeSameClipWarnings(null, b), b);
  assert.equal(mergeSameClipWarnings(a, null), a);
  assert.equal(mergeSameClipWarnings(null, null), null);
});

test("a page rates the claim or the media only with a rating or debunk word the post itself does not use", () => {
  const post = "Tanks rolling through Oakvale right now, this is NOT a drill, the news calls it fake!";
  // A page that copies the post, "fake" included, rates nothing
  assert.equal(ratesClaimOrMedia(`Viral: ${post}`, post), false);
  // A debunk of it does
  assert.equal(ratesClaimOrMedia(`The viral clip of tanks in Oakvale is an AI-generated video. ${post}`, post), true);
  assert.equal(ratesClaimOrMedia("Claims of tanks rolling through Oakvale are baseless, officials say", post), true);
  assert.equal(ratesClaimOrMedia("Oakvale residents film convoy passing through town", post), false);
});
