// Tests for near-miss quotes in Know more points and answers, with made-up sources. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { quoteSourceOf } from "./backupCheck";
import { knowMorePoints } from "./knowMore";
import { askAnswer, KNOW_MORE_ASK_NOT_DIRECT } from "./knowMoreAsk";
import { differingWords, guarded, repairQuote, wholeSentences } from "./quoteRepair";

const SENTENCE = "Boat operators say the harbour office has stopped approving permits for private cargo.";
const TEXTS = [`The dispute began last week. ${SENTENCE} The council denied it.`, "Harbour dispute grows"];
const near = (from: string, to: string) => {
  assert.ok(SENTENCE.includes(from), from);
  return repairQuote(SENTENCE.replace(from, to), TEXTS);
};

test("a quote one or two words off a sentence of its source becomes that sentence", () => {
  assert.equal(near("operators", "owners"), SENTENCE);
  assert.equal(near("operators say", "owners claim"), SENTENCE);
  // A word left out, a word added
  assert.equal(near("private ", ""), SENTENCE);
  assert.equal(near("permits", "new permits"), SENTENCE);
  // The model's quote marks and its missing full stop don't matter
  assert.equal(repairQuote(`"${SENTENCE.slice(0, -1).replace("operators", "owners")}"`, TEXTS), SENTENCE);
});

test("three differing words, a quote under eight words, or part of a sentence are not repaired", () => {
  assert.equal(near("operators say the harbour", "owners claim the port"), null);
  assert.equal(repairQuote("The council never confirmed it.", ["The council denied it."]), null);
  assert.equal(repairQuote("Harbour staff refused all cargo permits.", ["Harbour staff stopped all cargo permits."]), null);
  assert.equal(repairQuote("Harbour staff refused all cargo permits this week.", ["Harbour staff stopped all cargo permits this week."]), "Harbour staff stopped all cargo permits this week.");
  assert.equal(repairQuote("Boat owners say the harbour office has stopped approving", TEXTS), null);
});

test("a quote is never repaired across two sentences, nor from one that is cut off", () => {
  assert.equal(repairQuote("the council denied the claim and the owners went to court", ["In the end the council denied the claim. And the operators went to court."]), null);
  assert.equal(repairQuote(SENTENCE.replace("operators", "owners"), [`${SENTENCE.slice(0, -1)}...`]), null);
  assert.deepEqual(wholeSentences("... and left. The ferry sailed at dawn. It was cut in... another place. A headline with no stop\nIt was cut…"), ["The ferry sailed at dawn."]);
});

test("a difference in a number, a name, a date or a word that changes the meaning is never repaired", () => {
  const cases: Array<[string, string, string]> = [
    ["The council fined 40 boat owners over cargo rules last week.", "40", "50"],
    ["The council fined forty boat owners over cargo rules last week.", "forty", "fifty"],
    ["The fine for a late cargo permit is $40 for each boat.", "$40", "₹40"],
    ["The council in Eastvale fined the boat owners over cargo rules.", "Eastvale", "Westvale"],
    ["The council in Eastvale fined the boat owners over cargo rules.", "Eastvale", "town"],
    ["The new cargo rules for private boats started in October this year.", "October", "November"],
    ["The new cargo rules for private boats started on a Monday this year.", "Monday", "weekend"],
    ["The council did fine the boat owners over the cargo rules.", "did fine", "did not fine"],
    ["The council did not fine the boat owners over the cargo rules.", "did not", "did"],
    ["The council didn't fine the boat owners over the cargo rules.", "didn't", "did"],
    ["The council can fine the boat owners over the cargo rules.", "can", "cannot"],
    ["The council fined the boat owners before the cargo rules changed.", "before", "after"],
    ...["no", "never", "may", "will", "only"].map((w): [string, string, string] => ["The council fines the boat owners over the cargo rules.", "council fines", `council ${w} fines`]),
  ];
  for (const [sentence, from, to] of cases) {
    const quote = sentence.replace(from, to);
    assert.notEqual(quote, sentence);
    assert.equal(repairQuote(quote, [sentence]), null, `${from} > ${to}`);
  }
  assert.deepEqual(["owners", "say", "twenty-five", "Owners", "won’t", "नाविक", "2025", "tuesday"].map(guarded), [false, false, true, true, true, true, true, true]);
});

test("the nearest sentence is taken, and none when two are equally near", () => {
  const other = "Boat captains say the harbour office has stopped approving permits for private cargo.";
  assert.equal(repairQuote(SENTENCE.replace("operators", "owners"), [SENTENCE, other]), null);
  assert.equal(repairQuote(other.replace("stopped", "ended"), [SENTENCE, other]), other);
  assert.equal(repairQuote(SENTENCE.replace("operators", "owners"), [SENTENCE, SENTENCE]), SENTENCE);
  assert.deepEqual(differingWords(["a", "b", "c"], ["a", "x", "c"], 2), { changes: 1, words: ["b", "x"] });
  assert.equal(differingWords(["a", "b", "c"], ["x", "y", "z"], 2), null);
});

const texts = (n: number) => (n === 1 ? TEXTS : n === 2 ? ["The ferry company has not commented on the matter."] : []);
const misquote = SENTENCE.replace("operators", "owners");
const reply = (statement: string, source: number, quote: string) => ({ scope: "answered", statements: [{ statement, source, quote, fit: "direct" }] });

test("an answer shows the source's own sentence alone, and reports the repair", () => {
  const r = askAnswer(reply("Boat owners say the harbour office has stopped approving permits.", 1, misquote), [1, 2], texts, "Who stopped the permits?");
  assert.deepEqual(r.answer.statements.map((s) => [s.source, s.quote, s.quote_only, s.fit, s.repaired_from]), [[1, SENTENCE, true, "direct", misquote]]);
  assert.deepEqual(r.repairs, [{ index: 0, source: 1, model: misquote, sentence: SENTENCE }]);
  assert.deepEqual(r.drops, []);
});

test("only the cited source's text is looked in for a repair, and exact quotes are left alone", () => {
  const wrong = askAnswer(reply("Boat owners say the office has stopped approving permits.", 2, misquote), [1, 2], texts);
  assert.equal(wrong.answer.statements.length, 0);
  assert.equal(wrong.dropped.quote_not_in_source, 1);
  const exact = askAnswer(reply("Boat operators say the office has stopped approving permits.", 1, SENTENCE), [1, 2], texts);
  assert.deepEqual([exact.repairs, exact.answer.statements[0].repaired_from], [[], undefined]);
});

test("the checks read the repaired sentence, not the model's version of it", () => {
  const source = "The office stopped approving permits for private cargo following a sharp fall in trade.";
  const only = () => [source, "The harbour master called the published notice about cargo a reported mistake."];
  // "Why": the model's version gives a reason, or the source's sentence does
  const why = (sentence: string, quote: string) => askAnswer(reply("The office stopped approving permits.", 1, quote), [1], () => [sentence], "Why did it stop?").answer;
  const plain = "The office stopped approving permits for private cargo during a fall in trade.";
  assert.equal(why(plain, plain.replace("during", "following")).statements[0].fit, "related");
  assert.equal(why(plain, plain.replace("during", "following")).text, KNOW_MORE_ASK_NOT_DIRECT);
  assert.equal(why(source, source.replace("following", "during")).statements[0].fit, "direct");
  // A word that rates the claim, in the model's version only
  const rated = askAnswer(reply("The harbour master called the notice fake.", 1, "The harbour master called the published notice about cargo a fake mistake."), [1], only);
  assert.equal(rated.answer.statements.length, 0);
  assert.equal(rated.dropped.verdict_word_not_in_quote, 1);
  // A number of the statement still has to be in the sentence shown
  assert.equal(askAnswer(reply("The office stopped 12 permits.", 1, source.replace("sharp", "steep")), [1], only).dropped.number_not_in_quote, 1);
});

test("background points are repaired the same way, and the backup check's quotes are not", () => {
  const r = knowMorePoints([{ point: "Boat owners say permits have stopped.", source: 1, quote: misquote }], [1, 2], texts);
  assert.deepEqual(r.points?.map((p) => p.quote), [SENTENCE]);
  assert.equal(r.repairs.length, 1);
  assert.equal(quoteSourceOf(misquote, [1], [1, 2], texts), null);
});
