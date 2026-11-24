// The main text of a web page, from the HTML already fetched for it (no extra request, no
// parser): the paragraphs of its <article> element, or else its longest run of <p> paragraphs.
// Navigation, headers, footers, asides, forms, scripts and styles are left out first, and so are
// paragraphs that are cookie, consent, share, subscribe or "read more" text. It is content being
// checked (see server/checkedContent.ts), never a source.

// The body is kept up to this many characters; the prompt cuts it further per tier
export const ARTICLE_BODY_MAX_CHARS = 2_000;
// Less than this is not an article's body (a caption, a teaser)
export const ARTICLE_BODY_MIN_CHARS = 200;
// A paragraph shorter than this is a label, a byline or a button
const PARAGRAPH_MIN_CHARS = 25;
// Two paragraphs are in the same run when no more than this many characters of markup, and no
// text, lie between them
const RUN_GAP_MAX_CHARS = 2_500;

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", ndash: "–", mdash: "—", hellip: "…" };

function decode(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, ref: string) => {
    if (ref[0] !== "#") return ENTITIES[ref.toLowerCase()] ?? whole;
    const code = /^#x/i.test(ref) ? parseInt(ref.slice(2), 16) : parseInt(ref.slice(1), 10);
    return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });
}

const textOf = (html: string) => decode(html.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();

// Paragraphs that are the page's own furniture, not its story, in English and Hindi
const BOILERPLATE =
  /\b(cookies?|consent|subscribe|subscription|newsletter|sign up|sign in|log in|share (this|on)|follow us|all rights reserved|copyright|advertisement|read more|also read|click here|download (the|our) app|privacy policy|terms of (use|service)|whatsapp channel)\b|यह भी पढ़ें|ये भी पढ़ें|सब्सक्राइब|फॉलो करें/i;
// Attributes that mark a paragraph as such furniture
const BOILERPLATE_ATTR = /\b(class|id)\s*=\s*["'][^"']*(cookie|consent|share|social|newsletter|subscribe|promo|advert|related|caption|byline|disclaimer)[^"']*["']/i;

// The page without the parts that are never its story
function stripChrome(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|svg|template|nav|footer|header|aside|form|iframe|button|select|figure)\b[\s\S]*?<\/\1>/gi, " ");
}

interface Paragraph {
  start: number;
  end: number;
  text: string;
}

function paragraphs(html: string): Paragraph[] {
  const found: Paragraph[] = [];
  for (const m of html.matchAll(/<p\b([^>]*)>([\s\S]*?)<\/p>/gi)) {
    const start = m.index ?? 0;
    if (BOILERPLATE_ATTR.test(m[1])) continue;
    const text = textOf(m[2]);
    if (text.length < PARAGRAPH_MIN_CHARS || !/\p{L}/u.test(text) || BOILERPLATE.test(text)) continue;
    found.push({ start, end: start + m[0].length, text });
  }
  return found;
}

const joined = (list: Paragraph[]) => {
  const out: string[] = [];
  for (const p of list) if (!out.includes(p.text)) out.push(p.text);
  return out.join(" ");
};

// The run of paragraphs with the most text: consecutive ones with little markup and no text between them
function longestRun(html: string, list: Paragraph[]): string {
  let best = "";
  let run: Paragraph[] = [];
  const close = () => {
    const text = joined(run);
    if (text.length > best.length) best = text;
    run = [];
  };
  for (const p of list) {
    const prev = run[run.length - 1];
    if (prev) {
      const between = html.slice(prev.end, p.start);
      if (between.length > RUN_GAP_MAX_CHARS || textOf(between).length > PARAGRAPH_MIN_CHARS) close();
    }
    run.push(p);
  }
  close();
  return best;
}

/**
 * The main text of a page: the paragraphs of its largest <article> element when it has
 * ARTICLE_BODY_MIN_CHARS of them, else its longest run of paragraphs. Cut to `maxChars` at a word.
 * null when neither has ARTICLE_BODY_MIN_CHARS.
 */
export function articleBody(html: string | null | undefined, maxChars: number = ARTICLE_BODY_MAX_CHARS): string | null {
  if (!html) return null;
  const page = stripChrome(html);
  const articles = [...page.matchAll(/<article\b[^>]*>([\s\S]*?)<\/article>/gi)].map((m) => joined(paragraphs(m[1])));
  const fromArticle = articles.sort((a, b) => b.length - a.length)[0] ?? "";
  const body = fromArticle.length >= ARTICLE_BODY_MIN_CHARS ? fromArticle : longestRun(page, paragraphs(page));
  if (body.length < ARTICLE_BODY_MIN_CHARS) return null;
  if (body.length <= maxChars) return body;
  const cut = body.slice(0, maxChars);
  const lastSpace = cut.lastIndexOf(" ");
  return `${lastSpace > maxChars * 0.6 ? cut.slice(0, lastSpace) : cut}…`;
}
