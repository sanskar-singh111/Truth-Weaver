// Source snippets come from search APIs as scraped page text. These helpers take out page
// furniture before a snippet is shown and pick the part of it that matches the claim. They
// change only what is displayed: the snippet the answering model was given is not affected.

// Length a snippet is cut to when no part of it can be matched to the claim
export const SNIPPET_CAP_CHARS = 300;
// Longest excerpt shown before "Show more"
export const EXCERPT_MAX_CHARS = 360;

// Scoreboard flag widgets read as "LIONS Flag LIONS BOR Flag BOR null"
const FLAG_WIDGET = /\b([A-Z]{2,8}) Flag \1\b/g;

// Page controls that scrapers pick up as text. Matched case-sensitively, as they appear on
// buttons and labels, so the same words in a sentence ("go to the comments") are kept.
const PAGE_CONTROLS = [
  /\b(?:Live\s+)*(?:Video\s+)?Duration\s+\d{1,3}\s+minutes?(?:\s+\d{1,2}\s+seconds?)?/g,
  /\b(?:Live\s+)*(?:Video\s+)?Duration\s+\d{1,2}:\d{2}(?::\d{2})?/g,
  /\bBookmark(?:\s+(?:popover|Comments))?\b/g,
  /\b(?:Go to|Show|View|Hide) comments\b/g,
  /\bSkip to (?:main )?content\b/g,
  /\b(?:Toggle navigation|Open menu|Close menu|Listen to this article|Copy link|Print this page)\b/g,
  // Share buttons, alone or in a chain: "Share this via Bluesky Share this via Facebook ..."
  /\bShare(?: this(?: (?:article|story|page|post))?)? (?:on|via|to) (?:Facebook|Twitter|X|WhatsApp|LinkedIn|Telegram|Email|E-mail|Bluesky|Reddit|Threads|Mastodon|Pinterest|Messenger|SMS|Printer|Print)\b/g,
  /\bOther ways to share\b/g,
];

// "SiteName logo" image labels, unless a sentence is talking about a logo ("the new logo")
const LOGO_LABEL =
  /(?<!\b(?:the|a|an|its|their|his|her|new|old|our|your|this|that)\s)\b(?!(?:The|A|An|Its|Their|His|Her|New|Old|Our|Your|This|That)\s)[A-Z][\w.&-]* logo\b/g;

// Leftover CSS class names such as "body-container-line-1": lowercase words joined by hyphens
// or underscores, three parts or more, ending in a number or holding a layout word. Hyphenated
// words like "state-of-the-art" or "covid-19" do not match.
const LAYOUT_WORD = "container|wrapper|line|col|row|grid|btn|button|icon|nav|header|footer|module|block|item|widget|card|layout|section|inner|outer|content|body|main|sidebar";
const CLASS_NAME = new RegExp(
  String.raw`\b[a-z][a-z0-9]*(?:[-_][a-z0-9]+){2,}\b`,
  "g"
);
function isClassName(token: string): boolean {
  if (token.includes("_")) return true;
  const parts = token.split("-");
  return /^\d+$/.test(parts[parts.length - 1]) || parts.some((p) => new RegExp(`^(?:${LAYOUT_WORD})$`).test(p));
}

// Section names of a site's menu. A run of three or more of them at the very start of a
// snippet is the menu, not text ("Archive TV Clips News Sports Ghana's parliament ...").
const MENU_WORDS = new Set(
  (
    "home archive news latest live tv video videos clips photos gallery audio podcasts sports sport business " +
    "politics world opinion entertainment lifestyle health tech technology science culture travel weather " +
    "markets money africa asia europe americas india local national international more menu search " +
    "subscribe login trending features editorial editorials"
  ).split(" ")
);
function trimLeadingMenu(text: string): string {
  const words = text.split(" ");
  let n = 0;
  while (n < words.length && MENU_WORDS.has(words[n].toLowerCase()) && /^\p{Lu}/u.test(words[n])) n++;
  return n >= 3 ? words.slice(n).join(" ") : text;
}

// A phrase of one to eight words said again straight after itself: "Live Live", "ModernGhana
// logo ModernGhana logo ModernGhana logo". One copy is kept.
const REPEATED_PHRASE = /(^|\s)((?:\S+\s+){0,7}?\S+)(?:\s+\2)+(?=\s|$)/g;

export function cleanSnippet(raw?: string | null): string {
  if (!raw) return "";
  const hasFlagWidget = new RegExp(FLAG_WIDGET.source).test(raw);
  let text = raw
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
    .replace(CLASS_NAME, (token) => (isClassName(token) ? " " : token))
    .replace(/\s+/g, " ");
  // Repeats first, so "Live Live Video Duration ..." is one control, then the controls and logo labels
  text = text.replace(REPEATED_PHRASE, "$1$2");
  for (const control of PAGE_CONTROLS) text = text.replace(control, " ");
  text = text.replace(LOGO_LABEL, " ").replace(/\s+/g, " ");
  // Removing controls can leave a repeat behind ("Comments Comments")
  text = text.replace(REPEATED_PHRASE, "$1$2");
  return trimLeadingMenu(text.replace(/^[\s,;:.|-]+/, "").trim());
}

// The snippet cut at a word boundary near `cap`, with an ellipsis when cut
export function capSnippet(text: string, cap = SNIPPET_CAP_CHARS): string {
  if (text.length <= cap) return text;
  const cut = text.slice(0, cap);
  const lastSpace = cut.lastIndexOf(" ");
  return (lastSpace > cap * 0.6 ? cut.slice(0, lastSpace) : cut).replace(/[\s,;:.-]+$/, "") + "…";
}

const STOPWORDS = new Set(
  (
    "the and for are was were has have had been being this that these those with from into onto over under " +
    "about after before than then them they their there here what which who whom whose when where why how " +
    "not but all any can could would should will shall may might must its it's his her hers our ours your " +
    "yours you she him also just only very more most some such per via said says say according claim claims " +
    "true false report reports reported news post posts video image"
  ).split(" ")
);

// Words of the claim worth matching: lowercased, stopwords and one- or two-letter words left
// out, long words cut to their first six letters so "signed" and "signing" meet
function terms(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => (w.length >= 3 || /^\d+$/.test(w)) && !STOPWORDS.has(w))
    .map((w) => (w.length > 6 && !/^\d+$/.test(w) ? w.slice(0, 6) : w));
}

function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?…])\s+(?=[\p{Lu}\p{N}"“'(\[])|(?<=[।])\s+/u)
    .map((s) => s.trim())
    .filter(Boolean);
}

// A sentence of running text, not a row of menu or headline labels. Scripts without capital
// letters are taken as text.
function isProse(sentence: string): boolean {
  const words = sentence.split(/\s+/);
  if (words.length < 5) return false;
  const cased = words.filter((w) => /^\p{L}/u.test(w) && w[0].toLowerCase() !== w[0].toUpperCase());
  if (cased.length < 3) return true;
  const lower = cased.filter((w) => w[0] === w[0].toLowerCase()).length;
  return lower / cased.length >= 0.3;
}

/**
 * The one or two sentences of a cleaned snippet that share the most words with the claim, in
 * their original order, joined by " … " when they are not next to each other. When no
 * sentence shares a word with the claim, the first sentences of running text are used, cut to
 * SNIPPET_CAP_CHARS. `excerpt` equals `full` when there is nothing more to show.
 */
export function snippetExcerpt(cleaned: string, claimTexts: Array<string | null | undefined>): { excerpt: string; full: string } {
  const full = cleaned;
  if (full.length <= EXCERPT_MAX_CHARS * 0.6) return { excerpt: full, full };

  const sentences = splitSentences(full);
  const claimTerms = new Set(claimTexts.flatMap((t) => (t ? terms(t) : [])));
  const scored = sentences.map((sentence, index) => {
    const own = new Set(terms(sentence));
    let score = 0;
    for (const t of claimTerms) if (own.has(t)) score++;
    return { sentence, index, score, prose: isProse(sentence) };
  });

  const ranked = scored.filter((s) => s.score > 0 && s.prose).sort((a, b) => b.score - a.score || a.index - b.index);
  let picked: typeof scored = [];
  if (ranked.length > 0) {
    picked = [ranked[0]];
    const second = ranked[1];
    if (second && ranked[0].sentence.length + second.sentence.length + 3 <= EXCERPT_MAX_CHARS) picked.push(second);
  } else {
    const prose = scored.filter((s) => s.prose);
    if (prose.length === 0) {
      const excerpt = capSnippet(full);
      return { excerpt, full };
    }
    picked = [prose[0]];
    if (prose[1] && prose[0].sentence.length + prose[1].sentence.length + 1 <= SNIPPET_CAP_CHARS) picked.push(prose[1]);
  }

  picked.sort((a, b) => a.index - b.index);
  let excerpt = "";
  picked.forEach((p, i) => {
    const text = capSnippet(p.sentence, EXCERPT_MAX_CHARS);
    if (i === 0) excerpt = text;
    else excerpt += p.index === picked[i - 1].index + 1 ? ` ${text}` : ` … ${text}`;
  });
  return { excerpt, full };
}
