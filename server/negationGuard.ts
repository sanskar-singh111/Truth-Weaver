// The negation guard for picked claims. The claim picker rewrites each claim in its own words,
// and a rewrite can drop a "not" ("Not only A were involved" became "Only A were involved") or
// add one, which turns the claim into its opposite. Each picked claim is compared here with the
// span of the source it came from (a transcript line or a line of an image's text): when the
// source has a negation the claim lacks, or the claim has one the source lacks, the claim is
// re-picked once with an instruction to keep the wording, and when the new claim fails the same
// test it is replaced by the source span word for word (see pickVideoClaims in server.ts).

// Negation words in English and Hindi, as whole words; English "n't" forms count as "not"
const ENGLISH_NEGATIONS = new Set(["not", "no", "never", "nor", "without", "none", "cannot"]);
const HINDI_NEGATIONS = new Set(["नहीं", "नही", "न", "मत", "nahi", "nahin", "nahee"]);

// Words as the guard splits text (letters, marks such as Devanagari vowel signs, digits and
// apostrophes), each in lower case with where it stands in the text
interface Word {
  w: string;
  start: number;
  end: number;
}
function wordsAt(text: string): Word[] {
  const out: Word[] = [];
  for (const m of text.matchAll(/[\p{L}\p{M}\p{N}'’]+/gu)) {
    const trimmed = m[0].replace(/^['’]+|['’]+$/g, "");
    if (!trimmed) continue;
    const start = m.index! + m[0].indexOf(trimmed);
    out.push({ w: trimmed.toLowerCase(), start, end: start + trimmed.length });
  }
  return out;
}
const words = (text: string): string[] => wordsAt(text.normalize("NFC")).map((x) => x.w);

function isNegation(word: string, next: string | undefined): boolean {
  // "No. 10", "no 3": a number, not a negation
  if (word === "no" && next !== undefined && /^\d/.test(next)) return false;
  return ENGLISH_NEGATIONS.has(word) || HINDI_NEGATIONS.has(word) || /n['’]t$/.test(word);
}

/** The negation words in `text`, in order, as written (lower case). */
export function negationsIn(text: string): string[] {
  const all = words(text);
  return all.filter((w, i) => isNegation(w, all[i + 1]));
}

// How far past the quote the span looks for a negation that belongs to it: "Not only" before a
// quote that starts at "only", or a Hindi "नहीं है" after one that stops at its verb
const SPAN_WORDS_BEFORE = 3;
const SPAN_WORDS_AFTER = 2;

/**
 * The span of `line` a claim came from, as the line writes it: its quote, widened to take in a
 * negation word up to 3 words before it or 2 after it in the line. The whole line when there is
 * no quote, and the quote alone when the line does not hold it.
 */
export function sourceSpan(line: string, quote: string): string {
  const text = line.normalize("NFC");
  const lineWords = wordsAt(text);
  const quoteWords = words(quote);
  if (quoteWords.length === 0) return line;
  let at = -1;
  for (let i = 0; i + quoteWords.length <= lineWords.length && at === -1; i++) {
    if (quoteWords.every((w, j) => lineWords[i + j].w === w)) at = i;
  }
  if (at === -1) return quote;
  let start = at;
  let end = at + quoteWords.length;
  const negationAt = (i: number) => isNegation(lineWords[i].w, lineWords[i + 1]?.w);
  for (let i = at - 1; i >= Math.max(0, at - SPAN_WORDS_BEFORE); i--) if (negationAt(i)) start = i;
  for (let i = end; i < Math.min(lineWords.length, end + SPAN_WORDS_AFTER); i++) if (negationAt(i)) end = i + 1;
  // The line's own words, as it writes them
  return text.slice(lineWords[start].start, lineWords[end - 1].end);
}

export type NegationMismatch = { kind: "lost"; source: string[] } | { kind: "added"; claim: string[] };

/**
 * Whether `claim` lost a negation its source span has, or has one the span does not; null when
 * both have one or neither does. The claim is in English and the span may be in Hindi, so the
 * test is only whether each has a negation at all.
 */
export function negationMismatch(claim: string, span: string): NegationMismatch | null {
  const inSource = negationsIn(span);
  const inClaim = negationsIn(claim);
  if (inSource.length > 0 && inClaim.length === 0) return { kind: "lost", source: inSource };
  if (inClaim.length > 0 && inSource.length === 0) return { kind: "added", claim: inClaim };
  return null;
}

export function describeMismatch(m: NegationMismatch): string {
  return m.kind === "lost" ? `the source says "${m.source.join('", "')}" and the claim has no negation` : `the claim says "${m.claim.join('", "')}" and the source has no negation`;
}

/** The instruction for the one re-pick of a claim the guard rejected. */
export const NEGATION_REPICK_INSTRUCTION = `You fix one claim picked from a source text for a fact-checker. The claim was rewritten with a different meaning: a negation in the source (such as "not", "no", "never", "nor", "without", "none", "नहीं", "न", "मत") was dropped from it, or one the source does not have was added. Write the claim again as one self-contained English sentence of at most 30 words that states exactly what the source states about one fact: when the claim as picked joins two facts (two points put to one person included), write only the fact the negation belongs to, or the first one when the source has no negation. Keep the source's wording: every negation it has stays, and none is added. Do not add any fact the source does not state. Reply with one JSON object and nothing else: {"claim": "<the claim>"}`;

/** The input of the re-pick: the source span, its line for context, and the rejected claim. */
export function negationRepickInput(span: string, line: string, claim: string, mismatch: NegationMismatch): string {
  return `Source words the claim comes from: "${span}"\nThe whole line: "${line}"\nThe claim as picked: "${claim}"\nWhat is wrong: ${describeMismatch(mismatch)}.`;
}

/** The re-picked claim from the model's answer, or null when there is none to use. */
export function readNegationRepick(parsed: unknown): string | null {
  const claim = (parsed as any)?.claim;
  if (typeof claim !== "string") return null;
  const text = claim.replace(/\s+/g, " ").trim();
  return text.length >= 8 ? text.slice(0, 300) : null;
}
