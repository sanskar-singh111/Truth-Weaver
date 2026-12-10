// Tests for follow-up questions about a checked claim, with made-up sources. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  KNOW_MORE_ASK_MAX_CHARS,
  KNOW_MORE_ASK_MAX_STATEMENTS,
  KNOW_MORE_ASK_NOT_ANSWERED,
  KNOW_MORE_ASK_PROMPT,
  KNOW_MORE_ASK_SCHEMA,
  askStatements,
  cleanQuestion,
  knowMoreAskUserMessage,
} from "./knowMoreAsk";
import type { KnowMoreContext } from "./knowMore";

const SOURCES: Record<number, string> = {
  1: "The harbour bridge in Eastvale opened on 12 March 2019 after four years of work, the city council said.",
  2: "Officials closed the bridge for repairs in October 2025, citing cracks found during an inspection. Some 4,200 vehicles crossed it each day.",
};
const sources = Object.keys(SOURCES).map(Number);
const sourceTexts = (n: number) => (SOURCES[n] ? [SOURCES[n]] : []);
const ask = (raw: unknown) => askStatements(raw, sources, sourceTexts);
const statement = (text: string, source: number, quote: string) => ({ statement: text, source, quote });

test("cleanQuestion trims a question, folds its spaces and control characters, and refuses empty or long ones", () => {
  assert.equal(cleanQuestion("  When did the\n bridge   open? "), "When did the bridge open?");
  assert.equal(cleanQuestion("When\u0000did it close?"), "When did it close?");
  assert.equal(cleanQuestion(""), null);
  assert.equal(cleanQuestion("   "), null);
  assert.equal(cleanQuestion(42), null);
  assert.equal(cleanQuestion(undefined), null);
  assert.equal(cleanQuestion("a".repeat(KNOW_MORE_ASK_MAX_CHARS)), "a".repeat(KNOW_MORE_ASK_MAX_CHARS));
  assert.equal(cleanQuestion("a".repeat(KNOW_MORE_ASK_MAX_CHARS + 1)), null);
});

test("a statement backed by a word-for-word quote is kept, with its source number", () => {
  const r = ask([statement("The bridge opened in March 2019.", 1, "opened on 12 March 2019 after four years of work")]);
  assert.equal(r.answer.text, null);
  assert.equal(r.answer.statements.length, 1);
  assert.equal(r.answer.statements[0].source, 1);
  assert.equal(r.answer.statements[0].text, "The bridge opened in March 2019 [1].");
  assert.equal(r.answer.statements[0].quote, "opened on 12 March 2019 after four years of work");
});

test("a statement whose number, month or name is not in its quote is dropped", () => {
  const r = ask([
    statement("The bridge opened in April 2019.", 1, "opened on 12 March 2019 after four years of work"),
    statement("About 5,000 vehicles crossed it each day.", 2, "Some 4,200 vehicles crossed it each day."),
    statement("Northgate engineers closed the bridge.", 2, "Officials closed the bridge for repairs in October 2025"),
  ]);
  assert.deepEqual(r.answer.statements, []);
  assert.deepEqual(r.dropped, { number_not_in_quote: 2, name_not_in_quote: 1 });
});

test("a quote that is not in any source is dropped, and one in another source is cited under it", () => {
  const r = ask([
    statement("The bridge was closed in October 2025.", 1, "Officials closed the bridge for repairs in October 2025"),
    statement("Cracks were found.", 2, "Engineers found cracks across the deck"),
  ]);
  assert.equal(r.answer.statements.length, 1);
  assert.equal(r.answer.statements[0].source, 2);
  assert.deepEqual(r.corrections, [{ index: 0, from: [1], to: 2 }]);
  assert.deepEqual(r.dropped, { quote_not_in_source: 1 });
});

test("a quote shortened with an ellipsis is checked piece by piece", () => {
  const r = ask([statement("Officials closed the bridge after an inspection.", 2, "Officials closed the bridge ... during an inspection")]);
  assert.equal(r.answer.statements.length, 1);
});

test("with no statement kept, or none given, the answer says the sources don't answer it", () => {
  for (const raw of [[], null, "text", [statement("It cost 9 million.", 1, "after four years of work")]]) {
    const r = ask(raw);
    assert.equal(r.answer.text, KNOW_MORE_ASK_NOT_ANSWERED);
    assert.deepEqual(r.answer.statements, []);
  }
});

test("an answer keeps at most the statement limit", () => {
  const quotes = ["opened on 12 March 2019", "after four years of work", "Officials closed the bridge for repairs", "citing cracks found during an inspection", "Some 4,200 vehicles crossed it each day."];
  const texts = ["It opened in March 2019.", "Work took four years.", "Officials closed it for repairs.", "Cracks were found during an inspection.", "Some 4,200 vehicles crossed it daily."];
  const r = ask(quotes.map((q, i) => statement(texts[i], i < 2 ? 1 : 2, q)));
  assert.equal(r.answer.statements.length, KNOW_MORE_ASK_MAX_STATEMENTS);
});

test("the user message gives the claim, the numbered sources and then the question", () => {
  const context: KnowMoreContext = {
    claim: "The Eastvale bridge is closed.",
    sources: [{ n: 1, title: "Bridge opens", publisher: "Eastvale News", date: "2019-03-12", text: SOURCES[1], texts: [SOURCES[1]] }],
  };
  const message = knowMoreAskUserMessage(context, "When did it open?");
  assert.ok(message.startsWith("CLAIM:\nThe Eastvale bridge is closed."));
  assert.ok(message.includes("[1] Bridge opens (Eastvale News, 2019-03-12)\n" + SOURCES[1]));
  assert.ok(message.endsWith("When did it open?"));
  assert.ok(message.indexOf("QUESTION") > message.indexOf("NUMBERED SOURCES"));
});

test("the prompt and schema ask for statements with a source number and a quote", () => {
  assert.match(KNOW_MORE_ASK_PROMPT, /only from the numbered sources/i);
  assert.match(KNOW_MORE_ASK_PROMPT, /empty list/);
  const items = (KNOW_MORE_ASK_SCHEMA.properties.statements as any).items;
  assert.deepEqual(items.required, ["statement", "source", "quote"]);
  assert.equal(KNOW_MORE_ASK_SCHEMA.properties.statements.maxItems, KNOW_MORE_ASK_MAX_STATEMENTS);
});
