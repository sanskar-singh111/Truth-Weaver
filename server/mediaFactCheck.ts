// Fact-check discovery for a claim that rests on media (a social post's video or image, or an
// upload sent with a claim): one Tavily search of the fact-checkers' sites only, for the event
// and the media's usual debunk words (see mediaFactCheckQuery). A fact-checker often rates a
// clip that circulates under many captions, so its page may describe the media without naming
// this post. The same-clip rule (see sameClipRule) keeps such a page from settling the verdict:
// it can make the verdict Misleading or Contradicted only when it is tied to this post (it names
// the post's URL, ID or account; a Google Lens match never ties one, since Lens's matches are
// loose). Untied, it only keeps the verdict from being Supported, and the report
// says that fact-checkers rated a matching video, not confirmed to be this one.
// server.ts runs the search and applies the rule.

import { containsWord, normalize } from "./relevance";
import { carriesPostMedia } from "./outletPost";
import { mentionsMedia, namesAccount } from "./evidenceRule";
import { withDateTerm } from "./postDate";

// Words of the event kept in the query
export const MEDIA_FACT_CHECK_EVENT_WORDS = 8;
// Results of the search added on top of the other sources (they never take another's slot)
export const MEDIA_FACT_CHECK_MAX_ADDED = 2;
// A fact-check dated this many days or more before the post is about an earlier event
export const EARLIER_EVENT_DAYS = 7;

/**
 * The search query: the event in a few words, the media's noun ("video" or "photo"), and the
 * words fact-checkers rate such media with. When the visual notes saw oddities in the media
 * (see VisualNotes.oddities), "AI-generated" leads the rating words: they are a search clue
 * only, never a finding.
 */
export function mediaFactCheckQuery(event: string, noun: "video" | "photo", oddities: string[] = [], dateTerm: string | null = null): string | null {
  const words = event
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/[#@][\p{L}\p{N}_]+/gu, " ")
    .replace(/["“”|;()[\]{}]/g, " ")
    .split(/\s+/)
    // A word without the punctuation around it ("Highway;", "'It's", "freeways.")
    .map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ""))
    .filter(Boolean)
    .slice(0, MEDIA_FACT_CHECK_EVENT_WORDS);
  if (words.length === 0) return null;
  const ratings = oddities.some((o) => o.trim()) ? "AI-generated fake OR old OR misleading" : "AI-generated OR fake OR old OR misleading";
  // The post's date (see server/postDate.ts) goes after the event, before the rating words, unless
  // the event's words already name its year
  const eventWords = withDateTerm(words.join(" "), dateTerm);
  return `${eventWords} ${noun} ${ratings}`;
}

// The ratings a fact-checker gives media, most telling first, each with the words that say it
const RATINGS: Array<{ rating: string; words: string[] }> = [
  { rating: "AI-generated", words: ["ai-generated", "ai generated", "generated with ai", "generated using ai", "made with ai", "created with ai", "created using ai", "ai-made", "ai video", "ai image", "deepfake", "synthetic"] },
  { rating: "digitally altered", words: ["digitally altered", "doctored", "morphed", "edited video", "edited image", "manipulated"] },
  { rating: "old", words: ["old video", "old image", "old photo", "older video", "unrelated video", "unrelated image", "out of context"] },
  { rating: "misleading", words: ["misleading", "misleadingly", "falsely linked", "falsely shared", "wrongly shared"] },
  { rating: "fake", words: ["fake", "fabricated", "hoax"] },
  { rating: "false", words: ["false", "not real", "isn't real", "is not real", "didn't happen", "did not happen"] },
];

// Words a debunk uses of a claim, on top of the media ratings above
const DEBUNK_WORDS = ["debunk", "debunked", "debunks", "baseless", "not true", "untrue", "no evidence", "conspiracy theory", "rumour", "rumor", "falsely claims", "falsely claimed"];

/**
 * Whether a page rates the claim or the media: it uses a rating (see RATINGS) or a debunk's word
 * that the post itself does not. A page that copies a post saying "this is FAKE" rates nothing.
 */
export function ratesClaimOrMedia(text: string, postText: string): boolean {
  return [...RATINGS.flatMap((r) => r.words), ...DEBUNK_WORDS].some((w) => containsWord(text, w) && !containsWord(postText, w));
}

/** The rating a fact-checker's page gives the media, from its title and text, or null when it gives none */
export function mediaFactCheckRating(text: string): string | null {
  for (const { rating, words } of RATINGS) if (words.some((w) => containsWord(text, w))) return rating;
  return null;
}

export type SameClipTie = "names_post" | null;

/**
 * How a fact-checker's page is tied to this post, or null when it is not: it names the post
 * (its URL, its video or post ID in its text or read page, or the posting account). A Google
 * Lens match never ties a page: Lens's "exact" matches are loose.
 */
export function sameClipTie(
  source: { url: string; text: string; page_media_ids?: readonly string[] | null },
  post: { url: string | null; postId: string | null; handle: string | null }
): SameClipTie {
  const text = source.text;
  const url = (post.url ?? "").trim();
  if ((url && text.includes(url)) || carriesPostMedia(text, source.page_media_ids, post.postId) || namesAccount(text, post.handle)) return "names_post";
  return null;
}

/** A page's site, without www.: "factcheck.afp.com" stays whole, so another AFP site does not count */
export function siteKey(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}

/**
 * Whether a fact-checker's page found by this search is about the post's event, or goes only to
 * "Other fact-checks": it must quote the post or be about the event (`aboutEvent`), and not be
 * dated EARLIER_EVENT_DAYS or more before the post (an older page is about an earlier event).
 */
export function aboutThisEvent(input: { aboutEvent: boolean; pageDay: string | null; postDay: string | null }): boolean {
  if (!input.aboutEvent) return false;
  if (!input.pageDay || !input.postDay) return true;
  const gap = (Date.parse(`${input.postDay}T00:00:00Z`) - Date.parse(`${input.pageDay}T00:00:00Z`)) / 86_400_000;
  return !(Number.isFinite(gap) && gap >= EARLIER_EVENT_DAYS);
}

// A page's address as matches are compared: host without www. or m., path without a trailing
// slash, no query or fragment
function pageKey(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    return `${u.hostname.toLowerCase().replace(/^(www|m)\./, "")}${u.pathname.replace(/\/+$/, "").toLowerCase()}`;
  } catch {
    return "";
  }
}

/**
 * Whether Google Lens matched the post's picture on this very page. A fact-checker's page dated
 * well before the post, or about another event, is held out of the sources (see aboutThisEvent)
 * unless it is: an older fact-check of the same picture is how a recycled clip is shown to be
 * old. A match elsewhere on the same site is not enough to bring such a page in.
 */
export function lensMatchedPage(pageUrl: string, lensMatchLinks: readonly string[]): boolean {
  const key = pageKey(pageUrl);
  return key !== "" && lensMatchLinks.some((link) => pageKey(link) === key);
}

// Fact-checkers' pages Google Lens matched the post's picture to that are searched for on their
// own site (one search each); what "Other fact-checks" says of one the search did not return; and
// the line a returned one carries in the same-clip warning, the only place it can show
export const LENS_FACT_CHECK_LOOKUPS_MAX = 2;
export const LENS_FACT_CHECK_NOT_READ = "Found by reverse image search; not read";
export const LENS_MATCH_NOTE = "Matched by Google Lens; Lens matches can be loose.";

/**
 * The fact-checkers' pages to look up on their own site: Lens matches with a readable address on
 * a fact-checker's site (`isFactChecker`) whose title passes the event-term title gate
 * (`titlePasses`, see titleNamesEventMedia), that no search already returned (`listed`), at most
 * `max`, in Lens's order. A match whose redirect link could not be resolved has no address and is
 * never looked up.
 */
export function lensFactCheckLookups<T extends { link: string | null; title: string | null }>(
  pages: T[],
  listed: readonly string[],
  isFactChecker: (url: string) => boolean,
  titlePasses: (title: string | null) => boolean,
  max: number = LENS_FACT_CHECK_LOOKUPS_MAX
): Array<T & { link: string }> {
  return pages
    .filter((p): p is T & { link: string } => p.link !== null && isFactChecker(p.link) && titlePasses(p.title))
    .filter((p) => !listed.some((url) => lensMatchedPage(url, [p.link])))
    .slice(0, max);
}

/** The search query for a Lens match's page: its title, without the "..." Lens cuts it with; null without one */
export function lensTitleQuery(title: string | null | undefined): string | null {
  const query = (title ?? "").replace(/\s*(\.{3}|…)\s*$/, "").replace(/\s+/g, " ").trim();
  return query.length >= 8 ? query : null;
}

/** The result that is the very page Lens matched, on a fact-checker's site; null when the search did not return it */
export function lensPageReturned<R extends { url?: unknown }>(results: R[], pageUrl: string, isFactChecker: (url: string) => boolean): R | null {
  return results.find((r) => typeof r.url === "string" && isFactChecker(r.url) && lensMatchedPage(r.url, [pageUrl])) ?? null;
}

// Words too general to name one event: kinds of place or thing, media words, and broad places.
// An event term made only of these ("US airports") does not name the event.
const GENERIC_EVENT_WORDS = new Set(
  (
    "airport airports flight flights plane planes airline airlines passenger passengers video videos clip clips footage photo photos image images " +
    "viral news breaking latest today people crowd crowds city cities country state states police government official officials road roads " +
    "us u.s usa america american americans uk britain india indian world global international national nationwide europe china"
  ).split(" ")
);

/** Whether a term is made only of generic words (see GENERIC_EVENT_WORDS) */
function isGenericTerm(term: string): boolean {
  const words = normalize(term).split(/[^\p{L}\p{N}.]+/u).filter(Boolean);
  return words.length === 0 || words.every((w) => GENERIC_EVENT_WORDS.has(w.replace(/\.$/, "")));
}

/**
 * The terms that name the post's event: the query writer's anchors (both spellings), or, without
 * them, the name-like words of the post's text, leaving out any made only of generic words.
 */
export function specificEventTerms(anchors: Array<{ en: string | null; hi: string | null }> | null, fallbackNames: string[]): string[] {
  const spellings = anchors && anchors.length > 0 ? anchors.flatMap((a) => [a.en, a.hi]) : fallbackNames;
  return [...new Set(spellings.filter((t): t is string => Boolean(t && t.trim())).map((t) => t.trim()))].filter((t) => !isGenericTerm(t));
}

/** The query writer's event words without the generic ones ("flights", "airport", "video") */
export function specificEventWords(eventWords: string[] | null | undefined): string[] {
  return [...new Set((eventWords ?? []).map((w) => w.trim()).filter((w) => w && !isGenericTerm(w)))];
}

/**
 * Whether a fact-checker's page may stand as a check of this post's media: its title (or the
 * claim it rates) names one of the event's specific terms (see specificEventTerms), says what
 * happened with one of its specific event words when there are any (see specificEventWords: an
 * agency named with another of its stories is not this event), and is about a video or image.
 * Its body text does not count: a page on another event can mention the same agency or place in
 * passing.
 */
export function titleNamesEventMedia(page: { title: string | null; ratedClaim?: string | null }, eventTerms: string[], eventWords: string[] = []): boolean {
  const text = `${page.title ?? ""} ${page.ratedClaim ?? ""}`;
  return (
    eventTerms.some((t) => containsWord(text, t)) && (eventWords.length === 0 || eventWords.some((w) => containsWord(text, w))) && mentionsMedia(text)
  );
}

export interface MediaFactCheck {
  url: string;
  title: string | null;
  publisher: string | null;
  // The rating its page gives the media (see mediaFactCheckRating); null: it rates none
  rating: string | null;
  tie: SameClipTie;
  // Its number in the answering model's prompt; null when the tier was not given it
  number: number | null;
  // A page found only through a Google Lens match (see lensFactCheckLookups): it may show the
  // warning, with `note`, but never changes the verdict
  warning_only?: boolean;
  note?: string | null;
}

/** The report's line on fact-checks of matching media that are not tied to this post */
export function sameClipWarning(rating: string, noun: "video" | "photo"): string {
  return `Fact-checkers rated a ${noun} matching this description as ${rating}. It is not confirmed to be this same clip.`;
}

/**
 * The same-clip rule, on the verdict after the other rules. `refuting` are the numbers of the
 * sources the model says refute the claim (or that it cites, when it gave no stances), with
 * whether each is social media. Fact-checks that rate the media (a rating was read) and are:
 *   - tied to this post: the verdict may be Misleading or Contradicted on them; a Supported
 *     verdict against one is made Unverified;
 *   - not tied: a Supported verdict is made Unverified, and so is a Misleading or Contradicted
 *     one that rests only on them (every refuting source that is not social media is one of them).
 * The warning (see sameClipWarning) is shown whenever an untied one rates the media. A check that is
 * `warning_only` (a page found through Google Lens) shows in the warning only, and is left out of
 * both verdict rules. Returns the label to show (null: unchanged), why, and the warning with its links.
 */
export function sameClipRule(
  label: string,
  checks: MediaFactCheck[],
  refuting: Array<{ number: number; social: boolean }>,
  noun: "video" | "photo"
): {
  label: "Unverified" | null;
  reason: string | null;
  warning: { text: string; links: Array<{ url: string; title: string | null; publisher: string | null; rating: string; note?: string }> } | null;
} {
  const ratedAll = checks.filter((c): c is MediaFactCheck & { rating: string } => c.rating !== null);
  const untiedAll = ratedAll.filter((c) => c.tie === null);
  const warning = untiedAll.length > 0
    ? {
        text: sameClipWarning(untiedAll[0].rating, noun),
        links: untiedAll.map((c) => ({ url: c.url, title: c.title, publisher: c.publisher, rating: c.rating, ...(c.note ? { note: c.note } : {}) })),
      }
    : null;
  // The verdict rules count only the checks that may change it
  const rated = ratedAll.filter((c) => !c.warning_only);
  const untied = rated.filter((c) => c.tie === null);
  if (rated.length === 0) return { label: null, reason: null, warning };
  if (label === "Supported") {
    const reason = untied.length > 0
      ? `${sameClipWarning(untied[0].rating, noun)} So the post's media is not shown to be what it says, and the verdict cannot be Supported.`
      : `A fact-checker tied to this post rated its ${noun} ${rated[0].rating}, so the verdict cannot be Supported.`;
    return { label: "Unverified", reason, warning };
  }
  if (label === "Misleading" || label === "Contradicted") {
    const untiedNumbers = new Set(untied.map((c) => c.number).filter((n): n is number => n !== null));
    const decisive = refuting.filter((r) => !r.social);
    if (decisive.length > 0 && decisive.every((r) => untiedNumbers.has(r.number))) {
      return { label: "Unverified", reason: `${sameClipWarning(untied[0].rating, noun)} No fact-check names this post, so the verdict cannot rest on them.`, warning };
    }
  }
  return { label: null, reason: null, warning };
}

/**
 * The same-clip warning when a verdict was held back for lack of a tied fact-check (see
 * mediaTieRule); without a rating (a page about the media that states none), it says only that
 * fact-checkers checked similar media
 */
export function similarMediaWarning(rating: string | null): string {
  return rating
    ? `Fact-checkers rated similar media as ${rating}. It is not confirmed to be this same clip.`
    : "Fact-checkers checked similar media. It is not confirmed to be this same clip.";
}

/** A numbered source the answer may rest on, as the media-tie rule sees it */
export interface MediaTieSource {
  number: number;
  url: string;
  title: string | null;
  publisher: string | null;
  // Whether it is a fact-checker's page (see classifySourceType)
  fact_checker: boolean;
  // Whether it is a fact-checker's page about a video or image (see aboutMediaPage): rated or not
  about_media: boolean;
  // The rating it gives the media, when it states one (see mediaRatingOf); null otherwise
  media_rating: string | null;
  // Whether it is tied to this exact media: it names the post's URL or account, carries its
  // video or post ID, or quotes the post's text on a fact-checker's page or a debunk (see
  // ratesClaimOrMedia)
  tied: boolean;
}

// Words that make a fact-checker's title or description about a video or image ("viral" too:
// fact-checkers call the media they check viral)
const MEDIA_PAGE_WORDS = ["viral"];

/**
 * Whether a fact-checker's page is about a video or image: its text rates the media (see
 * mediaRatingOf), or, on a listed fact-checker's site, its title or description names a video,
 * image, photo, clip or footage, or calls it viral, whether or not it states a rating
 */
export function aboutMediaPage(source: { isFactChecker: boolean; onListedFactChecker: boolean; text: string; titleOrDescription: string }): boolean {
  if (mediaRatingOf(source) !== null) return true;
  return source.onListedFactChecker && (mentionsMedia(source.titleOrDescription) || MEDIA_PAGE_WORDS.some((w) => containsWord(source.titleOrDescription, w)));
}

/** The rating a fact-checker's page gives a video or image, from its text; null when it states none */
export function mediaRatingOf(source: { isFactChecker: boolean; text: string }): string | null {
  if (!source.isFactChecker || !mentionsMedia(source.text)) return null;
  return mediaFactCheckRating(source.text);
}

/**
 * The media-tie rule, for a post with an image or video, on every tier: a Contradicted or
 * Misleading verdict (overall, or one of the media's own claims) that rests on fact-checkers'
 * pages about a video or image (see aboutMediaPage) needs at least one of them tied to this exact
 * media (see MediaTieSource.tied). Only a source that is not a fact-checker's page (a report that
 * contradicts the post's text itself) keeps the verdict without one; a fact-checker's page never
 * does. Otherwise it is made Unverified, and the same-clip warning lists the media pages.
 * `resting` are the numbers of the sources the verdict rests on, with whether each is social
 * media (social media neither carries nor blocks it). Returns the label to show (null:
 * unchanged), why, the warning, and one line for the log.
 */
export function mediaTieRule(
  label: string | null,
  resting: Array<{ number: number; social: boolean }>,
  sources: MediaTieSource[]
): {
  label: "Unverified" | null;
  reason: string | null;
  warning: { text: string; links: Array<{ url: string; title: string | null; publisher: string | null; rating: string }> } | null;
  log: string;
} {
  const unchanged = (log: string) => ({ label: null, reason: null, warning: null, log });
  if (label !== "Contradicted" && label !== "Misleading") return unchanged(`${label ?? "no verdict"}: the rule covers Contradicted and Misleading only`);
  const decisive = resting.filter((r) => !r.social);
  if (decisive.length === 0) return unchanged(`${label} rests on no source that is not social media`);
  const byNumber = new Map(sources.map((s) => [s.number, s]));
  const list = (items: MediaTieSource[]) => items.map((s) => `[${s.number}] ${s.url}${s.tied ? " (tied)" : ""}${s.media_rating ? "" : " (no rating stated)"}`).join(", ");
  const resolved = decisive.map((r) => byNumber.get(r.number));
  const pages = resolved.filter((s): s is MediaTieSource => Boolean(s && s.fact_checker && s.about_media));
  if (pages.length === 0) return unchanged(`${label} kept: it rests on no fact-checker's page about a video or image`);
  // A source that is not a fact-checker's page keeps the verdict: it contradicts the text itself
  const others = decisive.filter((_, i) => !resolved[i]?.fact_checker).map((r) => `[${r.number}]`);
  if (others.length > 0) return unchanged(`${label} kept: ${others.join(", ")} is not a fact-checker's page (media pages: ${list(pages)})`);
  const tied = pages.filter((p) => p.tied);
  if (tied.length > 0) return unchanged(`${label} kept: ${list(tied)} is tied to this media`);
  const rating = pages.find((p) => p.media_rating)?.media_rating ?? null;
  const reason = `${similarMediaWarning(rating)} The verdict rested only on fact-checks, and none names this post, carries its video or quotes its text.`;
  return {
    label: "Unverified",
    reason,
    warning: {
      text: similarMediaWarning(rating),
      links: pages.map((p) => ({ url: p.url, title: p.title, publisher: p.publisher, rating: p.media_rating ?? "" })),
    },
    log: `${label} changed to Unverified: it rests only on fact-checkers' pages, none tied to this media: ${list(pages)}`,
  };
}

/** Two same-clip warnings as one box: the later text, and every link once (the later's first) */
export function mergeSameClipWarnings<W extends { text: string; links: Array<{ url: string }> }>(earlier: W | null, later: W | null): W | null {
  if (!earlier || !later) return later ?? earlier;
  const links = [...later.links, ...earlier.links.filter((l) => !later.links.some((x) => x.url === l.url))];
  return { ...later, links } as W;
}

// ------------------------------------------------------------------------------
// The detector's reading, in the report's key findings
// ------------------------------------------------------------------------------

export const LOW_SCORE_NOTE = "a low score does not show the media is real";

// A key finding that reports a detector reading
const DETECTOR_LINE = /sightengine|detector|ai-generated score|deepfake score|automated signal/i;

const percent = (n: number) => `${Math.round(n * 10) / 10}%`;

/**
 * The key finding on Sightengine's reading, written from the measured scores (0-100), never from
 * a model's words: the scores, that they are an automated signal and not proof, and, when every
 * measured score is under `lowBelow`, LOW_SCORE_NOTE. null when no score was measured.
 */
export function sightengineFinding(reading: { ai: number | null; deepfake: number | null; frames: number | null }, lowBelow: number): string | null {
  const parts = [
    reading.ai !== null ? `${percent(reading.ai)} likely AI-generated` : null,
    reading.deepfake !== null ? `${percent(reading.deepfake)} likely a deepfake` : null,
  ].filter((p): p is string => p !== null);
  if (parts.length === 0) return null;
  const where = reading.frames !== null && reading.frames > 1 ? `the highest-scoring of ${reading.frames} sampled frames` : "the media";
  const low = [reading.ai, reading.deepfake].every((s) => s === null || s < lowBelow);
  return (
    `Sightengine, an automated detector, scored ${where} ${parts.join(" and ")}: an automated signal, not proof` +
    (low ? `; ${LOW_SCORE_NOTE}.` : ", that the media may be AI-generated or manipulated.")
  );
}

/**
 * The key findings with the detector's reading written by the server (see sightengineFinding):
 * any line the model wrote about a detector is replaced by it. Unchanged when no score was
 * measured.
 */
export function withSightengineFinding(keyPoints: string[], finding: string | null): string[] {
  if (!finding) return keyPoints;
  return [...keyPoints.filter((line) => !DETECTOR_LINE.test(line)), finding];
}
