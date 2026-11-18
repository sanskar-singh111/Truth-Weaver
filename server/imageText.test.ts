// Tests for the text read in an uploaded image. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { factCheckerDomain, factCheckerKeys, factCheckerName, ratedClaimQuery, handleName, imageTextForModel, labelFactCheckCard, linkFactCheckCardSources, namesFactChecker, readImageTextLines, whoSaysWhatClaims, withWhoSaysWhat } from "./imageText";
import { readPickedClaims } from "./videoSpeech";

// The names, accounts and sites in these tests are made up

test("the text lines keep their roles and order, without personal details or repeats", () => {
  const lines = readImageTextLines([
    { role: "post_author", text: "Meera Rao @meerarao" },
    { role: "post_text", text: "The dam  was finished in 1998. Call 98765 43210 for details." },
    { role: "post_text", text: "The dam was finished in 1998. Call 98765 43210 for details." },
    { role: "banner", text: "Valley News" },
    { role: "other", text: "..." },
    "not a line",
  ]);
  assert.deepEqual(
    lines.map((l) => [l.role, l.text]),
    [
      ["post_author", "Meera Rao @meerarao"],
      ["post_text", "The dam was finished in 1998. Call [removed] for details."],
      ["other", "Valley News"],
    ]
  );
  assert.equal(readImageTextLines(undefined).length, 0);
});

test("the claim picker is given each line with its number and role", () => {
  const lines = readImageTextLines([
    { role: "post_author", text: "Meera Rao" },
    { role: "post_text", text: "The dam was finished in 1998." },
  ]);
  assert.equal(imageTextForModel(lines, 1000), "[0] (post's author) Meera Rao\n[1] (post's text) The dam was finished in 1998.");
  assert.equal(imageTextForModel(lines, 30), "[0] (post's author) Meera Rao");
});

test("a screenshot of a post means its author posted it, and a fact-check card that the fact-checker rated it", () => {
  const post = readImageTextLines([
    { role: "post_author", text: "Meera Rao" },
    { role: "post_text", text: "The dam was finished in 1998." },
  ]);
  const [posted] = whoSaysWhatClaims(post);
  assert.equal(posted.kind, "attribution");
  assert.equal(posted.speaker, "Meera Rao");
  assert.equal(posted.claim, 'Meera Rao posted: "The dam was finished in 1998."');
  assert.equal(posted.segment, 1);

  const card = readImageTextLines([
    { role: "fact_check_publisher", text: "Valley Fact Desk" },
    { role: "fact_check_claim", text: "The dam burst last week" },
    { role: "fact_check_rating", text: "FALSE" },
  ]);
  const [rated] = whoSaysWhatClaims(card);
  assert.equal(rated.kind, "fact_check");
  assert.equal(rated.speaker, "Valley Fact Desk");
  assert.equal(rated.claim, 'Valley Fact Desk rated the claim "The dam burst last week" as FALSE');
  assert.equal(rated.query, "Valley Fact Desk fact check dam burst last week");

  // A headline alone is neither
  assert.equal(whoSaysWhatClaims(readImageTextLines([{ role: "headline", text: "Dam finished in 1998" }])).length, 0);
});

test("who says what comes with the picked claims, ranked and numbered together", () => {
  const lines = readImageTextLines([
    { role: "post_author", text: "Meera Rao" },
    { role: "post_text", text: "The dam was finished in 1998." },
    { role: "post_text", text: "The contractor committed fraud on the dam." },
  ]);
  const picked = readPickedClaims(
    {
      claims: [
        { segment: 1, quote: "The dam was finished in 1998", claim: "The dam was finished in 1998.", topic: "dam", query: "dam finished 1998" },
        { segment: 2, quote: "committed fraud", claim: "The contractor committed fraud on the dam.", topic: "dam contract", query: "dam contractor fraud" },
      ],
    },
    lines
  );
  const claims = withWhoSaysWhat(picked, lines, 15);
  // The claim that charges someone first, then who posted it, then the plain fact
  assert.deepEqual(
    claims.map((c) => [c.id, c.kind, c.claim]),
    [
      ["V1", "fact", "The contractor committed fraud on the dam."],
      ["V2", "attribution", 'Meera Rao posted: "The dam was finished in 1998."'],
      ["V3", "fact", "The dam was finished in 1998."],
    ]
  );
  assert.equal(withWhoSaysWhat(picked, lines, 2).length, 2);
});

// Made-up fact-checkers, by address as the fact-checker list gives them
const KEYS = factCheckerKeys(["valleyfacts.in", "factcheck.hpb.gov.in", "hoax-buster.org", "factcheck.org"]);

test("a fact-checker's names come from its address", () => {
  assert.deepEqual(KEYS, ["valleyfacts", "hpb", "hoaxbuster"]);
});

test("a line names a fact-checker by name or handle; a short name only next to 'fact check'", () => {
  assert.equal(namesFactChecker("Valley Facts", KEYS), true);
  assert.equal(namesFactChecker("@ValleyFacts", KEYS), true);
  assert.equal(namesFactChecker("HPB FACT CHECK", KEYS), true);
  assert.equal(namesFactChecker("X@HPBFactCheck", KEYS), true);
  assert.equal(namesFactChecker("t.me/HPB_FactCheck", KEYS), true);
  assert.equal(namesFactChecker("Hoax-Buster", KEYS), true);
  // A short name alone, or inside another word, is not enough
  assert.equal(namesFactChecker("HPB", KEYS), false);
  assert.equal(namesFactChecker("The hpbx fact check", KEYS), false);
  assert.equal(namesFactChecker("Meera Rao", KEYS), false);
});

const card = (rows: Array<[string, string]>) => readImageTextLines(rows.map(([role, text]) => ({ role, text })));

test("a card the model did not label is found: name, stamp and headline", () => {
  const lines = card([
    ["other", "HPB FACT CHECK"],
    ["headline", "Fake claim about the minister opening a dam in Hill Town"],
    ["post_author", "Valley Daily"],
    ["post_text", "The minister opened the new dam in Hill Town today."],
    ["other", "FAIK FAKE FAKE"],
    ["other", "X@HPBFactCheck"],
  ]);
  const labelled = labelFactCheckCard(lines, KEYS);
  assert.deepEqual(
    labelled.map((l) => l.role),
    ["fact_check_publisher", "fact_check_claim", "post_author", "post_text", "fact_check_rating", "other"]
  );
  // The text read is never changed
  assert.deepEqual(labelled.map((l) => l.text), lines.map((l) => l.text));
  const claims = whoSaysWhatClaims(labelled);
  const rated = claims.find((c) => c.kind === "fact_check");
  assert.equal(rated?.speaker, "HPB FACT CHECK");
  assert.equal(rated?.claim, 'HPB FACT CHECK rated the claim "Fake claim about the minister opening a dam in Hill Town" as FAKE');
  // The post inside the card still means its author posted it
  assert.equal(claims.find((c) => c.kind === "attribution")?.speaker, "Valley Daily");
});

test("a Hindi stamp, or a headline that begins with the rating, is the card's rating", () => {
  const hindi = labelFactCheckCard(card([["other", "Valley Facts"], ["other", "भ्रामक"], ["headline", "बांध के बारे में दावा"]]), KEYS);
  assert.deepEqual(hindi.map((l) => l.role), ["fact_check_publisher", "fact_check_rating", "fact_check_claim"]);
  assert.match(whoSaysWhatClaims(hindi)[0]?.claim ?? "", /as भ्रामक$/);

  const noStamp = labelFactCheckCard(card([["other", "@ValleyFacts"], ["headline", "Misleading claim about a dam in Hill Town"]]), KEYS);
  assert.deepEqual(noStamp.map((l) => l.role), ["fact_check_publisher", "fact_check_claim"]);
  assert.match(whoSaysWhatClaims(noStamp)[0]?.claim ?? "", /as Misleading$/);
});

test("no card without both a listed fact-checker and a rating", () => {
  // A rating stamp with no fact-checker on the list
  const unknown = card([["other", "Ridge Truth Team"], ["other", "FAKE"], ["headline", "Fake claim about a dam"]]);
  assert.deepEqual(labelFactCheckCard(unknown, KEYS), unknown);
  // A fact-checker named with no rating, and a long sentence that only contains "false"
  const noRating = card([["other", "Valley Facts"], ["headline", "Dam opened in Hill Town"], ["caption", "Reports that the dam opened late are false, the minister said"]]);
  assert.deepEqual(labelFactCheckCard(noRating, KEYS), noRating);
  assert.equal(whoSaysWhatClaims(noRating).length, 0);
});

test("a genuine fact-check found for a card is a source for the card's claim and the claims it rates", () => {
  const lines = labelFactCheckCard(
    card([
      ["other", "Valley Facts"],
      ["headline", "Fake claim about the minister opening a dam in Hill Town"],
      ["post_author", "Valley Daily"],
      ["post_text", "The minister opened the new dam in Hill Town today."],
      ["other", "FAKE"],
    ]),
    KEYS
  );
  const picked = readPickedClaims({ claims: [{ segment: 3, quote: "The minister opened the new dam", claim: "The minister opened the new dam in Hill Town.", topic: "dam", query: "minister dam Hill Town" }] }, lines);
  const claims = withWhoSaysWhat(picked, lines, 15);
  const id = (kind: string) => claims.find((c) => c.kind === kind)?.id as string;
  const results = [
    { url: "https://www.valleyfacts.in/fake-dam-claim", video_claims: [id("fact_check")] },
    { url: "https://hillpress.example/dam", video_claims: [id("fact")] },
    { url: "https://x.com/someone/status/1", video_claims: [id("fact_check")] },
  ];
  const entries = [{ url: "https://checkers.example/review/9", publisher: "Valley Facts", video_claims: [id("fact")] }];
  // Only the fact-checker's own page and its own API entry are genuine
  assert.deepEqual(linkFactCheckCardSources(claims, results, entries), ["https://www.valleyfacts.in/fake-dam-claim", "https://checkers.example/review/9"]);
  assert.deepEqual(results[0].video_claims.sort(), [id("fact_check"), id("fact")].sort());
  assert.deepEqual(entries[0].video_claims.sort(), [id("fact_check"), id("fact")].sort());
  // Not the post's author, which is its own question, nor a page that is not the fact-checker's
  assert.equal(results[0].video_claims.includes(id("attribution")), false);
  assert.deepEqual(results[1].video_claims, [id("fact")]);
  assert.deepEqual(results[2].video_claims, [id("fact_check")]);
  // An image with no card links nothing
  assert.deepEqual(linkFactCheckCardSources(picked, results), []);
});

test("a handle line becomes the fact-checker's name, when that fact-checker is on the list", () => {
  assert.equal(handleName("X@HPBFactCheck"), "HPB Fact Check");
  assert.equal(handleName("t.me/HPB_FactCheck"), "HPB Fact Check");
  assert.equal(handleName("/ValleyFacts"), "Valley Facts");
  assert.equal(handleName("Valley Facts"), null);
  assert.equal(factCheckerName("X@HPBFactCheck", KEYS), "HPB Fact Check");
  assert.equal(factCheckerName("@valleyfacts", KEYS), "valleyfacts");
  // A handle of no listed fact-checker, and a written name, are kept as they are
  assert.equal(factCheckerName("@RidgeTruthTeam", KEYS), "@RidgeTruthTeam");
  assert.equal(factCheckerName("HPB FACT CHECK", KEYS), "HPB FACT CHECK");

  // With only a handle on the card, the claim names the fact-checker, not the handle
  const lines = labelFactCheckCard(card([["headline", "Fake claim about a dam in Hill Town"], ["other", "FAKE"], ["other", "X@HPBFactCheck"]]), KEYS);
  const rated = whoSaysWhatClaims(lines, KEYS).find((c) => c.kind === "fact_check");
  assert.equal(rated?.speaker, "HPB Fact Check");
  // A claim made in code is marked so the name check leaves its text as it is
  assert.equal(rated?.made_in_code, true);
  assert.equal(rated?.claim, 'HPB Fact Check rated the claim "Fake claim about a dam in Hill Town" as FAKE');
});

test("a report that the fact-checker rated the card's claim is linked like its own page", () => {
  const lines = labelFactCheckCard(card([["other", "Valley Facts"], ["headline", "Fake claim about the minister opening a dam in Hill Town"], ["other", "FAKE"]]), KEYS);
  const claims = withWhoSaysWhat([], lines, 15, KEYS);
  const results = [
    { url: "https://hillpress.example/a", title: "Valley Facts: claim about minister opening dam in Hill Town is fake", snippet: "" },
    { url: "https://hillpress.example/b", title: "Valley Facts calls a viral school letter fake", snippet: "" },
  ];
  assert.deepEqual(linkFactCheckCardSources(claims, results), ["https://hillpress.example/a"]);
});

test("a fact-checker's site is found from its name when exactly one listed site matches it", () => {
  const domains = ["valleyfacts.example", "factcheck.hpb.gov.example", "riverdesk.example", "riverdesk.other.example"];
  assert.equal(factCheckerDomain("Valley Facts", domains), "valleyfacts.example");
  assert.equal(factCheckerDomain("HPB Fact Check", domains), "factcheck.hpb.gov.example");
  // A name that fits two sites, or none, gives no site
  assert.equal(factCheckerDomain("River Desk", domains), null);
  assert.equal(factCheckerDomain("Some Other Desk", domains), null);
});

test("a rated claim's query keeps its key words without the rating phrase, and is cut only where a phrase ends", () => {
  assert.equal(ratedClaimQuery("Fake claim that the Mayor of Riverton opened the new dam"), "Mayor Riverton opened new dam");
  // Too long: the phrase that would not fit is left out whole
  assert.equal(
    ratedClaimQuery("False: Mayor Quill opened the Riverton Dam on Monday, while the Harbor Union held protests across the northern district", 8),
    "Mayor Quill opened Riverton Dam Monday"
  );
  // A first phrase longer than the limit by itself is cut at the limit
  assert.equal(ratedClaimQuery("Mayor Quill opened the Riverton Dam on Monday morning with the Harbor Union", 4), "Mayor Quill opened Riverton");
  assert.equal(ratedClaimQuery(""), "");
});

test("a card's claim from a listed fact-checker is searched by the rated claim alone", () => {
  const card = readImageTextLines([
    { role: "fact_check_publisher", text: "Alt News" },
    { role: "fact_check_claim", text: "Misleading claim that the dam burst last week" },
    { role: "fact_check_rating", text: "MISLEADING" },
  ]);
  const [rated] = whoSaysWhatClaims(card);
  assert.equal(factCheckerDomain(rated.speaker ?? ""), "altnews.in");
  assert.equal(rated.query, "dam burst last week");
});
