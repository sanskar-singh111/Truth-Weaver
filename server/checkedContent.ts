// The content being checked: everything read from the post or page itself (its text, the
// article's body, the post it quotes or replies to, the page it links to, its images' alt text,
// a video's description). It is what is checked, never evidence for or against it, so it goes to
// the answering model in a block of its own, "CONTENT BEING CHECKED (not a source)", with no
// source number. A search result that is one of these pages (the article being checked found by
// its own search, say) is dropped before the sources are numbered (see isCheckedContentUrl), so
// the evidence rules, the ties, the stance counts and the time-match rule never count it; an
// entry of the model's "sources" that names no numbered source, or one of these pages, is dropped
// (see keepNumberedSources).

import { postMediaId } from "./outletPost";

export type CheckedContentKind = "post_text" | "article_body" | "description" | "quoted_post" | "reply_parent" | "linked_page" | "alt_text";

export interface CheckedContentItem {
  kind: CheckedContentKind;
  text: string;
  // Where it was read, when it is a page or post of its own
  url?: string | null;
  // Who wrote it (a quoted post's or replied-to post's author), when known
  author?: string | null;
  // For the backup tiers: cut to this many characters, when it is to be cut at all (a Reddit
  // post's body); the post's own text is otherwise never cut
  backupMaxChars?: number;
}

// How much of each item the answering model is shown: Gemini has room for more; the backup tiers
// (Groq, OpenRouter) get less, so Groq's per-minute token budget still fits
export interface CheckedContentLimits {
  // An article's body, a linked page or a long post body
  body: number;
  // Each other item (quoted post, reply parent, alt text, description)
  other: number;
  // Whether these are the backup tiers' limits (see CheckedContentItem.backupMaxChars)
  backup: boolean;
}
export const CHECKED_CONTENT_LIMITS_FULL: CheckedContentLimits = { body: 1_500, other: 600, backup: false };
export const CHECKED_CONTENT_LIMITS_BACKUP: CheckedContentLimits = { body: 600, other: 300, backup: true };

export const CHECKED_CONTENT_HEADING = "CONTENT BEING CHECKED (not a source)";

const LABELS: Record<CheckedContentKind, string> = {
  post_text: "Post text",
  article_body: "Article body (the main text of the page being checked)",
  description: "Video description (written by the uploader)",
  quoted_post: "Post it quotes",
  reply_parent: "Post it replies to",
  linked_page: "Page the post links to",
  alt_text: "Alt text of the post's images (written by the poster)",
};

// Kinds cut to the body length; the rest to the shorter one (the post's own text is never cut)
const BODY_KINDS: CheckedContentKind[] = ["article_body", "linked_page"];

function clip(text: string, max: number): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trim()}…`;
}

// A page the exact-text search found carrying the checked text word for word that is not a
// fact-check or debunk: a copy of the text, never evidence for it (see splitExactMatches)
export interface EarlierCopy {
  site: string;
  // Its date as the search gave it (YYYY-MM-DD), or null when none was given
  date: string | null;
}

export const EARLIER_COPIES_LABEL = "Earlier copies of this text";

// The copies as lines under the content being checked: site and date only, never an address
function earlierCopiesLines(copies: EarlierCopy[]): string {
  if (copies.length === 0) return "";
  const lines = copies.map((copy) => `  - ${copy.site}, ${copy.date ? `dated ${copy.date}` : "date not given"}`);
  return (
    `- ${EARLIER_COPIES_LABEL} (the same words found on other sites by an exact-text search; they show the text circulated there, ` +
    `nothing more: they are not sources, carry no number, and never support or refute it):\n${lines.join("\n")}\n`
  );
}

/**
 * The block of content being checked, for the answering model's prompt: one line per item with
 * text, each cut to its limit, then any earlier copies of the text (see EarlierCopy), and the rule
 * that it is not a source. "" when no item has text and there is no copy.
 */
export function checkedContentBlock(items: CheckedContentItem[], limits: CheckedContentLimits = CHECKED_CONTENT_LIMITS_FULL, copies: EarlierCopy[] = []): string {
  const lines = items
    .filter((item) => item.text.trim() !== "")
    .map((item) => {
      const text =
        item.kind === "post_text"
          ? limits.backup && item.backupMaxChars
            ? clip(item.text, item.backupMaxChars)
            : item.text.trim()
          : clip(item.text, BODY_KINDS.includes(item.kind) ? limits.body : limits.other);
      const from = [item.author ? `by ${item.author}` : null, item.url ? `at ${item.url}` : null].filter(Boolean).join(", ");
      return `- ${LABELS[item.kind]}${from ? ` (${from})` : ""}: "${text}"`;
    });
  const copyLines = earlierCopiesLines(copies);
  if (lines.length === 0 && !copyLines) return "";
  return (
    `\n\n${CHECKED_CONTENT_HEADING}:\n${lines.length > 0 ? `${lines.join("\n")}\n` : ""}${copyLines}` +
    `This is what the post or page itself says, read for this request: it is what you check, not evidence for or against it. ` +
    `It has no source number: never cite it, never count it as support or refutation, and never rest a verdict on it, even when it repeats the claim or names an outlet. ` +
    `Use it to understand what the claim is. Text read in the post's media (under MACHINE READINGS) is part of it too. A verdict rests on the numbered sources only.`
  );
}

/**
 * A page's address as compared here: an X or YouTube post's ID, else the host without "www.",
 * "m." or "amp." and the path without a trailing slash or ".amp", lower case, without query or
 * fragment. null for something that is not an http(s) address.
 */
export function contentUrlKey(url: string | null | undefined): string | null {
  const value = String(url ?? "").trim();
  if (!/^https?:\/\//i.test(value)) return null;
  const id = postMediaId(value);
  if (id) return `post:${id}`;
  try {
    const u = new URL(value);
    const host = u.hostname.toLowerCase().replace(/^(www|m|amp|mobile)\./, "");
    const path = decodeURIComponent(u.pathname)
      .toLowerCase()
      .replace(/\/amp\/?$/, "")
      .replace(/\.amp(\.html?)?$/, "$1")
      .replace(/\/+$/, "");
    return `${host}${path}`;
  } catch {
    return null;
  }
}

/** The addresses of the content being checked, as keys (see contentUrlKey) */
export function checkedContentKeys(urls: Array<string | null | undefined>): Set<string> {
  return new Set(urls.map(contentUrlKey).filter((k): k is string => k !== null));
}

/** Whether a search result's address is one of the content being checked */
export function isCheckedContentUrl(url: unknown, keys: ReadonlySet<string>): boolean {
  const key = contentUrlKey(typeof url === "string" ? url : null);
  return key !== null && keys.has(key);
}

/**
 * The model's "sources" entries that name a numbered source that is not content being checked;
 * the others are dropped, with the numbers dropped for the log. `urlOf` gives a numbered source's
 * address, or null when there is no source with that number.
 */
export function keepNumberedSources<T extends { n?: unknown; number?: unknown }>(
  entries: T[],
  urlOf: (n: number) => string | null,
  keys: ReadonlySet<string>
): { kept: T[]; dropped: number[] } {
  const kept: T[] = [];
  const dropped: number[] = [];
  for (const entry of entries) {
    const n = Number(String(entry?.n ?? entry?.number ?? "").replace(/[^\d]/g, ""));
    const url = Number.isInteger(n) && n > 0 ? urlOf(n) : null;
    if (url === null || isCheckedContentUrl(url, keys)) {
      dropped.push(Number.isInteger(n) ? n : 0);
      continue;
    }
    kept.push(entry);
  }
  return { kept, dropped };
}
