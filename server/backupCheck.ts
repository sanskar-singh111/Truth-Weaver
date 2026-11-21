// The backup tiers' "Supported", shown part by part. When a backup model (Groq, OpenRouter) rates
// a claim or the overall verdict "Supported", the answer must also list each part of that claim
// with a quote from a numbered source ("supported_parts", asked for in BACKUP_PARTS_INSTRUCTION).
// The claim is split the way the claim picker splits a sentence into claims that each state one
// thing (see ONE_THING_RULE in server/claimPicker.ts), and every condition, duration, negation,
// number, name and place is a part of its own. This file checks, in code:
//   1. every such element of the claim is in one of the parts listed (see claimElements);
//   2. every quote is in its source's text, word for word (see quoteInSource);
// and reads the answer of one short judge call (made in server.ts, to a different backup model),
// which says for each part whether its quote states it. Anything missing or failed makes the
// claim Unverified (see BACKUP_PARTS_NOTICE). Gemini's answers are never checked here.

import { containsWord, normalize } from "./relevance";
import { claimNameTerms } from "./pageExcerpt";

export const BACKUP_PARTS_NOTICE = "The backup model's Supported was not shown, part by part, by a quoted source.";

// The id the overall claim's parts are listed under
export const OVERALL_CLAIM_ID = "overall";

// At most this many parts are judged in the one judge call; an answer with more is not checked
export const MAX_JUDGED_PARTS = 16;
// A quote must have at least this many words; only its first QUOTE_MAX_WORDS are checked and judged
export const QUOTE_MIN_WORDS = 2;
export const QUOTE_MAX_WORDS = 25;
// A part may be shown by up to this many pieces of quoted text (its words can be apart in a
// source, or in two sources); each piece is checked on its own
export const MAX_QUOTES_PER_PART = 3;

/**
 * What a backup model is told to add to its answer (Groq and OpenRouter only). Kept short: every
 * token of it comes out of the answer's own output room within Groq's budget (an answer cut off
 * at that cap is lost), and a model with nothing Supported writes nothing for it.
 */
export const BACKUP_PARTS_INSTRUCTION =
  `\nSUPPORTED PARTS: only if verdict_label or an atomic_claims or video_claims entry is "Supported", add "supported_parts": [{"claim": "${OVERALL_CLAIM_ID}" or its claim_id, "part": "<a few words, in the claim's language>", "source": <n>, "quote": "<≤${QUOTE_MAX_WORDS} words copied exactly from source n, in its language>" or a list of ≤${MAX_QUOTES_PER_PART} such pieces}], one per part: who did what, each condition, duration, negation, number, name and place. A part no source states makes that claim "Unverified". Else omit the key.\n`;

// ------------------------------------------------------------------------------
// The elements of a claim that must each be in a part
// ------------------------------------------------------------------------------

export type ElementKind = "name" | "number" | "negation" | "quantifier" | "condition" | "duration";

export interface ClaimElement {
  kind: ElementKind;
  // The words of the claim it stands for (for the log)
  text: string;
  // Whether a part's text has it
  covers: (partText: string) => boolean;
}

const NEGATION_WORDS = ["not", "no", "never", "none", "nobody", "nothing", "nowhere", "neither", "nor", "without", "cannot", "नहीं", "न", "ना", "मत", "बिना", "कभी"];
const QUANTIFIER_WORDS = ["any", "all", "every", "each", "कोई", "किसी", "सभी", "हर"];
const CONDITION_PHRASES = ["on the condition", "on condition", "condition", "conditions", "conditional", "provided that", "only if", "if", "unless", "as long as", "subject to", "शर्त", "शर्तों", "अगर", "यदि", "बशर्ते"];
const CONDITION_WORDS = ["condition", "conditions", "conditional", "conditioned", "provided", "if", "unless", "subject", "शर्त", "शर्तों", "शर्तें", "अगर", "यदि", "बशर्ते"];
const UNIT_WORDS: Record<string, string[]> = {
  year: ["year", "years", "yr", "yrs", "साल", "वर्ष"],
  month: ["month", "months", "महीने", "महीना", "माह"],
  week: ["week", "weeks", "हफ्ते", "हफ़्ते", "सप्ताह"],
  day: ["day", "days", "दिन"],
  hour: ["hour", "hours", "घंटे"],
  decade: ["decade", "decades", "दशक"],
};
const NUMBER_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20,
  thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100, thousand: 1000,
  lakh: 100000, crore: 10000000, million: 1000000, billion: 1000000000, dozen: 12,
};

// The claim without what names no part of it: links, hashtags and account handles
function claimBody(claim: string): string {
  return claim.replace(/https?:\/\/\S+/gi, " ").replace(/[#@][\p{L}\p{N}_]+/gu, " ").replace(/\s+/g, " ").trim();
}

const hasAny = (text: string, words: string[]) => words.some((w) => containsWord(text, w));
const hasContraction = (text: string) => /n['’]t\b/i.test(text);

// The digits of a number as written ("50,000" gives "50000"), or the value of a number word
function numberKey(token: string): string {
  const word = token.toLowerCase();
  if (word in NUMBER_WORDS) return String(NUMBER_WORDS[word]);
  return token.replace(/[,\s]/g, "").replace(/\.0+$/, "");
}

// Every number in a text, as keys (see numberKey)
function numbersIn(text: string): string[] {
  const keys: string[] = [];
  for (const m of text.matchAll(/(?<![\p{L}\p{N}])\d[\d,]*(?:\.\d+)?(?![\p{L}\p{N}])/gu)) keys.push(numberKey(m[0]));
  for (const raw of text.toLowerCase().split(/[^\p{L}]+/u)) if (raw in NUMBER_WORDS) keys.push(numberKey(raw));
  return keys;
}

/**
 * The elements of a claim that must each be in one of its parts: every name or place (see
 * claimNameTerms), every number, and each negation, quantifier ("any", "all"), condition and
 * duration it states. Links, hashtags and handles are left out.
 */
export function claimElements(claim: string): ClaimElement[] {
  const body = claimBody(claim);
  const elements: ClaimElement[] = [];
  for (const name of claimNameTerms(body)) {
    // A number is checked as a number below
    if (/^\d+$/.test(name)) continue;
    elements.push({ kind: "name", text: name, covers: (part) => containsWord(part, name) });
  }
  for (const key of [...new Set(numbersIn(body))]) {
    elements.push({ kind: "number", text: key, covers: (part) => numbersIn(part).includes(key) });
  }
  if (hasAny(body, NEGATION_WORDS) || hasContraction(body)) {
    elements.push({ kind: "negation", text: "negation", covers: (part) => hasAny(part, NEGATION_WORDS) || hasContraction(part) });
  }
  for (const word of QUANTIFIER_WORDS) {
    if (containsWord(body, word)) elements.push({ kind: "quantifier", text: word, covers: (part) => containsWord(part, word) });
  }
  if (CONDITION_PHRASES.some((p) => containsWord(body, p))) {
    elements.push({ kind: "condition", text: "condition", covers: (part) => hasAny(part, CONDITION_WORDS) });
  }
  // A duration: a time unit after a number, "a" or "an" ("for one year", "a month"), or "until" / "till"
  for (const [unit, words] of Object.entries(UNIT_WORDS)) {
    const pattern = new RegExp(`(?<![\\p{L}\\p{N}])(\\d[\\d,]*|a|an|${Object.keys(NUMBER_WORDS).join("|")})\\s+(${words.join("|")})(?![\\p{L}\\p{N}])`, "iu");
    if (pattern.test(normalize(body)) || words.some((w) => /\p{Script=Devanagari}/u.test(w) && containsWord(body, w))) {
      elements.push({ kind: "duration", text: unit, covers: (part) => hasAny(part, words) });
    }
  }
  if (hasAny(body, ["until", "till", "तक"])) {
    elements.push({ kind: "duration", text: "until", covers: (part) => hasAny(part, ["until", "till", "तक"]) || Object.values(UNIT_WORDS).some((w) => hasAny(part, w)) });
  }
  return elements;
}

// ------------------------------------------------------------------------------
// The parts and their quotes
// ------------------------------------------------------------------------------

// One piece of quoted text, and the numbered source it is from
export interface QuoteFragment {
  source: number | null;
  text: string;
}

export interface QuotedPart {
  claim: string | null;
  part: string;
  // The source the part names; a piece of its quote is from it unless the piece names another
  source: number | null;
  // One quote, or several pieces (see MAX_QUOTES_PER_PART)
  quote?: string;
  quotes?: QuoteFragment[];
}

const sourceNumber = (value: unknown): number | null => {
  const n = Number(String(value ?? "").replace(/[^\d]/g, ""));
  return Number.isInteger(n) && n > 0 ? n : null;
};

/** A part's pieces of quoted text: its "quotes", or its one "quote" from its own source */
export function fragmentsOf(part: QuotedPart): QuoteFragment[] {
  if (part.quotes) return part.quotes;
  return part.quote && part.quote.trim() ? [{ source: part.source, text: part.quote.trim() }] : [];
}

/**
 * The "supported_parts" of a backup answer, as given; entries without a part are dropped. A
 * "quote" (or "quotes") is one text or a list of pieces, each a text from the part's own source,
 * or an object naming its own source ({"source": n, "quote": "..."}).
 */
export function readSupportedParts(parsed: any): QuotedPart[] {
  const raw = Array.isArray(parsed?.supported_parts) ? parsed.supported_parts : [];
  const parts: QuotedPart[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const part = typeof entry.part === "string" ? entry.part.trim() : "";
    if (!part) continue;
    const source = sourceNumber(entry.source);
    const given = entry.quotes ?? entry.quote;
    const pieces: QuoteFragment[] = (Array.isArray(given) ? given : [given])
      .map((piece: any): QuoteFragment | null =>
        typeof piece === "string"
          ? { source, text: piece.trim() }
          : piece && typeof piece === "object" && typeof (piece.quote ?? piece.text) === "string"
          ? { source: sourceNumber(piece.source) ?? source, text: String(piece.quote ?? piece.text).trim() }
          : null
      )
      .filter((piece: QuoteFragment | null): piece is QuoteFragment => piece !== null && piece.text !== "");
    parts.push({
      claim: typeof entry.claim === "string" && entry.claim.trim() ? entry.claim.trim() : null,
      part: part.slice(0, 300),
      source,
      quotes: pieces,
    });
  }
  return parts;
}

// Hyphens and dashes (U+2010 to U+2015, the minus sign, the small and full-width forms, the two-
// and three-em dashes), written "-" when quotes are compared
const DASHES = /[\u2010-\u2015\u2212\u2E3A\u2E3B\uFE58\uFE63\uFF0D]/g;
// Characters that show nothing (the soft hyphen, zero-width spaces and joiners, the BOM): left out,
// since one inside a word would otherwise split it from the same word without it
const INVISIBLE = /[\u00AD\u200B-\u200D\u2060\uFEFF]/g;
// Spaces of every width, the non-breaking ones included
const SPACES = /[\s\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000]+/g;

/**
 * A text as quotes are compared: NFKC, every hyphen and dash as "-", invisible characters left
 * out, curly quote marks straight, every kind of space as one plain space, lower case.
 */
export function quoteForm(text: string): string {
  return text
    .normalize("NFKC")
    .replace(INVISIBLE, "")
    .replace(DASHES, "-")
    .replace(/[‘’‚‛′`]/g, "'")
    .replace(/[“”„‟″«»]/g, '"')
    .replace(SPACES, " ")
    .toLowerCase()
    .trim();
}

// A quote without the marks a model puts around or after it
function bareQuote(quote: string): string {
  return quote.trim().replace(/^["'“”‘’]+|["'“”‘’]+$/g, "").replace(/(\.{3}|…)\s*$/, "").replace(/^(\.{3}|…)\s*/, "").trim();
}

const wordCount = (text: string) => text.split(/\s+/).filter(Boolean).length;

/** A quote without its surrounding marks, cut to its first QUOTE_MAX_WORDS words */
export function capQuote(quote: string): string {
  return bareQuote(quote).split(/\s+/).filter(Boolean).slice(0, QUOTE_MAX_WORDS).join(" ");
}

/**
 * Whether a quote is in one of its source's texts word for word (see quoteForm): it has at least
 * QUOTE_MIN_WORDS words, and none of it is changed.
 */
export function quoteInSource(quote: string, sourceTexts: Array<string | null | undefined>): boolean {
  const q = quoteForm(bareQuote(quote));
  if (!q || wordCount(q) < QUOTE_MIN_WORDS) return false;
  return sourceTexts.some((text) => typeof text === "string" && quoteForm(text).includes(q));
}

// ------------------------------------------------------------------------------
// The check, before and after the judge
// ------------------------------------------------------------------------------

export interface CheckedClaim {
  // "overall", an atomic claim's id ("c1") or a video claim's id ("V1")
  id: string;
  text: string;
}

export interface PartToJudge {
  // Its number in the judge's prompt
  n: number;
  claimId: string | null;
  claimText: string;
  part: string;
  // Its pieces of quoted text, each cut to QUOTE_MAX_WORDS, read together by the judge
  quotes: string[];
}

export interface PreparedCheck {
  claims: CheckedClaim[];
  // Every part listed, the claims it belongs to, and why it failed in code (null: it passed)
  parts: Array<{ part: QuotedPart; owners: string[]; failed: string | null; judged: number | null }>;
  // The parts whose quotes passed, for the judge
  toJudge: PartToJudge[];
}

/** The ids a part belongs to: its own claim's when that is one of the checked ones, else every one */
function ownersOf(part: { claim: string | null }, claims: CheckedClaim[]): string[] {
  const own = claims.find((c) => part.claim !== null && c.id.toLowerCase() === part.claim.toLowerCase());
  return own ? [own.id] : claims.map((c) => c.id);
}

/** Why a piece of quoted text fails before the judge, or null when it passes (see quoteInSource) */
function fragmentFailure(part: QuotedPart, piece: QuoteFragment, sourceTexts: (n: number) => string[]): string | null {
  const texts = piece.source !== null ? sourceTexts(piece.source) : [];
  if (texts.length === 0) return `part "${part.part}" names no numbered source for its quote`;
  if (!quoteInSource(capQuote(piece.text), texts)) return `a quote for part "${part.part}" is not in source [${piece.source}] word for word`;
  return null;
}

/**
 * The checks made in code before the judge: every part has one to MAX_QUOTES_PER_PART pieces of
 * quoted text, and each piece, on its own, is in its numbered source's text word for word (see
 * quoteInSource), with at least QUOTE_MIN_WORDS words and cut to QUOTE_MAX_WORDS. `sourceTexts`
 * gives a source's texts by its number (none: not a numbered source). The parts that pass go to
 * the judge with all their pieces.
 */
export function prepareCheck(claims: CheckedClaim[], parts: QuotedPart[], sourceTexts: (n: number) => string[]): PreparedCheck {
  const rows: PreparedCheck["parts"] = [];
  const toJudge: PartToJudge[] = [];
  for (const part of parts) {
    const owners = ownersOf(part, claims);
    const pieces = fragmentsOf(part);
    const failed =
      pieces.length === 0
        ? `part "${part.part}" has no quote`
        : pieces.length > MAX_QUOTES_PER_PART
        ? `part "${part.part}" has ${pieces.length} quotes, more than ${MAX_QUOTES_PER_PART}`
        : pieces.map((piece) => fragmentFailure(part, piece, sourceTexts)).find((why) => why !== null) ?? null;
    let judged: number | null = null;
    if (!failed) {
      judged = toJudge.length + 1;
      toJudge.push({
        n: judged,
        claimId: owners.length === 1 ? owners[0] : null,
        claimText: claims.find((c) => c.id === owners[0])?.text ?? "",
        part: part.part,
        quotes: pieces.map((piece) => capQuote(piece.text)),
      });
    }
    rows.push({ part, owners, failed, judged });
  }
  return { claims, parts: rows, toJudge };
}

export const JUDGE_INSTRUCTION =
  `You check quotes against the parts of a claim. For each numbered item you are given a claim, one part of it, and a quote from a news source (or up to three pieces of quotes, to be read together). The part and the quote may be in different languages: judge what the quote says. Answer "yes" only when the quote itself states that part: the same action, and the same condition, time span, negation, number, name and place where the part has them. ` +
  `A quote about something related but different (another condition, another time span, another number, a different person, or the event in general without this detail) is "no". A quote that only makes the part likely is "no". ` +
  `Reply with one JSON object and nothing else: {"answers": [{"n": <item number>, "states": "yes" | "no"}]}, one entry per item.`;

/** The judge's input: one block per part */
export function judgeInput(items: PartToJudge[]): string {
  return items
    .map(
      (item) =>
        `[${item.n}] Claim: "${item.claimText.slice(0, 300)}"\nPart: "${item.part}"\n` +
        (item.quotes.length === 1 ? `Quote: "${item.quotes[0]}"` : `Quotes, read together: ${item.quotes.map((q) => `"${q}"`).join(" ... ")}`)
    )
    .join("\n\n");
}

/**
 * The judge's answer, read: the items it said "yes" to. null when the answer is not the JSON
 * asked for, or leaves an item out (then nothing it said is used).
 */
export function readJudgeAnswer(text: string, items: PartToJudge[]): Set<number> | null {
  let parsed: any;
  try {
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    parsed = JSON.parse(start >= 0 && end > start ? text.slice(start, end + 1) : text);
  } catch {
    return null;
  }
  const answers = Array.isArray(parsed?.answers) ? parsed.answers : null;
  if (!answers) return null;
  const yes = new Set<number>();
  const seen = new Set<number>();
  for (const a of answers) {
    const n = Number(a?.n);
    if (!Number.isInteger(n)) continue;
    seen.add(n);
    if (typeof a?.states === "string" && a.states.trim().toLowerCase() === "yes") yes.add(n);
  }
  return items.every((item) => seen.has(item.n)) ? yes : null;
}

export type JudgeOutcome = { kind: "answered"; yes: Set<number>; who: string } | { kind: "failed"; why: string; who: string | null };

export interface BackupCheckResult {
  tier: string;
  model: string;
  judge: string | null;
  // Every claim checked, in order, and whether it passed
  claims: Array<{ id: string; text: string; parts: number; ok: boolean; why: string | null }>;
  // Whether every claim checked passed: the overall Supported may stand only then
  allOk: boolean;
}

/**
 * The result, from the checks in code and the judge's answer (null when no judge was called).
 * Every part that passed (its quotes are in their sources and the judge said they state it) goes
 * into one pool for the whole answer. A claim passes when no part listed for it failed, and every
 * element of it (see claimElements) is in a part of the pool, whichever claim that part was listed
 * under: a sub-claim of the overall claim is shown by the overall claim's parts. A claim with no
 * part of its own passes only on elements it has: one with nothing to check is not shown.
 */
export function finishCheck(tier: string, model: string, prepared: PreparedCheck, judge: JudgeOutcome | null): BackupCheckResult {
  const { claims } = prepared;
  const tooMany = prepared.toJudge.length > MAX_JUDGED_PARTS;
  const partFailure = (row: PreparedCheck["parts"][number]): string | null => {
    if (row.failed) return row.failed;
    if (tooMany) return `${prepared.toJudge.length} parts are more than the ${MAX_JUDGED_PARTS} one judge call checks`;
    if (!judge) return "the judge was not asked";
    if (judge.kind === "failed") return `the judge call failed (${judge.why})`;
    return row.judged !== null && judge.yes.has(row.judged) ? null : `the judge said the quote does not state part "${row.part.part}"`;
  };
  const failures = prepared.parts.map(partFailure);
  const pool = prepared.parts.filter((_row, i) => failures[i] === null).map((row) => row.part.part);
  const rows = claims.map((claim) => {
    const owned = prepared.parts.map((row, i) => ({ row, why: failures[i] })).filter(({ row }) => row.owners.includes(claim.id));
    const elements = claimElements(claim.text);
    const missing = elements.filter((e) => !pool.some((p) => e.covers(p)));
    const why =
      owned.find((o) => o.why !== null)?.why ??
      (pool.length === 0
        ? "no part was listed with a quote"
        : owned.length === 0 && elements.length === 0
        ? "no part was listed for it, and it has no name, number or condition the other parts could show"
        : missing.length > 0
        ? `no part shown by a quote states its ${missing.map((e) => (e.kind === "name" || e.kind === "number" || e.kind === "quantifier" ? `${e.kind} "${e.text}"` : e.kind)).join(", ")}`
        : null);
    return { id: claim.id, text: claim.text, parts: owned.length, ok: why === null, why };
  });
  return { tier, model, judge: judge?.who ?? null, claims: rows, allOk: rows.every((r) => r.ok) };
}

/**
 * The claims a backup answer rates "Supported": the overall claim, each atomic claim and each
 * video claim. `videoClaimText` gives a video claim's text by its id.
 */
export function supportedClaims(parsed: any, overallText: string, videoClaimText: (id: string) => string | null): CheckedClaim[] {
  const claims: CheckedClaim[] = [];
  if (parsed?.overall_verdict?.verdict_label === "Supported" && overallText.trim()) claims.push({ id: OVERALL_CLAIM_ID, text: overallText });
  (Array.isArray(parsed?.atomic_claims) ? parsed.atomic_claims : []).forEach((a: any, i: number) => {
    if (a?.verdict !== "Supported" || typeof a?.claim_text !== "string" || !a.claim_text.trim()) return;
    claims.push({ id: typeof a.claim_id === "string" && a.claim_id.trim() ? a.claim_id.trim() : `c${i + 1}`, text: a.claim_text });
  });
  for (const v of Array.isArray(parsed?.video_claims) ? parsed.video_claims : []) {
    if (v?.verdict !== "Supported" || typeof v?.claim_id !== "string") continue;
    const id = v.claim_id.trim().toUpperCase();
    const text = videoClaimText(id);
    if (text) claims.push({ id, text });
  }
  return claims;
}

/**
 * The answer with each claim that failed made Unverified: an atomic claim or a video claim gets
 * the verdict "Unverified" and the notice before its reasoning. The overall verdict is left to
 * the response's rules (see server.ts), which show the notice as the reason it changed.
 */
export function applyToAnswer(parsed: any, result: BackupCheckResult): void {
  const failed = new Set(result.claims.filter((c) => !c.ok).map((c) => c.id.toLowerCase()));
  const mark = (entry: any) => {
    entry.verdict = "Unverified";
    entry.reasoning = `${BACKUP_PARTS_NOTICE}${typeof entry.reasoning === "string" && entry.reasoning.trim() ? ` ${entry.reasoning.trim()}` : ""}`;
  };
  (Array.isArray(parsed?.atomic_claims) ? parsed.atomic_claims : []).forEach((a: any, i: number) => {
    const id = (typeof a?.claim_id === "string" && a.claim_id.trim() ? a.claim_id.trim() : `c${i + 1}`).toLowerCase();
    if (a?.verdict === "Supported" && failed.has(id)) mark(a);
  });
  for (const v of Array.isArray(parsed?.video_claims) ? parsed.video_claims : []) {
    if (v?.verdict === "Supported" && typeof v?.claim_id === "string" && failed.has(v.claim_id.trim().toLowerCase())) mark(v);
  }
}

/** The log line for one claim checked */
export function describeCheck(result: BackupCheckResult, row: BackupCheckResult["claims"][number]): string {
  return (
    `[Backup check] ${result.tier} | ${result.model} | ${row.id} "${row.text.replace(/\s+/g, " ").slice(0, 80)}" | parts ${row.parts} | ` +
    `${row.ok ? `passed${result.judge ? ` (judge ${result.judge})` : ""}` : `failed: ${row.why}`}`
  );
}
