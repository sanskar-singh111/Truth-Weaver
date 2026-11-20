// Two more ways a source can tie a social post's video or image to the event (see canTieMedia
// in server/evidenceRule.ts), for a news outlet's own posts:
//   a) the source's text or read page carries this post's own video or post ID (an embed of it,
//      or a link to it);
//   b) the post's account is the outlet's: its handle is the name of the source's site, and the
//      source's headline closely matches the post's. A display name is never enough, since
//      anyone can name a channel or account after an outlet; a handle is unique to its owner.

import { HEADLINE_MATCH_MIN_SHARE, HEADLINE_MATCH_MIN_WORDS, headlineOverlap } from "./shownArticle";

// A YouTube video ID in a watch, short, embed or youtu.be address
const YOUTUBE_ID = /(?:youtube(?:-nocookie)?\.com\/(?:watch\?(?:[^"'\s<>#]*?&(?:amp;)?)?v=|shorts\/|embed\/|live\/|v\/)|youtu\.be\/)([A-Za-z0-9_-]{11})(?![A-Za-z0-9_-])/gi;
// An X or Twitter post's ID in its address
const X_STATUS_ID = /(?:twitter|x)\.com\/(?:[A-Za-z0-9_]{1,15}|i\/web|i)\/status(?:es)?\/(\d{6,25})/gi;
// At most this many IDs are kept from one page
const PAGE_MEDIA_IDS_MAX = 100;

/** The ID of the video or post at a YouTube or X address, or null for any other address */
export function postMediaId(url: string | null | undefined): string | null {
  const value = String(url ?? "");
  const youtube = new RegExp(YOUTUBE_ID.source, "i").exec(value);
  if (youtube) return youtube[1];
  const status = new RegExp(X_STATUS_ID.source, "i").exec(value);
  return status ? status[1] : null;
}

/** The YouTube video and X post IDs a page links to or embeds, without repeats */
export function mediaIdsInHtml(html: string): string[] {
  const ids = new Set<string>();
  for (const pattern of [YOUTUBE_ID, X_STATUS_ID]) {
    for (const match of html.matchAll(new RegExp(pattern.source, "gi"))) {
      ids.add(match[1]);
      if (ids.size >= PAGE_MEDIA_IDS_MAX) return [...ids];
    }
  }
  return [...ids];
}

/**
 * Whether a source carries this post's own video or post: its text names the ID as a whole
 * token (in a link or alone), or the IDs read from its page include it.
 */
export function carriesPostMedia(text: string, pageMediaIds: readonly string[] | null | undefined, postId: string | null): boolean {
  if (!postId) return false;
  if ((pageMediaIds ?? []).includes(postId)) return true;
  const escaped = postId.replace(/[-]/g, "\\-");
  return new RegExp(`(?<![A-Za-z0-9_-])${escaped}(?![A-Za-z0-9_-])`).test(text);
}

// Parts of a site's address that say nothing about whose site it is
const GENERIC_HOST_LABELS = new Set([
  "www", "m", "amp", "mobile", "edition", "news", "en", "english", "hindi", "beta", "web", "live",
  "com", "org", "net", "co", "gov", "nic", "ac", "edu",
]);

function bare(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

// Official accounts (X handles and YouTube channel handles) of outlets whose accounts are not
// named exactly as their site, keyed by the name in the site's address. Each entry is a whole
// handle, compared without the @, case, "_", "." and "-": a handle that only contains one of
// these ("@ndtvindia_live") is never on the list. An outlet whose handle is its site's name
// needs no entry (see accountIsOutlet).
export const OFFICIAL_OUTLET_ACCOUNTS: Readonly<Record<string, readonly string[]>> = {
  ndtv: ["NDTV", "ndtvindia"],
  bbc: ["BBCNews", "BBCWorld", "BBCBreaking", "BBCHindi", "BBCNewsHindi"],
  // Al Jazeera English: @AJEnglish on X, @aljazeeraenglish on YouTube
  aljazeera: ["AJEnglish", "AlJazeeraEnglish"],
  // India Today and Reuters post as their site's name on X and on YouTube (@IndiaToday,
  // @Reuters), which the exact-name rule already matches; listed so the list names them too
  indiatoday: ["IndiaToday"],
  reuters: ["Reuters"],
  apnews: ["AP", "AssociatedPress"],
  theguardian: ["guardian", "guardiannews"],
  hindustantimes: ["htTweets", "HindustanTimes"],
  wionews: ["WION", "WIONews"],
  cnn: ["CNN", "cnnbrk"],
  news18: ["CNNnews18"],
};

/**
 * Whether a post's account is the official account of the site at `sourceUrl`. Either:
 *   - its handle, without the @ and with "_", "." and "-" left out, is one of the names in the
 *     site's address ("@NDTV" and ndtv.com, "@the_hindu" and thehindu.com, "@timesofindia" and
 *     timesofindia.indiatimes.com); the top-level domain and generic parts (www, m, amp, news,
 *     ...) never count, and a handle of fewer than 3 letters never matches this way; or
 *   - the handle is listed, whole, for one of those names in `accounts` (see
 *     OFFICIAL_OUTLET_ACCOUNTS: "@ndtvindia" and ndtv.in, "@BBCWorld" and bbc.co.uk).
 * A handle that only starts or ends with the site's name or a listed handle ("@ndtv_live",
 * "@BBCNews_24") does not match.
 */
export function accountIsOutlet(
  handle: string | null | undefined,
  sourceUrl: unknown,
  accounts: Readonly<Record<string, readonly string[]>> = OFFICIAL_OUTLET_ACCOUNTS
): boolean {
  const name = bare(String(handle ?? "").trim().replace(/^@/, ""));
  if (!name) return false;
  let host = "";
  try {
    host = new URL(String(sourceUrl)).hostname.toLowerCase();
  } catch {
    return false;
  }
  const labels = host.split(".").slice(0, -1).filter((label) => !GENERIC_HOST_LABELS.has(label)).map(bare);
  if (name.length >= 3 && labels.includes(name)) return true;
  return labels.some((label) => (accounts[label] ?? []).some((listed) => bare(listed) === name));
}

/**
 * The news sites (from `newsDomains`) whose official account the post's account is, by the same
 * rule as accountIsOutlet: "@IndiaToday" gives indiatoday.in, "@BBCWorld" bbc.com and bbc.co.uk.
 * Empty for any other account.
 */
export function outletDomainsFor(
  handle: string | null | undefined,
  newsDomains: readonly string[],
  accounts: Readonly<Record<string, readonly string[]>> = OFFICIAL_OUTLET_ACCOUNTS
): string[] {
  return newsDomains.filter((domain) => accountIsOutlet(handle, `https://${domain}/`, accounts));
}

/** Whether a page is on one of these sites (the site itself or one of its subdomains) */
export function onOutletSite(rawUrl: unknown, domains: readonly string[]): boolean {
  let host = "";
  try {
    host = new URL(String(rawUrl)).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return false;
  }
  return domains.some((d) => host === d || host.endsWith(`.${d}`));
}

/**
 * Whether a source's headline closely matches the post's: at least HEADLINE_MATCH_MIN_SHARE of
 * one's words are in the other, and at least HEADLINE_MATCH_MIN_WORDS of them (see
 * headlineOverlap). Either way round, since a post's text may be longer or shorter than the
 * outlet's headline for the same story.
 */
export function headlinesMatch(postHeadline: string, sourceTitle: string): boolean {
  if (!postHeadline.trim() || !sourceTitle.trim()) return false;
  return [headlineOverlap(postHeadline, sourceTitle), headlineOverlap(sourceTitle, postHeadline)].some(
    ({ share, matched }) => share >= HEADLINE_MATCH_MIN_SHARE && matched >= HEADLINE_MATCH_MIN_WORDS
  );
}

/**
 * Whether the post is the outlet's own post of the story this source reports: the post's
 * account is the source site's (see accountIsOutlet) and the source's title closely matches
 * the post's headline (see headlinesMatch).
 */
export function outletOwnPost(post: { handle: string | null | undefined; headline: string }, source: { url: unknown; title: unknown }): boolean {
  return accountIsOutlet(post.handle, source.url) && headlinesMatch(post.headline, String(source.title ?? ""));
}

/**
 * The sources with those about the post itself (`isAboutPost`) moved to the front, each group
 * in its own order. A tier that is given only the first few sources then still sees the source
 * that ties the post's media.
 */
export function aboutPostFirst<T>(sources: T[], isAboutPost: (source: T) => boolean): T[] {
  const about = sources.filter(isAboutPost);
  if (about.length === 0) return sources;
  return [...about, ...sources.filter((s) => !isAboutPost(s))];
}
