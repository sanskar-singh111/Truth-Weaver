// A new check compared with the results saved in this browser's history, in the browser only:
// the same claim (its words overlap by SAME_TEXT_OVERLAP or more, or it is the same file), or a
// related one (RELATED_TEXT_OVERLAP or more). The match is only pointed to: it never changes the
// new result, which is always checked in full.

import { VerificationResult } from "../types/verification";
import { verdictDisplayLabel } from "./mediaFacts";

export const SAME_TEXT_OVERLAP = 0.9;
export const RELATED_TEXT_OVERLAP = 0.6;
// Texts with fewer words than this are the same claim only when their words are all the same
const MIN_WORDS_FOR_OVERLAP = 3;

export const PAST_CHECK_CAVEAT = "An earlier result may be out of date.";

export interface PastCheckMatch {
  kind: "same" | "related";
  by: "file" | "text";
  // The share of words the two texts have in common, 0 to 1 (1 for a file match)
  overlap: number;
  result: VerificationResult;
}

const URL_PATTERN = /\bhttps?:\/\/[^\s<>"']+|\bwww\.[^\s<>"']+/gi;

/** A link as one word: lower case, without its scheme, "www.", query, fragment or final slash */
function urlWord(url: string): string {
  return url
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/[?#].*$/, "")
    .replace(/[.,;:!?)\]]+$/, "")
    .replace(/\/+$/, "");
}

/**
 * The words of a text, for comparing: lower case, NFKC, letters (with their marks) and digits;
 * each link is one word, so two different links to the same site do not read as alike
 */
export function comparableWords(text: string | null | undefined): string[] {
  if (!text) return [];
  const normal = text.normalize("NFKC");
  const links = (normal.match(URL_PATTERN) ?? []).map(urlWord).filter(Boolean);
  const words = normal.replace(URL_PATTERN, " ").toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
  return [...words, ...links];
}

/** How much two word lists overlap, 0 to 1: twice the shared words over both lists' length */
export function wordOverlap(a: string[], b: string[]): number {
  if (a.length === 0 || b.length === 0) return 0;
  const counts = new Map<string, number>();
  for (const w of a) counts.set(w, (counts.get(w) ?? 0) + 1);
  let shared = 0;
  for (const w of b) {
    const left = counts.get(w) ?? 0;
    if (left > 0) {
      shared++;
      counts.set(w, left - 1);
    }
  }
  const overlap = (2 * shared) / (a.length + b.length);
  // A very short text is the same only when every word is
  if (Math.min(a.length, b.length) < MIN_WORDS_FOR_OVERLAP) return overlap === 1 ? 1 : 0;
  return overlap;
}

/** The SHA-256 of the result's uploaded file, or null when no file was uploaded */
export function uploadedFileSha256(result: VerificationResult): string | null {
  return (
    result.backend_img_data?.sha256 ||
    result.data?.image_forensics?.sha256 ||
    result.backend_vid_data?.sha256 ||
    result.audio_file?.sha256 ||
    null
  );
}

/** What a result was checked for: the text as submitted, and the post's link when it was not in it */
function checkedText(result: VerificationResult): string {
  const text = result.submitted_claim ?? "";
  const link = result.social_context?.post_url || result.data?.social_context?.post_url || "";
  return link && !comparableWords(text).includes(urlWord(link)) ? `${text} ${link}` : text;
}

/**
 * The saved result most like `current`, or null when none is the same or related. The same file
 * comes first, then the most overlapping text; among equals, the most recent (history is newest
 * first). `current` itself (the same request ID) is never matched.
 */
export function findPastCheck(current: VerificationResult, history: VerificationResult[]): PastCheckMatch | null {
  const sha = uploadedFileSha256(current);
  const words = comparableWords(checkedText(current));
  let best: PastCheckMatch | null = null;
  for (const past of history) {
    if (!past || (current.fingerprint && past.fingerprint === current.fingerprint)) continue;
    if (sha && uploadedFileSha256(past) === sha) return { kind: "same", by: "file", overlap: 1, result: past };
    const overlap = wordOverlap(words, comparableWords(checkedText(past)));
    if (overlap < RELATED_TEXT_OVERLAP || (best && best.overlap >= overlap)) continue;
    best = { kind: overlap >= SAME_TEXT_OVERLAP ? "same" : "related", by: "text", overlap, result: past };
  }
  return best;
}

/** "28 Nov 2026", or null when the result has no saved date (saved before dates were kept) */
export function checkedOnText(result: Pick<VerificationResult, "checked_at">, locale?: string): string | null {
  if (!result.checked_at) return null;
  const date = new Date(result.checked_at);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" });
}

/** The card's first line: "You checked something similar on 28 Nov 2026: Supported" */
export function pastCheckLine(match: PastCheckMatch, locale?: string): string {
  const what = match.kind === "related" ? "something similar" : match.by === "file" ? "the same file" : "the same claim";
  const on = checkedOnText(match.result, locale);
  return `You checked ${what} ${on ? `on ${on}` : "earlier"}: ${verdictDisplayLabel(match.result)}`;
}
