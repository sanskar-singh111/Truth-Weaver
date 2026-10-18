// The evidence rule: a decisive verdict must cite at least one numbered source that is not
// social media. What attached media shows (an image, frames of a video) is the model's own
// observation and carries no number, so it can describe the media but never by itself
// carries a decisive verdict about a real-world event.

import { containsWord } from "./relevance";

// Verdicts that say something is true or false. "Opinion" is left out on purpose: it rates
// nothing, so the citation rule must never turn it into "Unverified".
export const DECISIVE_VERDICTS = ["Supported", "Contradicted", "Misleading", "Mixed"];

// Every source number the model's answer cites, like [2] or [1, 4], in any text field
export function citedSourceNumbers(data: any): Set<number> {
  const texts: unknown[] = [
    ...Object.values(data?.overall_verdict || {}),
    data?.scores?.confidence_rationale,
    ...(Array.isArray(data?.key_points) ? data.key_points : []),
    ...Object.values(data?.context_limitations_significance || {}),
    ...(Array.isArray(data?.atomic_claims) ? data.atomic_claims.map((a: any) => a?.reasoning) : []),
    ...(Array.isArray(data?.text_audit?.incorrect_segments) ? data.text_audit.incorrect_segments.map((seg: any) => seg?.issue) : []),
  ];
  const numbers = new Set<number>();
  for (const text of texts) {
    if (typeof text !== "string") continue;
    for (const match of text.matchAll(/\[(\d+(?:\s*,\s*\d+)*)\]/g)) {
      for (const n of match[1].split(",")) numbers.add(Number(n.trim()));
    }
  }
  return numbers;
}

export type EvidenceRuleBreach =
  // Every cited source is social media (their numbers)
  | { kind: "only_social"; cited: number[] }
  // The model was given sources but cited none of them
  | { kind: "nothing_cited" }
  // The model was given no sources to cite
  | { kind: "no_sources" };

/**
 * Why `verdictLabel` breaks the evidence rule, or null when it does not: when it is not a
 * decisive verdict, or when the answer cites a source that is not social media.
 * `citations` are the numbered sources the model was given, with the type of each.
 */
export function evidenceRuleBreach(
  verdictLabel: string,
  data: any,
  citations: Array<{ number: number; source_type: string }>
): EvidenceRuleBreach | null {
  if (!DECISIVE_VERDICTS.includes(verdictLabel)) return null;
  const cited = citedSourceNumbers(data);
  const citedSources = citations.filter((c) => cited.has(c.number));
  if (citedSources.some((c) => c.source_type !== "social media")) return null;
  if (citedSources.length > 0) return { kind: "only_social", cited: citedSources.map((c) => c.number) };
  return citations.length > 0 ? { kind: "nothing_cited" } : { kind: "no_sources" };
}

// Words that say a text is about an image or video, in English, Hindi and Arabic (the languages
// the posts checked here are written in), each whole, without case
const MEDIA_WORDS = [
  "video", "videos", "clip", "clips", "footage", "photo", "photos", "photograph", "photographs", "image", "images",
  "वीडियो", "फोटो", "तस्वीर", "तस्वीरें", "क्लिप", "फुटेज",
  "فيديو", "الفيديو", "مقطع", "المقطع", "صورة", "الصورة", "صور", "الصور", "لقطات", "اللقطات",
];

/** True when the text mentions an image or video (see MEDIA_WORDS) */
export function mentionsMedia(text: string): boolean {
  return MEDIA_WORDS.some((word) => containsWord(text, word));
}

/** True when the text names the posting account: its handle, with or without the @, as a whole word */
export function namesAccount(text: string, handle: string | null | undefined): boolean {
  const bare = (handle ?? "").trim().replace(/^@/, "");
  return bare.length >= 3 && (containsWord(text, `@${bare}`) || containsWord(text, bare));
}

/**
 * Whether a numbered source can tie a post's image or video to the event it is said to show:
 *   a) it quotes the post's text or names the posting account (it is about this post), or
 *   b) it is a fact-checker whose title, snippet or read page is about this post's media: it
 *      passes the relevance check and mentions an image or video.
 * A news report showing its own footage or photos of the same event does not count: that its
 * footage shows the event says nothing of whether this post's does.
 */
export function canTieMedia(source: {
  text: string;
  isFactChecker: boolean;
  passesRelevance: boolean;
  quotesPost: boolean;
  namesAccount: boolean;
}): boolean {
  if (source.quotesPost || source.namesAccount) return true;
  return source.isFactChecker && source.passesRelevance && mentionsMedia(source.text);
}

/**
 * The media rule, for a social post that presents an image or video as showing an event:
 * reports that the event happened do not support the post unless a source ties this media to
 * that event. The model names that source in "media_tied_by" (0 when none does). A "Supported"
 * verdict breaks the rule when the answer names no source, or names one that `canTie` refuses
 * (not a numbered source, social media, or one canTieMedia rejects). null when the rule is
 * kept or does not apply.
 */
export function mediaTieBreach(
  verdictLabel: string,
  data: any,
  postPresentsMedia: boolean,
  canTie: (sourceNumber: number) => boolean
): { kind: "media_not_tied"; named: number | null } | null {
  if (!postPresentsMedia || verdictLabel !== "Supported") return null;
  const raw = Number(data?.media_tied_by);
  const named = Number.isInteger(raw) && raw > 0 ? raw : null;
  if (named !== null && canTie(named)) return null;
  return { kind: "media_not_tied", named };
}

/**
 * Atomic consistency: the overall verdict can be "Supported" only when every sub-claim the
 * model rated ("atomic_claims", "Opinion" ones left out) is "Supported". Otherwise, by the
 * label definitions in the prompt:
 *   - a supported sub-claim with a contradicted or misleading one: "Mixed" (a verified factual
 *     core bundled with false assertions);
 *   - any other mix (supported with unverified, or no supported sub-claim): "Unverified".
 * Returns the label to show and the sub-claims' verdicts, or null when the rule is kept or
 * does not apply (another overall verdict, or no rated sub-claims).
 */
export function atomicConsistency(verdictLabel: string, atomicClaims: unknown): { label: "Mixed" | "Unverified"; verdicts: string[] } | null {
  if (verdictLabel !== "Supported" || !Array.isArray(atomicClaims)) return null;
  const rated = ["Supported", "Contradicted", "Misleading", "Unverified"];
  const verdicts = atomicClaims.map((a: any) => a?.verdict).filter((v): v is string => typeof v === "string" && rated.includes(v));
  if (verdicts.length === 0 || verdicts.every((v) => v === "Supported")) return null;
  const someSupported = verdicts.includes("Supported");
  const someFalse = verdicts.some((v) => v === "Contradicted" || v === "Misleading");
  return { label: someSupported && someFalse ? "Mixed" : "Unverified", verdicts };
}

/**
 * The overall verdict for a post whose text is only an opinion, from the ratings of the claims
 * its video makes ("Opinion" and unrated ones left out): every claim Supported gives Supported,
 * every one Contradicted gives Contradicted; a supported claim with a contradicted or misleading
 * one gives Mixed; contradicted or misleading claims with none supported give Misleading;
 * anything else (an unverified claim among them, with nothing false) gives Unverified. null
 * when no claim was rated, so the post stays an Opinion.
 */
export function verdictFromVideoClaims(verdicts: string[]): "Supported" | "Contradicted" | "Misleading" | "Mixed" | "Unverified" | null {
  const rated = verdicts.filter((v) => ["Supported", "Contradicted", "Misleading", "Unverified"].includes(v));
  if (rated.length === 0) return null;
  if (rated.every((v) => v === "Supported")) return "Supported";
  if (rated.every((v) => v === "Contradicted")) return "Contradicted";
  const someSupported = rated.includes("Supported");
  const someFalse = rated.some((v) => v === "Contradicted" || v === "Misleading");
  if (someSupported && someFalse) return "Mixed";
  if (someFalse) return "Misleading";
  return "Unverified";
}
