// Sentences from a source's own page that are about the claim, for a source whose search
// snippet is too short to say much (a SerpAPI result has one line). The page is fetched in
// server.ts; this file only reads its HTML.
//
// The sentences are taken from the page's paragraphs and list items. A sentence matches when it
// names one of the claim's anchors (see server/relevance.ts) and one more of the claim's terms
// (another anchor or an event word). Without anchors, the claim's own longer words are the terms
// and a sentence needs two different ones. The best-matching sentences are kept, in page order.

import { containsWord, normalize, type RelevanceTerms } from "./relevance";

const MIN_SENTENCE_CHARS = 30;
const MAX_SENTENCE_CHARS = 400;
const MAX_SENTENCES = 3;

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", ndash: "–", mdash: "—", hellip: "…" };

function decode(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, ref: string) => {
    if (ref[0] !== "#") return ENTITIES[ref.toLowerCase()] ?? whole;
    const code = /^#x/i.test(ref) ? parseInt(ref.slice(2), 16) : parseInt(ref.slice(1), 10);
    return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });
}

/** The text of a page's paragraphs and list items, as sentences, in page order */
export function pageSentences(html: string): string[] {
  const body = html.replace(/<(script|style|noscript|svg|template|nav|footer|header|aside|form)\b[\s\S]*?<\/\1>/gi, " ");
  const blocks = [...body.matchAll(/<(p|li|blockquote|h[1-3])\b[^>]*>([\s\S]*?)<\/\1>/gi)].map((m) =>
    decode(m[2].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim()
  );
  const sentences: string[] = [];
  for (const block of blocks) {
    // A sentence ends at . ! ? or the Devanagari danda, followed by a space
    for (const sentence of block.split(/(?<=[.!?।])\s+/u)) {
      const s = sentence.trim();
      if (s.length >= MIN_SENTENCE_CHARS && s.length <= MAX_SENTENCE_CHARS && !sentences.includes(s)) sentences.push(s);
    }
  }
  return sentences;
}

// Short English words that say little about what a claim is about
const ENGLISH_STOPWORDS = new Set(
  (
    "about after again against also been before being between could does doing down during each from further have having " +
    "here into just more most other over same should some such than that their them then there these they this those " +
    "through under until very were what when where which while will with would your said says claim claims video viral " +
    "photo image post shows shown"
  ).split(" ")
);
const HINDI_STOPWORDS = new Set(["में", "है", "हैं", "था", "थी", "थे", "की", "के", "का", "को", "ने", "से", "पर", "और", "एक", "यह", "वह", "लिए", "किया", "गया", "गई", "हुआ"].map((w) => w.normalize("NFC")));

/** The claim's own words that can stand for it: Latin words of four letters or more and Devanagari words of three, without common words */
export function claimTerms(claim: string): string[] {
  const terms: string[] = [];
  for (const raw of normalize(claim).split(/[^\p{L}\p{M}\p{N}]+/u)) {
    if (!raw) continue;
    const devanagari = /\p{Script=Devanagari}/u.test(raw);
    if (devanagari ? raw.length < 3 || HINDI_STOPWORDS.has(raw) : raw.length < 4 || ENGLISH_STOPWORDS.has(raw) || /^\d+$/.test(raw)) continue;
    if (!terms.includes(raw)) terms.push(raw);
  }
  return terms;
}

/**
 * The claim's name-like words, lower-cased: words written with a capital letter that do not
 * start a sentence, acronyms (two or more capitals) and words with a digit ("T20", "2026").
 * They are what pins a claim to one event when the query writer gave no anchors.
 */
export function claimNameTerms(claim: string): string[] {
  const names: string[] = [];
  const words = claim.normalize("NFC").split(/\s+/);
  words.forEach((raw, i) => {
    const word = raw.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "").replace(/['’]s$/u, "");
    if (!word) return;
    const startsSentence = i === 0 || /[.!?।:]["'”’)]*$/u.test(words[i - 1]);
    const acronym = /^\p{Lu}{2,}$/u.test(word);
    const capitalised = /^\p{Lu}/u.test(word) && !startsSentence;
    const hasDigit = /\p{N}/u.test(word) && /\p{L}/u.test(word) || /^\d{3,}$/.test(word);
    const key = normalize(word);
    if ((acronym || capitalised || hasDigit) && !names.includes(key)) names.push(key);
  });
  return names;
}

/**
 * Whether a source's title and snippet are about the claim, when the query writer gave no
 * anchors (so there is no relevance check). Stricter than sharing a couple of words:
 *   - with two or more name-like words in the claim: two of them, and a third of its words;
 *   - with one: that one, and at least three words or a third of them, whichever is more;
 *   - with none: at least three words or half of them, whichever is more.
 * "Words" are claimTerms (the claim's longer words, common words left out).
 */
export function aboutClaimWithoutAnchors(text: string, claim: string): boolean {
  const names = claimNameTerms(claim);
  const terms = claimTerms(claim);
  const foundNames = names.filter((n) => containsWord(text, n)).length;
  const foundTerms = terms.filter((t) => containsWord(text, t)).length;
  if (names.length >= 2) return foundNames >= 2 && foundTerms >= Math.ceil(terms.length / 3);
  if (names.length === 1) return foundNames === 1 && foundTerms >= Math.max(3, Math.ceil(terms.length / 3));
  return foundTerms >= Math.max(3, Math.ceil(terms.length / 2));
}

/** How well a sentence matches: the number of different terms it has, or 0 when it does not match at all */
function sentenceScore(sentence: string, relevance: RelevanceTerms | null, fallbackTerms: string[]): number {
  if (relevance && relevance.anchors.length > 0) {
    const anchors = relevance.anchors.filter((a) => [a.en, a.hi].some((spelling) => spelling && containsWord(sentence, spelling))).length;
    const events = relevance.eventWords.filter((w) => containsWord(sentence, w)).length;
    return anchors > 0 && anchors + events >= 2 ? anchors + events : 0;
  }
  const found = fallbackTerms.filter((t) => containsWord(sentence, t)).length;
  return found >= 2 ? found : 0;
}

/**
 * The page's sentences that match the claim (see the top of this file), best first up to
 * MAX_SENTENCES and `maxChars` in all, then put back in page order, leaving out any the
 * snippet already has. An empty string when none match.
 */
export function matchingExcerpt(html: string, claim: string, relevance: RelevanceTerms | null, snippet: string, maxChars: number): string {
  const fallbackTerms = relevance && relevance.anchors.length > 0 ? [] : claimTerms(claim);
  const inSnippet = normalize(snippet);
  const scored = pageSentences(html)
    .map((sentence, at) => ({ sentence, at, score: sentenceScore(sentence, relevance, fallbackTerms) }))
    .filter((s) => s.score > 0 && !inSnippet.includes(normalize(s.sentence)))
    .sort((a, b) => b.score - a.score || a.at - b.at);
  const kept: typeof scored = [];
  let chars = 0;
  for (const s of scored) {
    if (kept.length >= MAX_SENTENCES) break;
    if (chars + s.sentence.length > maxChars) continue;
    kept.push(s);
    chars += s.sentence.length + 1;
  }
  return kept
    .sort((a, b) => a.at - b.at)
    .map((s) => s.sentence)
    .join(" ");
}
