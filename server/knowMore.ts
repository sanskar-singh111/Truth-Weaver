// "Know more": a few points of background on a checked claim, asked of Gemini in a call of its own
// when the reader asks for them (POST /api/know-more), never in the verdict answer. After a check,
// the server keeps the claim and the numbered sources' texts in memory only, for up to
// KNOW_MORE_TTL_MS, under a random id (see createKnowMoreStore); the call reads them from there.
//
// Gemini answers with a list of points, each with the number of the source it comes from and a
// quote from that source (see KNOW_MORE_PROMPT and KNOW_MORE_SCHEMA). A point is kept only when, in code:
//   1. it cites a source number, and is at most KNOW_MORE_MAX_CHARS long;
//   2. its quote is in a numbered source's text word for word, the way the backup check's quotes
//      are (see quoteInSource in server/backupCheck.ts: the same normalisation, and a quote
//      shortened with "..." checked piece by piece). A quote that is not in the source the point
//      cites but is word for word in another numbered source counts under that source's number
//      (see quoteSourceOf), and the correction is reported. A quote of 8 words or more that is a
//      word or two off one sentence of its source becomes that sentence (see
//      server/quoteRepair.ts), and the repair is reported;
//   3. every number, year and month name in the point is in its quote (see missingFromQuote), and
//      so is every capitalised word, which is how names and places are written (see
//      namesMissingFromQuote).
// A kept point cites the one source its quote is in. The points are background, never evidence:
// no verdict check reads them.

import crypto from "crypto";
import { capQuote, quoteForm, quoteSourceOf } from "./backupCheck";
import { repairQuote } from "./quoteRepair";
import { stemPattern } from "./relevance";

export const KNOW_MORE_MAX = 5;
// A point longer than this is dropped rather than cut, since cutting it would cut its numbers
export const KNOW_MORE_MAX_CHARS = 400;
// A quote is cut to its first this many words before its point's numbers are looked for in it
// (a follow-up answer's statements have a cap of their own: see KNOW_MORE_ASK_QUOTE_MAX_WORDS)
export const KNOW_MORE_QUOTE_MAX_WORDS = 40;

const CITATION = /\[(\d+(?:\s*,\s*\d+)*)\]/g;

export type KnowMoreDrop = "not_text" | "too_long" | "no_citation" | "no_quote" | "quote_not_in_source" | "number_not_in_quote" | "name_not_in_quote" | "unfinished" | "repeat";

/**
 * A kept point: its text, which ends with the number of the source its quote is in, and that
 * quote. `quote_only` is true when the report shows the quote alone (see showsQuoteOnly): the
 * point adds a word that is not in its quote, or it only repeats its quote. `repaired_from` is
 * the model's version of a quote that was repaired: `quote` is then the source's own sentence,
 * always shown alone, since the point was written from the miscopied one.
 */
export interface KnowMorePoint {
  text: string;
  source: number;
  quote: string;
  quote_only: boolean;
  repaired_from?: string;
}

// A point whose words are at least this share in its quote only repeats it (see showsQuoteOnly)
export const QUOTE_ONLY_OVERLAP = 0.8;
// A point whose words are at least this share in an earlier kept point is dropped as a repeat
export const REPEAT_OVERLAP = 0.7;
// The sentence punctuation or closing quote mark a point ends with, before or after its source number
const END_PUNCTUATION = /[.?!।"'”’»]$/;
// A point that ends with one of these marks, or whose last word is one of these, stops mid-sentence
const UNFINISHED_MARK = /[,:]$/;
const UNFINISHED_LAST_WORDS = new Set(
  "and or but the a an of to in on at for with by from that which और के की का में से को ने पर".split(" ")
);

/**
 * How a point ends, its source numbers left out: "ends" with sentence punctuation or a closing
 * quote mark, "unfinished" when it stops on a comma, a colon or a word that cannot end a sentence
 * (UNFINISHED_LAST_WORDS), else "no_stop": a complete sentence missing its full stop.
 */
export function pointEnding(point: string): "ends" | "unfinished" | "no_stop" {
  const body = point.replace(CITATION, " ").replace(/\s+/g, " ").trim();
  if (END_PUNCTUATION.test(body)) return "ends";
  if (UNFINISHED_MARK.test(body)) return "unfinished";
  const words = wordsOf(body.normalize("NFC"));
  const last = words[words.length - 1]?.toLowerCase();
  return last === undefined || UNFINISHED_LAST_WORDS.has(last) ? "unfinished" : "no_stop";
}

/** The share of a text's words (its source numbers left out, compared as quotes are) that are in another text */
export function wordOverlap(text: string, other: string): number {
  const words = new Set(wordsOf(quoteForm(text.replace(CITATION, " "))));
  if (words.size === 0) return 0;
  const otherWords = new Set(wordsOf(quoteForm(other.replace(CITATION, " "))));
  let shared = 0;
  for (const w of words) if (otherWords.has(w)) shared++;
  return shared / words.size;
}

// Words that carry no fact of their own, which a point may add to its quote. Words that can change
// what a sentence says are left out, though many stopword lists have them, so adding one counts:
// negations (not, no, never, without), "may" and "will", "only" and "all", "if", "after" and "before".
const STOPWORDS = new Set(
  (
    "a an the this that these those it its he him his she her hers they them their theirs we us our i me my you your " +
    "who whom whose which what when where why how there here and or but so as also of to in on at for with by from into onto " +
    "about during while then than between among through is am are was were be been being has have had having do does did doing s " +
    "में है हैं था थी थे हो का के की को ने से पर और या एक यह ये वह वे इस इन उस उन इसे उसे इसके उसके इनके उनके जो जिस जिसके कि भी तो ही " +
    "लिए कर करने किया किए की गया गई गए हुआ हुई हुए रहा रही रहे कौन किस किसने किसे क्या कब कहाँ कहां क्यों कैसे"
  )
    .split(" ")
    .map(quoteForm)
);

/**
 * The content words of a point or statement (its source numbers left out) that are in neither its
 * quote nor the reader's question, in any form: "demanded" is in a quote that says "demanding"
 * (see stemPattern; words in scripts other than Latin are compared as written). Figures are left
 * to missingFromQuote, which drops a point with one that is not in its quote.
 */
export function addedWords(text: string, quote: string, question: string = ""): string[] {
  const given = ` ${wordsOf(quoteForm(`${quote} ${question}`)).join(" ")} `;
  return [...new Set(wordsOf(quoteForm(text.replace(CITATION, " "))))].filter(
    (w) => !STOPWORDS.has(w) && !/^\p{N}+$/u.test(w) && !new RegExp(` ${stemPattern(w)} `, "iu").test(given)
  );
}

/**
 * Whether the report shows a point's quote alone, in place of its own words: when it adds a
 * content word (see addedWords), since the quote does not back that word, or when its words are
 * nearly all in its quote (see QUOTE_ONLY_OVERLAP), since it only repeats it
 */
export const showsQuoteOnly = (text: string, quote: string, question: string = ""): boolean =>
  addedWords(text, quote, question).length > 0 || wordOverlap(text, quote) >= QUOTE_ONLY_OVERLAP;

/**
 * The points without those that would show the same line as an earlier one: two shown as their
 * quote alone, with the same quote from the same source. The first is kept.
 */
export function withoutRepeatedQuotes<T extends KnowMorePoint>(points: T[]): T[] {
  return points.filter((p, i) => !(p.quote_only && points.slice(0, i).some((e) => e.quote_only && e.source === p.source && quoteForm(e.quote) === quoteForm(p.quote))));
}

/** Why one point was dropped, for the server log, with its quote as the model gave it (null: none) */
export interface KnowMoreDropped {
  index: number;
  why: KnowMoreDrop;
  point: string;
  detail: string | null;
  quote: string | null;
}

// Month names in English and Hindi: an English one only with its capital letter, so "may" the verb
// is not taken for a month
const MONTHS_EN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const MONTH_SHORT_EN = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTHS_HI = [
  ["जनवरी"],
  ["फ़रवरी", "फरवरी"],
  ["मार्च"],
  ["अप्रैल", "अप्रेल"],
  ["मई"],
  ["जून"],
  ["जुलाई"],
  ["अगस्त"],
  ["सितंबर", "सितम्बर"],
  ["अक्टूबर", "अक्तूबर"],
  ["नवंबर", "नवम्बर"],
  ["दिसंबर", "दिसम्बर"],
];

// Devanagari digits written as 0 to 9
const asciiDigits = (text: string) => text.replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x0966));

/** The numbers in a text, each without its thousands commas ("4,042" is 4042; "2026-27" is 2026 and 27) */
export function numbersIn(text: string): string[] {
  return [...asciiDigits(text).matchAll(/\d+(?:[.,]\d+)*/g)].map((m) => m[0].replace(/,(?=\d{3}(?!\d))/g, "").replace(/[.,]$/, ""));
}

// The words of a text, split on anything that is not a letter, mark or digit
const wordsOf = (text: string) => text.split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);

/** The months a text names (as numbers 0 to 11): English names with their capital, Hindi names */
function monthsIn(text: string): number[] {
  const words = wordsOf(text.normalize("NFC"));
  const found = new Set<number>();
  for (const w of words) {
    const en = MONTHS_EN.indexOf(w);
    if (en !== -1) found.add(en);
    const hi = MONTHS_HI.findIndex((names) => names.includes(w));
    if (hi !== -1) found.add(hi);
  }
  return [...found];
}

/** Whether a quote names a month: its full English name in any case, its short form, or a Hindi name */
function quoteNamesMonth(quote: string, month: number): boolean {
  const words = wordsOf(quoteForm(quote));
  return words.some((w) => w === MONTHS_EN[month].toLowerCase() || w === MONTH_SHORT_EN[month] || (month === 8 && w === "sept") || MONTHS_HI[month].includes(w));
}

/** The numbers, years and month names in a point (its source numbers left out) that its quote does not have */
export function missingFromQuote(point: string, quote: string): string[] {
  const body = point.replace(CITATION, " ");
  const inQuote = new Set(numbersIn(quote));
  const missing = numbersIn(body).filter((n) => !inQuote.has(n));
  for (const m of monthsIn(body)) if (!quoteNamesMonth(quote, m)) missing.push(MONTHS_EN[m]);
  return [...new Set(missing)];
}

// Words that start a sentence with a capital only because they start it: such a word is not taken
// for a name there, nor is one the sources write in lower case. Anywhere else in the point, every
// capitalised word is.
const SENTENCE_START_WORDS = new Set(
  (
    "a an the this that these those it its he she they his her their there here we our some many most much more several " +
    "both each every all any no not one two after before during since until when while once as at in on of for to from by " +
    "with without about over under between among into through amid despite following according but and or so if also then " +
    "however yet still meanwhile later earlier today yesterday officials authorities police residents people critics"
  ).split(" ")
);

// A web address in a source's text: its words ("www.cnn.com/india") are not the source writing them
const URL_IN_TEXT = /\b(?:https?:\/\/|www\.)[^\s<>"'()]+/giu;

/**
 * The words the texts write starting in lower case, in lower case: common words, not names. Words
 * inside web addresses are left out, since a link spells names in lower case ("/india/delhi").
 */
export function lowerCaseWords(texts: string[]): Set<string> {
  const out = new Set<string>();
  for (const text of texts) {
    for (const w of wordsOf(text.normalize("NFC").replace(URL_IN_TEXT, " "))) if (/^\p{Ll}/u.test(w)) out.add(quoteForm(w));
  }
  return out;
}

/**
 * The capitalised words in a point (its source numbers left out) that its quote does not have, in
 * any case: names and places. A word that starts a sentence is left out when it is a common word
 * that starts sentences (SENTENCE_START_WORDS) or one `common` holds (see lowerCaseWords).
 * Scripts with no capitals, such as Devanagari, have none.
 */
export function namesMissingFromQuote(point: string, quote: string, common: Set<string> = new Set()): string[] {
  const inQuote = new Set(wordsOf(quoteForm(quote)));
  const missing: string[] = [];
  const sentences = point.replace(CITATION, " ").normalize("NFC").split(/(?<=[.!?।])\s+/);
  for (const sentence of sentences) {
    wordsOf(sentence).forEach((word, i) => {
      if (!/^\p{Lu}/u.test(word)) return;
      if (i === 0 && (SENTENCE_START_WORDS.has(word.toLowerCase()) || common.has(quoteForm(word)))) return;
      if (!inQuote.has(quoteForm(word))) missing.push(word);
    });
  }
  return [...new Set(missing)];
}

/** The source numbers a point cites, in order, each once */
function citedIn(text: string): number[] {
  const out: number[] = [];
  for (const m of text.matchAll(CITATION)) for (const n of m[1].split(",")) if (!out.includes(Number(n.trim()))) out.push(Number(n.trim()));
  return out;
}

/** The point's text with its source numbers taken out and the one its quote is in put at the end */
function withSource(text: string, source: number): string {
  const body = text.replace(/\s*\[(\d+(?:\s*,\s*\d+)*)\]/g, "").trim();
  const stop = body.match(/[.!?।]$/) ? body.slice(-1) : "";
  return `${stop ? body.slice(0, -1).trimEnd() : body} [${source}]${stop}`;
}

// What separates a point from its quote in an item written as text: "<point> [2] || <quote>"
export const QUOTE_SEPARATOR = "||";

/**
 * A model's item as its point and its quote. An item of KNOW_MORE_SCHEMA ({ point, source,
 * quote }) gives its point with its source number put at the end, in place of any the point
 * names. An item written as text is split at its first QUOTE_SEPARATOR (quote null without one).
 * A source number the model puts after its quote, as in `"..." [1]`, is not part of the quote and
 * is taken off.
 */
export function splitItem(raw: unknown): { point: unknown; quote: string | null } {
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    const { point, source, quote } = raw as Record<string, unknown>;
    if (typeof point !== "string") return { point, quote: null };
    const cited = Number.isInteger(source) && (source as number) > 0 ? withSource(point, source as number) : point;
    return splitItem(`${cited} ${QUOTE_SEPARATOR} ${typeof quote === "string" ? quote : ""}`);
  }
  if (typeof raw !== "string") return { point: raw, quote: null };
  const at = raw.indexOf(QUOTE_SEPARATOR);
  if (at === -1) return { point: raw, quote: null };
  return { point: raw.slice(0, at), quote: raw.slice(at + QUOTE_SEPARATOR.length).replace(/(\s*\[\d+(?:\s*,\s*\d+)*\])+\s*[.।]?\s*$/, "") };
}

type Checked = { kept: KnowMorePoint; corrected: { from: number[]; to: number } | null } | { why: KnowMoreDrop; detail: string | null };

/**
 * Whether one point the model gave is kept: `sourceTexts` gives a numbered source's texts by its
 * number (none: not a source the model was given), `sources` lists every numbered source. Its
 * quote is cut to its first `quoteMaxWords` words. `question` is the reader's, for a statement
 * that answers one (see showsQuoteOnly).
 */
export function checkKnowMorePoint(
  raw: unknown,
  sources: number[],
  sourceTexts: (n: number) => string[],
  quoteMaxWords: number = KNOW_MORE_QUOTE_MAX_WORDS,
  question: string = ""
): Checked {
  const { point, quote } = splitItem(raw);
  if (typeof point !== "string" || !point.trim()) return { why: "not_text", detail: null };
  const text = point.trim();
  if (text.length > KNOW_MORE_MAX_CHARS) return { why: "too_long", detail: `${text.length} characters` };
  const ending = pointEnding(text);
  if (ending === "unfinished") return { why: "unfinished", detail: null };
  const cited = citedIn(text);
  if (cited.length === 0) return { why: "no_citation", detail: null };
  if (typeof quote !== "string" || !quote.trim()) return { why: "no_quote", detail: null };
  let found = quoteSourceOf(quote, cited, sources, sourceTexts);
  let repaired: string | null = null;
  // Not word for word anywhere: a near miss of a sentence in a source the point cites is repaired
  for (const n of found === null ? cited.filter((c) => sources.includes(c)) : []) {
    repaired = repairQuote(quote, sourceTexts(n));
    if (repaired !== null) {
      found = n;
      break;
    }
  }
  if (found === null) return { why: "quote_not_in_source", detail: `not word for word in [${cited.join("][")}] or another source` };
  const shown = capQuote(repaired ?? quote, quoteMaxWords);
  const missing = missingFromQuote(text, shown);
  if (missing.length > 0) return { why: "number_not_in_quote", detail: `${missing.join(", ")} not in the quote from [${found}]` };
  const names = namesMissingFromQuote(text, shown, lowerCaseWords(sources.flatMap(sourceTexts)));
  if (names.length > 0) return { why: "name_not_in_quote", detail: `${names.join(", ")} not in the quote from [${found}]` };
  // A complete sentence with no final punctuation gets a full stop
  const kept = withSource(ending === "no_stop" ? `${text.replace(CITATION, " ").replace(/\s+/g, " ").trim()}.` : text, found);
  const checkedPoint = { text: kept, source: found, quote: shown, quote_only: repaired !== null || showsQuoteOnly(kept, shown, question) };
  return { kept: repaired === null ? checkedPoint : { ...checkedPoint, repaired_from: quote.trim() }, corrected: cited.includes(found) ? null : { from: cited, to: found } };
}

/** A repaired quote, for the server log: the model's version and the source's sentence shown for it */
export interface QuoteRepair {
  index: number;
  source: number;
  model: string;
  sentence: string;
}

/**
 * The points kept from the model's "know_more" (at most KNOW_MORE_MAX, in its order), how many were
 * dropped for each reason, each dropped point with why, the points whose source number was
 * corrected, and the kept points whose quote was repaired. `points` is null when none is kept, so the report hides the section. Each quote is cut
 * to its first `quoteMaxWords` words. `question` is the reader's, for the statements that answer one.
 */
export function knowMorePoints(
  raw: unknown,
  sources: number[],
  sourceTexts: (n: number) => string[],
  quoteMaxWords: number = KNOW_MORE_QUOTE_MAX_WORDS,
  question: string = ""
): {
  points: KnowMorePoint[] | null;
  dropped: Partial<Record<KnowMoreDrop, number>>;
  drops: KnowMoreDropped[];
  corrections: Array<{ index: number; from: number[]; to: number }>;
  repairs: QuoteRepair[];
} {
  const repairs: QuoteRepair[] = [];
  const dropped: Partial<Record<KnowMoreDrop, number>> = {};
  const drops: KnowMoreDropped[] = [];
  const corrections: Array<{ index: number; from: number[]; to: number }> = [];
  const kept: KnowMorePoint[] = [];
  (Array.isArray(raw) ? raw : []).forEach((item, index) => {
    const split = splitItem(item);
    const pointText = String(split.point ?? "").trim();
    const quoteText = typeof split.quote === "string" && split.quote.trim() ? split.quote.trim() : null;
    let checked = checkKnowMorePoint(item, sources, sourceTexts, quoteMaxWords, question);
    if ("kept" in checked) {
      const text = checked.kept.text;
      const earlier = kept.findIndex((p) => wordOverlap(text, p.text) >= REPEAT_OVERLAP);
      if (earlier !== -1) checked = { why: "repeat", detail: `${Math.round(wordOverlap(text, kept[earlier].text) * 100)}% of its words are in kept point ${earlier + 1}` };
    }
    if ("why" in checked) {
      dropped[checked.why] = (dropped[checked.why] ?? 0) + 1;
      drops.push({ index, why: checked.why, point: pointText, detail: checked.detail, quote: quoteText });
      return;
    }
    if (checked.corrected) corrections.push({ index, ...checked.corrected });
    if (kept.length >= KNOW_MORE_MAX) return;
    kept.push(checked.kept);
    if (checked.kept.repaired_from !== undefined) repairs.push({ index, source: checked.kept.source, model: checked.kept.repaired_from, sentence: checked.kept.quote });
  });
  return { points: kept.length > 0 ? kept : null, dropped, drops, corrections, repairs };
}

// How long a check's claim and sources are kept for Know more, and how many checks at most
export const KNOW_MORE_TTL_MS = 60 * 60_000;
export const KNOW_MORE_STORE_MAX = 300;

/** One numbered source as the verdict model was shown it, for the Know more call and its checks */
export interface KnowMoreSource {
  n: number;
  title: string | null;
  publisher: string | null;
  date: string | null;
  // Its web address, for reading its page when a question is asked (see server/askPages.ts)
  url?: string | null;
  // The text put in the Know more prompt: the one the verdict model saw
  text: string;
  // Every text of it a quote is looked for in (the text the model saw, the full one, the title)
  texts: string[];
}

/** What is kept of one check for Know more: the claim and its numbered sources */
export interface KnowMoreContext {
  claim: string;
  sources: KnowMoreSource[];
  // The main text of each source's page read for a question so far, by source number; null for a
  // page that gave none (see server/askPages.ts). Kept and forgotten with the check.
  pages?: Map<number, string | null>;
}

/**
 * The checks kept for Know more, in memory only: each under a random id for KNOW_MORE_TTL_MS
 * after it is put in, then forgotten. With more than `max`, the oldest goes first. A timer set for
 * the oldest check's hour clears it even when nothing else asks for the store; it never keeps the
 * process running.
 */
export function createKnowMoreStore(opts: { ttlMs?: number; max?: number; now?: () => number } = {}) {
  const ttlMs = opts.ttlMs ?? KNOW_MORE_TTL_MS;
  const max = opts.max ?? KNOW_MORE_STORE_MAX;
  const now = opts.now ?? Date.now;
  // Each check with how many follow-up questions about it count, and how many are being answered now
  const kept = new Map<string, { at: number; context: KnowMoreContext; questions: number; pending: number }>();
  const sweep = () => {
    const t = now();
    for (const [id, entry] of kept) if (t - entry.at >= ttlMs) kept.delete(id);
  };
  // One timer at most, for the check that expires first: checks are held in the order they came
  let timer: ReturnType<typeof setTimeout> | null = null;
  const clearWhenExpired = () => {
    const oldest = kept.values().next().value;
    if (timer !== null || !oldest) return;
    timer = setTimeout(() => {
      timer = null;
      sweep();
      clearWhenExpired();
    }, Math.max(1, oldest.at + ttlMs - now()));
    timer.unref?.();
  };
  return {
    /** Keeps a check's claim and sources, and returns the id they are kept under */
    put(context: KnowMoreContext): string {
      sweep();
      const id = crypto.randomBytes(16).toString("hex");
      kept.set(id, { at: now(), context, questions: 0, pending: 0 });
      while (kept.size > max) kept.delete(kept.keys().next().value as string);
      clearWhenExpired();
      return id;
    },
    /** The claim and sources kept under an id, or null when none are (never kept, or expired) */
    get(id: string): KnowMoreContext | null {
      sweep();
      return kept.get(id)?.context ?? null;
    },
    /** How many follow-up questions about a check count toward its limit, or null when it is not kept */
    questionsAsked(id: string): number | null {
      sweep();
      return kept.get(id)?.questions ?? null;
    },
    /**
     * Starts one follow-up question about a check that takes at most `max`: "started" holds a place
     * for it until endQuestion, "limit" when `max` questions already count, "busy" when the places
     * left are held by questions still being answered. The questions themselves are not kept.
     */
    startQuestion(id: string, max: number): "started" | "limit" | "busy" {
      sweep();
      const entry = kept.get(id);
      if (!entry) return "limit";
      if (entry.questions >= max) return "limit";
      if (entry.questions + entry.pending >= max) return "busy";
      entry.pending++;
      return "started";
    },
    /** Ends a started question: it counts toward the check's limit only when `counts` */
    endQuestion(id: string, counts: boolean): void {
      sweep();
      const entry = kept.get(id);
      if (!entry) return;
      entry.pending = Math.max(0, entry.pending - 1);
      if (counts) entry.questions++;
    },
    /** How many checks are in memory now. It clears nothing itself, so it shows what the timer did. */
    size(): number {
      return kept.size;
    },
  };
}

/** Whether a text has the form of a Know more id (32 hex characters) */
export const isKnowMoreId = (id: unknown): id is string => typeof id === "string" && /^[0-9a-f]{32}$/.test(id);

// The Know more call's system prompt. The user message is knowMoreUserMessage().
export const KNOW_MORE_PROMPT = [
  `You write background for a fact-check report. The user message gives a claim and numbered sources. Give 3 to 5 short points of background for a reader new to the story: who is involved, when and where it happened, and what led to it.`,
  `SOURCES: The numbered sources are your only sources; your own memory is not a source. Write only what a quote states.`,
  `EACH POINT: "point" is one short sentence from one source. "source" is that source's number. "quote" is one passage of at most ${KNOW_MORE_QUOTE_MAX_WORDS} words copied word for word from that source: no word changed, added or left out, and not shortened with "...". Every name, date, number, place and reason in the point must appear in its quote. If a detail comes from a different source, make it a point of its own with that source's number and quote. Write each point in the language of its quote.`,
  `AVOID: definitions, general knowledge, and "frequently", "repeatedly", "regularly", "historically" or "previously" unless the quote says it. Do not say whether the claim is true or false, and do not repeat a verdict: the background is not evidence.`,
  `When the sources give less background, write fewer points; when they give none, return an empty list.`,
  `Output strictly valid JSON of this shape, minified on one line, with no text outside it: {"points":[{"point":"<sentence>","source":<number>,"quote":"<words copied from that source>"}]}`,
].join("\n\n");

// The Know more answer's JSON as a JSON Schema, for Gemini's structured output
export const KNOW_MORE_SCHEMA = {
  type: "object",
  properties: {
    points: {
      type: "array",
      maxItems: KNOW_MORE_MAX,
      items: {
        type: "object",
        properties: { point: { type: "string" }, source: { type: "integer" }, quote: { type: "string" } },
        required: ["point", "source", "quote"],
      },
    },
  },
  required: ["points"],
};

/** The Know more call's user message: the claim, then each numbered source with its text */
export function knowMoreUserMessage(context: KnowMoreContext): string {
  const sources = context.sources.map((s) => {
    const about = [s.publisher, s.date].filter(Boolean).join(", ");
    return `[${s.n}] ${s.title ?? "(no title)"}${about ? ` (${about})` : ""}\n${s.text}`;
  });
  return `CLAIM:\n${context.claim}\n\nNUMBERED SOURCES:\n${sources.join("\n\n")}`;
}
