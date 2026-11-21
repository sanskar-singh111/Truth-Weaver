// Reverse image search of an X post's image with Google Lens (through SerpAPI's google_lens
// engine, type=exact_matches): where else the same image was published, and the earliest date a
// match gives. Only an image that is already public at its own X address is searched; a file a
// user uploads is never sent. A match's date is what Google shows, often relative ("2 years
// ago"), so it is a search result, not proof of when the image was first published.
// server.ts does the call.

export interface LensMatch {
  title: string | null;
  link: string;
  source: string | null;
  // The date as Google shows it, and the day it gives (YYYY-MM-DD); approximate for "2 years ago"
  date_text: string | null;
  date: string | null;
  approximate: boolean;
}

export interface ReverseImageResult {
  // "found": a dated match was found. "no_dated_match": matches, none dated. "no_matches": none.
  // "skipped" / "limit_reached" / "failed": not searched, or no answer (see reason).
  status: "found" | "no_dated_match" | "no_matches" | "skipped" | "limit_reached" | "failed";
  reason: string | null;
  engine: "SerpAPI google_lens (exact_matches)";
  image_url: string | null;
  matches: number;
  // The match with the earliest date; null when none is dated
  earliest: LensMatch | null;
  // The pages of the first LENS_PAGES_KEPT matches, in Lens's order, for the checks that ask
  // whether the picture is on a given site (see server/mediaFactCheck.ts); absent in results
  // saved before they were kept
  pages?: Array<{ link: string; source: string | null; title: string | null }>;
  // What picture was searched: the post's image, an X video's poster image or a YouTube video's
  // thumbnail; absent in results saved before it was recorded
  searched?: "post_image" | "video_poster" | "video_thumbnail";
  note: string;
}

// Matches whose pages are kept on a result, in Lens's order
export const LENS_PAGES_KEPT = 20;
// Further matches kept, past those, because their page is on a site the checks ask about
export const LENS_CHECKED_PAGES_KEPT = 50;

/**
 * The matches whose pages are kept on a result: the first LENS_PAGES_KEPT in Lens's order, then
 * every later one whose page, its redirect link unwrapped (see unwrapRedirect), is on a site the
 * checks ask about (`onCheckedSite`: a fact-checker's or a news site, where the posting outlet's
 * is), up to LENS_CHECKED_PAGES_KEPT. The site is read from the page's address only, never from
 * the name Lens shows for it: a match whose address cannot be read is never kept for its site.
 */
export function lensPagesToKeep<T extends { link: string }>(matches: T[], onCheckedSite: (pageUrl: string) => boolean): T[] {
  const later = matches.slice(LENS_PAGES_KEPT).filter((m) => {
    const target = unwrapRedirect(m.link);
    return target !== null && onCheckedSite(target);
  });
  return [...matches.slice(0, LENS_PAGES_KEPT), ...later.slice(0, LENS_CHECKED_PAGES_KEPT)];
}

export const REVERSE_IMAGE_NOTE =
  "A search result, not proof: Google Lens shows where the same image appears and the date its page gives, often only roughly. An earlier match suggests the image is older than the post, but a page's date can be wrong or later edited.";

export function reverseImageResult(status: ReverseImageResult["status"], reason: string | null, imageUrl: string | null): ReverseImageResult {
  return { status, reason, engine: "SerpAPI google_lens (exact_matches)", image_url: imageUrl, matches: 0, earliest: null, pages: [], note: REVERSE_IMAGE_NOTE };
}

// The paths of an X video's public poster image (the still X shows before the video plays)
const X_VIDEO_POSTER_PATHS = ["/ext_tw_video_thumb/", "/amplify_video_thumb/", "/tweet_video_thumb/"];

/**
 * True for an X video's public poster image on pbs.twimg.com: the only picture of an X video
 * that is sent to Google Lens. The video itself is never downloaded for it.
 */
export function isXVideoPosterUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && parsed.hostname === "pbs.twimg.com" && (X_VIDEO_POSTER_PATHS.some((p) => parsed.pathname.startsWith(p)) || parsed.pathname.startsWith("/media/"));
  } catch {
    return false;
  }
}

/** True for an X post's own image address (pbs.twimg.com/media/...), the only kind searched */
export function isXPostImageUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && parsed.hostname === "pbs.twimg.com" && parsed.pathname.startsWith("/media/");
  } catch {
    return false;
  }
}

// Hosts whose links only redirect to another page, and the query parameters that may carry the
// page's own address
const REDIRECT_PARAMS = ["url", "q", "u", "imgrefurl", "target", "dest"];
const isRedirectHost = (host: string) =>
  /(^|\.)google\.[a-z.]+$/.test(host) || /^(l|lm)\.facebook\.com$/.test(host) || host === "l.instagram.com" || host === "out.reddit.com";

/**
 * The page a match's link leads to: the link itself, or, for a redirect link (google.com/goto,
 * google.com/url, l.facebook.com/l.php...), the http(s) address it carries in its query. null for
 * a redirect link whose target cannot be read (Google Lens often gives an encoded one): such a
 * link says nothing about which site the match is on, so it is left out of every site check.
 */
export function unwrapRedirect(link: string | null | undefined): string | null {
  let url: URL;
  try {
    url = new URL(String(link ?? ""));
  } catch {
    return null;
  }
  if (!/^https?:$/.test(url.protocol)) return null;
  const host = url.hostname.toLowerCase();
  if (!isRedirectHost(host)) return url.toString();
  for (const name of REDIRECT_PARAMS) {
    const value = url.searchParams.get(name);
    if (value && /^https?:\/\//i.test(value)) {
      try {
        const target = new URL(value);
        return isRedirectHost(target.hostname.toLowerCase()) ? unwrapRedirect(target.toString()) : target.toString();
      } catch {
        // not an address: try the next parameter
      }
    }
  }
  return null;
}

const MONTHS: Record<string, number> = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
const UNIT_DAYS: Record<string, number> = { hour: 0, day: 1, week: 7, month: 30, year: 365 };
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/**
 * The day a match's date gives, as YYYY-MM-DD: a full date ("Mar 3, 2021", "3 Mar 2021",
 * "2021-03-03") exactly, a relative one ("2 years ago", "5 days ago") counted back from `now`
 * and marked approximate. null for anything else.
 */
export function parseMatchDate(text: string | null | undefined, now: number = Date.now()): { date: string; approximate: boolean } | null {
  const raw = (text ?? "").trim().toLowerCase();
  if (!raw) return null;
  const isoMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    const ms = Date.UTC(Number(isoMatch[1]), Number(isoMatch[2]) - 1, Number(isoMatch[3]));
    return Number.isNaN(ms) ? null : { date: iso(ms), approximate: false };
  }
  const monthFirst = raw.match(/^([a-z]+)\.?\s+(\d{1,2}),?\s+(\d{4})$/);
  const dayFirst = raw.match(/^(\d{1,2})\s+([a-z]+)\.?,?\s+(\d{4})$/);
  const parts = monthFirst
    ? { m: monthFirst[1].slice(0, 3), d: monthFirst[2], y: monthFirst[3] }
    : dayFirst
    ? { m: dayFirst[2].slice(0, 3), d: dayFirst[1], y: dayFirst[3] }
    : null;
  if (parts && MONTHS[parts.m] !== undefined) {
    return { date: iso(Date.UTC(Number(parts.y), MONTHS[parts.m], Number(parts.d))), approximate: false };
  }
  const relative = raw.match(/^(\d+|an?|one)\s+(hour|day|week|month|year)s?\s+ago$/);
  if (relative) {
    const count = /^\d+$/.test(relative[1]) ? Number(relative[1]) : 1;
    return { date: iso(now - count * UNIT_DAYS[relative[2]] * 86_400_000), approximate: true };
  }
  return null;
}

/**
 * The exact matches in a google_lens answer, each with its date read (see parseMatchDate), and
 * the one with the earliest date.
 */
export function readLensMatches(body: any, now: number = Date.now()): { matches: LensMatch[]; earliest: LensMatch | null } {
  const raw: any[] = Array.isArray(body?.exact_matches) ? body.exact_matches : [];
  const matches: LensMatch[] = [];
  for (const m of raw) {
    if (typeof m?.link !== "string" || !/^https?:\/\//i.test(m.link)) continue;
    const dateText = typeof m?.date === "string" && m.date.trim() ? m.date.trim().slice(0, 40) : null;
    const parsed = parseMatchDate(dateText, now);
    matches.push({
      title: typeof m?.title === "string" ? m.title.slice(0, 200) : null,
      link: m.link,
      source: typeof m?.source === "string" ? m.source.slice(0, 80) : null,
      date_text: dateText,
      date: parsed?.date ?? null,
      approximate: parsed?.approximate ?? false,
    });
  }
  const dated = matches.filter((m) => m.date);
  const earliest = dated.length === 0 ? null : dated.reduce((a, b) => ((b.date as string) < (a.date as string) ? b : a));
  return { matches, earliest };
}
