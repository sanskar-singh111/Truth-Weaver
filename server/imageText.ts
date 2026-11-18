// The text read in an uploaded image sent with no claim, line by line, with what each line is
// (a post's author, its text, a fact-check card's publisher or rating...): how it is read from
// the notes model's answer, given to the claim picker, and who says what in it. A screenshot of a
// post means "this account posted it", and a fact-check card means "this fact-checker rated it":
// each is a claim of its own, made here in code so it never depends on the picker (see
// whoSaysWhatClaims). server.ts does the calls.

import { cleanNoteText } from "./noteRedact";
import { classifySourceType, FACT_CHECK_DOMAINS } from "./sourceType";
import { factCheckerTied, ratedClaimCore, reportsFactCheckRating } from "./evidenceRule";
import { groupVideoClaims, type TranscriptSegment, type VideoClaim } from "./videoSpeech";
import { rankClaims } from "./claimRank";

export const IMAGE_TEXT_ROLES = [
  "post_author",
  "post_text",
  "post_date",
  "fact_check_publisher",
  "fact_check_claim",
  "fact_check_rating",
  "headline",
  "outlet",
  "date",
  "caption",
  "other",
] as const;
export type ImageTextRole = (typeof IMAGE_TEXT_ROLES)[number];

// How a line's role is named to the claim picker and in the report
export const IMAGE_TEXT_ROLE_LABEL: Record<ImageTextRole, string> = {
  post_author: "post's author",
  post_text: "post's text",
  post_date: "post's date",
  fact_check_publisher: "fact-checker",
  fact_check_claim: "claim the fact-check rates",
  fact_check_rating: "fact-check rating",
  headline: "headline",
  outlet: "outlet or site",
  date: "date",
  caption: "caption",
  other: "other text",
};

// Lines read at most, and the longest a line may be
export const IMAGE_TEXT_MAX_LINES = 40;
export const IMAGE_TEXT_LINE_MAX_CHARS = 300;

/**
 * The "text_lines" of the notes model's answer that can be used, in reading order: each with a
 * known role (an unknown one is "other") and text left after personal details are removed (see
 * cleanNoteText). Repeated lines are kept once.
 */
export function readImageTextLines(value: unknown): TranscriptSegment[] {
  const lines: TranscriptSegment[] = [];
  const seen = new Set<string>();
  for (const entry of Array.isArray(value) ? value : []) {
    if (lines.length >= IMAGE_TEXT_MAX_LINES) break;
    const text = cleanNoteText(entry?.text, IMAGE_TEXT_LINE_MAX_CHARS);
    if (!text || !/[\p{L}\p{N}]/u.test(text)) continue;
    const role: ImageTextRole = (IMAGE_TEXT_ROLES as readonly string[]).includes(entry?.role) ? entry.role : "other";
    const key = `${role}|${text.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    // An image has no times: every line is at 0
    lines.push({ start: 0, end: 0, text, role });
  }
  return lines;
}

const roleLabel = (role: string | undefined) => IMAGE_TEXT_ROLE_LABEL[(role ?? "other") as ImageTextRole] ?? IMAGE_TEXT_ROLE_LABEL.other;

/** The lines as numbered lines for a model, each with its role: "[3] (post's text) text" */
export function imageTextForModel(lines: TranscriptSegment[], maxChars: number): string {
  const out: string[] = [];
  let used = 0;
  for (const [i, line] of lines.entries()) {
    const text = `[${i}] (${roleLabel(line.role)}) ${line.text}`;
    if (used + text.length + 1 > maxChars) break;
    out.push(text);
    used += text.length + 1;
  }
  return out.join("\n");
}

/** Where a claim's line is, for a prompt or a log: "the post's text (line 3)" */
export function imageLinePlace(line: TranscriptSegment | undefined, index: number): string {
  return `the ${roleLabel(line?.role)} (line ${index})`;
}

// ------------------------------------------------------------------------------
// Fact-check cards
// ------------------------------------------------------------------------------

// Parts of a fact-checker's address that do not name it
const ADDRESS_PARTS = new Set(["www", "com", "org", "net", "in", "co", "gov", "nic", "info", "uk", "es", "no", "media", "factcheck", "fact-check"]);

/**
 * The names that identify each fact-checker on a list of addresses (FACT_CHECK_DOMAINS), from its address: the parts
 * of its host that name it, hyphens taken out ("altnews.in" gives "altnews", "factcheck.afp.com"
 * gives "afp", "hoax-slayer.net" gives "hoaxslayer"). A host that is only a generic word
 * ("factcheck.org") gives none.
 */
export function factCheckerKeys(domains: string[]): string[] {
  return [...new Set(domains.flatMap((domain) => domain.toLowerCase().split(".").filter((part) => part.length >= 3 && !ADDRESS_PARTS.has(part)).map((part) => part.replace(/-/g, ""))))];
}
export const FACT_CHECKER_KEYS = factCheckerKeys(FACT_CHECK_DOMAINS);

const tokensOf = (text: string) => text.normalize("NFKC").toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);
const FACT_CHECK_WORDS = /^(factcheck|factchecker|factchecking)$/;

/**
 * Whether a line names a fact-checker on FACT_CHECK_DOMAINS, written out or as a handle: a name
 * of six or more letters anywhere in it ("Alt News", "@AltNews", "boomlive.in"); a shorter one
 * only as a whole word next to "fact check" or as a handle ending in it ("PIB FACT CHECK",
 * "@PIBFactCheck", "t.me/PIB_FactCheck"), so a short name inside another word does not count.
 */
export function namesFactChecker(text: string, keys: string[] = FACT_CHECKER_KEYS): boolean {
  const tokens = tokensOf(text);
  const squashed = tokens.join("");
  const saysFactCheck = /factcheck/.test(squashed);
  return keys.some((key) => {
    if (key.length >= 6) return squashed.includes(key);
    return tokens.some((t) => t === key && saysFactCheck) || tokens.some((t) => t.startsWith(key) && FACT_CHECK_WORDS.test(t.slice(key.length)));
  });
}

/**
 * A handle's or link's account name split into words: "X@ValleyFacts" gives "Valley Facts",
 * "t.me/HPB_FactCheck" and "@HPBFactCheck" give "HPB Fact Check". null when the text holds no
 * handle or link.
 */
export function handleName(text: string): string | null {
  const handle = text.match(/@([A-Za-z0-9_]{2,})/)?.[1] ?? (text.includes("/") ? text.split("/").filter(Boolean).pop()?.match(/^[A-Za-z0-9_]{2,}$/)?.[0] : undefined);
  if (!handle) return null;
  const words = handle
    .split(/_+/)
    .flatMap((part) => part.match(/[A-Z]+(?=[A-Z][a-z])|[A-Z]?[a-z]+|[A-Z]+|\d+/g) ?? [part])
    .filter(Boolean);
  return words.length > 0 ? words.join(" ") : null;
}

/**
 * The fact-checker a publisher line names, as a name the tie can match (see factCheckerTied): a
 * handle or link becomes its account's name in words when that names a fact-checker on the
 * list ("X@HPBFactCheck" gives "HPB Fact Check"); any other line is kept as written.
 */
export function factCheckerName(text: string, keys: string[] = FACT_CHECKER_KEYS): string {
  const name = handleName(text);
  return name && namesFactChecker(name, keys) ? name : text;
}

/**
 * The site of the fact-checker a name stands for, when exactly one on the list matches it (see
 * namesFactChecker): "PIB Fact Check" gives "factcheck.pib.gov.in", "Alt News" gives
 * "altnews.in". null for a fact-checker not on the list, or a name that fits more than one.
 */
export function factCheckerDomain(name: string, domains: string[] = FACT_CHECK_DOMAINS): string | null {
  const matching = domains.filter((domain) => {
    const keys = factCheckerKeys([domain]);
    return keys.length > 0 && namesFactChecker(name, keys);
  });
  return matching.length === 1 ? matching[0] : null;
}

// Words a search query does without, in English and Hindi
const QUERY_STOP_WORDS = new Set(
  (
    "a an the of to in on at by for from with and or but is are was were be been being has have had it its this that these those as about into over " +
    "than then so such not no do does did will would can could shall should may might also just very " +
    "का की के में है हैं और से को पर ने यह वह एक था थी थे कि भी तो ही"
  ).split(" ")
);
// Key words a rated claim's search query keeps at most
export const RATED_CLAIM_QUERY_MAX_WORDS = 12;

/**
 * A search query for the claim a fact-check card rates: its key words, the rating phrase left
 * out (see ratedClaimCore) and common words dropped, in their order. A long claim is cut where
 * one of its phrases ends (at a comma, a colon, a full stop, a dash...), never inside a phrase;
 * only a first phrase longer than `maxWords` by itself is cut at `maxWords` words.
 */
export function ratedClaimQuery(headline: string, maxWords: number = RATED_CLAIM_QUERY_MAX_WORDS): string {
  const phrases = ratedClaimCore(headline)
    .normalize("NFKC")
    .split(/[,;:!?।|()[\]"“”‘’]+|\.(?:\s|$)|\s[-–—]\s/u)
    .map((phrase) =>
      phrase
        .split(/\s+/)
        .map((w) => w.replace(/^[^\p{L}\p{M}\p{N}]+|[^\p{L}\p{M}\p{N}]+$/gu, ""))
        .filter((w) => w && !QUERY_STOP_WORDS.has(w.toLowerCase()))
    )
    .filter((phrase) => phrase.length > 0);
  const kept: string[] = [];
  for (const phrase of phrases) {
    if (kept.length + phrase.length > maxWords) {
      if (kept.length === 0) kept.push(...phrase.slice(0, maxWords));
      break;
    }
    kept.push(...phrase);
  }
  return kept.join(" ");
}

// The ratings a fact-check card stamps on a claim, in English and Hindi
const RATING_WORDS = new Set(["fake", "false", "misleading", "फर्जी", "फ़र्ज़ी", "भ्रामक", "गलत", "ग़लत"]);
// A stamp is a few words at most ("FAKE", "FAKE FAKE FAKE"); a longer line is a sentence
const STAMP_MAX_WORDS = 4;

/** The rating word a line is a stamp of ("FAKE"), as written; null when it is not one */
export function stampRating(text: string): string | null {
  const words = text.split(/[^\p{L}\p{M}]+/u).filter(Boolean);
  if (words.length === 0 || words.length > STAMP_MAX_WORDS) return null;
  return words.find((w) => RATING_WORDS.has(w.normalize("NFC").toLowerCase())) ?? null;
}

/** The rating word a line begins with ("Fake claim about..."), as written; null otherwise */
export function leadingRating(text: string): string | null {
  const first = text.trim().split(/[^\p{L}\p{M}]+/u)[0] ?? "";
  return RATING_WORDS.has(first.normalize("NFC").toLowerCase()) ? first : null;
}

/**
 * The lines with a fact-check card's parts labelled, when the model did not label them: the
 * image is a card when one line names a fact-checker on the list (see namesFactChecker) and one
 * line is a rating stamp ("FAKE", "भ्रामक") or a headline begins with a rating word ("Fake claim
 * about..."). That line names the publisher (a written name before a handle or a link), the
 * stamp is the rating, and the headline is the claim being rated (and its rating, when it begins
 * with one). Only roles change, never the text read. Lines the model already labelled keep their
 * roles; with no card, the lines come back unchanged.
 */
export function labelFactCheckCard(lines: TranscriptSegment[], keys: string[] = FACT_CHECKER_KEYS): TranscriptSegment[] {
  const out = lines.map((line) => ({ ...line }));
  const has = (role: ImageTextRole) => out.some((l) => l.role === role);
  const isHandleOrLink = (text: string) => /[@/]|\.(me|com|in|org)\b/i.test(text);
  const named = out.map((l, i) => ({ l, i })).filter(({ l }) => l.role !== "post_author" && l.role !== "post_text" && namesFactChecker(l.text, keys));
  const publisher = has("fact_check_publisher") ? null : named.find(({ l }) => !isHandleOrLink(l.text)) ?? named[0] ?? null;
  const stamp = has("fact_check_rating") ? null : out.findIndex((l) => l.role !== "post_text" && stampRating(l.text) !== null);
  const headline = out.findIndex((l) => l.role === "headline");
  const ratedByHeadline = headline !== -1 && leadingRating(out[headline].text) !== null;
  const hasPublisher = has("fact_check_publisher") || publisher !== null;
  const hasRating = has("fact_check_rating") || (stamp !== null && stamp !== -1) || ratedByHeadline;
  if (!hasPublisher || !hasRating) return lines;
  if (publisher) out[publisher.i].role = "fact_check_publisher";
  if (stamp !== null && stamp !== -1) out[stamp].role = "fact_check_rating";
  const claimAt = out.findIndex((l) => l.role === "headline");
  if (!has("fact_check_claim") && claimAt !== -1) out[claimAt].role = "fact_check_claim";
  return out;
}

const words = (text: string, max: number) => text.split(/\s+/).filter(Boolean).slice(0, max).join(" ");
const CLAIM_QUOTE_MAX_CHARS = 200;

function codeClaim(fields: Pick<VideoClaim, "segment" | "transcript_line" | "quote" | "topic" | "claim" | "query" | "kind" | "speaker"> & { rated_claim?: string | null }): VideoClaim {
  return {
    id: "",
    start: 0,
    end: 0,
    group: 0,
    number_check: { status: "ok", said: [], picked: [] },
    uncertain: [],
    named: fields.speaker ? [{ name: fields.speaker, written: fields.speaker }] : [],
    names: null,
    tied_by: null,
    frame_seconds: null,
    frame_thumbnail: null,
    screen: null,
    screen_note: null,
    shown_article: null,
    search: null,
    fact_check: null,
    source_numbers: [],
    relevant_sources: [],
    verdict: null,
    reasoning: null,
    verdict_note: null,
    made_in_code: true,
    ...fields,
  };
}

/**
 * Who says what in the image, as claims made in code: for a screenshot of a post (a line of its
 * author and one of its text), that the author posted that text ("attribution", tied only by a
 * source quoting them or their own upload); for a fact-check card (a line naming the
 * fact-checker and one with its rating), that the fact-checker gave that rating ("fact_check",
 * tied only by its own page). None when the image shows neither.
 */
export function whoSaysWhatClaims(lines: TranscriptSegment[], keys: string[] = FACT_CHECKER_KEYS): VideoClaim[] {
  const claims: VideoClaim[] = [];
  const first = (role: ImageTextRole) => lines.findIndex((l) => l.role === role);
  const author = first("post_author");
  const postText = first("post_text");
  if (author !== -1 && postText !== -1) {
    const who = lines[author].text.slice(0, 80);
    const said = lines[postText].text;
    const quote = said.length > CLAIM_QUOTE_MAX_CHARS ? `${said.slice(0, CLAIM_QUOTE_MAX_CHARS).trim()}…` : said;
    claims.push(
      codeClaim({
        segment: postText,
        transcript_line: said,
        quote: said,
        topic: "who posted it",
        claim: `${who} posted: "${quote}"`,
        query: `${who.replace(/[@"#]/g, " ").replace(/\s+/g, " ").trim()} ${words(said.replace(/["#@]/g, " "), 10)}`.slice(0, 160),
        kind: "attribution",
        speaker: who,
      })
    );
  }
  const publisher = first("fact_check_publisher");
  const stamp = first("fact_check_rating");
  const rated = first("fact_check_claim");
  // The rating: a stamp's rating word ("FAKE" in "FAIK FAKE FAKE"), else the rated claim's first word
  const ratingAt = stamp !== -1 ? stamp : rated !== -1 && leadingRating(lines[rated].text) ? rated : -1;
  if (publisher !== -1 && ratingAt !== -1) {
    // A handle is turned into the fact-checker's name ("X@HPBFactCheck" gives "HPB Fact Check")
    const who = factCheckerName(lines[publisher].text, keys).slice(0, 80);
    const rating = ratingAt === stamp ? stampRating(lines[stamp].text) ?? lines[stamp].text : (leadingRating(lines[rated].text) as string);
    const what = rated !== -1 ? lines[rated].text : null;
    const clipped = what && what.length > CLAIM_QUOTE_MAX_CHARS ? `${what.slice(0, CLAIM_QUOTE_MAX_CHARS).trim()}…` : what;
    claims.push(
      codeClaim({
        segment: ratingAt,
        transcript_line: lines[ratingAt].text,
        quote: lines[ratingAt].text,
        topic: "who rated it",
        claim: clipped ? `${who} rated the claim "${clipped}" as ${rating}` : `${who} gave the rating "${rating}" shown in this image`,
        // For a fact-checker on the list, its site is searched for the rated claim alone (see
        // factCheckerDomain); for another, the web for its name with the claim
        query: (factCheckerDomain(who) ? ratedClaimQuery(what ?? "") || `${who} fact check` : `${who.replace(/["#@]/g, " ").trim()} fact check ${ratedClaimQuery(what ?? "")}`)
          .replace(/\s+/g, " ")
          .trim(),
        kind: "fact_check",
        speaker: who,
        rated_claim: what,
      })
    );
  }
  return claims;
}

/**
 * The picked claims with who says what (see whoSaysWhatClaims) put first, at most `max` in all,
 * then ranked as every claim list is (claims that charge someone first, see rankClaims),
 * numbered V1, V2... in that order and grouped by topic.
 */
export function withWhoSaysWhat(picked: VideoClaim[], lines: TranscriptSegment[], max: number, keys: string[] = FACT_CHECKER_KEYS): VideoClaim[] {
  const ranked = rankClaims([...whoSaysWhatClaims(lines, keys), ...picked].slice(0, max));
  ranked.forEach((claim, i) => (claim.id = `V${i + 1}`));
  groupVideoClaims(ranked);
  return ranked;
}

/**
 * For an image that is a fact-check card: every source found for its claims that is the
 * fact-checker's own page or account, its Google Fact Check API entry (see factCheckerTied), or
 * a report that it rated this same claim (see reportsFactCheckRating), is the genuine fact-check. It is listed for the card's own claim ("this fact-checker rated
 * it") and for each claim the card rates: the image's claims of fact and of what it shows. The
 * card itself never is a source. Returns the URLs of the genuine fact-checks found; `video_claims`
 * of those sources is extended in place.
 */
export function linkFactCheckCardSources(
  claims: VideoClaim[],
  results: Array<{ url: string; title?: unknown; snippet?: unknown; video_claims?: string[] }>,
  factChecks: Array<{ url: string; publisher: string | null; video_claims?: string[] }> = []
): string[] {
  const cards = claims.filter((c) => c.kind === "fact_check" && c.speaker);
  if (cards.length === 0) return [];
  const rated = claims.filter((c) => c.kind === "fact" || c.kind === "footage").map((c) => c.id);
  const found: string[] = [];
  const entries = [
    ...results.map((r) => ({ item: r, source: { source_type: classifySourceType(r.url), url: r.url, text: `${r.title ?? ""} ${r.snippet ?? ""}` } })),
    ...factChecks.map((f) => ({ item: f, source: { source_type: "fact-checker", url: f.url, kind: "fact_check", publisher: f.publisher, text: "" } })),
  ];
  for (const card of cards) {
    for (const { item, source } of entries) {
      if (!factCheckerTied(source, card.speaker as string) && !reportsFactCheckRating(source, card.speaker as string, card.rated_claim)) continue;
      item.video_claims = [...new Set([...(item.video_claims ?? []), card.id, ...rated])];
      if (!found.includes(item.url)) found.push(item.url);
    }
  }
  return found;
}
