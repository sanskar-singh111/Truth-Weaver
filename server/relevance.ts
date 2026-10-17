// Whether a search result is about the event a claim describes, judged from its title and
// snippet against two lists the query writer gives (see writeSearchQuery in server.ts):
//   anchors      the names that pin the claim down (places, organisations, people), each in
//                English and as Hindi news writes it, flagged when the name is ambiguous
//   event words  what happened, as actions or objects, in both scripts, neutral words included
// A result is relevant when it has an event word and either an unambiguous anchor or two
// different ambiguous anchors (two spellings of one anchor count once). Without event words
// the anchor part alone decides. Words are matched whole, without case, after NFC
// normalization of both sides (Hindi letters such as ड़ have two encodings).

export interface Anchor {
  // The name in English letters, and as Hindi news writes it; at least one is set
  en: string | null;
  hi: string | null;
  // true when the name could mean different well-known places, people or organisations
  ambiguous: boolean;
}

export interface RelevanceTerms {
  anchors: Anchor[];
  eventWords: string[];
}

const MAX_ANCHORS = 6;
const MAX_EVENT_WORDS = 24;
const MAX_TERM_CHARS = 40;

/** NFC, lower case, runs of spaces as one: how both sides of a match are compared (the eval runner uses it too) */
export function normalize(text: string): string {
  return text.normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** True when `text` contains `term` as whole words: no letter, mark or digit right before or after it. */
export function containsWord(text: string, term: string): boolean {
  const needle = normalize(term);
  if (!needle) return false;
  const pattern = new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])${escapeRegExp(needle).replace(/ /g, "\\s+")}(?![\\p{L}\\p{M}\\p{N}])`, "u");
  return pattern.test(normalize(text));
}

function anchorFound(text: string, anchor: Anchor): boolean {
  return [anchor.en, anchor.hi].some((spelling) => Boolean(spelling) && containsWord(text, spelling as string));
}

/** Whether a result with this title and snippet is about the claim's event (see the top of this file). */
export function isRelevantResult(source: { title?: unknown; snippet?: unknown }, terms: RelevanceTerms): boolean {
  const text = `${source.title ?? ""} ${source.snippet ?? ""}`;
  const found = terms.anchors.filter((anchor) => anchorFound(text, anchor));
  const anchorsOk = found.some((anchor) => !anchor.ambiguous) || found.filter((anchor) => anchor.ambiguous).length >= 2;
  if (!anchorsOk) return false;
  return terms.eventWords.length === 0 || terms.eventWords.some((word) => containsWord(text, word));
}

// A term from the model: one line, no hashtag or @ sign, no quotation marks, not too long
function cleanTerm(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const term = value
    .replace(/(^|\s)[#@](?=[\p{L}\p{N}_])/gu, "$1")
    .replace(/["“”]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return term.length >= 2 && term.length <= MAX_TERM_CHARS ? term : null;
}

/**
 * The anchors and event words from the query writer's JSON (`anchors`: [{en, hi, ambiguous}],
 * `event_words`: [...]). null when there is no usable anchor: the caller then keeps the check
 * it had without them.
 */
export function readRelevanceTerms(parsed: any): RelevanceTerms | null {
  const anchors: Anchor[] = [];
  const seen = new Set<string>();
  for (const raw of Array.isArray(parsed?.anchors) ? parsed.anchors : []) {
    const en = cleanTerm(raw?.en);
    const hi = cleanTerm(raw?.hi);
    if (!en && !hi) continue;
    const key = normalize(en ?? hi ?? "");
    if (seen.has(key)) continue;
    seen.add(key);
    anchors.push({ en, hi, ambiguous: raw?.ambiguous === true });
    if (anchors.length >= MAX_ANCHORS) break;
  }
  if (anchors.length === 0) return null;

  const eventWords: string[] = [];
  for (const raw of Array.isArray(parsed?.event_words) ? parsed.event_words : []) {
    const word = cleanTerm(raw);
    if (word && !eventWords.some((w) => normalize(w) === normalize(word))) eventWords.push(word);
    if (eventWords.length >= MAX_EVENT_WORDS) break;
  }
  return { anchors, eventWords };
}

/** The anchors as one line for the log: "Salem / सलेम (ambiguous), Tamil Nadu / तमिलनाडु" */
export function describeAnchors(anchors: Anchor[]): string {
  return anchors.map((a) => `${[a.en, a.hi].filter(Boolean).join(" / ")}${a.ambiguous ? " (ambiguous)" : ""}`).join(", ") || "none";
}
