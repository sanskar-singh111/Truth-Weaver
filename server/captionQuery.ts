// A post's own words as a search query. Fact-checkers quote a viral caption word for word, so
// for a post with an image or video the caption is searched as it stands (on fact-checkers'
// sites only, see server.ts), alongside the query the query writer gives.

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
