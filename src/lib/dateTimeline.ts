// The report's timeline: the dates the result actually holds (when the post was published, the
// sources' dates as the search gave them, and when fact-checks were published), each by its day,
// oldest first. A date is used only when it names its year, month and day; "3 days ago" and the
// like are left out, and so is a date after tomorrow. No date is guessed.

export const TIMELINE_MIN_ITEMS = 2;

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const validDay = (y: number, m: number, d: number): string | null => {
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCMonth() !== m - 1) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
};

/**
 * The day a date names, as YYYY-MM-DD, or null when it names none: "2026-10-09", "2026-10-09 22:41
 * UTC", "Thu, 09 Oct 2026 07:00:00 GMT", "Oct 9, 2026" and "9 October 2026" do; "3 days ago" does not.
 * The day is the one written, without moving it to another time zone.
 */
export function realDay(text: string | null | undefined, now: Date = new Date()): string | null {
  const raw = (text ?? "").trim();
  if (!raw || /\b(ago|yesterday|today|tomorrow)\b/i.test(raw)) return null;
  let day: string | null = null;
  const iso = raw.match(/^(\d{4})-(\d{2})-(\d{2})(?![\d])/);
  if (iso) day = validDay(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  else {
    const words = raw.replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, " ");
    const year = words.match(/\b(19\d{2}|20\d{2})\b/);
    const month = words.toLowerCase().match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\b/);
    const dayOfMonth = words.replace(/\b(19|20)\d{2}\b/g, " ").match(/\b(\d{1,2})(?:st|nd|rd|th)?\b/);
    if (year && month && dayOfMonth) day = validDay(Number(year[1]), MONTHS.indexOf(month[1]) + 1, Number(dayOfMonth[1]));
  }
  if (!day) return null;
  const tomorrow = new Date(now.getTime() + 24 * 3600 * 1000).toISOString().slice(0, 10);
  return day > tomorrow ? null : day;
}

/** A day as the report writes it: "9 October 2026" */
export function dayText(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  return `${d} ${MONTH_NAMES[m - 1]} ${y}`;
}

export interface TimelineItem {
  day: string;
  kind: "post" | "source" | "fact_check";
  // What happened that day: "Post published on X", "Source [3] published", ...
  label: string;
  title: string | null;
  url: string | null;
}

/**
 * The dated items, oldest first (the post before others on its day), each once by link and day.
 * Empty when fewer than TIMELINE_MIN_ITEMS have a real date, so the report skips the timeline.
 */
export function timelineItems(input: {
  post?: { postedAt?: string | null; platform?: string | null; url?: string | null } | null;
  sources?: Array<{ date?: string | null; title?: string | null; publisher?: string | null; url?: string | null; number?: number | null }>;
  // aboutThisClaim: whether the answering model judged the fact-check to review this claim
  factChecks?: Array<{ reviewDate?: string | null; title?: string | null; publisher?: string | null; url?: string | null; rating?: string | null; aboutThisClaim?: boolean }>;
  now?: Date;
}): TimelineItem[] {
  const now = input.now ?? new Date();
  const items: TimelineItem[] = [];
  const postDay = realDay(input.post?.postedAt, now);
  if (postDay) items.push({ day: postDay, kind: "post", label: `Post published${input.post?.platform ? ` on ${input.post.platform}` : ""}`, title: null, url: input.post?.url ?? null });
  for (const fc of input.factChecks ?? []) {
    const day = realDay(fc.reviewDate, now);
    if (!day) continue;
    const label = `Fact-check published${fc.publisher ? ` by ${fc.publisher}` : ""}${fc.rating ? `, rated "${fc.rating}"` : ""}${fc.aboutThisClaim ? "" : " (may be about a different claim)"}`;
    items.push({ day, kind: "fact_check", label, title: fc.title ?? null, url: fc.url ?? null });
  }
  for (const s of input.sources ?? []) {
    const day = realDay(s.date, now);
    if (!day) continue;
    items.push({ day, kind: "source", label: `${s.number ? `Source [${s.number}]` : "Source"} published${s.publisher ? ` by ${s.publisher}` : ""}`, title: s.title ?? null, url: s.url ?? null });
  }
  const seen = new Set<string>();
  const unique = items.filter((item) => {
    const key = `${item.url ?? item.label}|${item.day}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const order = { post: 0, fact_check: 1, source: 2 };
  unique.sort((a, b) => (a.day === b.day ? order[a.kind] - order[b.kind] : a.day < b.day ? -1 : 1));
  return unique.length >= TIMELINE_MIN_ITEMS ? unique : [];
}
