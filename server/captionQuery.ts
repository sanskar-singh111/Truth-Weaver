// A post's own words as a search query. Fact-checkers quote a viral caption word for word, so
// for a post with an image or video the caption is searched as it stands (on fact-checkers'
// sites only, see server.ts), alongside the query the query writer gives.

import { containsWord } from "./relevance";

// About as many words as a fact-check quotes from a caption, and short enough for a search
export const CAPTION_QUERY_MAX_WORDS = 15;
// Fewer words than this are not worth a search of their own
const CAPTION_QUERY_MIN_WORDS = 3;

// A link with or without its scheme, including X's pic.twitter.com image links
const LINK = /^(?:[a-z][a-z0-9+.-]*:\/\/|www\.|pic\.twitter\.com\/)/i;
// Punctuation at either end of a word ("word," "(word)" "...word")
const EDGE_PUNCTUATION = /^[^\p{L}\p{M}\p{N}]+|[^\p{L}\p{M}\p{N}]+$/gu;

/**
 * The post's text with links, @handles and #hashtags taken out, quotation marks dropped (a
 * search could read them as a phrase operator) and punctuation trimmed from each word, cut to
 * the first CAPTION_QUERY_MAX_WORDS words. null when fewer than CAPTION_QUERY_MIN_WORDS are left.
 */
export function captionQueryText(text: string): string | null {
  const words: string[] = [];
  for (const token of text.normalize("NFC").split(/\s+/)) {
    if (!token || LINK.test(token) || token.includes("://") || /^[#@＃]/u.test(token)) continue;
    const word = token.replace(EDGE_PUNCTUATION, "");
    // Emoji, dashes and other tokens with no letter or digit are dropped
    if (!/[\p{L}\p{N}]/u.test(word)) continue;
    words.push(word);
    if (words.length >= CAPTION_QUERY_MAX_WORDS) break;
  }
  return words.length >= CAPTION_QUERY_MIN_WORDS ? words.join(" ") : null;
}

// Consecutive caption words a result must have to count as quoting the post
export const CAPTION_QUOTE_RUN_WORDS = 4;

/**
 * True when `text` (a result's title and snippet) has CAPTION_QUOTE_RUN_WORDS consecutive words
 * of the caption (all of it when it is shorter), as whole words, whatever the case. A
 * fact-check of the post quotes it, in the post's own language, which the relevance check's
 * English and Hindi names may not match.
 */
export function quotesCaption(text: string, caption: string): boolean {
  const words = caption.split(" ").filter(Boolean);
  const run = Math.min(CAPTION_QUOTE_RUN_WORDS, words.length);
  if (run === 0) return false;
  for (let i = 0; i + run <= words.length; i++) {
    if (containsWord(text, words.slice(i, i + run).join(" "))) return true;
  }
  return false;
}

/**
 * The caption search's results that may be added to the sources: those that quote the post or
 * pass the relevance check, like any other source. A fact-checker's site holds checks of many
 * other posts about the same place or person, so being on such a site is not enough. The rest
 * are returned as `dropped`, for the log.
 */
export function captionResultsToAdd<T>(results: T[], quotesPost: (r: T) => boolean, isRelevant: (r: T) => boolean): { kept: T[]; dropped: T[] } {
  const kept: T[] = [];
  const dropped: T[] = [];
  for (const r of results) (quotesPost(r) || isRelevant(r) ? kept : dropped).push(r);
  return { kept, dropped };
}
