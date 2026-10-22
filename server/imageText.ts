// The text read in an uploaded image sent with no claim, line by line, with what each line is
// (a post's author, its text, a fact-check card's publisher or rating...): how it is read from
// the notes model's answer, given to the claim picker, and who says what in it. A screenshot of a
// post means "this account posted it", and a fact-check card means "this fact-checker rated it":
// each is a claim of its own, made here in code so it never depends on the picker (see
// whoSaysWhatClaims). server.ts does the calls.

import { cleanNoteText } from "./noteRedact";
import { groupVideoClaims, type TranscriptSegment, type VideoClaim } from "./videoSpeech";
import { rankClaims } from "./claimRank";

export const IMAGE_TEXT_ROLES = [
  "post_author",
  "post_text",
  "post_date",
  "fact_check_publisher",
  "fact_check_claim",
  "fact_check_rating",
  "headline",
  "outlet",
  "date",
  "caption",
  "other",
] as const;
export type ImageTextRole = (typeof IMAGE_TEXT_ROLES)[number];

// How a line's role is named to the claim picker and in the report
export const IMAGE_TEXT_ROLE_LABEL: Record<ImageTextRole, string> = {
  post_author: "post's author",
  post_text: "post's text",
  post_date: "post's date",
  fact_check_publisher: "fact-checker",
  fact_check_claim: "claim the fact-check rates",
  fact_check_rating: "fact-check rating",
  headline: "headline",
  outlet: "outlet or site",
  date: "date",
  caption: "caption",
  other: "other text",
};

// Lines read at most, and the longest a line may be
export const IMAGE_TEXT_MAX_LINES = 40;
export const IMAGE_TEXT_LINE_MAX_CHARS = 300;

/**
 * The "text_lines" of the notes model's answer that can be used, in reading order: each with a
 * known role (an unknown one is "other") and text left after personal details are removed (see
 * cleanNoteText). Repeated lines are kept once.
 */
export function readImageTextLines(value: unknown): TranscriptSegment[] {
  const lines: TranscriptSegment[] = [];
  const seen = new Set<string>();
  for (const entry of Array.isArray(value) ? value : []) {
    if (lines.length >= IMAGE_TEXT_MAX_LINES) break;
    const text = cleanNoteText(entry?.text, IMAGE_TEXT_LINE_MAX_CHARS);
    if (!text || !/[\p{L}\p{N}]/u.test(text)) continue;
    const role: ImageTextRole = (IMAGE_TEXT_ROLES as readonly string[]).includes(entry?.role) ? entry.role : "other";
    const key = `${role}|${text.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    // An image has no times: every line is at 0
    lines.push({ start: 0, end: 0, text, role });
  }
  return lines;
}

const roleLabel = (role: string | undefined) => IMAGE_TEXT_ROLE_LABEL[(role ?? "other") as ImageTextRole] ?? IMAGE_TEXT_ROLE_LABEL.other;

/** The lines as numbered lines for a model, each with its role: "[3] (post's text) text" */
export function imageTextForModel(lines: TranscriptSegment[], maxChars: number): string {
  const out: string[] = [];
  let used = 0;
  for (const [i, line] of lines.entries()) {
    const text = `[${i}] (${roleLabel(line.role)}) ${line.text}`;
    if (used + text.length + 1 > maxChars) break;
    out.push(text);
    used += text.length + 1;
  }
  return out.join("\n");
}

/** Where a claim's line is, for a prompt or a log: "the post's text (line 3)" */
export function imageLinePlace(line: TranscriptSegment | undefined, index: number): string {
  return `the ${roleLabel(line?.role)} (line ${index})`;
}

const words = (text: string, max: number) => text.split(/\s+/).filter(Boolean).slice(0, max).join(" ");
const CLAIM_QUOTE_MAX_CHARS = 200;

function codeClaim(fields: Pick<VideoClaim, "segment" | "transcript_line" | "quote" | "topic" | "claim" | "query" | "kind" | "speaker">): VideoClaim {
  return {
    id: "",
    start: 0,
    end: 0,
    group: 0,
    number_check: { status: "ok", said: [], picked: [] },
    uncertain: [],
    named: fields.speaker ? [{ name: fields.speaker, written: fields.speaker }] : [],
    names: null,
    tied_by: null,
    frame_seconds: null,
    frame_thumbnail: null,
    screen: null,
    screen_note: null,
    shown_article: null,
    search: null,
    fact_check: null,
    source_numbers: [],
    relevant_sources: [],
    verdict: null,
    reasoning: null,
    verdict_note: null,
    ...fields,
  };
}

/**
 * Who says what in the image, as claims made in code: for a screenshot of a post (a line of its
 * author and one of its text), that the author posted that text ("attribution", tied only by a
 * source quoting them or their own upload); for a fact-check card (a line naming the
 * fact-checker and one with its rating), that the fact-checker gave that rating ("fact_check",
 * tied only by its own page). None when the image shows neither.
 */
export function whoSaysWhatClaims(lines: TranscriptSegment[]): VideoClaim[] {
  const claims: VideoClaim[] = [];
  const first = (role: ImageTextRole) => lines.findIndex((l) => l.role === role);
  const author = first("post_author");
  const postText = first("post_text");
  if (author !== -1 && postText !== -1) {
    const who = lines[author].text.slice(0, 80);
    const said = lines[postText].text;
    const quote = said.length > CLAIM_QUOTE_MAX_CHARS ? `${said.slice(0, CLAIM_QUOTE_MAX_CHARS).trim()}…` : said;
    claims.push(
      codeClaim({
        segment: postText,
        transcript_line: said,
        quote: said,
        topic: "who posted it",
        claim: `${who} posted: "${quote}"`,
        query: `${who.replace(/[@"#]/g, " ").replace(/\s+/g, " ").trim()} ${words(said.replace(/["#@]/g, " "), 10)}`.slice(0, 160),
        kind: "attribution",
        speaker: who,
      })
    );
  }
  const publisher = first("fact_check_publisher");
  const rating = first("fact_check_rating");
  if (publisher !== -1 && rating !== -1) {
    const who = lines[publisher].text.slice(0, 80);
    const rated = first("fact_check_claim");
    const what = rated !== -1 ? lines[rated].text : null;
    const clipped = what && what.length > CLAIM_QUOTE_MAX_CHARS ? `${what.slice(0, CLAIM_QUOTE_MAX_CHARS).trim()}…` : what;
    claims.push(
      codeClaim({
        segment: rating,
        transcript_line: lines[rating].text,
        quote: lines[rating].text,
        topic: "who rated it",
        claim: clipped ? `${who} rated the claim "${clipped}" as ${lines[rating].text}` : `${who} gave the rating "${lines[rating].text}" shown in this image`,
        query: `${who.replace(/["#@]/g, " ").trim()} fact check ${words((what ?? "").replace(/["#@]/g, " "), 10)}`.replace(/\s+/g, " ").trim().slice(0, 160),
        kind: "fact_check",
        speaker: who,
      })
    );
  }
  return claims;
}

/**
 * The picked claims with who says what (see whoSaysWhatClaims) put first, at most `max` in all,
 * then ranked as every claim list is (claims that charge someone first, see rankClaims),
 * numbered V1, V2... in that order and grouped by topic.
 */
export function withWhoSaysWhat(picked: VideoClaim[], lines: TranscriptSegment[], max: number): VideoClaim[] {
  const ranked = rankClaims([...whoSaysWhatClaims(lines), ...picked].slice(0, max));
  ranked.forEach((claim, i) => (claim.id = `V${i + 1}`));
  groupVideoClaims(ranked);
  return ranked;
}
