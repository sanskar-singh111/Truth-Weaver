// The date limits of a Tavily news search (topic "news"). Tavily takes either start_date and
// end_date (YYYY-MM-DD) or a time_range counted back from today ("day", "week", "month",
// "year"); see https://docs.tavily.com/documentation/api-reference/endpoint/search.

export type NewsWindow = { startDate: string; endDate: string } | { timeRange: "year" };

const DAY_MS = 86_400_000;
// Around a post: from this many days before the day it was posted to this many after, about a
// week. A post is usually about the last few days, so most of the window comes before it.
export const POST_WINDOW_DAYS_BEFORE = 5;
export const POST_WINDOW_DAYS_AFTER = 2;
// Around a day a claim names: reports can come before (announcements) or after it
export const CLAIM_DAY_WINDOW_DAYS = 7;
// After a month a claim names, reports keep coming for a while
export const CLAIM_MONTH_EXTRA_DAYS = 7;

const ymd = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** The window around a post's publishedDate ("2026-10-16 20:22 UTC"), or null without one. */
export function newsWindowAroundPost(publishedDate?: string): NewsWindow | null {
  const match = publishedDate?.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const day = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return { startDate: ymd(day - POST_WINDOW_DAYS_BEFORE * DAY_MS), endDate: ymd(day + POST_WINDOW_DAYS_AFTER * DAY_MS) };
}

const MONTHS: Array<[number, string[]]> = [
  [1, ["january", "jan", "जनवरी"]],
  [2, ["february", "feb", "फरवरी", "फ़रवरी"]],
  [3, ["march", "mar", "मार्च"]],
  [4, ["april", "apr", "अप्रैल"]],
  [5, ["may", "मई"]],
  [6, ["june", "jun", "जून"]],
  [7, ["july", "jul", "जुलाई"]],
  [8, ["august", "aug", "अगस्त"]],
  [9, ["september", "sept", "sep", "सितंबर", "सितम्बर"]],
  [10, ["october", "oct", "अक्टूबर"]],
  [11, ["november", "nov", "नवंबर", "नवम्बर"]],
  [12, ["december", "dec", "दिसंबर", "दिसम्बर"]],
];
const MONTH_BY_NAME = new Map(MONTHS.flatMap(([n, names]) => names.map((name) => [name.normalize("NFC"), n] as const)));
const MONTH_PATTERN = MONTHS.flatMap(([, names]) => names)
  .sort((a, b) => b.length - a.length)
  .join("|");

function plausibleYear(year: number, now: Date): boolean {
  return year >= 1990 && year <= now.getUTCFullYear() + 1;
}

function validDay(year: number, month: number, day: number): number | null {
  const ms = Date.UTC(year, month - 1, day);
  const date = new Date(ms);
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? ms : null;
}

/**
 * The window for the first date a claim's text names, or null when it names none: a day
 * ("10 October 2026", "October 10, 2026", "2026-10-10") gives CLAIM_DAY_WINDOW_DAYS on each
 * side; a month and year ("October 2026") gives that month plus CLAIM_MONTH_EXTRA_DAYS; a year
 * on its own gives that calendar year. Years before 1990 or after next year are ignored.
 */
export function newsWindowForClaimDate(text: string, now: Date = new Date()): NewsWindow | null {
  const t = text.normalize("NFC");
  const dayWindow = (ms: number | null): NewsWindow | null =>
    ms === null ? null : { startDate: ymd(ms - CLAIM_DAY_WINDOW_DAYS * DAY_MS), endDate: ymd(ms + CLAIM_DAY_WINDOW_DAYS * DAY_MS) };
  const monthOf = (name: string) => MONTH_BY_NAME.get(name.toLowerCase().replace(/\.$/, "")) ?? null;
  const notLetter = "(?![\\p{L}\\p{M}])";

  const iso = t.match(/(?<!\d)(\d{4})-(\d{2})-(\d{2})(?!\d)/);
  if (iso && plausibleYear(Number(iso[1]), now)) {
    const window = dayWindow(validDay(Number(iso[1]), Number(iso[2]), Number(iso[3])));
    if (window) return window;
  }
  const dayMonthYear = t.match(new RegExp(`(?<!\\d)(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MONTH_PATTERN})\\.?${notLetter},?\\s+(\\d{4})(?!\\d)`, "iu"));
  if (dayMonthYear && plausibleYear(Number(dayMonthYear[3]), now)) {
    const month = monthOf(dayMonthYear[2]);
    const window = month ? dayWindow(validDay(Number(dayMonthYear[3]), month, Number(dayMonthYear[1]))) : null;
    if (window) return window;
  }
  const monthDayYear = t.match(new RegExp(`(?<![\\p{L}\\p{M}])(${MONTH_PATTERN})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})(?!\\d)`, "iu"));
  if (monthDayYear && plausibleYear(Number(monthDayYear[3]), now)) {
    const month = monthOf(monthDayYear[1]);
    const window = month ? dayWindow(validDay(Number(monthDayYear[3]), month, Number(monthDayYear[2]))) : null;
    if (window) return window;
  }
  const monthYear = t.match(new RegExp(`(?<![\\p{L}\\p{M}])(${MONTH_PATTERN})\\.?${notLetter},?\\s+(\\d{4})(?!\\d)`, "iu"));
  if (monthYear && plausibleYear(Number(monthYear[2]), now)) {
    const month = monthOf(monthYear[1]);
    if (month) {
      const year = Number(monthYear[2]);
      const lastDay = Date.UTC(year, month, 0);
      return { startDate: ymd(Date.UTC(year, month - 1, 1)), endDate: ymd(lastDay + CLAIM_MONTH_EXTRA_DAYS * DAY_MS) };
    }
  }
  const year = t.match(/(?<![\d\p{L}])((?:19|20)\d{2})(?![\d\p{L}])/u);
  if (year && plausibleYear(Number(year[1]), now)) {
    return { startDate: `${year[1]}-01-01`, endDate: `${year[1]}-12-31` };
  }
  return null;
}

/** "2026-10-11 to 2026-10-18", or "the last 12 months" */
export function describeNewsWindow(window: NewsWindow): string {
  return "timeRange" in window ? "the last 12 months" : `${window.startDate} to ${window.endDate}`;
}
