// The date a post or page was published, and what it changes: every search built for it names
// its year (and its month when it is recent), and the answering prompt says to judge the claim
// as of that date. A headline searched without its year finds this year's reports, which can
// be about a different event of the same name (a final, an election, a budget).

import { isoDay, readPublishedDate } from "./shownArticle";

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAY_MS = 86_400_000;

// A post this recent is searched with its month and year; an older one with its year alone.
// Within a year the month tells apart events that come round every year or month; after that the
// month's name in a query mostly matches pages that only mention the month.
export const DATE_TERM_MONTH_MAX_DAYS = 365;

/**
 * The day a URL's path gives: "/2024/6/30/...", "/2024/06/30/...", "/2024-06-30/..." or
 * "/20240630/..." (as YYYY-MM-DD), or null when the path names no whole day.
 */
export function dateFromUrlPath(rawUrl: string): string | null {
  let pathName: string;
  try {
    pathName = new URL(rawUrl).pathname;
  } catch {
    return null;
  }
  const patterns = [/\/((?:19|20)\d{2})\/(\d{1,2})\/(\d{1,2})(?=\/|$)/, /\/((?:19|20)\d{2})-(\d{2})-(\d{2})(?=[\/_-]|$)/, /\/((?:19|20)\d{2})(\d{2})(\d{2})(?=\/)/];
  for (const pattern of patterns) {
    const m = pathName.match(pattern);
    if (!m) continue;
    const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day) return date.toISOString().slice(0, 10);
  }
  return null;
}

// A YouTube watch page's upload date: its datePublished or uploadDate meta tag, or the
// "publishDate" or "uploadDate" field of the page's player data
const YOUTUBE_DATE_PATTERNS = [
  /<meta[^>]+itemprop=["'](?:datePublished|uploadDate)["'][^>]*content=["']([^"']+)["']/i,
  /<meta[^>]+content=["']([^"']+)["'][^>]*itemprop=["'](?:datePublished|uploadDate)["']/i,
  /"(?:publishDate|uploadDate)"\s*:\s*"([^"]+)"/,
];

/** The day a YouTube watch page says the video was published, as YYYY-MM-DD, or null */
export function youTubePublishedDay(html: string): string | null {
  for (const pattern of YOUTUBE_DATE_PATTERNS) {
    const found = isoDay(html.match(pattern)?.[1]);
    if (found) return found;
  }
  return null;
}

export interface PageDate {
  day: string;
  // Where the date was read: the page's own metadata, or the date in its address
  from: "page" | "url";
}

/** A page's publication day: its metadata first (see readPublishedDate), else the date in its URL's path */
export function pageDate(html: string | null, url: string): PageDate | null {
  const fromPage = html ? readPublishedDate(html) : null;
  if (fromPage) return { day: fromPage, from: "page" };
  const fromUrl = dateFromUrlPath(url);
  return fromUrl ? { day: fromUrl, from: "url" } : null;
}

/**
 * What a search for a post published on `publishedDate` (anything isoDay reads) adds: its month
 * and year ("October 2026") when it is at most DATE_TERM_MONTH_MAX_DAYS before `now`, else its
 * year ("2024"). null without a date.
 */
export function dateQueryTerm(publishedDate: string | null | undefined, now: Date = new Date()): string | null {
  const day = isoDay(publishedDate ?? null);
  if (!day) return null;
  const [year, month] = day.split("-").map(Number);
  // Whole days, from the post's day to the run's
  const age = Math.round((Date.parse(`${now.toISOString().slice(0, 10)}T00:00:00Z`) - Date.parse(`${day}T00:00:00Z`)) / DAY_MS);
  return age <= DATE_TERM_MONTH_MAX_DAYS ? `${MONTH_NAMES[month - 1]} ${year}` : String(year);
}

/**
 * `query` with `term` added at its end, unless the query already names the term's year (a query
 * the model wrote may already say "October 2026" or "2024"). Unchanged without a term.
 */
export function withDateTerm(query: string, term: string | null): string {
  const trimmed = query.trim();
  if (!term || !trimmed) return query;
  const year = term.slice(-4);
  if (new RegExp(`(?<!\\d)${year}(?!\\d)`).test(trimmed)) return query;
  return `${trimmed} ${term}`;
}

/** The answering prompt's lines for a post or page published on `publishedDate` */
export function publishedPromptLines(publishedDate: string): string {
  return `- Published: ${publishedDate}\n` + `  Judge the claim as of that date: later events can't support or contradict it.\n`;
}
