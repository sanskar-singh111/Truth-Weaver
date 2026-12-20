// Tests for the negation guard on picked claims, with made-up text. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { NEGATION_REPICK_INSTRUCTION, negationMismatch, negationRepickInput, negationsIn, readNegationRepick, sourceSpan } from "./negationGuard";

test("negation words are found in English, with n't forms, and in Hindi; a numbered 'No.' is not one", () => {
  assert.deepEqual(negationsIn("The ferry did not sail, and no one was hurt"), ["not", "no"]);
  assert.deepEqual(negationsIn("The mayor didn't sign it and won’t; she cannot"), ["didn't", "won’t", "cannot"]);
  assert.deepEqual(negationsIn("Never again, nor ever, without a vote; none came"), ["never", "nor", "without", "none"]);
  assert.deepEqual(negationsIn("पुल मई में नहीं खुला, न कोई आया, मत जाओ"), ["नहीं", "न", "मत"]);
  assert.deepEqual(negationsIn("Ward No. 7 and room no 12 opened"), []);
  assert.deepEqual(negationsIn("Notice: the nominee knows nothing about Nordic towns"), []);
});

test("a claim that lost the source's negation is caught, also when the quote left the negation out", () => {
  const line = "Calm down. Not only river towns flooded in the March storm - Ines Calder";
  assert.equal(sourceSpan(line, "only river towns flooded in the March storm"), "Not only river towns flooded in the March storm");
  const m = negationMismatch("Only river towns flooded in the March storm", sourceSpan(line, "only river towns flooded in the March storm"));
  assert.deepEqual(m, { kind: "lost", source: ["not"] });
});

test("a claim that added a negation the source does not have is caught", () => {
  assert.deepEqual(negationMismatch("The Lamp Bridge did not open in May", "The Lamp Bridge opened in May"), { kind: "added", claim: ["not"] });
});

test("a claim that keeps the negation, in other words or in English for a Hindi source, passes; so does one with none on either side", () => {
  assert.equal(negationMismatch("The minister did not visit the port", "The minister never visited the port"), null);
  assert.equal(negationMismatch("The bridge did not open in May", "पुल मई में नहीं खुला"), null);
  assert.deepEqual(negationMismatch("The bridge opened in May", "पुल मई में नहीं खुला"), { kind: "lost", source: ["नहीं"] });
  assert.equal(negationMismatch("The council approved 40 new buses", "Council approves 40 new buses"), null);
});

test("the span widens only to a nearby negation, keeps the line's own writing, and falls back to the quote or the line", () => {
  // Four words before the quote is too far
  assert.equal(sourceSpan("Not that, said the clerk, the depot closed on Friday", "the depot closed on Friday"), "the depot closed on Friday");
  // A Hindi negation just after the quote
  assert.equal(sourceSpan("राजू ने कहा कि गोदाम शुक्रवार को बंद हुआ नहीं था", "गोदाम शुक्रवार को बंद हुआ"), "गोदाम शुक्रवार को बंद हुआ नहीं");
  // The line's case and punctuation, not the quote's
  assert.equal(sourceSpan("NOT ONLY the Depot, Closed!", "only the depot closed"), "NOT ONLY the Depot, Closed");
  assert.equal(sourceSpan("The depot closed on Friday", "a quote the line does not hold"), "a quote the line does not hold");
  assert.equal(sourceSpan("The depot closed on Friday", ""), "The depot closed on Friday");
});

test("the re-pick's input names what is wrong, and its answer is read only when it is a usable claim", () => {
  const input = negationRepickInput("Not only river towns flooded", "Calm down. Not only river towns flooded", "Only river towns flooded", { kind: "lost", source: ["not"] });
  assert.match(input, /Source words the claim comes from: "Not only river towns flooded"/);
  assert.match(input, /the source says "not" and the claim has no negation/);
  assert.equal(readNegationRepick({ claim: "  Not only river towns flooded in the storm " }), "Not only river towns flooded in the storm");
  assert.equal(readNegationRepick({ claim: "short" }), null);
  assert.equal(readNegationRepick({ text: "Not only river towns flooded" }), null);
  assert.equal(readNegationRepick(null), null);
});

test("the re-pick instruction asks for one fact, the one the negation belongs to", () => {
  assert.match(NEGATION_REPICK_INSTRUCTION, /about one fact: when the claim as picked joins two facts \(two points put to one person included\), write only the fact the negation belongs to/);
  assert.match(NEGATION_REPICK_INSTRUCTION, /every negation it has stays, and none is added/);
});
