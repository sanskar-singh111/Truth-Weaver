// Tests for spotting news-like text in a post's image. Run with: npm test
// All names, outlets and headlines here are made up.

import { test } from "node:test";
import assert from "node:assert/strict";
import { attributeQuotedClaims, newsLikeImageText, opinionPostKeepsOpinion, outletName, postImageClaimsWanted, postTextStatesClaim, quotedPerson } from "./imageNewsText";

const domains = ["dailyharbour.example", "metroherald.example"];

test("a screenshot of an article with a headline, an outlet and a quote put to a named person is news-like", () => {
  const result = newsLikeImageText(
    {
      subject: "Bridge contract cancelled after audit - Mara Velloso",
      names: ["THE LANTERN", "Mara Velloso"],
      other_text: ["Most Widely Read Newspaper", "lantern.example"],
    },
    domains
  );
  assert.equal(result.newsLike, true);
  assert.deepEqual(result.signs, [
    'a headline ("Bridge contract cancelled after audit - Mara Velloso")',
    "a quote put to Mara Velloso",
    'an outlet\'s name ("Most Widely Read Newspaper")',
  ]);
});

test("a photo with only a shop sign and a caption with no headline is not news-like", () => {
  const result = newsLikeImageText({ subject: null, names: ["Sunny Bakes"], other_text: ["Open 7 days", "Fresh bread"] }, domains);
  assert.deepEqual(result, { newsLike: false, signs: [] });
});

test("a short title is not taken as a headline", () => {
  assert.equal(newsLikeImageText({ subject: "Happy Diwali", names: [], other_text: [] }, domains).newsLike, false);
});

test("a quote card is news-like when the quoted words are put to a person the notes name", () => {
  assert.equal(quotedPerson("“We will close every port by Friday,” said Tomas Arkady", ["Tomas Arkady"]), "Tomas Arkady");
  assert.equal(quotedPerson("Tomas Arkady: “Taxes will double next year”", ["Tomas Arkady"]), "Tomas Arkady");
  // Quote marks with no named person, or a name the notes do not list
  assert.equal(quotedPerson("“Be the change you wish to see”", ["Tomas Arkady"]), null);
  assert.equal(quotedPerson("Prices rise again - Someone Else", ["Tomas Arkady"]), null);
  const card = newsLikeImageText({ subject: null, names: ["Tomas Arkady"], other_text: ["“We will close every port by Friday,” said Tomas Arkady"] }, domains);
  assert.deepEqual(card.signs, ["a quote put to Tomas Arkady"]);
});

test("an outlet is named by a listed news site's address, or by a short line in an outlet's wording", () => {
  assert.equal(outletName(["www.metroherald.example/politics"], domains), "www.metroherald.example/politics");
  assert.equal(outletName(["Riverside Evening Times"], domains), "Riverside Evening Times");
  assert.equal(outletName(["Channel 9 News"], domains), "Channel 9 News");
  // A long sentence that only mentions news is not an outlet's name
  assert.equal(outletName(["I read the news today and could not believe what they wrote about us"], domains), null);
  assert.equal(outletName(["Sunny Bakes", "Open 7 days"], domains), null);
});

const articleNotes = { status: "made", media: "post_image", subject: "Harbour tolls to triple from March - Ines Calder", names: ["Ines Calder"], other_text: ["Lamp News Network"] };
const opinionPost = { isSocialPost: true, mediaClaims: 0, ownImage: true, notes: articleNotes, newsDomains: domains };

test("a post's own image with news-like text is read for claims, decided from the notes alone", () => {
  assert.deepEqual(postImageClaimsWanted(opinionPost), [
    'a headline ("Harbour tolls to triple from March - Ines Calder")',
    "a quote put to Ines Calder",
    'an outlet\'s name ("Lamp News Network")',
  ]);
});

test("the image is not read when the post has media claims already, or is not a social post", () => {
  assert.equal(postImageClaimsWanted({ ...opinionPost, mediaClaims: 2 }), null);
  assert.equal(postImageClaimsWanted({ ...opinionPost, isSocialPost: false }), null);
});

test("the image is not read when it is not the post's own, its notes failed, or it shows no news-like text", () => {
  assert.equal(postImageClaimsWanted({ ...opinionPost, ownImage: false }), null);
  assert.equal(postImageClaimsWanted({ ...opinionPost, notes: { ...articleNotes, status: "failed" } }), null);
  assert.equal(postImageClaimsWanted({ ...opinionPost, notes: { ...articleNotes, media: "video_thumbnail" } }), null);
  assert.equal(postImageClaimsWanted({ ...opinionPost, notes: { status: "made", media: "post_image", subject: "lol", names: [], other_text: ["so cute"] } }), null);
});

test("the post keeps Opinion when the model says its text is only a view, whatever it rated; a text with a fact of its own keeps the model's verdict", () => {
  assert.equal(opinionPostKeepsOpinion({ modelLabel: "Contradicted", modelSaysOpinion: true, saysWhatMediaShows: false }), true);
  assert.equal(opinionPostKeepsOpinion({ modelLabel: "Opinion", modelSaysOpinion: false, saysWhatMediaShows: false }), true);
  assert.equal(opinionPostKeepsOpinion({ modelLabel: "Contradicted", modelSaysOpinion: false, saysWhatMediaShows: false }), false);
  assert.equal(opinionPostKeepsOpinion({ modelLabel: "Opinion", modelSaysOpinion: true, saysWhatMediaShows: true }), false);
});

test("the same notes give the same answer, whatever a model made of the post's text", () => {
  // The input has no field for the query writer's reading: only the notes and the post's structure decide
  const runs = [0, 1, 2].map(() => postImageClaimsWanted({ ...opinionPost }));
  assert.deepEqual(runs[1], runs[0]);
  assert.deepEqual(runs[2], runs[0]);
  assert.ok(runs[0] && runs[0].length === 3);
});

test("an image claim the post's own text already states is skipped; others, and every claim under an opinion text, are kept", () => {
  const claim = { claim: "Harbour tolls will triple from March, Ines Calder said", quote: "Harbour tolls to triple from March" };
  // The text repeats the headline
  assert.equal(postTextStatesClaim("Big news: harbour tolls to triple from March! Thoughts?", claim), true);
  // The text states the claim in its own words, with the name
  assert.equal(postTextStatesClaim("Ines Calder says harbour tolls will triple from March.", claim), true);
  // An opinion, or a text about something else, states nothing the claim says
  assert.equal(postTextStatesClaim("Why is this woman like this? Unbelievable.", claim), false);
  assert.equal(postTextStatesClaim("Ines Calder opened a bakery in March.", claim), false);
  // A quote too short to count, and no name to match on
  assert.equal(postTextStatesClaim("tolls to triple", { claim: "tolls are to triple next spring in the city", quote: "tolls to triple" }), false);
});

test("a claim picked from words a line puts to a named person is written as that person's words", () => {
  const names = ["Mara Velloso", "Lamp Times"];
  const claims = [
    // The picker dropped the person and wrote the words as a fact
    { id: "V1", claim: "Not only farmers joined the Eastport toll protest", quote: "Not only farmers joined Eastport toll protest", transcript_line: "End the blame game. Not only farmers joined Eastport toll protest - Mara Velloso" },
    // Already the person's words: kept
    { id: "V2", claim: "Velloso said the toll will be scrapped", quote: "Toll will be scrapped", transcript_line: "Toll will be scrapped - Mara Velloso" },
    // No one is quoted: kept
    { id: "V3", claim: "The Eastport toll rose by 4,000 crore", quote: "Eastport toll rose", transcript_line: "Eastport toll rose by 4,000 crore" },
    // The quote is not from the line: the line's own words, without the "- name" ending
    { id: "V4", claim: "Fares will fall next year", quote: "fares fall", transcript_line: "Fares will not fall next year - Mara Velloso" },
  ];
  const changed = attributeQuotedClaims(claims, names);
  assert.deepEqual(changed.map((c) => c.id), ["V1", "V4"]);
  assert.equal(claims[0].claim, 'Mara Velloso said: "Not only farmers joined Eastport toll protest"');
  assert.equal(claims[1].claim, "Velloso said the toll will be scrapped");
  assert.equal(claims[2].claim, "The Eastport toll rose by 4,000 crore");
  assert.equal(claims[3].claim, 'Mara Velloso said: "Fares will not fall next year"');
  // A name not in the notes is not taken as a person
  const outlet = [{ id: "V1", claim: "Floods closed the port", quote: "Floods closed the port", transcript_line: "Floods closed the port - Harbour Weekly" }];
  assert.deepEqual(attributeQuotedClaims(outlet, names), []);
});
