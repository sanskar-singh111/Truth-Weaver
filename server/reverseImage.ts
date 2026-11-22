// Reverse image search of an X post's image with Google Lens (through SerpAPI's google_lens
// engine, type=exact_matches): how many similar images Lens lists. Its "exact" matches are loose
// (an unrelated picture can come back) and nothing here checks that one is the same image, so a
// match never ties the post's media to a page, a site or a date, and no match's date is shown.
// Only an image that is already public at its own X address is searched; a file a user uploads
// is never sent. server.ts does the call.

export interface LensMatch {
  title: string | null;
  link: string;
  source: string | null;
}

// A page a match is on, as a result keeps it
export interface LensPage {
  link: string;
  source: string | null;
  title: string | null;
}

export interface ReverseImageResult {
  // "found": Lens listed similar images. "no_matches": none. "skipped" / "limit_reached" /
  // "failed": not searched, or no answer (see reason).
  status: "found" | "no_matches" | "skipped" | "limit_reached" | "failed";
  reason: string | null;
  engine: "SerpAPI google_lens (exact_matches)";
  image_url: string | null;
  // How many similar images Lens listed (its "exact_matches"; not checked to be the same image)
  matches: number;
  // The pages of the first LENS_PAGES_KEPT matches, in Lens's order, for the checks that ask
  // whether the picture is on a given site (see server/mediaFactCheck.ts); absent in results
  // saved before they were kept
  pages?: LensPage[];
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
  "A search result, not proof: Google Lens lists images that look similar, and its matches can be loose (an unrelated picture can come back). None was checked to be the same image, so no match ties the post's media to a page or a date.";

export function reverseImageResult(status: ReverseImageResult["status"], reason: string | null, imageUrl: string | null): ReverseImageResult {
  return { status, reason, engine: "SerpAPI google_lens (exact_matches)", image_url: imageUrl, matches: 0, pages: [], note: REVERSE_IMAGE_NOTE };
}

/**
 * A result as it is used and shown: one saved before dates were left out (on a tape, or in the
 * cache) loses its earliest match and the match dates, and "no_dated_match" becomes "found".
 */
export function withoutDates(result: any): ReverseImageResult {
  const { earliest: _earliest, ...rest } = result ?? {};
  return {
    ...rest,
    status: rest.status === "no_dated_match" ? "found" : rest.status,
    pages: Array.isArray(rest.pages) ? rest.pages.map((p: any) => ({ link: p.link, source: p.source ?? null, title: p.title ?? null })) : [],
    note: REVERSE_IMAGE_NOTE,
  } as ReverseImageResult;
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

// ------------------------------------------------------------------------------
// Resolving a few of Lens's encoded redirect links
// ------------------------------------------------------------------------------

// At most this many redirect links are resolved for one Lens answer, each with one request
export const LENS_REDIRECTS_RESOLVED_MAX = 3;
export const LENS_REDIRECT_TIMEOUT_MS = 3_000;

/** True for a Google redirect link of the kind Lens gives (https://www.google.com/goto?url=...) */
export function isGoogleGotoLink(link: string | null | undefined): boolean {
  try {
    const url = new URL(String(link ?? ""));
    return url.protocol === "https:" && /(^|\.)google\.[a-z.]+$/.test(url.hostname.toLowerCase()) && url.pathname === "/goto";
  } catch {
    return false;
  }
}

// Second-level labels under which a country's sites are registered (bbc.co.uk, pib.gov.in)
const SECOND_LEVEL = ["co", "com", "gov", "org", "net", "ac", "nic", "edu"];

/** The name part of a site's domain: "fullfact" for fullfact.org, "bbc" for bbc.co.uk, "afp" for factcheck.afp.com */
export function siteName(domain: string): string {
  const labels = domain.toLowerCase().replace(/^www\./, "").split(".").filter(Boolean);
  if (labels.length < 2) return labels[0] ?? "";
  const twoPart = labels.length >= 3 && labels[labels.length - 1].length === 2 && SECOND_LEVEL.includes(labels[labels.length - 2]);
  return labels[labels.length - (twoPart ? 3 : 2)];
}

const compact = (text: string) => text.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]+/gu, "");
const wordsOf = (text: string) => text.toLowerCase().normalize("NFKD").split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/**
 * Whether a match's source label or title names a site: its name (see siteName), written with
 * or without spaces ("Full Fact" for fullfact.org). A name of fewer than 6 letters must be
 * a word of its own ("AFP Fact Check", "BBC News"). It only picks which links are resolved: the
 * site a match is on is read from its resolved address, never from the name.
 */
export function namesSite(text: string | null | undefined, domain: string): boolean {
  const name = siteName(domain);
  if (!text || name.length < 3) return false;
  if (name.length >= 6) return compact(text).includes(name);
  return wordsOf(text).includes(name);
}

/**
 * The matches whose redirect link is worth resolving, at most `max`: an encoded Google redirect
 * link (see isGoogleGotoLink) whose target cannot be read from the link itself, on a match whose
 * source label names one of `domains` (see namesSite), in Lens's order, then those whose title
 * does: a title such as "Fact check: ..." names a site less surely than the label Lens shows.
 */
export function redirectsToResolve<T extends { link: string; source: string | null; title: string | null }>(
  matches: T[],
  domains: string[],
  max: number = LENS_REDIRECTS_RESOLVED_MAX
): Array<{ match: T; named: string }> {
  const encoded = matches.filter((m) => isGoogleGotoLink(m.link) && unwrapRedirect(m.link) === null);
  const picked: Array<{ match: T; named: string }> = [];
  for (const field of ["source", "title"] as const) {
    for (const match of encoded) {
      if (picked.length >= max) return picked;
      if (picked.some((p) => p.match === match)) continue;
      const named = domains.find((d) => namesSite(match[field], d));
      if (named) picked.push({ match, named });
    }
  }
  return picked;
}

/**
 * The page a redirect answer points to, from its status and Location header only: a 3xx with an
 * http(s) Location, itself unwrapped when it is another redirect link (see unwrapRedirect). A
 * consent page or any other Google address is no answer. The page itself is never fetched.
 */
export function redirectTarget(status: number, location: string | null): { url: string } | { why: string } {
  if (status < 300 || status > 399) return { why: `HTTP ${status}, not a redirect` };
  if (!location) return { why: `HTTP ${status} without a Location header` };
  const target = unwrapRedirect(location);
  if (!target) return { why: "the Location header is not a readable page address" };
  if (/(^|\.)google\.[a-z.]+$/.test(new URL(target).hostname.toLowerCase())) return { why: `it leads to Google itself (${new URL(target).hostname})` };
  return { url: target };
}

/** The matches in a google_lens answer (its "exact_matches": images Lens finds similar, not checked to be the same) */
export function readLensMatches(body: any): { matches: LensMatch[] } {
  const raw: any[] = Array.isArray(body?.exact_matches) ? body.exact_matches : [];
  const matches: LensMatch[] = [];
  for (const m of raw) {
    if (typeof m?.link !== "string" || !/^https?:\/\//i.test(m.link)) continue;
    matches.push({
      title: typeof m?.title === "string" ? m.title.slice(0, 200) : null,
      link: m.link,
      source: typeof m?.source === "string" ? m.source.slice(0, 80) : null,
    });
  }
  return { matches };
}
