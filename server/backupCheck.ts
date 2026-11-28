// The backup tiers' "Supported", "Contradicted" and "Misleading", shown part by part. When a backup
// model (Groq, OpenRouter) rates a claim or the overall verdict one of these (see CHECKED_VERDICTS),
// one verify call to a different backup model (made in server.ts) is given those claims, each with
// its verdict, and the same numbered source text the answer saw, and splits
// each claim into its parts, the way the claim picker splits a sentence into claims that each
// state one thing (see ONE_THING_RULE in server/claimPicker.ts): every condition, duration,
// negation, number, name and place is a part of its own. For each part it gives up to
// MAX_QUOTES_PER_PART quotes from numbered sources and says whether they state it, or, for a
// Contradicted claim, contradict it, or, for a Misleading one, give the context it leaves out (see
// VERIFY_INSTRUCTION and PartShows). This file checks, in code:
//   1. every quote is in its source's text, word for word (see quoteInSource);
//   2. for a Supported claim, every element of it is in one of the parts that passed (see
//      claimElements), and every part listed for it passed;
//   3. for a Contradicted claim, a part about it that its quotes contradict, and for a Misleading
//      one a part they give the missing context of or contradict, carrying one of its elements,
//      with the relation "opposite" or "official_denial_or_factcheck" (see PartRelation; an
//      official denial's quote must carry a denial or rating word, see hasDenialWord); a false claim's
//      other parts are often stated by no source, so they may go unquoted, but a quote that is
//      not in its source word for word still fails it;
//   4. for a post the time-match rule applies to (see server/timeMatch.ts), a source quoted for
//      the claim, of the kind its verdict rests on, is about the post's time.
// A part counts only when every quote passes and the verifier said "yes". Anything else, or a
// verify call that failed, makes the claim Unverified (see backupNotice).
// Gemini's answers are never checked here. A video claim is checked only when Supported: a backup
// model's Contradicted or Misleading on one is never kept (see server/videoSpeech.ts).

import { containsWord, normalize } from "./relevance";
import { claimNameTerms } from "./pageExcerpt";

// The verdicts a backup answer's claims are checked for
export type CheckedVerdict = "Supported" | "Contradicted" | "Misleading";
export const CHECKED_VERDICTS: CheckedVerdict[] = ["Supported", "Contradicted", "Misleading"];
const isChecked = (v: unknown): v is CheckedVerdict => typeof v === "string" && (CHECKED_VERDICTS as string[]).includes(v);

/** The notice of a claim the check did not show, for the verdict the backup model gave it */
export function backupNotice(verdict: CheckedVerdict): string {
  return `The backup model's ${verdict} was not shown, part by part, by a quoted source.`;
}
export const BACKUP_PARTS_NOTICE = backupNotice("Supported");

// The id the overall claim's parts are listed under
export const OVERALL_CLAIM_ID = "overall";

// A quote must have at least this many words; only its first QUOTE_MAX_WORDS are checked
export const QUOTE_MIN_WORDS = 2;
export const QUOTE_MAX_WORDS = 25;
// A part may be shown by up to this many pieces of quoted text (its words can be apart in a
// source, or in two sources); each piece is checked on its own
export const MAX_QUOTES_PER_PART = 3;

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
  // Whether the verifier said its quotes state the part ("states": "yes"); anything else is no
  states?: boolean;
  // What the quotes do to the part (see PartShows); "states" when not given
  shows?: PartShows;
  // For a part whose quotes contradict it or give missing context: how they bear on it (see
  // PartRelation); null when the verifier gave none or one not on the list
  relation?: PartRelation | null;
}

// How a contradicting or context quote bears on its part: it says the opposite or makes the part
// impossible; an official body or a fact-checker says the claim is false; or it is only about the
// same topic (a source saying something lowers the risk of a condition does not contradict a
// claim that it cures it). Only the first two show a Contradicted or Misleading claim.
export type PartRelation = "opposite" | "official_denial_or_factcheck" | "related_only";
export const SHOWING_RELATIONS: PartRelation[] = ["opposite", "official_denial_or_factcheck"];

// Words that say a claim is false, or rate it, in English and Hindi: a quote given as an official
// denial or fact-check must carry one, so one that only restates the claim does not count
export const DENIAL_WORDS_EN = ["false", "fake", "hoax", "misleading", "not true", "untrue", "no such", "deny", "denies", "denied", "baseless", "fabricated", "debunked"];
export const DENIAL_WORDS_HI = ["फर्जी", "फेक", "गलत", "झूठा", "भ्रामक"];
// Devanagari compared without the nukta (ग़लत and फ़र्ज़ी are गलत and फर्जी)
const withoutNukta = (text: string) => text.normalize("NFD").replace(/\u093C/g, "").normalize("NFC");

/** Whether a quote carries a denial or rating word (see DENIAL_WORDS_EN, DENIAL_WORDS_HI), after normalising, in any case */
export function hasDenialWord(quote: string): boolean {
  const text = withoutNukta(quoteForm(quote));
  const english = DENIAL_WORDS_EN.some((w) => new RegExp(`(?<![\\p{L}\\p{N}])${w.replace(/ /g, "\\s+")}(?![\\p{L}\\p{N}])`, "u").test(text));
  return english || DENIAL_WORDS_HI.some((w) => text.includes(withoutNukta(w)));
}

function readRelation(value: unknown): PartRelation | null {
  const v = typeof value === "string" ? value.trim().toLowerCase().replace(/[\s-]+/g, "_") : "";
  if (v === "opposite") return "opposite";
  if (v === "official_denial_or_factcheck" || v === "official_denial_or_fact_check") return "official_denial_or_factcheck";
  if (v === "related_only") return "related_only";
  return null;
}

// What a part's quotes do: state it, contradict it (for a Contradicted claim), or give the context
// it leaves out that changes what it means (for a Misleading one)
export type PartShows = "states" | "contradicts" | "context";
// The kinds of part a verdict rests on: a Contradicted claim needs a part its quotes contradict; a
// Misleading one a part they give the missing context of, or one they contradict (a part shown
// false makes the claim at least misleading)
const RESTS_ON: Record<CheckedVerdict, PartShows[]> = { Supported: ["states"], Contradicted: ["contradicts"], Misleading: ["context", "contradicts"] };

function readShows(value: unknown): PartShows {
  const v = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (v.startsWith("contradict")) return "contradicts";
  if (v === "context" || v.startsWith("missing")) return "context";
  return "states";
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

// One part as the verifier wrote it, or null when it has no part text
function readPart(entry: any, claim: string | null): QuotedPart | null {
  if (!entry || typeof entry !== "object") return null;
  const part = typeof entry.part === "string" ? entry.part.trim() : "";
  if (!part) return null;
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
  return {
    claim: claim ?? (typeof entry.claim === "string" && entry.claim.trim() ? entry.claim.trim() : null),
    part: part.slice(0, 300),
    source,
    quotes: pieces,
    states: typeof entry.states === "string" ? entry.states.trim().toLowerCase() === "yes" : entry.states === true,
    shows: readShows(entry.shows),
    relation: readRelation(entry.relation),
  };
}

/**
 * The verify call's answer, read (see VERIFY_INSTRUCTION): every part of every claim, each with
 * the claim id it was listed under. A quote is a text from the part's own source, or an object
 * naming its own ({"source": n, "quote": "..."}). null when the answer is not the JSON asked
 * for. Entries without a part are dropped.
 */
export function readVerifyAnswer(text: string): QuotedPart[] | null {
  let parsed: any;
  try {
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    parsed = JSON.parse(start >= 0 && end > start ? text.slice(start, end + 1) : text);
  } catch {
    return null;
  }
  if (!Array.isArray(parsed?.claims)) return null;
  const parts: QuotedPart[] = [];
  for (const entry of parsed.claims) {
    if (!entry || typeof entry !== "object" || !Array.isArray(entry.parts)) continue;
    const claim = typeof entry.claim === "string" && entry.claim.trim() ? entry.claim.trim() : typeof entry.claim_id === "string" && entry.claim_id.trim() ? entry.claim_id.trim() : null;
    for (const raw of entry.parts) {
      const part = readPart(raw, claim);
      if (part) parts.push(part);
    }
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

/** A quote without its surrounding marks, cut to its first `maxWords` words (QUOTE_MAX_WORDS unless given) */
export function capQuote(quote: string, maxWords: number = QUOTE_MAX_WORDS): string {
  return bareQuote(quote).split(/\s+/).filter(Boolean).slice(0, maxWords).join(" ");
}

/**
 * Whether a quote is in one of its source's texts word for word (see quoteForm): it has at least
 * QUOTE_MIN_WORDS words, and none of it is changed.
 */
export function quoteInSource(quote: string, sourceTexts: Array<string | null | undefined>): boolean {
  const pieces = ellipsisPieces(quote);
  if (pieces.length > 1) return piecesInSource(pieces, sourceTexts);
  const q = quoteForm(bareQuote(quote));
  if (!q || wordCount(q) < QUOTE_MIN_WORDS) return false;
  return sourceTexts.some((text) => typeof text === "string" && quoteForm(text).includes(q));
}

// A quote shortened with "..." or "…" is checked piece by piece: each piece has at least this
// many words, and all of them are in one source, word for word, in the quote's order
export const ELLIPSIS_PIECE_MIN_WORDS = 3;

/** A quote's pieces between "..." or "…" (marks at its ends left out), each in quote form */
export function ellipsisPieces(quote: string): string[] {
  return bareQuote(quote)
    .split(/\s*(?:\.{3}|…)\s*/)
    .map((piece) => quoteForm(piece))
    .filter((piece) => piece !== "");
}

function piecesInSource(pieces: string[], sourceTexts: Array<string | null | undefined>): boolean {
  if (pieces.some((piece) => wordCount(piece) < ELLIPSIS_PIECE_MIN_WORDS)) return false;
  return sourceTexts.some((text) => {
    if (typeof text !== "string") return false;
    const source = quoteForm(text);
    let from = 0;
    for (const piece of pieces) {
      const at = source.indexOf(piece, from);
      if (at === -1) return false;
      from = at + piece.length;
    }
    return true;
  });
}

// ------------------------------------------------------------------------------
// The verify call, and the check of its answer
// ------------------------------------------------------------------------------

export interface CheckedClaim {
  // "overall", an atomic claim's id ("c1") or a video claim's id ("V1")
  id: string;
  text: string;
  // The backup model's verdict on it; Supported when not given
  verdict?: CheckedVerdict;
}

const verdictOf = (claim: CheckedClaim): CheckedVerdict => claim.verdict ?? "Supported";

// The verify call's prompt and answer may come to about this many tokens, estimated
export const VERIFY_INPUT_MAX_TOKENS = 3_000;
// 1,000: with "shows" on every part, answers came to 694 of a former 700 and one was cut off
export const VERIFY_OUTPUT_MAX_TOKENS = 1_000;
// A source is cut to no fewer characters than this to fit the input; one that would need more cut is left out
const VERIFY_SOURCE_MIN_CHARS = 120;

export const VERIFY_INSTRUCTION =
  `You check claims against numbered sources, part by part. Each claim comes with the verdict another model gave it. Split each claim into parts that each state one thing: who did what, and each condition, duration, negation, number, name and place as a part of its own. ` +
  `Write each part in a few words, in the claim's language. For each part give up to ${MAX_QUOTES_PER_PART} quotes, each copied exactly from one numbered source, unchanged and in the source's language: the fewest words that show the part, at most ${QUOTE_MAX_WORDS}. Never shorten a quote with "..." or "…": give the words you need as separate quotes instead. ` +
  `"shows" says what the quotes do: "states" (they state the part), "contradicts" (they say the opposite, or a different number, name, place or time: only for a claim rated Contradicted or Misleading) or "context" (they give a fact the claim leaves out that changes what it means: only for a claim rated Misleading). ` +
  `"states" answers one question: do the quotes themselves do what "shows" says? So for "shows": "contradicts", "states" is "yes" when the quotes say the opposite of the part, and for "context", "yes" when they give that fact. It is "yes" only for the same action, and the same condition, time span, negation, number, name and place. A quote about something related but different, or one that only makes it likely, is "no". A part no source shows gets "quotes": [] and "states": "no". ` +
  `For a "contradicts" or "context" part, add "relation": "opposite" (the quotes say the opposite of the part, or make it impossible), "official_denial_or_factcheck" (an official body or a fact-checker says the claim is false) or "related_only" (the quotes are about the same topic but do not contradict the part: a source saying something lowers the risk of a condition does not contradict a claim that it cures it). ` +
  `Example for a claim rated Contradicted: {"part": "the bridge opened in May", "quotes": [{"source": 2, "quote": "the bridge will not open until next year"}], "shows": "contradicts", "relation": "opposite", "states": "yes"}. ` +
  `Reply with one JSON object and nothing else: {"claims": [{"claim": "<claim id>", "parts": [{"part": "<a few words>", "quotes": [{"source": <n>, "quote": "<exact words>"}], "shows": "states" | "contradicts" | "context", "relation": "opposite" | "official_denial_or_factcheck" | "related_only" (only with "contradicts" or "context"), "states": "yes" | "no"}]}]}, one entry per claim.`;

export interface VerifySource {
  n: number;
  // Who published it, as the answer was told
  label: string | null;
  // What the answer was shown of it
  text: string;
}

/**
 * The verify call's input: the claims, then the numbered sources, each with the text the answer
 * saw. When the instruction and all of it would be over `maxTokens` (estimated by `estimate`),
 * every source is cut to the same shorter length, at least VERIFY_SOURCE_MIN_CHARS; the
 * last sources are left out when even that is over. null when not one source fits.
 */
export function verifyInput(
  claims: CheckedClaim[],
  sources: VerifySource[],
  estimate: (text: string) => number,
  maxTokens: number = VERIFY_INPUT_MAX_TOKENS
): { input: string; sources: number; cutTo: number | null } | null {
  const head = `CLAIMS:\n${claims.map((c) => `[${c.id}] rated ${verdictOf(c)}: "${c.text.replace(/\s+/g, " ").trim().slice(0, 400)}"`).join("\n")}\n\nSOURCES:\n`;
  const clean = sources.map((s) => ({ ...s, text: s.text.replace(/\s+/g, " ").trim() })).filter((s) => s.text !== "");
  const render = (list: VerifySource[], cut: number | null) =>
    head + list.map((s) => `[${s.n}]${s.label ? ` ${s.label}:` : ""} ${cut !== null && s.text.length > cut ? s.text.slice(0, cut) : s.text}`).join("\n");
  const fits = (text: string) => estimate(VERIFY_INSTRUCTION + text) <= maxTokens;
  for (let count = clean.length; count > 0; count--) {
    const list = clean.slice(0, count);
    if (fits(render(list, null))) return { input: render(list, null), sources: count, cutTo: null };
    const longest = Math.max(...list.map((s) => s.text.length));
    for (let cut = longest - 50; cut >= VERIFY_SOURCE_MIN_CHARS; cut -= 50) {
      if (fits(render(list, cut))) return { input: render(list, cut), sources: count, cutTo: cut };
    }
  }
  return null;
}

/**
 * The models the verify call may go to, in order: `preferred` unless it gave the answer, else
 * `afterPreferred` first (when it answered, the next choice is the model with room for the
 * output, not one with a small per-minute output limit), then the other `models` in their order,
 * never the answering model, nor one in `skipped` (a model the answer's prompt skipped). The call
 * goes to the first one usable.
 */
export function verifyModelOrder(models: string[], answeredModel: string, preferred: string, skipped: string[] = [], afterPreferred: string | null = null): string[] {
  const usable = (m: string) => m !== answeredModel && !skipped.includes(m);
  const first = answeredModel === preferred && afterPreferred ? [afterPreferred] : [preferred];
  return [...new Set([...first, ...models])].filter(usable);
}

export interface PreparedCheck {
  claims: CheckedClaim[];
  // Every part listed, the claims it belongs to, and why it failed (null: it passed).
  // `misquoted`: it failed on its quotes themselves (one not in its source word for word, one
  // naming no numbered source, or too many), not merely for having none or the verifier's no
  parts: Array<{ part: QuotedPart; owners: string[]; failed: string | null; misquoted: boolean }>;
  // Quotes accepted under another source's number than the one they named (see fragmentFailure)
  corrections?: SourceCorrection[];
}

/** The ids a part belongs to: its own claim's when that is one of the checked ones, else every one */
function ownersOf(part: { claim: string | null }, claims: CheckedClaim[]): string[] {
  const own = claims.find((c) => part.claim !== null && c.id.toLowerCase() === part.claim.toLowerCase());
  return own ? [own.id] : claims.map((c) => c.id);
}

/** Why a piece of quoted text fails, or null when it passes (see quoteInSource) */
// A quote accepted under another source's number than the one it named (see fragmentFailure)
export interface SourceCorrection {
  part: string;
  from: number;
  to: number;
}

/**
 * The numbered source a quote is in, word for word (see quoteInSource): the first of the sources
 * it names (`named`) that holds it, else the first other source in `allSources` that does (a wrong
 * source number, corrected), else null.
 */
export function quoteSourceOf(quote: string, named: number[], allSources: number[], sourceTexts: (n: number) => string[]): number | null {
  const own = named.find((n) => quoteInSource(quote, sourceTexts(n)));
  if (own !== undefined) return own;
  return allSources.find((n) => !named.includes(n) && quoteInSource(quote, sourceTexts(n))) ?? null;
}

/**
 * Why a piece of quoted text fails, or null when it passes (see quoteInSource). A piece that
 * names a source it is not in, but is word for word in another numbered source the answer saw
 * (`allSources`), is accepted under that source's number: the piece is changed to name it, and
 * the change is returned to be logged.
 */
function fragmentFailure(part: QuotedPart, piece: QuoteFragment, sourceTexts: (n: number) => string[], allSources: number[]): { why: string | null; corrected: SourceCorrection | null } {
  if (piece.source === null) return { why: `part "${part.part}" names no numbered source for its quote`, corrected: null };
  const found = quoteSourceOf(capQuote(piece.text), [piece.source], allSources, sourceTexts);
  if (found !== null) {
    const corrected = found === piece.source ? null : { part: part.part, from: piece.source, to: found };
    piece.source = found;
    return { why: null, corrected };
  }
  return {
    why: sourceTexts(piece.source).length === 0 ? `part "${part.part}" names no numbered source for its quote` : `a quote for part "${part.part}" is not in source [${piece.source}] word for word`,
    corrected: null,
  };
}

/**
 * The checks made in code on each part the verifier listed: it has one to MAX_QUOTES_PER_PART
 * pieces of quoted text, each piece on its own is in its numbered source's text word for word
 * (see quoteInSource), with at least QUOTE_MIN_WORDS words and cut to QUOTE_MAX_WORDS, and the
 * verifier said "yes" to it. `sourceTexts` gives a source's texts by its number (none: not a
 * numbered source).
 */
export function prepareCheck(claims: CheckedClaim[], parts: QuotedPart[], sourceTexts: (n: number) => string[], allSources: number[] = []): PreparedCheck {
  const corrections: SourceCorrection[] = [];
  const rows: PreparedCheck["parts"] = parts.map((given) => {
    // Its own copy of the pieces, so a corrected source number stays with the part
    const part: QuotedPart = { ...given, quote: undefined, quotes: fragmentsOf(given).map((piece) => ({ ...piece })) };
    const pieces = part.quotes ?? [];
    let quoteFailure: string | null = null;
    if (pieces.length > MAX_QUOTES_PER_PART) {
      quoteFailure = `part "${part.part}" has ${pieces.length} quotes, more than ${MAX_QUOTES_PER_PART}`;
    } else {
      for (const piece of pieces) {
        const checked = fragmentFailure(part, piece, sourceTexts, allSources);
        if (checked.corrected) corrections.push(checked.corrected);
        if (checked.why !== null) {
          quoteFailure = checked.why;
          break;
        }
      }
    }
    const failed =
      pieces.length === 0
        ? `part "${part.part}" has no quote`
        : quoteFailure ?? (part.states === true ? null : `the verifier said its quotes do not state part "${part.part}"`);
    return { part, owners: ownersOf(part, claims), failed, misquoted: quoteFailure !== null };
  });
  return { claims, parts: rows, corrections };
}

// How the verify call went: who answered it, or why it failed (no answer is then used)
export type VerifyOutcome = { kind: "answered"; who: string } | { kind: "failed"; why: string; who: string | null };

export interface BackupCheckResult {
  tier: string;
  model: string;
  // The model that made the verify call, when one was called
  verifier: string | null;
  // Every claim checked, in order, its verdict, and whether it passed
  claims: Array<{ id: string; text: string; verdict: CheckedVerdict; parts: number; ok: boolean; why: string | null }>;
  // Whether every claim checked passed
  allOk: boolean;
}

// The time-match rule for the check (see server/timeMatch.ts), when it applies to the post: its
// day, and whether a numbered source is about the post's time
export interface BackupTimeCheck {
  postDay: string;
  sameTime: (n: number) => boolean;
}

const elementList = (missing: ClaimElement[]) =>
  missing.map((e) => (e.kind === "name" || e.kind === "number" || e.kind === "quantifier" ? `${e.kind} "${e.text}"` : e.kind)).join(", ");

type Row = PreparedCheck["parts"][number];

// The numbered sources quoted in these parts
const quotedSourcesOf = (rows: Row[]) => [...new Set(rows.flatMap((row) => fragmentsOf(row.part).map((f) => f.source).filter((n): n is number => n !== null)))];

const timeFailure = (rows: Row[], time: BackupTimeCheck | null): string | null => {
  if (!time) return null;
  const quoted = quotedSourcesOf(rows);
  return quoted.some((n) => time.sameTime(n)) ? null : `no source quoted for it (${quoted.map((n) => `[${n}]`).join(", ")}) is about the post's time (${time.postDay})`;
};

/**
 * Why a Supported claim is not shown, or null: every part listed for it passed and its quotes
 * state it, every element of the claim is in a part of the pool of parts whose quotes state them,
 * and (with `time`) a source quoted for it is about the post's time.
 */
function supportedFailure(claim: CheckedClaim, prepared: PreparedCheck, owned: Row[], elements: ClaimElement[], kindOf: (p: QuotedPart) => PartShows, time: BackupTimeCheck | null): string | null {
  const passing = prepared.parts.filter((row) => row.failed === null && kindOf(row.part) === "states");
  const missing = elements.filter((e) => !passing.some((p) => e.covers(p.part.part)));
  const relevant = passing.filter((row) => row.owners.includes(claim.id) || elements.some((e) => e.covers(row.part.part)));
  const wrongKind = owned.find((o) => o.failed === null && kindOf(o.part) !== "states");
  return (
    owned.find((o) => o.failed !== null)?.failed ??
    (wrongKind
      ? `the verifier said the quotes for part "${wrongKind.part.part}" ${kindOf(wrongKind.part) === "contradicts" ? "contradict it" : "give context it leaves out"}, which does not show Supported`
      : passing.length === 0
      ? "no part was listed with a quote"
      : owned.length === 0 && elements.length === 0
      ? "no part was listed for it, and it has no name, number or condition the other parts could show"
      : missing.length > 0
      ? `no part shown by a quote states its ${elementList(missing)}`
      : timeFailure(relevant, time))
  );
}

/**
 * Why a Contradicted or Misleading claim is not shown, or null. A false claim's parts are often
 * stated by no source, so a part with no quote, or one the verifier said no to, is only not
 * shown; but a part whose quote is not in its source word for word fails the claim. The claim
 * is shown when a part whose quotes contradict it (Contradicted) or give the context it leaves
 * out (Misleading) passed, is listed for it or carries one of its elements, carries one of its
 * elements when it has any (so the contradiction is about this claim), and (with `time`) quotes
 * a source about the post's time.
 */
function refutedFailure(
  claim: CheckedClaim,
  verdict: "Contradicted" | "Misleading",
  prepared: PreparedCheck,
  owned: Row[],
  elements: ClaimElement[],
  kindOf: (p: QuotedPart) => PartShows,
  time: BackupTimeCheck | null
): string | null {
  const misquoted = owned.find((o) => o.misquoted);
  if (misquoted) return misquoted.failed;
  const carries = (row: Row) => elements.some((e) => e.covers(row.part.part));
  const ofKind = prepared.parts.filter(
    (row) => row.failed === null && RESTS_ON[verdict].includes(kindOf(row.part)) && (row.owners.includes(claim.id) || carries(row)) && (elements.length === 0 || carries(row))
  );
  // Only a quote that says the opposite, or an official denial or fact-check whose quotes carry a
  // denial or rating word (see hasDenialWord), shows it
  const restsOn = ofKind.filter(
    (row) => row.part.relation && SHOWING_RELATIONS.includes(row.part.relation) && (row.part.relation !== "official_denial_or_factcheck" || fragmentsOf(row.part).some((f) => hasDenialWord(f.text)))
  );
  if (restsOn.length === 0) {
    if (ofKind.length > 0) {
      const first = ofKind[0].part;
      return first.relation === "official_denial_or_factcheck"
        ? `the quotes for part "${first.part}" are given as an official denial or fact-check, but none says the claim is false (no denial or rating word): they only restate it`
        : `the quotes for part "${first.part}" are ${first.relation === "related_only" ? "only related to it" : "given no relation"}, neither the opposite of it nor an official denial or fact-check`;
    }
    return verdict === "Contradicted"
      ? "no part about it is contradicted by a quote word for word from a source"
      : "no part about it is given missing context by a quote word for word from a source";
  }
  return timeFailure(restsOn, time);
}

/**
 * The result, from the verify call and the checks in code. A failed verify call fails every
 * claim. Every part that passed (its quotes are in their sources and the verifier said yes)
 * goes into one pool for the whole answer. A Supported claim passes when no part listed for it
 * failed, every element of it (see claimElements) is in a part of the pool whose quotes state it,
 * whichever claim that part was listed under (a sub-claim of the overall claim is shown by the
 * overall claim's parts), and, when `time` is given, a source quoted for it is about the post's
 * time; one with no part of its own and nothing to check is not shown (see supportedFailure).
 * A Contradicted or Misleading claim needs one part about it whose quotes contradict it or give
 * the missing context, and no misquoted part (see refutedFailure).
 */
export function finishCheck(tier: string, model: string, prepared: PreparedCheck, verify: VerifyOutcome, time: BackupTimeCheck | null = null): BackupCheckResult {
  const { claims } = prepared;
  if (verify.kind === "failed") {
    const why = `the verify call failed (${verify.why})`;
    return { tier, model, verifier: verify.who, claims: claims.map((c) => ({ id: c.id, text: c.text, verdict: verdictOf(c), parts: 0, ok: false, why })), allOk: false };
  }
  const kindOf = (part: QuotedPart): PartShows => part.shows ?? "states";
  const rows = claims.map((claim) => {
    const verdict = verdictOf(claim);
    const owned = prepared.parts.filter((row) => row.owners.includes(claim.id));
    const elements = claimElements(claim.text);
    const why = verdict === "Supported" ? supportedFailure(claim, prepared, owned, elements, kindOf, time) : refutedFailure(claim, verdict, prepared, owned, elements, kindOf, time);
    return { id: claim.id, text: claim.text, verdict, parts: owned.length, ok: why === null, why };
  });
  return { tier, model, verifier: verify.who, claims: rows, allOk: rows.every((r) => r.ok) };
}

/**
 * The claims a backup answer rates Supported, Contradicted or Misleading, each with that verdict:
 * the overall claim, each atomic claim, and each video claim rated Supported (a backup model's
 * Contradicted or Misleading on a video claim is never kept, so it is not checked).
 * `videoClaimText` gives a video claim's text by its id.
 */
export function checkedClaims(parsed: any, overallText: string, videoClaimText: (id: string) => string | null): CheckedClaim[] {
  const claims: CheckedClaim[] = [];
  const overall = parsed?.overall_verdict?.verdict_label;
  if (isChecked(overall) && overallText.trim()) claims.push({ id: OVERALL_CLAIM_ID, text: overallText, verdict: overall });
  (Array.isArray(parsed?.atomic_claims) ? parsed.atomic_claims : []).forEach((a: any, i: number) => {
    if (!isChecked(a?.verdict) || typeof a?.claim_text !== "string" || !a.claim_text.trim()) return;
    claims.push({ id: typeof a.claim_id === "string" && a.claim_id.trim() ? a.claim_id.trim() : `c${i + 1}`, text: a.claim_text, verdict: a.verdict });
  });
  for (const v of Array.isArray(parsed?.video_claims) ? parsed.video_claims : []) {
    if (v?.verdict !== "Supported" || typeof v?.claim_id !== "string") continue;
    const id = v.claim_id.trim().toUpperCase();
    const text = videoClaimText(id);
    if (text) claims.push({ id, text, verdict: "Supported" });
  }
  return claims;
}

/**
 * The answer with each claim that failed made Unverified: an atomic claim or a video claim gets
 * the verdict "Unverified" and the notice for the verdict it had before its reasoning. The
 * overall verdict is left to the response's rules (see overallFailure and server.ts), which show
 * the notice as the reason it changed.
 */
export function applyToAnswer(parsed: any, result: BackupCheckResult): void {
  const failed = new Map(result.claims.filter((c) => !c.ok).map((c) => [c.id.toLowerCase(), c.verdict]));
  const mark = (entry: any) => {
    entry.reasoning = `${backupNotice(entry.verdict)}${typeof entry.reasoning === "string" && entry.reasoning.trim() ? ` ${entry.reasoning.trim()}` : ""}`;
    entry.verdict = "Unverified";
  };
  (Array.isArray(parsed?.atomic_claims) ? parsed.atomic_claims : []).forEach((a: any, i: number) => {
    const id = (typeof a?.claim_id === "string" && a.claim_id.trim() ? a.claim_id.trim() : `c${i + 1}`).toLowerCase();
    if (isChecked(a?.verdict) && failed.get(id) === a.verdict) mark(a);
  });
  for (const v of Array.isArray(parsed?.video_claims) ? parsed.video_claims : []) {
    if (v?.verdict === "Supported" && typeof v?.claim_id === "string" && failed.get(v.claim_id.trim().toLowerCase()) === "Supported") mark(v);
  }
}

/**
 * Whether the overall verdict a backup answer gave falls to Unverified by the check, and the
 * claims that failed for it: when the overall verdict is one the check covers and the overall
 * claim, or any claim given the same verdict, was not shown. null when it stands.
 */
export function overallFailure(result: BackupCheckResult | null, overallVerdict: string): { verdict: CheckedVerdict; notice: string; failed: BackupCheckResult["claims"] } | null {
  if (!result || !isChecked(overallVerdict)) return null;
  const failed = result.claims.filter((c) => !c.ok && (c.id === OVERALL_CLAIM_ID || c.verdict === overallVerdict));
  return failed.length > 0 ? { verdict: overallVerdict, notice: backupNotice(overallVerdict), failed } : null;
}

// Characters of each quote shown in the log
export const QUOTE_LOG_CHARS = 200;

/** The log lines for the parts the verifier listed: claim, what the quotes do, its yes or no, and how it fared */
export function describeParts(result: BackupCheckResult, prepared: PreparedCheck): string[] {
  const corrections = (prepared.corrections ?? []).map(
    (c) => `[Backup check] ${result.tier} | source corrected for part "${c.part.replace(/\s+/g, " ").slice(0, 70)}": the quote is not in [${c.from}] but is word for word in [${c.to}], so it counts under [${c.to}]`
  );
  return [...corrections, ...prepared.parts.map(
    (row) =>
      `[Backup check] ${result.tier} | part [${row.part.claim ?? "?"}] "${row.part.part.replace(/\s+/g, " ").slice(0, 70)}" | shows ${row.part.shows ?? "states"} | ` +
      `${(row.part.shows ?? "states") !== "states" ? `relation ${row.part.relation ?? "none"} | ` : ""}${row.part.states ? "yes" : "no"} | ` +
      `${fragmentsOf(row.part).map((f) => `[${f.source ?? "?"}] "${f.text.replace(/\s+/g, " ").slice(0, QUOTE_LOG_CHARS)}"`).join(" ; ") || "no quote"} | ` +
      `${row.failed === null ? "passed" : `failed: ${row.failed}`}`
  )];
}

/** The log line for one claim checked */
export function describeCheck(result: BackupCheckResult, row: BackupCheckResult["claims"][number]): string {
  return (
    `[Backup check] ${result.tier} | ${result.model} | ${row.id} ${row.verdict} "${row.text.replace(/\s+/g, " ").slice(0, 80)}" | parts ${row.parts} | ` +
    `${row.ok ? `passed (verify ${result.verifier})` : `failed: ${row.why}`}`
  );
}
