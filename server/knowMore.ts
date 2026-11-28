// "Know more": the Gemini answer's points of background on the claim. Each comes as one text, the
// point and then, after " || " (QUOTE_SEPARATOR), a short quote from the numbered source it cites
// (see KNOW_MORE_NOTE in server/systemPrompt.ts). A point is kept only when, in code:
//   1. it cites at least one source number, and is at most KNOW_MORE_MAX_CHARS long;
//   2. its quote is in a numbered source's text word for word, the way the backup check's quotes
//      are (see quoteInSource in server/backupCheck.ts: the same normalisation, and a quote
//      shortened with "..." checked piece by piece). A quote that is not in the source the point
//      cites but is word for word in another numbered source the model was given counts under that
//      source's number (see quoteSourceOf), and the correction is reported;
//   3. every number, year and month name in the point is in its quote (see missingFromQuote).
// A kept point cites the one source its quote is in. The report hides the section when none is
// kept. The points are background, never evidence: no verdict check reads them (see citedSourceNumbers).

import { capQuote, quoteForm, quoteSourceOf } from "./backupCheck";

export const KNOW_MORE_MAX = 5;
// A point longer than this is dropped rather than cut, since cutting it would cut its numbers
export const KNOW_MORE_MAX_CHARS = 400;
// A quote is cut to its first this many words before its point's numbers are looked for in it
export const KNOW_MORE_QUOTE_MAX_WORDS = 30;

const CITATION = /\[(\d+(?:\s*,\s*\d+)*)\]/g;

export type KnowMoreDrop = "not_text" | "too_long" | "no_citation" | "no_quote" | "quote_not_in_source" | "number_not_in_quote" | "repeat";

/** A kept point: its text, which ends with the number of the source its quote is in, and that quote */
export interface KnowMorePoint {
  text: string;
  source: number;
  quote: string;
}

/** Why one point was dropped, for the server log */
export interface KnowMoreDropped {
  index: number;
  why: KnowMoreDrop;
  point: string;
  detail: string | null;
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

// What separates a point from its quote in the model's item: "<point> [2] || <quote>"
export const QUOTE_SEPARATOR = "||";

/**
 * A model's item as its point and its quote: the text before and after the first QUOTE_SEPARATOR
 * (quote null without one). A source number the model puts after its quote, as in `"..." [1]`, is
 * not part of the quote and is taken off.
 */
export function splitItem(raw: unknown): { point: unknown; quote: string | null } {
  if (typeof raw !== "string") return { point: raw, quote: null };
  const at = raw.indexOf(QUOTE_SEPARATOR);
  if (at === -1) return { point: raw, quote: null };
  return { point: raw.slice(0, at), quote: raw.slice(at + QUOTE_SEPARATOR.length).replace(/(\s*\[\d+(?:\s*,\s*\d+)*\])+\s*[.।]?\s*$/, "") };
}

type Checked = { kept: KnowMorePoint; corrected: { from: number[]; to: number } | null } | { why: KnowMoreDrop; detail: string | null };

/**
 * Whether one point the model gave is kept: `sourceTexts` gives a numbered source's texts by its
 * number (none: not a source the model was given), `sources` lists every numbered source.
 */
export function checkKnowMorePoint(raw: unknown, sources: number[], sourceTexts: (n: number) => string[]): Checked {
  const { point, quote } = splitItem(raw);
  if (typeof point !== "string" || !point.trim()) return { why: "not_text", detail: null };
  const text = point.trim();
  if (text.length > KNOW_MORE_MAX_CHARS) return { why: "too_long", detail: `${text.length} characters` };
  const cited = citedIn(text);
  if (cited.length === 0) return { why: "no_citation", detail: null };
  if (typeof quote !== "string" || !quote.trim()) return { why: "no_quote", detail: null };
  const found = quoteSourceOf(quote, cited, sources, sourceTexts);
  if (found === null) return { why: "quote_not_in_source", detail: `not word for word in [${cited.join("][")}] or another source: "${quote.trim().slice(0, 400)}"` };
  const shown = capQuote(quote, KNOW_MORE_QUOTE_MAX_WORDS);
  const missing = missingFromQuote(text, shown);
  if (missing.length > 0) return { why: "number_not_in_quote", detail: `${missing.join(", ")} not in the quote from [${found}]` };
  return { kept: { text: withSource(text, found), source: found, quote: shown }, corrected: cited.includes(found) ? null : { from: cited, to: found } };
}

/**
 * The points kept from the model's "know_more" (at most KNOW_MORE_MAX, in its order), how many were
 * dropped for each reason, each dropped point with why, and the points whose source number was
 * corrected. `points` is null when none is kept, so the report hides the section.
 */
export function knowMorePoints(
  raw: unknown,
  sources: number[],
  sourceTexts: (n: number) => string[]
): {
  points: KnowMorePoint[] | null;
  dropped: Partial<Record<KnowMoreDrop, number>>;
  drops: KnowMoreDropped[];
  corrections: Array<{ index: number; from: number[]; to: number }>;
} {
  const dropped: Partial<Record<KnowMoreDrop, number>> = {};
  const drops: KnowMoreDropped[] = [];
  const corrections: Array<{ index: number; from: number[]; to: number }> = [];
  const kept: KnowMorePoint[] = [];
  (Array.isArray(raw) ? raw : []).forEach((item, index) => {
    const pointText = String(splitItem(item).point ?? "").trim();
    let checked = checkKnowMorePoint(item, sources, sourceTexts);
    if ("kept" in checked && kept.some((p) => p.text === (checked as any).kept.text)) checked = { why: "repeat", detail: null };
    if ("why" in checked) {
      dropped[checked.why] = (dropped[checked.why] ?? 0) + 1;
      drops.push({ index, why: checked.why, point: pointText, detail: checked.detail });
      return;
    }
    if (checked.corrected) corrections.push({ index, ...checked.corrected });
    if (kept.length < KNOW_MORE_MAX) kept.push(checked.kept);
  });
  return { points: kept.length > 0 ? kept : null, dropped, drops, corrections };
}
