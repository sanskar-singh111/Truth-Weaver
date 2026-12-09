// Tests for the exact-text phrase (a copied post's most distinctive run of words). Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { EXACT_PHRASE_MAX_WORDS, EXACT_PHRASE_MIN_WORDS, exactPhraseQuery, exactPhraseSpan, splitExactMatches } from "./exactPhrase";
import { CHECKED_CONTENT_LIMITS_FULL, checkedContentBlock } from "./checkedContent";
import { evidenceRuleBreach } from "./evidenceRule";
import { onListedNewsOrFactChecker } from "./sourceType";

const wordCount = (span: string | null) => (span ? span.split(" ").length : 0);

test("gives null for a text of fewer than twelve words, links, handles and hashtags not counted", () => {
  assert.equal(exactPhraseSpan("Fire at the old mill in Riverton tonight, stay safe everyone"), null);
  assert.equal(exactPhraseSpan("Huge fire at the old mill in Riverton tonight #fire #news #breaking @localnews https://t.co/abc"), null);
});

test("picks the sentence with the names over a longer run of common words", () => {
  const text =
    "ALERT - Armored convoy rolling through quiet streets of Westbrook Hollow Oregon. " +
    "My cousin who lives nearby says it is not a drill and that people should stay inside tonight";
  assert.equal(exactPhraseSpan(text), "Armored convoy rolling through quiet streets of Westbrook Hollow Oregon");
});

test("never runs across a link, a handle, a hashtag, an emoji or a dash", () => {
  const text =
    "Report from @SomeOutlet says the Harbor Bridge in Eastport was closed after cracks were found 🚧 " +
    "#Eastport city engineers inspected every support beam on the span this morning - more soon https://example.com/x";
  const span = exactPhraseSpan(text) as string;
  assert.ok(span, "a phrase is found");
  for (const piece of ["@", "#", "🚧", "http", " - "]) assert.ok(!span.includes(piece), `${span} has ${piece}`);
  assert.ok(
    ["says the Harbor Bridge in Eastport was closed after cracks were found", "city engineers inspected every support beam on the span this morning"].some(
      (run) => run.includes(span)
    ),
    span
  );
});

test("never runs across a sentence end, but initials and abbreviations do not end one", () => {
  const text = "Volunteers working with the U.S. Coast Guard rescued nine sailors. Storm warnings remain. Ferries are cancelled until further notice for everyone";
  assert.equal(exactPhraseSpan(text), "Volunteers working with the U.S Coast Guard rescued nine sailors");
  const crossing = "Crews from Dr. Hale's team cleared the Old Mill Road. Traffic moved again on every lane by the time the evening rush began";
  assert.ok(!(exactPhraseSpan(crossing) as string).includes("Road Traffic"));
});

test("neither starts nor ends with a stopword, and keeps to 8 to 15 words", () => {
  const text = Array.from({ length: 40 }, (_, i) => `word${String.fromCharCode(97 + (i % 26))}`).join(" ");
  const span = exactPhraseSpan(text) as string;
  assert.ok(wordCount(span) >= EXACT_PHRASE_MIN_WORDS && wordCount(span) <= EXACT_PHRASE_MAX_WORDS, span);
  const withStops = "the river near Millbrook flooded the lower streets of the old town and the market square was under water by evening";
  const picked = exactPhraseSpan(withStops) as string;
  const words = picked.split(" ");
  for (const edge of [words[0], words[words.length - 1]]) assert.ok(!["the", "of", "and", "by", "was", "near"].includes(edge.toLowerCase()), picked);
});

test("prefers words to numbers, which pages that quote a post write their own way", () => {
  const text =
    "Reserves rose from 13.5% in 2024 to 16.2% on March 31, 2025, and to 17.1% by May. " +
    "The central bank of Freedonia denied reports that it quietly sold its gold holdings abroad";
  const span = exactPhraseSpan(text) as string;
  assert.ok(!/\d/.test(span), span);
  assert.ok(span.includes("Freedonia denied reports"), span);
});

test("trims quotation marks and commas from the words it keeps", () => {
  const text = `Witnesses said "the whole hillside above Pine Ridge collapsed at once," burying three cars on the county road below`;
  const span = exactPhraseSpan(text) as string;
  assert.ok(!/["“”,]/.test(span), span);
  assert.ok(span.includes("Pine Ridge"), span);
});

test("the query is the phrase in double quotation marks", () => {
  assert.equal(exactPhraseQuery("tanks seen on Main Street"), '"tanks seen on Main Street"');
});

test("a false text claim found word for word on three sites that are not news sites or fact-checkers never has a source to rest Supported on", () => {
  // A made-up typed claim with no media, and the only pages found: three copies of its words on
  // an aggregator, a forum and a blog
  const claim = "The Glenmoor city council has voted to ban all bicycles from every road in the city starting next month";
  type Match = { url: string; title: string; snippet: string; date: string | null };
  const copies: Match[] = [
    { url: "https://example-news-aggregator.com/a/1", title: "Glenmoor bans bicycles", snippet: claim, date: "2031-02-01" },
    { url: "https://some-forum.example.org/t/99", title: "Did you hear?", snippet: `Shared: ${claim}`, date: null },
    { url: "https://blog.example.net/post", title: "Big news for Glenmoor", snippet: claim, date: "2031-02-03" },
  ];
  const maySource = (m: Match) => onListedNewsOrFactChecker(m.url);
  const split = splitExactMatches(copies, maySource);
  assert.equal(split.evidence.length, 0);
  assert.equal(split.copies.length, 3);
  // They reach the model only under the content being checked, with site and date and no number or address
  const block = checkedContentBlock([], CHECKED_CONTENT_LIMITS_FULL, split.copies.map((c) => ({ site: new URL(c.url).hostname, date: c.date })));
  assert.match(block, /Earlier copies of this text/);
  assert.match(block, /example-news-aggregator\.com, dated 2031-02-01/);
  assert.match(block, /some-forum\.example\.org, date not given/);
  assert.doesNotMatch(block, /\[\d+\]|https?:\/\//);
  // With no numbered source, a Supported answer breaks the evidence rule, so it is not shown as Supported
  const answer = { overall_verdict: { verdict_label: "Supported", takeaway: "Several sites report the ban [1]." } };
  assert.deepEqual(evidenceRuleBreach("Supported", answer, []), { kind: "no_sources" });
});

test("an exact-text page on a listed news site or fact-checker may be a source; an aggregator's or archive's copy may not", () => {
  const claim = "Massive convoy seen rolling through Glenmoor overnight, residents told to stay inside";
  type Match = { url: string; title: string; snippet: string };
  const maySource = (m: Match) => onListedNewsOrFactChecker(m.url);
  const news: Match = { url: "https://www.reuters.com/world/glenmoor-convoy-2031-02-01/", title: "Viral post about Glenmoor convoy", snippet: claim };
  const factCheck: Match = { url: "https://www.snopes.com/fact-check/glenmoor-convoy/", title: "Glenmoor convoy post", snippet: claim };
  const aggregator: Match = { url: "https://example-news-aggregator.com/a/2", title: "Glenmoor convoy", snippet: claim };
  const archive: Match = { url: "https://ghostarchive.org/archive/AbCdE", title: "Glenmoor convoy (archived)", snippet: claim };
  // A debunk word does not make an aggregator's copy a source: the site decides
  const debunkingCopy: Match = { url: "https://blog.example.net/convoy", title: "Glenmoor convoy claim is baseless", snippet: claim };
  const split = splitExactMatches([news, aggregator, factCheck, archive, debunkingCopy], maySource);
  assert.deepEqual(split.evidence.map((m) => m.url), [news.url, factCheck.url]);
  assert.deepEqual(split.copies.map((m) => m.url), [aggregator.url, archive.url, debunkingCopy.url]);
});
