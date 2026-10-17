// Takes personal details out of the visual notes (see writeVisualNotes in server.ts) before
// they are logged, sent to the query writer, saved or shown. Search needs the names, places,
// organisations, dates and headlines in a picture, not a phone number or an email address.
// The notes model is also told not to copy these; this is the check that does not rely on it.

export const REMOVED = "[removed]";

// Dates in common formats, kept: 17-10-2026, 17/10/2026, 17.10.2026 (day or month first, two-
// or four-digit year) and 2026-10-17. Not part of a longer run of digits.
const DATE = String.raw`(?<!\d)(?:${["-", "/", "\\."]
  .map((sep) => String.raw`\d{1,2}${sep}\d{1,2}${sep}(?:\d{4}|\d{2})`)
  .join("|")}|\d{4}-\d{1,2}-\d{1,2})(?!\d)`;
// Six or more digits, with single spaces or dashes allowed between them and an optional
// leading "+": phone numbers, PIN codes, ID and account numbers
const DIGIT_RUN = String.raw`\+?\d(?:[ -]?\d){5,}`;
const EMAIL = String.raw`[\w.+-]+@[\w-]+(?:\.[\w-]+)+`;
// The date alternative comes first, so a date is matched (and kept) before it can be read as
// a run of digits
const PERSONAL = new RegExp(`(${DATE})|${EMAIL}|${DIGIT_RUN}`, "g");

/** `text` with email addresses and runs of six or more digits replaced by "[removed]". */
export function redactNoteText(text: string): string {
  return text.replace(PERSONAL, (match, date: string | undefined) => (date ? match : REMOVED));
}

/**
 * A text field of the notes as it may be used: whitespace collapsed, personal details removed,
 * then cut to `maxChars`. null when nothing is left.
 */
export function cleanNoteText(value: unknown, maxChars: number): string | null {
  if (typeof value !== "string") return null;
  const text = redactNoteText(value.replace(/\s+/g, " ").trim()).slice(0, maxChars).trim();
  return text || null;
}
