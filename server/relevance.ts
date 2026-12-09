// Whether a search result is about the event a claim describes, judged from its title and
// snippet against two lists the query writer gives (see writeSearchQuery in server.ts):
//   anchors      the names that pin the claim down (places, organisations, people), each in
//                English and as Hindi news writes it, flagged when the name is ambiguous
//   event words  what happened, as actions or objects, in both scripts, neutral words included
// A result is relevant when it has an event word and either an unambiguous anchor or two
// different ambiguous anchors (two spellings of one anchor count once). Without event words
// the anchor part alone decides. An event word that is only part of a name with an anchor in it
// does not count (see eventWordFound): a page about "Harbor Landing" in a city named Harbor is
// not about a landing there. Words are matched whole, without case, after NFC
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
  // Event words the model gave that were dropped: anchors, or words for people (for the log)
  dropped?: string[];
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

// A term as a pattern for every place it appears, whole words, whatever the case
const wordPattern = (term: string, flags: string) =>
  new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])${escapeRegExp(term.normalize("NFC").trim().replace(/\s+/g, " ")).replace(/ /g, "\\s+")}(?![\\p{L}\\p{M}\\p{N}])`, flags);

/**
 * Whether `text` has the event word somewhere other than in a name with an anchor in it: inside
 * the anchor itself ("Bay" in an anchor "Bay City"), or capitalized right next to it, with only a
 * space between ("Larkmoor Landing", "Crash Creek Larkmoor"). A lower-case word next to an
 * anchor ("larkmoor landing") and a capitalized one apart from it ("Landing in Larkmoor") count.
 */
export function eventWordFound(text: string, word: string, anchors: Anchor[]): boolean {
  if (!word.trim()) return false;
  const source = text.normalize("NFC");
  const spellings = anchors.flatMap((a) => [a.en, a.hi]).filter((x): x is string => Boolean(x && x.trim()));
  const anchorSpans = spellings.flatMap((spelling) => [...source.matchAll(wordPattern(spelling, "giu"))].map((m) => [m.index as number, (m.index as number) + m[0].length]));
  for (const m of source.matchAll(wordPattern(word, "giu"))) {
    const start = m.index as number;
    const end = start + m[0].length;
    if (anchorSpans.some(([a, b]) => a <= start && end <= b)) continue;
    if (/^\p{Lu}/u.test(m[0])) {
      const nextToAnchor = anchorSpans.some(([a, b]) => (b <= start && /^[ \t]+$/.test(source.slice(b, start))) || (end <= a && /^[ \t]+$/.test(source.slice(end, a))));
      if (nextToAnchor) continue;
    }
    return true;
  }
  return false;
}

/** Whether a result with this title and snippet is about the claim's event (see the top of this file). */
export function isRelevantResult(source: { title?: unknown; snippet?: unknown }, terms: RelevanceTerms): boolean {
  const text = `${source.title ?? ""} ${source.snippet ?? ""}`;
  const found = terms.anchors.filter((anchor) => anchorFound(text, anchor));
  const anchorsOk = found.some((anchor) => !anchor.ambiguous) || found.filter((anchor) => anchor.ambiguous).length >= 2;
  if (!anchorsOk) return false;
  return terms.eventWords.length === 0 || terms.eventWords.some((word) => eventWordFound(text, word, terms.anchors));
}

/**
 * Whether a fact-checker's page is about the claim's event, judged from its title and the claim
 * it rates (when known) against the same anchors and event words, never from its snippet: a
 * fact-checker's snippet is often its list of other fact-checks, whose headlines name other
 * events in the same place. A page whose own title is about something else is not relevant.
 */
export function isRelevantFactCheckPage(page: { title?: unknown; ratedClaim?: unknown }, terms: RelevanceTerms): boolean {
  return [page.title, page.ratedClaim].some((text) => typeof text === "string" && text.trim() !== "" && isRelevantResult({ title: text }, terms));
}

// Words for people or roles. They say who, not what happened, so they are never event words.
const PEOPLE_WORDS = new Set(
  (
    "student students classmate classmates pupil pupils teacher teachers police policeman policemen cop cops officer officers " +
    "man men woman women people person persons child children kid kids boy boys girl girls victim victims resident residents " +
    "छात्र छात्रा छात्राएं छात्रों विद्यार्थी सहपाठी शिक्षक शिक्षिका अध्यापक पुलिस पुलिसकर्मी आदमी व्यक्ति युवक युवती महिला पुरुष " +
    "लोग लोगों बच्चा बच्चे बच्ची बच्चों लड़का लड़के लड़की"
  )
    .split(" ")
    .map(normalize)
);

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

  // Event words that are also anchors (in any spelling) or words for people are dropped
  const anchorSpellings = new Set(anchors.flatMap((a) => [a.en, a.hi]).filter((x): x is string => Boolean(x)).map(normalize));
  const eventWords: string[] = [];
  const dropped: string[] = [];
  for (const raw of Array.isArray(parsed?.event_words) ? parsed.event_words : []) {
    const word = cleanTerm(raw);
    if (!word) continue;
    const key = normalize(word);
    if (anchorSpellings.has(key) || PEOPLE_WORDS.has(key)) {
      dropped.push(word);
      continue;
    }
    if (!eventWords.some((w) => normalize(w) === key)) eventWords.push(word);
    if (eventWords.length >= MAX_EVENT_WORDS) break;
  }
  return { anchors, eventWords, dropped };
}

/** The anchors as one line for the log: "Salem / सलेम (ambiguous), Tamil Nadu / तमिलनाडु" */
export function describeAnchors(anchors: Anchor[]): string {
  return anchors.map((a) => `${[a.en, a.hi].filter(Boolean).join(" / ")}${a.ambiguous ? " (ambiguous)" : ""}`).join(", ") || "none";
}
