// The date an uploaded image's EXIF says it was taken, against a date its claim states: more
// than DATE_GAP_FLAG_DAYS apart is flagged in the report. EXIF can be edited or removed, and a
// claim may be about an earlier event, so the flag is a reason to look closer, not proof.

export const DATE_GAP_FLAG_DAYS = 7;

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const DAY_MS = 86_400_000;

// A date a text states, as the range of days it covers (one day, or a whole month)
export interface StatedDate {
  text: string;
  from: string;
  to: string;
}

const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

function dayRange(year: number, month: number, day: number, text: string): StatedDate | null {
  if (month < 0 || month > 11 || day < 1 || day > 31 || year < 1900 || year > 2100) return null;
  const ms = Date.UTC(year, month, day);
  if (new Date(ms).getUTCDate() !== day) return null;
  return { text, from: iso(ms), to: iso(ms) };
}

const monthIndex = (name: string) => MONTHS.indexOf(name.slice(0, 3).toLowerCase());

/**
 * The dates `text` states: "17 October 2026", "October 17, 2026", "17/10/2026" (day first, as
 * written in India, unless the second number cannot be a month), "2026-10-17", and a month
 * alone ("October 2026"), which covers the whole month.
 */
export function statedDates(text: string): StatedDate[] {
  const found: StatedDate[] = [];
  const taken: Array<[number, number]> = [];
  const add = (date: StatedDate | null, start: number, end: number) => {
    if (!date || taken.some(([a, b]) => start < b && end > a)) return;
    taken.push([start, end]);
    found.push(date);
  };
  const month = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?";
  const patterns: Array<[RegExp, (m: RegExpMatchArray) => StatedDate | null]> = [
    [/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/g, (m) => dayRange(Number(m[1]), Number(m[2]) - 1, Number(m[3]), m[0])],
    [
      /\b(\d{1,2})[./-](\d{1,2})[./-](\d{4})\b/g,
      (m) => {
        const [a, b] = [Number(m[1]), Number(m[2])];
        return b > 12 && a <= 12 ? dayRange(Number(m[3]), a - 1, b, m[0]) : dayRange(Number(m[3]), b - 1, a, m[0]);
      },
    ],
    [new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${month},?\\s+(\\d{4})\\b`, "gi"), (m) => dayRange(Number(m[3]), monthIndex(m[2]), Number(m[1]), m[0])],
    [new RegExp(`\\b${month}\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})\\b`, "gi"), (m) => dayRange(Number(m[3]), monthIndex(m[1]), Number(m[2]), m[0])],
    [
      new RegExp(`\\b${month},?\\s+(\\d{4})\\b`, "gi"),
      (m) => {
        const index = monthIndex(m[1]);
        const year = Number(m[2]);
        if (index < 0 || year < 1900 || year > 2100) return null;
        return { text: m[0], from: iso(Date.UTC(year, index, 1)), to: iso(Date.UTC(year, index + 1, 0)) };
      },
    ],
  ];
  // Fuller forms first, so "17 October 2026" is not also read as "October 2026"
  for (const [pattern, read] of patterns) {
    for (const m of text.matchAll(pattern)) add(read(m), m.index ?? 0, (m.index ?? 0) + m[0].length);
  }
  return found;
}

export interface ExifDateCheck {
  // The EXIF date taken as the report shows it, and its day
  exif_date: string;
  exif_day: string;
  // The stated date furthest from it, as written, and the days between (0 inside a stated month)
  stated: string;
  days_apart: number;
  flagged: boolean;
  note: string;
}

/**
 * The EXIF date taken (as the server writes it: "2026-10-17 14:03:00 ...") against the dates the
 * claim's texts state: the stated date furthest from it, flagged when more than
 * DATE_GAP_FLAG_DAYS apart. null when the file has no date taken or the texts state no date.
 */
export function exifDateCheck(exifDate: string | null | undefined, texts: string[]): ExifDateCheck | null {
  const day = exifDate?.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!exifDate || !day) return null;
  const exifMs = Date.UTC(Number(day[1]), Number(day[2]) - 1, Number(day[3]));
  let furthest: { date: StatedDate; days: number } | null = null;
  for (const date of texts.flatMap((t) => statedDates(t ?? ""))) {
    const from = Date.parse(`${date.from}T00:00:00Z`);
    const to = Date.parse(`${date.to}T00:00:00Z`);
    const days = exifMs < from ? Math.round((from - exifMs) / DAY_MS) : exifMs > to ? Math.round((exifMs - to) / DAY_MS) : 0;
    if (!furthest || days > furthest.days) furthest = { date, days };
  }
  if (!furthest) return null;
  const flagged = furthest.days > DATE_GAP_FLAG_DAYS;
  return {
    exif_date: exifDate,
    exif_day: iso(exifMs),
    stated: furthest.date.text,
    days_apart: furthest.days,
    flagged,
    note: flagged
      ? `The file's EXIF date taken (${iso(exifMs)}) is ${furthest.days} days from the date the claim states ("${furthest.date.text}"). EXIF can be edited, and a photo can be taken after the event it shows, so this is a reason to look closer, not proof.`
      : `The file's EXIF date taken (${iso(exifMs)}) is within ${DATE_GAP_FLAG_DAYS} days of the date the claim states ("${furthest.date.text}").`,
  };
}
