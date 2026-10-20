// The evidence a model with a small token budget is given for a video's claims: for each claim,
// the sources found for the video that share most of its words, each cut to the stretch of its
// text around those words (see pickClaimSources and textAround).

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

/**
 * For each claim, in order, its `perClaim` best sources among `sources` by sourceScore (at
 * least one claim word in common; ties keep the sources' order). A source picked for two claims
 * is listed once, with both. Returns the picks in the order they were made.
 */
export function pickClaimSources<S>(
  claims: Array<{ id: string; claim: string; query?: string }>,
  sources: S[],
  textOf: (source: S) => string,
  perClaim: number
): Array<{ source: S; claimIds: string[]; words: string[] }> {
  const picks: Array<{ source: S; claimIds: string[]; words: string[] }> = [];
  for (const claim of claims) {
    const words = claimWords(claim);
    const ranked = sources
      .map((source, index) => ({ source, index, score: sourceScore(textOf(source), words) }))
      .filter((r) => r.score > 0)
      .sort((a, b) => b.score - a.score || a.index - b.index)
      .slice(0, Math.max(0, perClaim));
    for (const { source } of ranked) {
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
