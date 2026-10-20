// The evidence a model with a small token budget is given for a video's claims: for each claim,
// the sources found for the video that share most of its words, fact-checkers, official sites
// and news first, with both sides when some deny what others report, each cut to the stretch of
// its text around those words (see pickClaimSources and textAround).

import type { SourceType } from "./sourceOrder";

const STOP_WORDS = new Set(
  (
    "the and for from with that this these those was were are has have had been its their his her its they them than then " +
    "into onto over under about after before since during while which who whom what when where why how all any some most more " +
    "less only also just not but per via said says say according video shows show claim claims crore lakh hazaar"
  ).split(" ")
);

const normalize = (text: string) => text.normalize("NFC").toLowerCase();

/** The words of a claim that a source about it would use: names, key words and numbers */
export function claimWords(claim: { claim: string; query?: string }): string[] {
  const text = normalize(`${claim.claim} ${claim.query ?? ""}`);
  const words = new Set<string>();
  for (const match of text.matchAll(/[\p{L}\p{M}]+|\d[\d,.]*\d|\d/gu)) {
    const word = match[0].replace(/[.,]+$/, "");
    if (/^\d/.test(word) ? word.length >= 2 : word.length >= 3 && !STOP_WORDS.has(word)) words.add(word);
  }
  return [...words];
}

const escape = (word: string) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// Whole-word matches of `word` in `text` (already lower case), as [start, end] pairs
function matches(text: string, word: string): Array<[number, number]> {
  const found: Array<[number, number]> = [];
  for (const m of text.matchAll(new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])${escape(word)}(?![\\p{L}\\p{M}\\p{N}])`, "gu"))) found.push([m.index ?? 0, (m.index ?? 0) + m[0].length]);
  return found;
}

/** How well a source's text speaks to a claim: its distinct claim words, a number counting twice */
export function sourceScore(text: string, words: string[]): number {
  const lower = normalize(text);
  return words.reduce((score, word) => score + (matches(lower, word).length > 0 ? (/^\d/.test(word) ? 2 : 1) : 0), 0);
}

/**
 * The stretch of `text` of at most `maxChars` that holds the most of the claim's words (ties go
 * to the earliest), cut at word boundaries, with "…" where it was cut. The start of the text
 * when none of the words is in it.
 */
export function textAround(text: string, words: string[], maxChars: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= maxChars) return clean;
  const lower = normalize(clean);
  const hits = words.flatMap((word) => matches(lower, word).map(([start, end]) => ({ word, start, end }))).sort((a, b) => a.start - b.start);
  let from = 0;
  let bestCount = 0;
  for (let i = 0; i < hits.length; i++) {
    const seen = new Set<string>();
    for (let j = i; j < hits.length && hits[j].end - hits[i].start <= maxChars; j++) seen.add(hits[j].word);
    if (seen.size > bestCount) {
      bestCount = seen.size;
      from = hits[i].start;
    }
  }
  // Some text before the first word, when there is room
  from = Math.max(0, from - Math.floor(maxChars / 5));
  let to = Math.min(clean.length, from + maxChars);
  from = Math.max(0, to - maxChars);
  // Whole words only
  if (from > 0) from = clean.indexOf(" ", from) + 1 || from;
  if (to < clean.length) to = clean.lastIndexOf(" ", to) > from ? clean.lastIndexOf(" ", to) : to;
  return `${from > 0 ? "…" : ""}${clean.slice(from, to).trim()}${to < clean.length ? "…" : ""}`;
}

// Words in a headline that deny or debunk what it is about. A heading is read, not the snippet:
// a report that quotes the denial it answers ("called our report misleading, but confirmed its
// findings") says so in its text, not its headline.
const DENIAL_WORDS =
  /(?<![\p{L}\p{M}])(fake|false|falsely|misleading|baseless|hoax|debunk\w*|rejects?|rejected|denies|denied|refutes?|refuted|untrue|rumou?rs?|fact[\s-]?checks?|no such|not true|फर्जी|फ़र्ज़ी|झूठ\p{L}*|भ्रामक|गलत|ग़लत|अफवाह|अफ़वाह|फेक|खंडन)(?![\p{L}\p{M}])/iu;

/** True when a source's headline denies or debunks something (see DENIAL_WORDS) */
export function deniesInHeadline(title: string): boolean {
  return DENIAL_WORDS.test(normalize(title));
}

// The types preferred for a claim's evidence; "other" and social media come after them
const PREFERRED_TYPES = new Set<SourceType>(["fact-checker", "official", "news"]);
// A source counts as about a claim when it scores at least this share of the claim's best source
const ABOUT_CLAIM_SHARE = 0.5;

export interface ClaimSourceOptions<S> {
  // The source's type: a preferred type about the claim goes before "other" and social media
  typeOf?: (source: S) => SourceType;
  // The source's headline, read for words that deny (see deniesInHeadline)
  titleOf?: (source: S) => string;
  // The claims whose own search found the source: it counts as about them whatever its score,
  // since a denial can name the same thing in other words ("UP CEO" for "the Chief Electoral
  // Officer of Uttar Pradesh")
  foundFor?: (source: S) => string[];
}

/**
 * The first `count` of `ranked`. When the eligible ones include items that deny and items that
 * do not, and there are two places or more, the best eligible item of a side missing from the
 * first `count` takes the last place.
 */
export function withBothSides<T>(ranked: T[], count: number, denies: (item: T) => boolean, eligible: (item: T) => boolean = () => true): T[] {
  const chosen = ranked.slice(0, Math.max(0, count));
  const pool = ranked.filter(eligible);
  if (count < 2 || !pool.some(denies) || !pool.some((x) => !denies(x))) return chosen;
  for (const side of [true, false]) {
    if (chosen.some((x) => denies(x) === side)) continue;
    const other = pool.find((x) => denies(x) === side);
    if (other) chosen[chosen.length - 1] = other;
  }
  return chosen;
}

/**
 * The `max` results a claim's own search adds to the sources: fact-checkers, official sites and
 * news first, then the rest, each in the search's order, with both sides when some headlines
 * deny and others do not (see withBothSides).
 */
export function keepSearchResults<S>(results: S[], max: number, typeOf: (source: S) => SourceType, titleOf: (source: S) => string): S[] {
  const ranked = results
    .map((source, index) => ({ source, index, preferred: PREFERRED_TYPES.has(typeOf(source)) }))
    .sort((a, b) => Number(b.preferred) - Number(a.preferred) || a.index - b.index)
    .map((r) => r.source);
  return withBothSides(ranked, max, (source) => deniesInHeadline(titleOf(source)));
}

/**
 * For each claim, in order, its `perClaim` best sources among `sources` (at least one claim word
 * in common). The sources about the claim (scoring at least half its best source's score, see
 * sourceScore, or found by its own search) come first, fact-checkers, official sites and news
 * before the rest; then the others; each by score, ties keeping the sources' order. When the
 * sources about the claim include headlines that deny and headlines that do not, at least one of
 * each is picked (see withBothSides). A source picked for two claims is listed once, with both.
 * Returns the picks in the order they were made.
 */
export function pickClaimSources<S>(
  claims: Array<{ id: string; claim: string; query?: string }>,
  sources: S[],
  textOf: (source: S) => string,
  perClaim: number,
  options: ClaimSourceOptions<S> = {}
): Array<{ source: S; claimIds: string[]; words: string[] }> {
  const picks: Array<{ source: S; claimIds: string[]; words: string[] }> = [];
  for (const claim of claims) {
    const words = claimWords(claim);
    const scored = sources
      .map((source, index) => ({ source, index, score: sourceScore(textOf(source), words) }))
      .filter((r) => r.score > 0);
    const best = Math.max(0, ...scored.map((r) => r.score));
    const ranked = scored
      .map((r) => {
        const about = r.score >= best * ABOUT_CLAIM_SHARE || Boolean(options.foundFor?.(r.source).includes(claim.id));
        const preferred = !options.typeOf || PREFERRED_TYPES.has(options.typeOf(r.source));
        const denies = options.titleOf ? deniesInHeadline(options.titleOf(r.source)) : false;
        return { ...r, about, denies, rank: about ? (preferred ? 0 : 1) : 2 };
      })
      .sort((a, b) => a.rank - b.rank || b.score - a.score || a.index - b.index);
    const chosen = withBothSides(ranked, perClaim, (r) => r.denies, (r) => r.about);
    for (const { source } of chosen) {
      const listed = picks.find((p) => p.source === source);
      if (listed) {
        if (!listed.claimIds.includes(claim.id)) listed.claimIds.push(claim.id);
        listed.words = [...new Set([...listed.words, ...words])];
      } else {
        picks.push({ source, claimIds: [claim.id], words });
      }
    }
  }
  return picks;
}
