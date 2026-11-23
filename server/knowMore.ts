// "Know more": the Gemini answer's points of background on the claim. A point is kept only when
// it ends with the numbers of the sources it comes from and every number it cites is one of the
// numbered sources the model was given; the report hides the section when none is kept. The
// points are background, never evidence: no verdict check reads them (see citedSourceNumbers).

export const KNOW_MORE_MAX = 5;
// A point longer than this is dropped rather than cut, since cutting it would cut its numbers
export const KNOW_MORE_MAX_CHARS = 400;

const CITATION = /\[(\d+(?:\s*,\s*\d+)*)\]/g;
// One or more citations at the very end, with an optional full stop after them
const ENDS_WITH_CITATION = /\[\d+(?:\s*,\s*\d+)*\]\s*[.!?।]?\s*$/;

export type KnowMoreDrop = "not_text" | "too_long" | "no_citation" | "unknown_source" | "repeat";

/** Why a point is dropped, or null when it is kept */
export function knowMoreDrop(point: unknown, known: Set<number>): KnowMoreDrop | null {
  if (typeof point !== "string" || !point.trim()) return "not_text";
  const text = point.trim();
  if (text.length > KNOW_MORE_MAX_CHARS) return "too_long";
  if (!ENDS_WITH_CITATION.test(text)) return "no_citation";
  for (const m of text.matchAll(CITATION)) {
    for (const n of m[1].split(",")) if (!known.has(Number(n.trim()))) return "unknown_source";
  }
  return null;
}

/**
 * The points kept from the model's "know_more" (at most KNOW_MORE_MAX, in its order), with how
 * many were dropped for each reason. `points` is null when none is kept, so the report hides the section.
 */
export function knowMorePoints(raw: unknown, known: Set<number>): { points: string[] | null; dropped: Partial<Record<KnowMoreDrop, number>> } {
  const dropped: Partial<Record<KnowMoreDrop, number>> = {};
  const kept: string[] = [];
  for (const point of Array.isArray(raw) ? raw : []) {
    let why = knowMoreDrop(point, known);
    if (!why && kept.includes((point as string).trim())) why = "repeat";
    if (why) {
      dropped[why] = (dropped[why] ?? 0) + 1;
      continue;
    }
    if (kept.length < KNOW_MORE_MAX) kept.push((point as string).trim());
  }
  return { points: kept.length > 0 ? kept : null, dropped };
}
