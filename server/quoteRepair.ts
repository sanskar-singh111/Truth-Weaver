// Near-miss quotes in Know more points and answers. The model sometimes miscopies a word of a
// passage it was given ("Vessel owners say ..." for "Vessel operators say ..."), and the
// word-for-word check then drops a point whose source does say it. Such a quote is replaced by the
// source's own sentence, so the reader still sees only what the source wrote. Know more only: the
// verdict's and the backup check's quotes are never repaired (see server/backupCheck.ts).
//
// A quote is repaired only when it has at least REPAIR_MIN_WORDS words and differs by at most
// REPAIR_MAX_DIFFERENT words, each one changed, added or left out, from one whole sentence of the
// text the model was given for the source it cites. A word that can change what the sentence says
// is never repaired (see guarded): the quote is then dropped, as before.

import { capQuote, quoteForm } from "./backupCheck";

export const REPAIR_MIN_WORDS = 8;
export const REPAIR_MAX_DIFFERENT = 2;

const wordSet = (words: string) => new Set(words.split(" "));
// Words that change what a sentence says, or when: a difference in one is never repaired
const MEANING_WORDS = wordSet("not no never may will only before after cannot");
const DATE_WORDS = wordSet(
  "january february march april june july august september october november december jan feb mar apr jun jul aug sep sept oct nov dec " +
    "monday tuesday wednesday thursday friday saturday sunday mon tue tues wed thu thur thurs fri sat sun today yesterday tomorrow tonight"
);
const NUMBER_WORDS = wordSet(
  "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen " +
    "twenty thirty forty fifty sixty seventy eighty ninety hundred hundreds thousand thousands lakh lakhs crore crores million millions " +
    "billion billions trillion trillions first second third fourth fifth sixth seventh eighth ninth tenth half quarter dozen dozens " +
    "once twice thrice single double triple"
);

/**
 * Whether a differing word keeps a quote from being repaired: a number in figures or words, a
 * capitalised word (a name, or one that may be), a date, month or weekday, a word that changes
 * the meaning (not, may, only ...), or a word in a script with no capitals, where a name cannot
 * be told from another word.
 */
export function guarded(word: string): boolean {
  if (/[\p{N}\p{Lu}]/u.test(word) || !/\p{Ll}/u.test(word)) return true;
  const plain = quoteForm(word);
  if (/n't$/.test(plain)) return true;
  return plain.split("-").some((part) => MEANING_WORDS.has(part) || DATE_WORDS.has(part) || NUMBER_WORDS.has(part));
}

// A text's words without the punctuation around them ("$" and "%" stay with their figure)
const wordsOf = (text: string): string[] =>
  text
    .normalize("NFKC")
    .split(/\s+/)
    .map((w) => w.replace(/^[^\p{L}\p{M}\p{N}\p{Sc}]+|[^\p{L}\p{M}\p{N}\p{Sc}%]+$/gu, ""))
    .filter(Boolean);

/**
 * The words in which two word lists differ, from both, for the fewest changes that make one the
 * other (a word changed, added or left out is one change); null when that takes more than `max`.
 */
export function differingWords(a: string[], b: string[], max: number): { changes: number; words: string[] } | null {
  if (Math.abs(a.length - b.length) > max) return null;
  const same = (i: number, j: number) => quoteForm(a[i]) === quoteForm(b[j]);
  // cost[i][j]: the fewest changes between a from i on and b from j on
  const cost = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length; i >= 0; i--) {
    for (let j = b.length; j >= 0; j--) {
      if (i === a.length) cost[i][j] = b.length - j;
      else if (j === b.length) cost[i][j] = a.length - i;
      else cost[i][j] = same(i, j) ? cost[i + 1][j + 1] : 1 + Math.min(cost[i + 1][j + 1], cost[i + 1][j], cost[i][j + 1]);
    }
  }
  if (cost[0][0] > max) return null;
  const words: string[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && same(i, j)) {
      i++;
      j++;
    } else if (i < a.length && j < b.length && cost[i][j] === 1 + cost[i + 1][j + 1]) words.push(a[i++], b[j++]);
    else if (i < a.length && cost[i][j] === 1 + cost[i + 1][j]) words.push(a[i++]);
    else words.push(b[j++]);
  }
  return { changes: cost[0][0], words };
}

/**
 * A source text's whole sentences: each ends with its own punctuation, and none has a "...",
 * which in an excerpt stands where text was cut
 */
export function wholeSentences(text: string): string[] {
  return text
    .split(/\n+|(?<=(?<!\.\.)[.!?।]["'”’)]*)\s+/u)
    .map((s) => s.trim())
    .filter((s) => /[.!?।]["'”’)]*$/u.test(s) && !/\.{3}|…/.test(s));
}

/**
 * The source's own sentence for a quote that miscopies it (see the note at the top), or null when
 * the quote cannot be repaired. `texts` are what the model was given of the one source it cites.
 * The nearest sentence is taken; none when two different ones are equally near.
 */
export function repairQuote(quote: string, texts: string[]): string | null {
  const own = wordsOf(capQuote(quote, Infinity));
  if (own.length < REPAIR_MIN_WORDS) return null;
  let best: { sentence: string; changes: number; words: string[] } | null = null;
  let tied = false;
  for (const sentence of texts.flatMap(wholeSentences)) {
    const d = differingWords(own, wordsOf(sentence), REPAIR_MAX_DIFFERENT);
    if (d === null || (best !== null && d.changes > best.changes)) continue;
    if (best !== null && d.changes === best.changes) {
      if (quoteForm(sentence) !== quoteForm(best.sentence)) tied = true;
      continue;
    }
    best = { sentence, ...d };
    tied = false;
  }
  return best === null || tied || best.words.some(guarded) ? null : best.sentence;
}
