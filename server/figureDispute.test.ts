// Tests for whether a Contradicted media claim is disputed over its number, with made-up text. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { figureDispute, saysFabricated } from "./figureDispute";

const CLAIM = "Mara Velloso said the Harbour Board paid 4,000 crore for the ferries.";

test("fabrication wording is found in English and Hindi; a plain 'false' or 'misleading' is not it", () => {
  assert.equal(saysFabricated("Fake Lamp Times headline falsely attributes quote to Mara Velloso"), true);
  assert.equal(saysFabricated("The minister never said this, her office confirmed"), true);
  assert.equal(saysFabricated("Velloso did not make any such statement"), true);
  assert.equal(saysFabricated("A fabricated screenshot of an article"), true);
  assert.equal(saysFabricated("No such statement was issued by the board"), true);
  assert.equal(saysFabricated("वेलोसो ने ऐसा नहीं कहा, यह फर्जी बयान है"), true);
  assert.equal(saysFabricated("False: the board paid 3,200 crore, not 4,000 crore"), false);
  assert.equal(saysFabricated("Misleading claim about ferry costs"), false);
  assert.equal(saysFabricated("Fake drinks seized in a raid worth 4,000 crore"), false);
});

test("a fact-check or official denial saying the statement was never made keeps the dispute off the number", () => {
  const d = figureDispute({
    claim: CLAIM,
    reasoning: "The fact-check [2] says the quote is fabricated; the 4,000 crore deal itself was reported [1].",
    sources: [
      { number: 1, source_type: "news", text: "Harbour Board paid 4,000 crore for the ferries" },
      { number: 2, source_type: "fact-checker", text: "Fake headline falsely attributes quote to Mara Velloso" },
    ],
  });
  assert.equal(d.aboutNumber, false);
  assert.match(d.why, /source \[2\], a fact-check, says the statement was fabricated or never made/);
  const official = figureDispute({ claim: CLAIM, reasoning: null, sources: [{ number: 3, source_type: "official", text: "The board did not issue any such notice" }] });
  assert.equal(official.aboutNumber, false);
  assert.match(official.why, /a denial/);
  // The same wording on a news page is not a fact-check or denial: it does not switch the number rule off
  const news = figureDispute({ claim: CLAIM, reasoning: "Paid 3,200 crore, not 4,000 crore [1].", sources: [{ number: 1, source_type: "news", text: "Velloso never said that" }] });
  assert.equal(news.aboutNumber, true);
});

test("the dispute is about the number when the model's reason names a figure (citation marks aside)", () => {
  const d = figureDispute({ claim: CLAIM, reasoning: "The board paid 3,200 crore [1].", sources: [] });
  assert.deepEqual(d, { aboutNumber: true, why: "the model's reason names the figure 3,200 crore" });
  // "[1, 4]" and a year are not figures
  const none = figureDispute({ claim: CLAIM, reasoning: "Sources [1, 4] from 2026 say the board never bought ferries.", sources: [] });
  assert.equal(none.aboutNumber, false);
});

test("the dispute is about the number when a claim's source gives a different figure for the same quantity", () => {
  const d = figureDispute({ claim: CLAIM, reasoning: "Reports disagree [1].", sources: [{ number: 1, source_type: "news", text: "The Harbour Board paid 3,200 crore for the ferries, its accounts show." }] });
  assert.equal(d.aboutNumber, true);
  assert.match(d.why, /source \[1\] gives 3,200 crore for the claim's 4,000 crore/);
  // A different figure for something else (no shared word near it) is not the same quantity
  const other = figureDispute({ claim: CLAIM, reasoning: "Reports disagree [1].", sources: [{ number: 1, source_type: "news", text: "The city's 1,500 crore stadium opened late." }] });
  assert.equal(other.aboutNumber, false);
  // The same figure within 5% is no dispute
  const same = figureDispute({ claim: CLAIM, reasoning: "Reports disagree [1].", sources: [{ number: 1, source_type: "news", text: "Harbour Board paid 4,050 crore for the ferries." }] });
  assert.equal(same.aboutNumber, false);
});
