// Source snippets come from search APIs as scraped page text. These helpers take out page
// furniture before a snippet is shown. They change only what is displayed: the snippet the
// answering model was given is not affected.

// Length a snippet is cut to before "Show more" (and in print)
export const SNIPPET_CAP_CHARS = 300;

// Scoreboard flag widgets read as "LIONS Flag LIONS BOR Flag BOR null"
const FLAG_WIDGET = /\b([A-Z]{2,8}) Flag \1\b/g;

export function cleanSnippet(raw?: string | null): string {
  if (!raw) return "";
  const hasFlagWidget = new RegExp(FLAG_WIDGET.source).test(raw);
  return (
    raw
      // Markdown images, then links (keeping the link text)
      .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
      .replace(/\[([^\]]+)\]\((?:https?:\/\/|\/)[^)]*\)/g, "$1")
      // Markdown heading markers and bold markers
      .replace(/(^|\s)#{1,6}(?=\s)/g, "$1")
      .replace(/\*\*|__/g, "")
      // Elided-text markers: [...] and […]
      .replace(/\[\s*(?:\.\s*){3}\]|\[\s*…\s*\]/g, " ")
      // Flag widgets, and the empty "null" scores beside them
      .replace(FLAG_WIDGET, " ")
      .replace(hasFlagWidget ? /\bnull\b/g : /$^/, " ")
      // Advertisement labels: one or more standing alone, not "Advertisement revenue..."
      .replace(/(^|[\s.!?:])(?:(?:Advertisement|ADVERTISEMENT)\s*)+(?=$|[A-Z0-9"“'(])/g, "$1")
      .replace(/\s+/g, " ")
      .replace(/^[\s,;:.|-]+/, "")
      .trim()
  );
}

// The snippet cut at a word boundary near SNIPPET_CAP_CHARS, with an ellipsis when cut
export function capSnippet(text: string, cap = SNIPPET_CAP_CHARS): string {
  if (text.length <= cap) return text;
  const cut = text.slice(0, cap);
  const lastSpace = cut.lastIndexOf(" ");
  return (lastSpace > cap * 0.6 ? cut.slice(0, lastSpace) : cut).replace(/[\s,;:.-]+$/, "") + "…";
}
