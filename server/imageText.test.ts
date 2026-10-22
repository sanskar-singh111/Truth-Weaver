// Tests for the text read in an uploaded image. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { imageTextForModel, readImageTextLines, whoSaysWhatClaims, withWhoSaysWhat } from "./imageText";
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
  assert.match(rated.query, /^Valley Fact Desk fact check The dam burst last week$/);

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
