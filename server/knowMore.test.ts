// Tests for the "Know more" points kept from a Gemini answer, with made-up sources. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  KNOW_MORE_MAX,
  KNOW_MORE_MAX_CHARS,
  KNOW_MORE_PROMPT,
  KNOW_MORE_QUOTE_MAX_WORDS,
  KNOW_MORE_SCHEMA,
  checkKnowMorePoint,
  createKnowMoreStore,
  isKnowMoreId,
  knowMorePoints,
  knowMoreUserMessage,
  splitItem,
  missingFromQuote,
  lowerCaseWords,
  namesMissingFromQuote,
  wordOverlap,
  addedWords,
  showsQuoteOnly,
  withoutRepeatedQuotes,
  pointEnding,
  numbersIn,
  type KnowMoreContext,
} from "./knowMore";
import { citedSourceNumbers } from "./evidenceRule";

const SOURCES: Record<number, string> = {
  1: "The harbour bridge in Eastvale opened on 12 March 2019 after four years of work, the city council said.",
  2: "Officials closed the bridge for repairs in October 2025, citing cracks found during an inspection. Some 4,200 vehicles crossed it each day.",
  3: "पूर्वी घाटी का नया पुल मार्च 2019 में खुला था, नगर परिषद ने बताया।",
  4: "The old ferry that the bridge replaced had carried passengers across the harbour for most of the last century, and residents on both shores of the wide harbour had long and loudly asked the council for a fixed crossing; the ferry made its last trip in 1998.",
};
const sources = Object.keys(SOURCES).map(Number);
const sourceTexts = (n: number) => (SOURCES[n] ? [SOURCES[n]] : []);
// An item as the model writes it: the point, " || ", its quote
const item = (point: string, quote: string) => `${point} || ${quote}`;
const check = (raw: unknown) => checkKnowMorePoint(raw, sources, sourceTexts);
const why = (raw: unknown) => {
  const r = check(raw);
  return "why" in r ? r.why : null;
};

test("a point is kept when its quote is word for word in the source it cites and holds its numbers and months", () => {
  const r = check(item("The bridge opened in March 2019 [1].", "opened on 12 March 2019 after four years of work"));
  assert.ok("kept" in r);
  assert.deepEqual(r.kept, { text: "The bridge opened in March 2019 [1].", source: 1, quote: "opened on 12 March 2019 after four years of work", quote_only: true });
  assert.equal(r.corrected, null);
});

test("a quote is compared after the backup check's normalisation: case, curly marks, dashes and spaces", () => {
  assert.equal(why(item("The council announced the opening [1].", "“THE   CITY COUNCIL SAID.”")), null);
});

test("a quote shortened with an ellipsis is checked piece by piece, in order", () => {
  assert.equal(why(item("The bridge opened in 2019 [1].", "The harbour bridge in Eastvale ... opened on 12 March 2019")), null);
  assert.equal(why(item("The bridge opened in 2019 [1].", "opened on 12 March 2019 ... The harbour bridge in Eastvale")), "quote_not_in_source");
});

test("a quote that is not in the source word for word drops the point", () => {
  assert.equal(why(item("The bridge opened in 2019 [1].", "the bridge was opened in 2019")), "quote_not_in_source");
});

test("a quote found in another given source moves the point's citation to that source", () => {
  const r = check(item("The bridge was closed for repairs in October 2025 [1][4].", "closed the bridge for repairs in October 2025"));
  assert.ok("kept" in r);
  assert.equal(r.kept.source, 2);
  assert.equal(r.kept.text, "The bridge was closed for repairs in October 2025 [2].");
  assert.deepEqual(r.corrected, { from: [1, 4], to: 2 });
});

test("of several cited sources, the point keeps only the one its quote is in", () => {
  const r = check(item("Cracks were found in an inspection [2][1].", "citing cracks found during an inspection"));
  assert.ok("kept" in r);
  assert.equal(r.kept.text, "Cracks were found in an inspection [2].");
  assert.equal(r.corrected, null);
});

test("a number, year or month in the point that its quote lacks drops the point", () => {
  assert.equal(why(item("The bridge opened in February 2019 [1].", "opened on 12 March 2019 after four years of work")), "number_not_in_quote");
  assert.equal(why(item("The bridge opened in 2018 [1].", "opened on 12 March 2019 after four years of work")), "number_not_in_quote");
  assert.equal(why(item("About 4,000 vehicles crossed it daily [2].", "Some 4,200 vehicles crossed it each day")), "number_not_in_quote");
  assert.equal(why(item("Some 4200 vehicles crossed it daily [2].", "Some 4,200 vehicles crossed it each day")), null);
});

test("the verb may is not a month, and the point's source numbers are not numbers to look for", () => {
  assert.deepEqual(missingFromQuote("Repairs may take a while [2].", "closed the bridge for repairs"), []);
  assert.deepEqual(missingFromQuote("It opened in May [1].", "opened on 12 March 2019"), ["May"]);
});

test("Hindi month names and Devanagari digits are checked too", () => {
  assert.equal(why(item("पुल मार्च 2019 में खुला था [3]।", "नया पुल मार्च 2019 में खुला था")), null);
  assert.equal(why(item("पुल अप्रैल 2019 में खुला था [3]।", "नया पुल मार्च 2019 में खुला था")), "number_not_in_quote");
  assert.deepEqual(numbersIn("२०१९ और 4,200"), ["2019", "4200"]);
});

test("an item is split into its point and quote at the first ||", () => {
  assert.deepEqual(splitItem("It opened in 2019 [1] || opened on 12 March 2019"), { point: "It opened in 2019 [1] ", quote: " opened on 12 March 2019" });
  assert.deepEqual(splitItem("It opened in 2019 [1]."), { point: "It opened in 2019 [1].", quote: null });
});

test("a source number after the quote is not part of it", () => {
  assert.equal(splitItem(`It opened [1] || "opened on 12 March 2019" [1]`).quote, ` "opened on 12 March 2019"`);
  assert.equal(splitItem("It opened [1] || opened on 12 March 2019 [1][2].").quote, " opened on 12 March 2019");
  assert.equal(why(item("The bridge opened in March 2019 [1].", `"opened on 12 March 2019 after four years of work" [1]`)), null);
});

test("a point with no quote, no citation, or no text, or one that is too long, is dropped", () => {
  assert.equal(why("The bridge opened in 2019 [1]."), "no_quote");
  assert.equal(why({ point: 42, source: 1, quote: "opened on 12 March 2019" }), "not_text");
  assert.equal(why(item("The bridge opened in 2019 [1].", "  ")), "no_quote");
  assert.equal(why(item("The bridge opened in 2019.", "opened on 12 March 2019")), "no_citation");
  assert.equal(why(item("   ", "opened on 12 March 2019")), "not_text");
  assert.equal(why(42), "not_text");
  assert.equal(why(item(`${"x".repeat(KNOW_MORE_MAX_CHARS)} [1].`, "opened on 12 March 2019")), "too_long");
});

test("a quote is cut to its first 40 words, and the point's numbers must be in what is kept", () => {
  const long = SOURCES[4];
  assert.ok(long.split(" ").length > KNOW_MORE_QUOTE_MAX_WORDS);
  const r = check(item("The ferry made its last trip in 1998 [4].", long));
  assert.equal("why" in r ? r.why : null, "number_not_in_quote");
  const short = check(item("The ferry made its last trip in 1998 [4].", "the ferry made its last trip in 1998"));
  assert.ok("kept" in short);
  const capped = check(item("Residents asked for a fixed crossing [4].", long));
  assert.ok("kept" in capped);
  assert.equal(capped.kept.quote.split(" ").length, KNOW_MORE_QUOTE_MAX_WORDS);
});

test("the kept points are counted by why the others were dropped, each drop listed, in the model's order", () => {
  const kept = knowMorePoints(
    [
      item("The bridge opened in 2019 [1].", "opened on 12 March 2019"),
      item("It closed in 2024 [2].", "closed the bridge for repairs in October 2025"),
      item("The bridge opened in 2019 [1].", "opened on 12 March 2019"),
      "No quote [1].",
      item("Repairs followed an inspection [3].", "citing cracks found during an inspection"),
    ],
    sources,
    sourceTexts
  );
  assert.deepEqual(
    kept.points?.map((p) => p.text),
    ["The bridge opened in 2019 [1].", "Repairs followed an inspection [2]."]
  );
  assert.deepEqual(kept.dropped, { number_not_in_quote: 1, repeat: 1, no_quote: 1 });
  assert.deepEqual(
    kept.drops.map((d) => [d.index, d.why]),
    [
      [1, "number_not_in_quote"],
      [2, "repeat"],
      [3, "no_quote"],
    ]
  );
  assert.deepEqual(kept.corrections, [{ index: 4, from: [3], to: 2 }]);
});

test("at most five points are kept", () => {
  const words = ["red fox", "blue owl", "green frog", "grey wolf", "brown bear", "white swan", "black cat"];
  const raw = words.map((w) => item(`a ${w} was seen [1].`, "the city council said"));
  assert.equal(knowMorePoints(raw, sources, sourceTexts).points?.length, KNOW_MORE_MAX);
});

test("when no point survives, or the field is missing, there are no points and the section is hidden", () => {
  assert.equal(knowMorePoints([item("No source here.", "the city council said")], sources, sourceTexts).points, null);
  assert.equal(knowMorePoints(undefined, sources, sourceTexts).points, null);
  assert.equal(knowMorePoints("not a list", sources, sourceTexts).points, null);
});

test("the verdict checks never read the background points' citations", () => {
  const cited = citedSourceNumbers({
    overall_verdict: { takeaway: "False [2]." },
    know_more: [{ text: "Background [3].", source: 3, quote: "a quote" }],
    what_could_change: ["A record [4]."],
  });
  assert.deepEqual([...cited], [2]);
});

test("an answer's item of point, source and quote cites that source, in place of any the point names", () => {
  assert.deepEqual(splitItem({ point: "The bridge opened in 2019 [3].", source: 1, quote: "opened on 12 March 2019" }), {
    point: "The bridge opened in 2019 [1]. ",
    quote: " opened on 12 March 2019",
  });
  const r = check({ point: "The bridge opened in March 2019.", source: 1, quote: "opened on 12 March 2019 after four years of work" });
  assert.ok("kept" in r);
  assert.equal(r.kept.text, "The bridge opened in March 2019 [1].");
  assert.equal(why({ point: "The bridge opened in 2019.", source: 0, quote: "opened on 12 March 2019" }), "no_citation");
  assert.equal(why({ point: "The bridge opened in 2019.", source: 1 }), "no_quote");
});

const CONTEXT: KnowMoreContext = {
  claim: "The bridge is closed.",
  sources: [{ n: 1, title: "Bridge opens", publisher: "Eastvale News", date: "2019-03-12", text: SOURCES[1], texts: [SOURCES[1]] }],
};

test("a check is kept under a random id for an hour, then forgotten", () => {
  let t = 0;
  const store = createKnowMoreStore({ now: () => t });
  const id = store.put(CONTEXT);
  assert.ok(isKnowMoreId(id));
  assert.notEqual(store.put(CONTEXT), id);
  assert.equal(store.get(id), CONTEXT);
  t = 60 * 60_000 - 1;
  assert.equal(store.get(id), CONTEXT);
  t = 60 * 60_000;
  assert.equal(store.get(id), null);
  assert.equal(store.size(), 0);
  assert.equal(store.get("0".repeat(32)), null);
});

test("a check is cleared from memory at its hour with nothing asking for it, and a later one at its own", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 0 });
  const store = createKnowMoreStore();
  store.put({ ...CONTEXT, pages: new Map([[1, "The page's text."]]) });
  t.mock.timers.tick(20 * 60_000);
  store.put(CONTEXT);
  // size() clears nothing itself: what is gone here was cleared by the timer
  t.mock.timers.tick(40 * 60_000 - 1);
  assert.equal(store.size(), 2);
  t.mock.timers.tick(1);
  assert.equal(store.size(), 1);
  t.mock.timers.tick(20 * 60_000);
  assert.equal(store.size(), 0);
  // The timer starts again for a check that comes after the store was empty
  store.put(CONTEXT);
  t.mock.timers.tick(60 * 60_000);
  assert.equal(store.size(), 0);
});

test("the store's timer does not keep the process running", () => {
  const script = `import("./server/knowMore.ts").then((m) => { m.createKnowMoreStore().put({ claim: "c", sources: [] }); console.log("kept"); });`;
  const run = spawnSync(process.execPath, ["--import", "tsx", "-e", script], { encoding: "utf8", timeout: 20_000 });
  assert.equal(run.stdout.trim(), "kept");
  assert.equal(run.status, 0);
});

test("the store counts follow-up questions per check, and forgets the count with the check", () => {
  let t = 0;
  const store = createKnowMoreStore({ now: () => t });
  const id = store.put(CONTEXT);
  const other = store.put(CONTEXT);
  assert.equal(store.questionsAsked(id), 0);
  for (let i = 0; i < 2; i++) {
    assert.equal(store.startQuestion(id, 5), "started");
    store.endQuestion(id, true);
  }
  assert.equal(store.questionsAsked(id), 2);
  assert.equal(store.questionsAsked(other), 0);
  t = 60 * 60_000;
  assert.equal(store.questionsAsked(id), null);
  assert.equal(store.startQuestion(id, 5), "limit");
  store.endQuestion(id, true);
  assert.equal(store.questionsAsked(id), null);
});

test("a question holds its place while it is answered, and gives it back when it does not count", () => {
  const store = createKnowMoreStore();
  const id = store.put(CONTEXT);
  assert.equal(store.startQuestion(id, 2), "started");
  assert.equal(store.startQuestion(id, 2), "started");
  // Both places are held by questions still being answered: not the limit yet
  assert.equal(store.startQuestion(id, 2), "busy");
  store.endQuestion(id, false);
  store.endQuestion(id, true);
  assert.equal(store.questionsAsked(id), 1);
  assert.equal(store.startQuestion(id, 2), "started");
  store.endQuestion(id, true);
  assert.equal(store.startQuestion(id, 2), "limit");
});

test("past its size, the store forgets the oldest check first", () => {
  const store = createKnowMoreStore({ max: 2 });
  const first = store.put(CONTEXT);
  const second = store.put(CONTEXT);
  const third = store.put(CONTEXT);
  assert.equal(store.get(first), null);
  assert.equal(store.get(second), CONTEXT);
  assert.equal(store.get(third), CONTEXT);
});

test("only 32 hex characters are taken for an id", () => {
  assert.ok(!isKnowMoreId("abc"));
  assert.ok(!isKnowMoreId("G".repeat(32)));
  assert.ok(!isKnowMoreId(42));
});

test("the Know more call is given the claim and each numbered source, and asked for quotes of at most 40 words", () => {
  const message = knowMoreUserMessage(CONTEXT);
  assert.ok(message.includes("CLAIM:\nThe bridge is closed."));
  assert.ok(message.includes(`[1] Bridge opens (Eastvale News, 2019-03-12)\n${SOURCES[1]}`));
  assert.match(KNOW_MORE_PROMPT, /at most 40 words copied word for word/);
  assert.match(KNOW_MORE_PROMPT, /Do not say whether the claim is true or false/);
  assert.equal((KNOW_MORE_SCHEMA.properties.points as any).maxItems, KNOW_MORE_MAX);
});

test("a capitalised name or place in the point that its quote lacks drops the point", () => {
  assert.equal(why(item("Officials in Westvale closed the bridge in October 2025 [2].", "closed the bridge for repairs in October 2025")), "name_not_in_quote");
  assert.equal(why(item("The Eastvale bridge opened in 2019 [1].", "opened on 12 March 2019 after four years of work")), "name_not_in_quote");
  assert.equal(why(item("The bridge in Eastvale opened in 2019 [1].", "The harbour bridge in Eastvale opened on 12 March 2019")), null);
  // In any case in the quote
  assert.equal(why(item("The City Council announced it [1].", "the city council said")), null);
});

test("a word that starts a sentence is a name only when it is not a common word there or in the sources", () => {
  assert.deepEqual(namesMissingFromQuote("The bridge opened [1].", "opened on 12 March"), []);
  assert.deepEqual(namesMissingFromQuote("Eastvale opened the bridge [1].", "opened on 12 March"), ["Eastvale"]);
  assert.deepEqual(namesMissingFromQuote("Repairs began. Westvale waited [2].", "repairs began", new Set(["repairs"])), ["Westvale"]);
  assert.deepEqual(namesMissingFromQuote("Repairs began [2].", "work began", new Set(["repairs"])), []);
  assert.deepEqual(namesMissingFromQuote("पुल मार्च 2019 में खुला था [3]।", "नया पुल खुला"), []);
  // A possessive's "s" is not a word to look for
  assert.deepEqual(namesMissingFromQuote("The Eastvale's bridge opened [1].", "the bridge in eastvale opened"), []);
});

test("each dropped point is listed with the quote the model gave, in full", () => {
  const quote = "the bridge was opened in 2019 by the mayor of a town some distance away from the harbour";
  const { drops } = knowMorePoints([item("The bridge opened in 2019 [1].", quote), "No quote [1]."], sources, sourceTexts);
  assert.deepEqual(
    drops.map((d) => [d.why, d.quote]),
    [
      ["quote_not_in_source", quote],
      ["no_quote", null],
    ]
  );
});

test("a point that adds a word to its quote, or only repeats it, is marked to show the quote alone", () => {
  const close = check(item("The harbour bridge in Eastvale opened on 12 March 2019 [1].", "The harbour bridge in Eastvale opened on 12 March 2019 after four years of work"));
  assert.ok("kept" in close);
  assert.equal(close.kept.quote_only, true);
  // "bridge" is not in the quote
  const adds = check(item("The bridge opened in March 2019 [1].", "opened on 12 March 2019 after four years of work"));
  assert.ok("kept" in adds);
  assert.equal(adds.kept.quote_only, true);
  // Its own words, and little of its quote's wording: the point is shown, with its quote under it
  const own = check(item("It was in March 2019 that it opened [1].", "opened on 12 March 2019 after four years of work"));
  assert.ok("kept" in own);
  assert.equal(own.kept.quote_only, false);
});

test("a statement at exactly the old 80% limit that adds one word shows the quote alone, and so does one below it", () => {
  const quote = "the council gave the old ferry company six months";
  // Eight of its ten different words are in the quote; "to" is a stopword, "appeal" is added
  const at = "The council gave the old ferry company six months to appeal [1].";
  assert.equal(wordOverlap(at, quote), 0.8);
  assert.deepEqual(addedWords(at, quote), ["appeal"]);
  assert.equal(showsQuoteOnly(at, quote), true);
  // One more added word takes it below 80%, where its own words used to be shown
  const below = "The council gave the old ferry company six months to appeal again [1].";
  assert.ok(wordOverlap(below, quote) < 0.8);
  assert.deepEqual(addedWords(below, quote), ["appeal", "again"]);
  assert.equal(showsQuoteOnly(below, quote), true);
});

test("other forms of a quote's words are not added words, and other words are", () => {
  assert.deepEqual(addedWords("Residents demanded repairs and the ferries stopped [1].", "a resident demanding a repair before the ferry stops"), []);
  assert.deepEqual(addedWords("The council's planes landed [1].", "the plan of the council, landing"), ["planes"]);
  // Words that change what a sentence says count as added
  assert.deepEqual(addedWords("The bridge will not open [1].", "the bridge is open"), ["will", "not"]);
  // A figure is left to the check that drops a point whose number is not in its quote
  assert.deepEqual(addedWords("It carried 4,200 [1].", "carrying some 4200"), []);
  assert.deepEqual(addedWords("पुल मार्च में बंद हुआ [1]।", "पुल मार्च में खुला था"), ["बंद"]);
});

test("a word the question gives is not an added word", () => {
  const quote = "six months of work left it needing new cables, new paint, a new deck and new lights";
  const text = "The bridge needed new cables [1].";
  assert.deepEqual(addedWords(text, quote), ["bridge"]);
  assert.deepEqual(addedWords(text, quote, "What did the bridges need?"), []);
  assert.equal(showsQuoteOnly(text, quote), true);
  assert.equal(showsQuoteOnly(text, quote, "What did the bridges need?"), false);
});

test("points that would show the same quote alone are shown once", () => {
  const p = (text: string, quote_only: boolean, source = 1) => ({ text, source, quote: "opened on 12 March 2019", quote_only });
  const points = [p("a", true), p("b", true), p("c", false), p("d", true, 2)];
  assert.deepEqual(withoutRepeatedQuotes(points).map((x) => x.text), ["a", "c", "d"]);
});

test("word overlap is the share of a text's words in another, compared as quotes are, source numbers left out", () => {
  assert.equal(wordOverlap("The Bridge opened [1].", "the bridge opened in 2019"), 1);
  assert.equal(wordOverlap("one two three four", "one two"), 0.5);
  assert.equal(wordOverlap("[2]", "anything"), 0);
});

test("a point that shares most of its words with an earlier kept point is dropped as a repeat", () => {
  const kept = knowMorePoints(
    [
      item("Officials closed the bridge for repairs in October 2025 [2].", "Officials closed the bridge for repairs in October 2025"),
      item("In October 2025 officials closed the bridge for repairs [2].", "Officials closed the bridge for repairs in October 2025"),
      item("The bridge opened in March 2019 [1].", "opened on 12 March 2019 after four years of work"),
    ],
    sources,
    sourceTexts
  );
  assert.deepEqual(kept.points?.map((p) => p.source), [2, 1]);
  assert.deepEqual(kept.drops.map((d) => [d.index, d.why]), [[1, "repeat"]]);
});

test("sentence punctuation is accepted before or after the source number", () => {
  const before = check(item("The bridge opened in March 2019. [1]", "opened on 12 March 2019"));
  const after = check(item("The bridge opened in March 2019 [1].", "opened on 12 March 2019"));
  assert.ok("kept" in before && "kept" in after);
  assert.equal(before.kept.text, "The bridge opened in March 2019 [1].");
  assert.equal(after.kept.text, "The bridge opened in March 2019 [1].");
  assert.equal(why(item("The bridge opened in March 2019? [1]", "opened on 12 March 2019")), null);
  assert.equal(why(item("The council said the bridge “opened on 12 March 2019” [1]", "opened on 12 March 2019")), null);
  assert.equal(why(item("पुल मार्च 2019 में खुला था [3]।", "नया पुल मार्च 2019 में खुला था")), null);
});

test("a complete sentence with no final punctuation is kept with a full stop added", () => {
  const r = check(item("The bridge opened in March 2019 [1]", "opened on 12 March 2019"));
  assert.ok("kept" in r);
  assert.equal(r.kept.text, "The bridge opened in March 2019 [1].");
  const object = check({ point: "The bridge opened in March 2019", source: 1, quote: "opened on 12 March 2019" });
  assert.ok("kept" in object);
  assert.equal(object.kept.text, "The bridge opened in March 2019 [1].");
});

test("a point that stops on a comma, a colon or a word that cannot end a sentence is dropped as unfinished", () => {
  assert.equal(why(item("The bridge opened in March 2019, [1]", "opened on 12 March 2019")), "unfinished");
  assert.equal(why(item("The bridge opened in March 2019: [1]", "opened on 12 March 2019")), "unfinished");
  assert.equal(why(item("The bridge opened in March 2019 after [1]", "opened on 12 March 2019")), null);
  assert.equal(why(item("The bridge opened in March 2019, on [1]", "opened on 12 March 2019")), "unfinished");
  assert.equal(why(item("The bridge opened in March 2019 and [1]", "opened on 12 March 2019")), "unfinished");
  assert.equal(why(item("पुल मार्च 2019 में [3]", "नया पुल मार्च 2019 में खुला था")), "unfinished");
  assert.equal(pointEnding("Work began on the [2]"), "unfinished");
  assert.equal(pointEnding("Work began [2]"), "no_stop");
  assert.equal(pointEnding("Work began [2]."), "ends");
});

test("words inside web addresses are not taken for common words the sources write in lower case", () => {
  const common = lowerCaseWords(["Reported by https://news.example.com/india/eastvale-bridge and www.example.org/westvale today."]);
  assert.equal(common.has("eastvale"), false);
  assert.equal(common.has("westvale"), false);
  assert.equal(common.has("india"), false);
  assert.equal(common.has("today"), true);
  assert.equal(common.has("and"), true);
  // A sentence-start name a source writes only in a link is still checked against the quote
  assert.deepEqual(namesMissingFromQuote("Eastvale opened the bridge [1].", "opened on 12 March", common), ["Eastvale"]);
  // A word the source also writes in lower case outside a link is still a common word
  assert.equal(lowerCaseWords(["see https://example.com/eastvale, as eastvale residents say"]).has("eastvale"), true);
});
