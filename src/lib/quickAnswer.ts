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

// A server rule that changed the model's verdict (the result's verdict_adjustment)
export interface QuickRule {
  original_verdict: string;
  reason: string;
  // The part of the claim the rule found no source showing, when the rule names one
  unshown?: { claim: string; why: string } | null;
}

/**
 * The why line when a server rule changed the verdict: the rule's own reason, whole (the same
 * text as its notice), since the model's takeaway argues for the verdict the rule set aside
 */
export function ruleWhy(rule: QuickRule | null | undefined): QuickWhy | null {
  const reason = rule?.reason?.trim();
  return reason ? { text: reason, numbers: [], cut: false } : null;
}

export interface QuickClaim {
  // The video claim's ID ("V1"), or null for an atomic claim
  videoId: string | null;
  text: string;
  // The verdict as the result gives it; null when the claim was not rated
  verdict: string | null;
  numbers: number[];
  // Why a rule left it unproven: the rule's reason, or a video claim's own note; null when none
  reason: string | null;
  // The line a server rule added for what it found unshown (it cites nothing of its own)
  fromRule: boolean;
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
  verdict_note?: string | null;
}

interface AtomicClaimInput {
  claim_text: string;
  verdict?: string | null;
  reasoning?: string | null;
}

/**
 * A claim's note without a leading verdict word its line already shows ("Not rated: ..." under a
 * "Not rated" label), with its first letter raised; null when nothing is left
 */
export function noteWithoutLabel(note: string | null | undefined, label: string): string | null {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const rest = (note ?? "").trim().replace(new RegExp(`^${escaped}\\s*[:.]\\s*`, "i"), "").trim();
  return rest ? rest.charAt(0).toUpperCase() + rest.slice(1) : null;
}

const unique = (numbers: number[]) => [...new Set(numbers)].sort((a, b) => a - b);

/**
 * The line for what a server rule found unshown, under false or unproven with the verdict it set:
 * the part it names ("This video is from that event", "not shown by any source"), else the
 * model's original verdict with the rule's reason. null when no rule lowered the verdict.
 */
export function ruleLine(rule: QuickRule | null | undefined, verdict: string): QuickClaim | null {
  if (!rule?.reason?.trim() || verdict === "Supported") return null;
  const unshown = rule.unshown?.claim?.trim() && rule.unshown.why?.trim() ? rule.unshown : null;
  return {
    videoId: null,
    text: unshown ? unshown.claim.trim() : `The model's "${rule.original_verdict}" verdict`,
    verdict,
    numbers: [],
    reason: unshown ? unshown.why.trim() : rule.reason.trim(),
    fromRule: true,
    frame: null,
  };
}

/**
 * The claims in two lists: "Supported" in the first; Contradicted, Misleading, Mixed, Unverified
 * and not rated in the second. The video's claims when it made any (most important first, as the
 * server ranks them), else the model's atomic claims in its order. A claim's numbers are the
 * sources the model said speak to it, else those its reasoning cites, kept only when in `known`.
 */
export function quickLists(input: {
  videoClaims?: VideoClaimInput[] | null;
  atomicClaims?: AtomicClaimInput[] | null;
  known?: Set<number>;
  // A server rule that changed the verdict, and the verdict it set: when it lowered the verdict,
  // its line goes first under false or unproven, so "What's true" never stands alone
  rule?: QuickRule | null;
  verdict?: string;
  // The overall verdict only follows the video's own claims (verdict_basis "video_claims"): those
  // claims already show why, so a rule that names no unshown part adds no line of its own
  verdictFollowsClaims?: boolean;
}): QuickLists | null {
  const keep = (numbers: number[]) => unique(input.known ? numbers.filter((n) => input.known!.has(n)) : numbers);
  const video = input.videoClaims ?? [];
  const claims: QuickClaim[] =
    video.length > 0
      ? video.map((c) => ({
          videoId: c.id,
          text: c.claim,
          verdict: c.verdict,
          numbers: keep((c.relevant_sources?.length ?? 0) > 0 ? c.relevant_sources! : citedNumbers(c.reasoning)),
          reason: c.verdict !== "Supported" ? noteWithoutLabel(c.verdict_note, c.verdict || "Not rated") : null,
          fromRule: false,
          frame: c.frame_thumbnail && typeof c.frame_seconds === "number" ? { src: c.frame_thumbnail, seconds: c.frame_seconds } : null,
        }))
      : (input.atomicClaims ?? [])
          .filter((c) => c.claim_text?.trim())
          .map((c) => ({ videoId: null, text: c.claim_text.trim(), verdict: c.verdict?.trim() || null, numbers: keep(citedNumbers(c.reasoning)), reason: null, fromRule: false, frame: null }));
  const truths = claims.filter((c) => c.verdict === "Supported");
  const claimsFalseOrUnproven = claims.filter((c) => c.verdict !== "Supported" && c.verdict !== "Opinion");
  const followsListedClaims = Boolean(input.verdictFollowsClaims) && claimsFalseOrUnproven.length > 0 && !input.rule?.unshown?.claim?.trim();
  const byRule = followsListedClaims ? null : ruleLine(input.rule, input.verdict ?? "");
  if (claims.length === 0 && !byRule) return null;
  const falseOrUnproven = [...(byRule ? [byRule] : []), ...claimsFalseOrUnproven];
  return {
    truths: truths.slice(0, QUICK_LIST_MAX),
    falseOrUnproven: falseOrUnproven.slice(0, QUICK_LIST_MAX),
    moreTruths: Math.max(0, truths.length - QUICK_LIST_MAX),
    moreFalse: Math.max(0, falseOrUnproven.length - QUICK_LIST_MAX),
    views: claims.filter((c) => c.verdict === "Opinion").length,
    total: claims.length,
  };
}

/**
 * The label over the model's takeaway under "Show details": after a server rule changed the
 * verdict the takeaway still argues for the model's own verdict, so it is labelled as that.
 */
export function takeawayLabel(input: { isFallback: boolean; changedByServer: boolean }): string {
  if (input.isFallback) return "WHY THERE IS NO RESULT";
  return input.changedByServer ? "The model's original reading, before the server's checks" : "TAKEAWAY";
}

export interface VerdictColumn {
  title: string;
  // The verdict shown in capitals at the start of the column
  verdict: string;
  // What follows it: the model's takeaway, or the server's reason for the change
  body: "takeaway" | "server_reason";
}

/**
 * The verdict columns of the "Claim vs Verdict vs Evidence" table. After a server rule changed the
 * verdict, the server's verdict and its reason go under "Verdict", and the model's own verdict
 * and takeaway under "The model's original reading", so the takeaway is never shown as arguing
 * for a verdict the model did not give.
 */
export function verdictColumns(input: { isFallback: boolean; verdict: string; originalVerdict: string | null }): VerdictColumn[] {
  if (input.isFallback) return [{ title: "The Verdict", verdict: "NOT CHECKED", body: "takeaway" }];
  if (input.originalVerdict) {
    return [
      { title: "Verdict", verdict: input.verdict.toUpperCase(), body: "server_reason" },
      { title: "The model's original reading", verdict: input.originalVerdict.toUpperCase(), body: "takeaway" },
    ];
  }
  return [{ title: "The Model's Verdict", verdict: input.verdict.toUpperCase(), body: "takeaway" }];
}

// The automated detector's AI-generated score at or above which the quick answer says so
export const AI_IMAGE_SIGNAL_MIN_PERCENT = 90;

/**
 * The quick answer's line under the verdict when the image detector scored an image as likely
 * AI-generated (AI_IMAGE_SIGNAL_MIN_PERCENT or more), or null: for an image only, and only with a
 * measured score. The percentage is rounded down, so it never reads higher than measured. The
 * line is a signal shown beside the verdict; it never changes it.
 */
export function aiImageSignalLine(input: { mediaKind: string | null | undefined; checked: boolean | null | undefined; aiScorePercent: number | null | undefined }): string | null {
  const score = input.aiScorePercent;
  if (input.mediaKind !== "image" || !input.checked || typeof score !== "number" || !Number.isFinite(score)) return null;
  if (score < AI_IMAGE_SIGNAL_MIN_PERCENT) return null;
  return `An automated detector scored the image as likely AI-generated (${Math.floor(Math.min(100, score))}%). This is a signal, not proof.`;
}
