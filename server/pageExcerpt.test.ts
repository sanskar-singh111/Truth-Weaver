// Tests for the sentences taken from a source's page. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { aboutClaimWithoutAnchors, claimNameTerms, claimTerms, matchingExcerpt, pageSentences } from "./pageExcerpt";
import type { RelevanceTerms } from "./relevance";

const page = `<html><head><title>Fact check</title><script>var x = "The mayor of Lakeview resigned.";</script></head><body>
<nav><p>Home | Fact checks | About our methods and our team</p></nav>
<h1>Fact Check: Viral clip does not show the Lakeview bridge collapse</h1>
<p>A video is being shared with the claim that it shows the Lakeview bridge collapsing this week. We found that the clip is from 2019.</p>
<p>The Lakeview bridge was closed on Monday for repairs, the city&#39;s engineer Mara Quill told reporters.</p>
<p>Search engines returned several older uploads of the clip from other countries and from other years.</p>
<footer><p>Subscribe to our newsletter for the Lakeview bridge news every week.</p></footer>
</body></html>`;

test("reads sentences from paragraphs and headings, without scripts, navigation or footers", () => {
  const sentences = pageSentences(page);
  assert.ok(sentences.includes("Fact Check: Viral clip does not show the Lakeview bridge collapse"));
  assert.ok(sentences.includes("We found that the clip is from 2019."));
  assert.ok(sentences.includes("The Lakeview bridge was closed on Monday for repairs, the city's engineer Mara Quill told reporters."));
  assert.ok(!sentences.some((s) => /mayor|newsletter|methods/.test(s)));
});

test("splits on the Devanagari danda", () => {
  assert.deepEqual(pageSentences("<p>नदी का पानी गाँव के घरों में घुस गया। प्रशासन ने राहत शिविर खोले हैं और लोगों को वहाँ भेजा।</p>"), [
    "नदी का पानी गाँव के घरों में घुस गया।",
    "प्रशासन ने राहत शिविर खोले हैं और लोगों को वहाँ भेजा।",
  ]);
});

test("with anchors, keeps sentences with an anchor and one more term, in page order", () => {
  const terms: RelevanceTerms = {
    anchors: [{ en: "Lakeview", hi: null, ambiguous: true }],
    eventWords: ["collapse", "collapsing", "closed"],
  };
  assert.equal(
    matchingExcerpt(page, "", terms, "", 600),
    "Fact Check: Viral clip does not show the Lakeview bridge collapse " +
      "A video is being shared with the claim that it shows the Lakeview bridge collapsing this week. " +
      "The Lakeview bridge was closed on Monday for repairs, the city's engineer Mara Quill told reporters."
  );
});

test("without anchors, uses the claim's own words and needs two of them", () => {
  const claim = "Engineer Mara Quill said the bridge was closed for repairs.";
  assert.deepEqual(claimTerms(claim), ["engineer", "mara", "quill", "bridge", "closed", "repairs"]);
  // Only one sentence has two of them: the others name the bridge alone
  assert.equal(
    matchingExcerpt(page, claim, null, "", 600),
    "The Lakeview bridge was closed on Monday for repairs, the city's engineer Mara Quill told reporters."
  );
});

test("leaves out what the snippet already says, and stays within the length", () => {
  const claim = "Engineer Mara Quill said the bridge was closed for repairs.";
  assert.equal(matchingExcerpt(page, claim, null, "The Lakeview bridge was closed on Monday for repairs, the city's engineer Mara Quill told reporters.", 600), "");
  const terms: RelevanceTerms = { anchors: [{ en: "Lakeview", hi: null, ambiguous: false }], eventWords: ["collapse", "collapsing", "closed"] };
  // All three match equally well, and only the first fits in 110 characters
  assert.equal(matchingExcerpt(page, "", terms, "", 110), "Fact Check: Viral clip does not show the Lakeview bridge collapse");
});

test("name-like words: capitals that do not start a sentence, acronyms, words with digits", () => {
  assert.deepEqual(claimNameTerms("The Lakeview council said the TX40 bridge would reopen in 2027. Officials agreed."), ["lakeview", "tx40", "2027"]);
  assert.deepEqual(claimNameTerms("Mara Quill's report on the NGO was leaked"), ["quill", "ngo"]);
});

test("without anchors, a source is about the claim only with the claim's names and enough of its words", () => {
  const claim = "Engineer Mara Quill said the Lakeview bridge was closed for repairs.";
  // Names: Quill, Lakeview (Mara is second word, so it counts too)
  assert.deepEqual(claimNameTerms(claim), ["mara", "quill", "lakeview"]);
  assert.equal(aboutClaimWithoutAnchors("Lakeview bridge closed: engineer Mara Quill explains the repairs", claim), true);
  // Two common words are not enough, and neither are words without the names
  assert.equal(aboutClaimWithoutAnchors("Bridge closed for repairs across the county", claim), false);
  assert.equal(aboutClaimWithoutAnchors("Lakeview bridge reopens", claim), false);
  // A claim with no name-like words needs half of its words
  const plain = "the old ferry stopped running after the storm damaged its engine";
  assert.equal(aboutClaimWithoutAnchors("Storm damaged the ferry engine; the ferry stopped running", plain), true);
  assert.equal(aboutClaimWithoutAnchors("Ferry engine repairs", plain), false);
});
