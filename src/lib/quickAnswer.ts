// The quick answer at the top of a report: one plain sentence on why, cut from the model's own
// takeaway, and the rated claims sorted into what is true and what is false or unproven. Nothing
// here is new: it is the result's own text and verdicts, shortened and sorted, with the source
// numbers they already cite.

// Most words the "why" sentence keeps
export const WHY_MAX_WORDS = 25;
// Most claims each list shows before the rest are left to the details
export const QUICK_LIST_MAX = 5;

const CITATION = /\[(\d+(?:\s*,\s*\d+)*)\]/g;

/** The source numbers a text cites, like [2] or [1, 4], in the order first cited, each once */
export function citedNumbers(text: string | null | undefined): number[] {
  const found: number[] = [];
  for (const m of (text ?? "").matchAll(CITATION)) {
    for (const part of m[1].split(",")) {
      const n = Number(part.trim());
      if (Number.isInteger(n) && n > 0 && !found.includes(n)) found.push(n);
    }
  }
  return found;
}

/** The text without its citation brackets, with the spaces they leave tidied */
export function withoutCitations(text: string): string {
  return text
    .replace(CITATION, "")
    .replace(/\s+([.,;:!?।])/g, "$1")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/**
 * The first sentence of `text`, with any citations that follow its full stop. A full stop ends a
 * sentence only when a space or the end of the text comes after it (and its citations), so "2.5"
 * does not.
 */
export function firstSentence(text: string): string {
  const m = text.match(/^([\s\S]*?[.!?।](?:\s*\[\d+(?:\s*,\s*\d+)*\])*)(?=\s|$)/);
  return (m ? m[1] : text).trim();
}

export interface QuickWhy {
  // The sentence without citations, at most WHY_MAX_WORDS words ("…" when it was cut)
  text: string;
  // The source numbers it cites: those of its first sentence, else those of the whole takeaway
  numbers: number[];
  cut: boolean;
}

/**
 * One plain sentence on why, from the model's takeaway: its first sentence, cut to WHY_MAX_WORDS
 * words, and the source numbers it cites. Only numbers in `known` (the numbered sources the
 * model was given) are kept, when it is given. null when there is no takeaway.
 */
export function quickWhy(takeaway: string | null | undefined, known?: Set<number>): QuickWhy | null {
  const full = (takeaway ?? "").trim();
  if (!full) return null;
  const sentence = firstSentence(full);
  const keep = (numbers: number[]) => (known ? numbers.filter((n) => known.has(n)) : numbers);
  let numbers = keep(citedNumbers(sentence));
  if (numbers.length === 0) numbers = keep(citedNumbers(full));
  const plain = withoutCitations(sentence);
  const words = plain.split(/\s+/).filter(Boolean);
  if (words.length <= WHY_MAX_WORDS) return { text: plain, numbers, cut: false };
  const clipped = words
    .slice(0, WHY_MAX_WORDS)
    .join(" ")
    .replace(/[\s,;:.!?।-]+$/, "");
  return { text: `${clipped}…`, numbers, cut: true };
}

export interface QuickClaim {
  // The video claim's ID ("V1"), or null for an atomic claim
  videoId: string | null;
  text: string;
  // The verdict as the result gives it; null when the claim was not rated
  verdict: string | null;
  numbers: number[];
  // A video claim's frame where it is said (a small thumbnail the result carries), and its time
  frame: { src: string; seconds: number } | null;
}

export interface QuickLists {
  truths: QuickClaim[];
  falseOrUnproven: QuickClaim[];
  // How many claims each list leaves out (over QUICK_LIST_MAX)
  moreTruths: number;
  moreFalse: number;
  // Claims rated Opinion: a view, neither true nor false, so in neither list
  views: number;
  // Every claim considered
  total: number;
}

interface VideoClaimInput {
  id: string;
  claim: string;
  verdict: string | null;
  reasoning?: string | null;
  relevant_sources?: number[];
  frame_thumbnail?: string | null;
  frame_seconds?: number | null;
}

interface AtomicClaimInput {
  claim_text: string;
  verdict?: string | null;
  reasoning?: string | null;
}

const unique = (numbers: number[]) => [...new Set(numbers)].sort((a, b) => a - b);

/**
 * The claims in two lists: "Supported" in the first; Contradicted, Misleading, Mixed, Unverified
 * and not rated in the second. The video's claims when it made any (most important first, as the
 * server ranks them), else the model's atomic claims in its order. A claim's numbers are the
 * sources the model said speak to it, else those its reasoning cites, kept only when in `known`.
 */
export function quickLists(input: { videoClaims?: VideoClaimInput[] | null; atomicClaims?: AtomicClaimInput[] | null; known?: Set<number> }): QuickLists | null {
  const keep = (numbers: number[]) => unique(input.known ? numbers.filter((n) => input.known!.has(n)) : numbers);
  const video = input.videoClaims ?? [];
  const claims: QuickClaim[] =
    video.length > 0
      ? video.map((c) => ({
          videoId: c.id,
          text: c.claim,
          verdict: c.verdict,
          numbers: keep((c.relevant_sources?.length ?? 0) > 0 ? c.relevant_sources! : citedNumbers(c.reasoning)),
          frame: c.frame_thumbnail && typeof c.frame_seconds === "number" ? { src: c.frame_thumbnail, seconds: c.frame_seconds } : null,
        }))
      : (input.atomicClaims ?? [])
          .filter((c) => c.claim_text?.trim())
          .map((c) => ({ videoId: null, text: c.claim_text.trim(), verdict: c.verdict?.trim() || null, numbers: keep(citedNumbers(c.reasoning)), frame: null }));
  if (claims.length === 0) return null;
  const truths = claims.filter((c) => c.verdict === "Supported");
  const falseOrUnproven = claims.filter((c) => c.verdict !== "Supported" && c.verdict !== "Opinion");
  return {
    truths: truths.slice(0, QUICK_LIST_MAX),
    falseOrUnproven: falseOrUnproven.slice(0, QUICK_LIST_MAX),
    moreTruths: Math.max(0, truths.length - QUICK_LIST_MAX),
    moreFalse: Math.max(0, falseOrUnproven.length - QUICK_LIST_MAX),
    views: claims.filter((c) => c.verdict === "Opinion").length,
    total: claims.length,
  };
}
