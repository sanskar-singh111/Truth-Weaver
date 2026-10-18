// An article or headline shown on screen in a video: whether a search found that article, and
// when it was published. The screenshot in the video is never evidence by itself; only the
// article found by search counts, and only when it matches what the video shows.

// Short words that say little about which article a headline is
const STOPWORDS = new Set(
  "a an the of in on at to for and or but is are was were be been by with from as its it this that these those has have had will after over into than says said".split(" ")
);

function words(text: string): string[] {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter((w) => w.length >= 2 && !STOPWORDS.has(w));
}

// Letters and digits only, without "the" and the usual site endings: "The Valley Times" and
// "valleytimes.com" both become "valleytimes"
function compact(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/\.(com|org|net|in|co\.uk|co\.in|co|news|tv|info)(\/.*)?$/, "")
    .replace(/\bthe\b/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, "");
}

// Share of the headline's words a result's title must have, and the fewest such words
export const HEADLINE_MATCH_MIN_SHARE = 0.6;
export const HEADLINE_MATCH_MIN_WORDS = 3;

/** The share of the headline's words found in `title`, and how many that is */
export function headlineOverlap(headline: string, title: string): { share: number; matched: number } {
  const wanted = [...new Set(words(headline))];
  if (wanted.length === 0) return { share: 0, matched: 0 };
  const have = new Set(words(title));
  const matched = wanted.filter((w) => have.has(w)).length;
  return { share: matched / wanted.length, matched };
}

/** Whether a result is on, or names, the outlet shown on screen (its site, publisher or title) */
export function outletMatches(outlet: string, result: { url?: unknown; publisher?: unknown; title?: unknown }): boolean {
  const wanted = compact(outlet);
  if (wanted.length < 3) return false;
  let host = "";
  try {
    host = new URL(String(result.url ?? "")).hostname;
  } catch {}
  const candidates = [compact(host.replace(/^(m|amp|edition|www)\./, "")), compact(String(result.publisher ?? "")), compact(String(result.title ?? ""))];
  return candidates.some((c) => c.length >= 3 && (c.includes(wanted) || (c.length >= 5 && wanted.includes(c))));
}

/**
 * The search result that is the article shown in the video, or null: its title has at least
 * HEADLINE_MATCH_MIN_SHARE of the headline's words (and HEADLINE_MATCH_MIN_WORDS of them), and,
 * when an outlet was read on screen, it is on that outlet's site or names it. The best match
 * by word share wins; ties keep the search's order.
 */
export function matchShownArticle<T extends { url?: unknown; publisher?: unknown; title?: unknown }>(
  headline: string,
  outlet: string | null,
  results: T[]
): T | null {
  let best: { result: T; share: number } | null = null;
  for (const result of results) {
    const { share, matched } = headlineOverlap(headline, String(result.title ?? ""));
    if (share < HEADLINE_MATCH_MIN_SHARE || matched < Math.min(HEADLINE_MATCH_MIN_WORDS, words(headline).length)) continue;
    if (outlet && !outletMatches(outlet, result)) continue;
    if (!best || share > best.share) best = { result, share };
  }
  return best?.result ?? null;
}

// Meta tags and JSON-LD fields that carry an article's publication date
const DATE_PATTERNS = [
  /<meta[^>]+(?:property|name|itemprop)=["'](?:article:published_time|og:published_time|datePublished|publish[-_]?date|pubdate|date|dc\.date)["'][^>]*content=["']([^"']+)["']/i,
  /<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name|itemprop)=["'](?:article:published_time|og:published_time|datePublished|publish[-_]?date|pubdate)["']/i,
  /"datePublished"\s*:\s*"([^"]+)"/i,
  /<time[^>]+datetime=["']([^"']+)["']/i,
];

/** The publication date a page's HTML states, as YYYY-MM-DD, or null when it states none that can be read */
export function readPublishedDate(html: string): string | null {
  for (const pattern of DATE_PATTERNS) {
    const found = isoDay(html.match(pattern)?.[1]);
    if (found) return found;
  }
  return null;
}

/** A date string as YYYY-MM-DD (UTC), or null when it is not a date */
export function isoDay(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const direct = value.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (direct) return `${direct[1]}-${direct[2]}-${direct[3]}`;
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) return null;
  return new Date(parsed).toISOString().slice(0, 10);
}

/** Whole days from `earlier` to `later` (both YYYY-MM-DD or anything isoDay reads), or null */
export function daysBetween(earlier: unknown, later: unknown): number | null {
  const a = isoDay(earlier);
  const b = isoDay(later);
  if (!a || !b) return null;
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}
