// What the server log may quote from a user's post or media. In production (NODE_ENV is
// "production", which `npm start` and the Docker image set) the log keeps counts and lengths
// only: not the text of an X post, the lines read in an uploaded image, the visual notes on a
// picture, or the claims picked from an image's text or a recording's speech. In local
// development the text itself is logged, to debug with. There is no flag to set: the same
// check that decides how the app's own files are served decides this.

export const LOG_USER_TEXT = process.env.NODE_ENV !== "production";

function clip(text: string, maxChars: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > maxChars ? `${clean.slice(0, maxChars).trimEnd()}...` : clean;
}

/** `text` in quotes, cut to `maxChars`, when `full`; otherwise only its length */
export function quotedOrLength(text: string, maxChars: number, full: boolean = LOG_USER_TEXT): string {
  return full ? `"${clip(text, maxChars)}"` : `(${text.length} chars)`;
}

/** The lines of text read in an image: each with its role and words when `full`; otherwise how many and how long */
export function describeTextLines(lines: Array<{ role?: string; text: string }>, full: boolean = LOG_USER_TEXT): string {
  if (full) return lines.map((l, i) => `[${i}] ${l.role} "${clip(l.text, 60)}"`).join(" | ");
  const chars = lines.reduce((sum, l) => sum + l.text.length, 0);
  return `${chars} chars in all`;
}

interface NotesContent {
  subject: string | null;
  names: string[];
  dates: string[];
  place: string | null;
  other_text: string[];
  objects: string[];
  oddities?: string[] | null;
  claim_frames: Array<{ id: string; headline: string | null; outlet: string | null; date: string | null; slide_text: string | null }>;
}

/** Visual notes as the log may show them: every field quoted when `full`; otherwise how many of each */
export function describeNotesContent(notes: NotesContent, full: boolean = LOG_USER_TEXT): string {
  if (full) {
    const quoted = (items: string[]) => items.map((t) => `"${t}"`).join("; ") || "none";
    return (
      `subject: ${notes.subject ? `"${notes.subject}"` : "none"} | names: ${quoted(notes.names)} | dates: ${quoted(notes.dates)} | ` +
      `place: ${notes.place ? `"${notes.place}"` : "none"} | other text: ${quoted(notes.other_text)} | objects: ${notes.objects.join(", ") || "none"} | oddities: ${(notes.oddities ?? []).join(", ") || "none"}` +
      (notes.claim_frames.length > 0
        ? ` | claim frames: ${notes.claim_frames
            .map((f) => `${f.id}: headline ${f.headline ? `"${f.headline}"` : "none"}, outlet ${f.outlet ? `"${f.outlet}"` : "none"}, date ${f.date ? `"${f.date}"` : "none"}, slide ${f.slide_text ? `"${clip(f.slide_text, 80)}"` : "none"}`)
            .join("; ")}`
        : "")
    );
  }
  const has = (value: string | null) => (value ? "yes" : "no");
  return (
    `subject: ${has(notes.subject)} | names: ${notes.names.length} | dates: ${notes.dates.length} | place: ${has(notes.place)} | ` +
    `other text: ${notes.other_text.length} | objects: ${notes.objects.length} | oddities: ${(notes.oddities ?? []).length}` +
    (notes.claim_frames.length > 0 ? ` | claim frames: ${notes.claim_frames.length}` : "")
  );
}

/** A picked claim as the log may show it: its words when `full`; otherwise its length */
export function describeClaimText(claim: string, full: boolean = LOG_USER_TEXT): string {
  return quotedOrLength(claim, 90, full);
}
