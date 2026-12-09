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
  return foundOutsideNames(text, wordPattern(word, "giu"), anchors);
}

/**
 * Whether a text is written in title case, as many fact-checkers' headlines are ("Photo of Jet
 * Crash in Florida"): at least four words of four letters or more, and most of them capitalized.
 * In a fact-checker's title a capital letter there does not mark a name, so an event word next to
 * an anchor still counts (see eventStemFound). Not used for other results: a hotel's or a shop's
 * page title is often in title case too ("Larkmoor Landing Suites - Book Now").
 */
export function isTitleCase(text: string): boolean {
  const words = text.match(/\p{L}{4,}/gu) ?? [];
  if (words.length < 4) return false;
  return words.filter((w) => /^\p{Lu}/u.test(w)).length >= words.length * 0.6;
}

// Whether `pattern` matches `text` somewhere other than in a name with an anchor in it (see
// eventWordFound); with `headline`, a title-case text's capitals are not read as names (see isTitleCase)
function foundOutsideNames(text: string, pattern: RegExp, anchors: Anchor[], headline = false): boolean {
  const source = text.normalize("NFC");
  const titleCase = headline && isTitleCase(source);
  const spellings = anchors.flatMap((a) => [a.en, a.hi]).filter((x): x is string => Boolean(x && x.trim()));
  const anchorSpans = spellings.flatMap((spelling) => [...source.matchAll(wordPattern(spelling, "giu"))].map((m) => [m.index as number, (m.index as number) + m[0].length]));
  for (const m of source.matchAll(pattern)) {
    const start = m.index as number;
    const end = start + m[0].length;
    if (anchorSpans.some(([a, b]) => a <= start && end <= b)) continue;
    if (!titleCase && /^\p{Lu}/u.test(m[0])) {
      const nextToAnchor = anchorSpans.some(([a, b]) => (b <= start && /^[ \t]+$/.test(source.slice(b, start))) || (end <= a && /^[ \t]+$/.test(source.slice(end, a))));
      if (nextToAnchor) continue;
    }
    return true;
  }
  return false;
}

/**
 * One English word as a pattern for its common forms: "crash", "crashed", "crashing" and "crashes"
 * all match each other, "plane" matches "planes" but not "plan" or "planned", and "dropped"
 * matches "drop". Words in other scripts, and words with digits, are matched as they are.
 */
export function stemPattern(word: string): string {
  const w = normalize(word);
  if (!/^[a-z]+$/.test(w)) return escapeRegExp(w);
  const undouble = (base: string) => (/([b-df-hj-km-np-rt-y])\1$/.test(base) ? base.slice(0, -1) : base);
  // A base that ends in y: fly, flies, flied, flying
  const yForms = (base: string) => `${base.slice(0, -1)}(?:y|ys|ies|ied|ying|yed)`;
  if (/(ies|ied)$/.test(w) && w.length >= 5) return yForms(`${w.slice(0, -3)}y`);
  // A form with -ing or -ed: the base may have lost an "e" (collided, collide) or doubled its last letter (dropped)
  const suffixed = w.length >= 6 && w.endsWith("ing") ? w.slice(0, -3) : w.length >= 5 && w.endsWith("ed") ? w.slice(0, -2) : null;
  const anyForm = (base: string) => `${base}(?:${base.slice(-1)}?(?:ed|ing)|e|es|ed|ing|s)?`;
  if (suffixed) return anyForm(undouble(suffixed));
  let base = w;
  if (/(s|x|z|ch|sh)es$/.test(base)) base = base.slice(0, -2);
  else if (base.length >= 5 && base.endsWith("s") && !/(ss|us|is)$/.test(base)) base = base.slice(0, -1);
  if (base.endsWith("y") && base.length >= 4 && !/[aeiou]y$/.test(base)) return yForms(base);
  // A word that ends in e keeps it, so "plane" does not match "plan" or "planned"
  if (base.length >= 4 && base.endsWith("e")) return `${base.slice(0, -1)}(?:e|es|ed|ing)`;
  return `${base}(?:${base.slice(-1)}?(?:ed|ing)|es|ed|ing|s)?`;
}

/**
 * Like eventWordFound, with each English word matched by its stem (see stemPattern). With
 * `headline` (a fact-checker's title or rated claim), a title-case text's capitals are not read as
 * names: "Photo of Jet Crash" counts "Crash" next to an anchor "Jet" (see isTitleCase).
 */
export function eventStemFound(text: string, word: string, anchors: Anchor[], headline = false): boolean {
  const words = normalize(word).split(" ").filter(Boolean);
  if (words.length === 0) return false;
  const pattern = new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])${words.map(stemPattern).join("\\s+")}(?![\\p{L}\\p{M}\\p{N}])`, "giu");
  return foundOutsideNames(text, pattern, anchors, headline);
}

export const MONTH_NAMES_EN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const MONTHS_EN = MONTH_NAMES_EN.map((m) => m.toLowerCase());
const MONTHS_HI = ["जनवरी", "फरवरी", "मार्च", "अप्रैल", "मई", "जून", "जुलाई", "अगस्त", "सितंबर", "अक्टूबर", "नवंबर", "दिसंबर"];
// Short English names that are not also everyday words ("may", "march" are matched only in full)
const MONTHS_SHORT: Array<string | null> = ["jan", "feb", null, "apr", null, "jun", "jul", "aug", "sept|sep", "oct", "nov", "dec"];

export interface PostMonth {
  // 0 for January
  month: number;
  year: number;
}

/** The month and year of a post's date ("2026-11-01 14:05 UTC" or "2026-11-01"), or null */
export function postMonthOf(publishedDate: string | null | undefined): PostMonth | null {
  const match = publishedDate?.match(/^(\d{4})-(\d{2})-/);
  if (!match) return null;
  const month = Number(match[2]) - 1;
  return month >= 0 && month <= 11 ? { month, year: Number(match[1]) } : null;
}

/** Whether `text` names the post's month (in English, in full or short, or in Hindi) and its year, as whole words */
export function monthYearFound(text: string, when: PostMonth): boolean {
  const year = new RegExp(`(?<![\\p{N}])${when.year}(?![\\p{N}])`, "u");
  if (!year.test(text)) return false;
  const names = [MONTHS_EN[when.month], MONTHS_HI[when.month], ...(MONTHS_SHORT[when.month]?.split("|") ?? [])];
  return names.some((name) => containsWord(text, name) || (/^[a-z]+$/.test(name) && new RegExp(`(?<![\\p{L}])${name}\\.`, "iu").test(text)));
}

// Words that name a kind of place, not a place: one alone does not pin a place down
const GENERIC_PLACE_WORDS = new Set(
  "north south east west new old upper lower greater central county city state district village town park port mount lake river beach street road bay island valley hill hills saint st pradesh nagar province region".split(" ")
);
// Words that begin a place's name ("New Delhi", "West Palm Beach", "Los Angeles") and words that
// end one ("Palm Beach", "Uttar Pradesh", "Jefferson County"): kept with the word they belong to
const PLACE_PREFIXES = new Set("new north south east west upper lower greater central old san santa los las el la le al port fort saint st mount mt lake".split(" "));
const PLACE_SUFFIXES = new Set("county city state district village town park beach bay island islands valley hill hills river lake street road pradesh nagar province region heights springs falls".split(" "));
const DIRECTION_PREFIXES = new Set("north south east west upper lower greater central".split(" "));
const ADMIN_SUFFIXES = new Set("county city state district province region".split(" "));

/**
 * A place's name with the shorter forms a report may use: without a leading direction ("West
 * Palm Beach" is also "Palm Beach") or a trailing administrative word ("Palm Beach County" is also
 * "Palm Beach"), each kept only while it has two words or more.
 */
export function placeNameForms(name: string): string[] {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const forms = [words.join(" ")];
  if (words.length >= 3 && DIRECTION_PREFIXES.has(normalize(words[0]))) forms.push(words.slice(1).join(" "));
  if (words.length >= 3 && ADMIN_SUFFIXES.has(normalize(words[words.length - 1]))) forms.push(words.slice(0, -1).join(" "));
  return [...new Set(forms)];
}

/**
 * The place names in a run of text, each as one phrase: capitalized words joined with the words
 * that begin or end a name ("New Delhi", "Palm Beach", "Uttar Pradesh"); two names side by side
 * ("Greenacres Florida") stay two. A word for a kind of place alone ("Beach") is no name.
 */
export function placeNamesIn(text: string): string[] {
  const names: string[] = [];
  let current: string[] = [];
  let hasCore = false;
  const flush = () => {
    if (hasCore) names.push(current.join(" "));
    current = [];
    hasCore = false;
  };
  for (const word of text.split(/[^\p{L}\p{M}\p{N}'.-]+/u).filter(Boolean)) {
    const key = normalize(word).replace(/\.$/, "");
    if (!/^\p{Lu}/u.test(word)) {
      flush();
      continue;
    }
    if (PLACE_SUFFIXES.has(key) && hasCore) {
      current.push(word);
    } else if (PLACE_PREFIXES.has(key)) {
      if (hasCore) flush();
      current.push(word);
    } else {
      if (hasCore) flush();
      current.push(word);
      hasCore = true;
    }
  }
  flush();
  return names;
}

/**
 * The places the post names: those in the query writer's English neutral query (anchors first,
 * then what happened) that the post's own text also has, each as one phrase (see placeNamesIn),
 * and the unambiguous anchors with their shorter forms (see placeNameForms). An event word, a
 * month name, a word for people, or a word for a kind of place alone is never one.
 */
export function postPlaceTerms(neutralQuery: string | null | undefined, postText: string | null | undefined, terms: RelevanceTerms): string[] {
  const places: string[] = [];
  const add = (place: string) => {
    if (!places.some((p) => normalize(p) === normalize(place))) places.push(place);
  };
  const usable = (name: string) => {
    const key = normalize(name);
    if (key.length < 3 || GENERIC_PLACE_WORDS.has(key) || MONTHS_EN.includes(key) || PEOPLE_WORDS.has(key)) return false;
    return !terms.eventWords.some((event) => eventStemFound(name, event, []));
  };
  if (neutralQuery && postText) {
    for (const name of placeNamesIn(neutralQuery)) {
      if (usable(name) && containsWord(postText, name)) add(name);
    }
  }
  for (const anchor of terms.anchors) {
    if (anchor.ambiguous) continue;
    for (const spelling of [anchor.en, anchor.hi]) {
      if (spelling) for (const form of placeNameForms(spelling)) if (usable(form)) add(form);
    }
  }
  return places;
}

/** Whether a result with this title and snippet is about the claim's event (see the top of this file). */
export function isRelevantResult(source: { title?: unknown; snippet?: unknown }, terms: RelevanceTerms): boolean {
  const text = `${source.title ?? ""} ${source.snippet ?? ""}`;
  const found = terms.anchors.filter((anchor) => anchorFound(text, anchor));
  const anchorsOk = found.some((anchor) => !anchor.ambiguous) || found.filter((anchor) => anchor.ambiguous).length >= 2;
  if (!anchorsOk) return false;
  return terms.eventWords.length === 0 || terms.eventWords.some((word) => eventWordFound(text, word, terms.anchors));
}

/** What pins a post's event down besides its anchors: the places it names and its month and year */
export interface PostWhereWhen {
  places?: string[];
  month?: PostMonth | null;
}

// One text (a title, a snippet, a rated claim) under the strict rule: an event word by its stem,
// and an anchor, a place the post names or the post's month and year. A place alone never counts.
function strictlyAboutEvent(value: unknown, terms: RelevanceTerms, post: PostWhereWhen, headline = false): boolean {
  if (typeof value !== "string" || value.trim() === "") return false;
  const text = value;
  const eventOk = terms.eventWords.length === 0 || terms.eventWords.some((word) => eventStemFound(text, word, terms.anchors, headline));
  if (!eventOk) return false;
  const found = terms.anchors.filter((anchor) => anchorFound(text, anchor));
  const anchorsOk = found.some((anchor) => !anchor.ambiguous) || found.filter((anchor) => anchor.ambiguous).length >= 2;
  return anchorsOk || (post.places ?? []).some((place) => containsWord(text, place)) || (post.month ? monthYearFound(text, post.month) : false);
}

/**
 * Whether a fact-checker's page is about the claim's event, judged from its title and the claim
 * it rates (when known), never from its snippet: a fact-checker's snippet is often its list of
 * other fact-checks, whose headlines name other events in the same place. One of the two must have
 * an event word, matched by its stem ("crashing" matches "crashed"), and pin the event down: an
 * anchor (as in isRelevantResult), a place the post names (see postPlaceTerms), or the post's
 * month and year. A page whose own title is about something else is not relevant, and a page
 * about the same event that names the county rather than the town comes in by its date.
 */
export function isRelevantFactCheckPage(page: { title?: unknown; ratedClaim?: unknown }, terms: RelevanceTerms, post: PostWhereWhen = {}): boolean {
  return [page.title, page.ratedClaim].some((text) => strictlyAboutEvent(text, terms, post, true));
}

/**
 * Whether a result of a news search (searched by place and event within days of the post) is
 * about the claim's event: its title, or one sentence of its snippet, on its own, under the same
 * rule as a fact-checker's title (see isRelevantFactCheckPage). A place's name in one part and a
 * common event word in another does not count: "military bases" near a flat to rent in the town,
 * or a research vehicle's seafloor "landing" in a long page that names the state elsewhere.
 */
export function isRelevantNewsResult(result: { title?: unknown; snippet?: unknown }, terms: RelevanceTerms, post: PostWhereWhen = {}): boolean {
  return [result.title, ...snippetSentences(result.snippet)].some((text) => strictlyAboutEvent(text, terms, post));
}

// A snippet's sentences and lines: split after . ! ? or the Hindi danda before a space, and at
// line breaks, list bullets and headings; a short piece after an abbreviation ("U.S.", "Jan.")
// stays with the sentence it belongs to only when it starts in lower case or with a digit
export function snippetSentences(snippet: unknown): string[] {
  if (typeof snippet !== "string") return [];
  const pieces = snippet.split(/\n+|\s+[-*•#]+\s+|(?<=[.!?।])\s+(?=[\p{Lu}\p{Lo}"“'‘(\[])/u);
  return pieces.map((piece) => piece.trim()).filter(Boolean);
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
