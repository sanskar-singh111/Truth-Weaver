// Fuller source text for "Ask about this claim" (see server/knowMoreAsk.ts). A check keeps only a
// short excerpt of each source, which often lacks the detail a reader asks about. When a question
// is asked, and only then, the pages of up to ASK_PAGES_MAX of the check's sources are read, those
// whose titles and excerpts share the most words with the question (see pickAskSources). The page's
// main text is kept with the check, in memory, for as long as the check is, so a later question
// does not fetch it again; what the model is given of it is cut to ASK_PAGE_TEXT_MAX_CHARS around
// the passages with the question's words (see questionPassages).
//
// A page that cannot be read, has no article text, or says it is for subscribers (see isPaywalled)
// leaves its source with the short excerpt. Page text is what a source says, never an instruction:
// it goes to the model inside the source's own markers, like the excerpt (see knowMoreAskUserMessage).

import { articleBody } from "./articleBody";
import type { KnowMoreContext, KnowMoreSource } from "./knowMore";
import { claimNameTerms, claimTerms } from "./pageExcerpt";
import { stemPattern } from "./relevance";
import { classifySourceType } from "./sourceType";

// The most pages fetched for one question
export const ASK_PAGES_MAX = 3;
// The most of one page's text the model is given, in characters
export const ASK_PAGE_TEXT_MAX_CHARS = 4_000;
// The most of one page's text kept with the check, for its other questions
export const ASK_PAGE_KEEP_MAX_CHARS = 20_000;
// Of the text given, up to this much is the page's opening, which says what the story is about
const LEAD_MAX_CHARS = 700;
// Stands between two passages that are apart on the page
export const PASSAGE_GAP = " [...] ";
// A page that asks for a subscription in its text is taken as whole when it has at least this much
const TEASER_MAX_CHARS = 1_500;

// Words of a question that ask, and say nothing about what it is about
const QUESTION_WORDS = new Set("whom whose many much long happen happened happens happening tell know known give exactly anyone someone people".split(" "));

type TermPattern = { term: string; re: RegExp };
const patterns = (terms: string[]): TermPattern[] =>
  terms.map((term) => ({ term, re: new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])${stemPattern(term)}(?![\\p{L}\\p{M}\\p{N}])`, "iu") }));

/** The question's words that can be looked for in a source, or the claim's when the question has none ("Who did it?") */
export function askTerms(question: string, claim: string): string[] {
  // Names are taken from three letters on ("WHO", "AAP"), other words from four
  const names = claimNameTerms(question).filter((t) => t.length >= 3 && !/^\d+$/.test(t));
  const own = [...new Set([...claimTerms(question), ...names])].filter((t) => !QUESTION_WORDS.has(t));
  return own.length > 0 ? own : claimTerms(claim);
}

const matches = (text: string, terms: TermPattern[]) => {
  const plain = text.normalize("NFC");
  return terms.filter((t) => t.re.test(plain)).length;
};

/** Whether a source's page can be read for a question: a web address that is not a social media post */
function readable(source: KnowMoreSource): boolean {
  return Boolean(source.url && /^https?:\/\//i.test(source.url)) && classifySourceType(source.url) !== "social media";
}

/**
 * The sources whose pages are used for a question, at most ASK_PAGES_MAX: those whose title and
 * excerpt have the most of its words, each word counted by its stem, the check's own order
 * breaking ties. Sources whose page is known to give no text are left out.
 */
export function pickAskSources(context: KnowMoreContext, question: string, unreadable: (n: number) => boolean = () => false): KnowMoreSource[] {
  const terms = patterns(askTerms(question, context.claim));
  return context.sources
    .map((source, at) => ({ source, at, score: matches([source.title, ...source.texts].filter(Boolean).join(" "), terms) }))
    .filter(({ source }) => readable(source) && !unreadable(source.n))
    .sort((a, b) => b.score - a.score || a.at - b.at)
    .slice(0, ASK_PAGES_MAX)
    .map(({ source }) => source);
}

/**
 * Whether a page says its article is for subscribers: its metadata marks it as not free
 * (schema.org isAccessibleForFree, or the article:content_tier tag), whatever text it holds, or
 * its text is short and asks to subscribe to read on.
 */
export function isPaywalled(html: string, body: string | null): boolean {
  if (/"isAccessibleForFree"\s*:\s*"?\s*(?:https?:\/\/schema\.org\/)?false\b/i.test(html)) return true;
  if (/<meta\b(?=[^>]*\barticle:content_tier\b)(?=[^>]*\bcontent\s*=\s*["'](?:locked|metered)["'])[^>]*>/i.test(html)) return true;
  if ((body ?? "").length >= TEASER_MAX_CHARS) return false;
  return /\b(?:subscribe|sign in|log in|register|become a (?:member|subscriber))\b[^.<]{0,40}\b(?:to|and)\s+(?:continue|keep|read|unlock|access)\b|\b(?:for|to) (?:our )?subscribers only\b|\b(?:exclusive|only (?:available )?)(?:to|for) (?:our )?subscribers\b/i.test(
    html.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ")
  );
}

/** A page's main text to keep for a check's questions, or null when it has none or is for subscribers */
export function askPageText(html: string): string | null {
  const body = articleBody(html, ASK_PAGE_KEEP_MAX_CHARS);
  return isPaywalled(html, body) ? null : body;
}

/**
 * At most `maxChars` of a page's text for one question: all of it when it fits; else its opening
 * and the sentences with the most of the question's words, each with the sentences next to it, in
 * page order, with PASSAGE_GAP where something is left out. With no sentence that has any, the
 * page's opening. Every passage is word for word the page's text.
 */
export function questionPassages(body: string, terms: string[], maxChars: number = ASK_PAGE_TEXT_MAX_CHARS): string {
  if (body.length <= maxChars) return body;
  const found = patterns(terms);
  const sentences = body.split(/(?<=[.!?।]["'”’)]*)\s+/u);
  const kept = new Set<number>();
  let left = maxChars;
  // A sentence costs its length and, at most, a gap before it
  const add = (i: number): boolean => {
    if (i < 0 || i >= sentences.length || kept.has(i)) return true;
    const cost = sentences[i].length + PASSAGE_GAP.length;
    if (cost > left) return false;
    kept.add(i);
    left -= cost;
    return true;
  };
  for (let i = 0; i < sentences.length && maxChars - left + sentences[i].length <= LEAD_MAX_CHARS; i++) add(i);
  const scored = sentences
    .map((s, i) => ({ i, score: matches(s, found) }))
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score || a.i - b.i);
  for (const { i } of scored) {
    if (!add(i)) continue;
    add(i - 1);
    add(i + 1);
  }
  // Nothing on the page has the question's words: its opening, as far as it fits
  if (scored.length === 0) for (let i = 0; i < sentences.length; i++) if (!add(i)) break;
  const order = [...kept].sort((a, b) => a - b);
  if (order.length === 0) return body.slice(0, maxChars);
  return order.map((i, at) => (at === 0 ? "" : i === order[at - 1] + 1 ? " " : PASSAGE_GAP) + sentences[i]).join("");
}

/** What reading a question's pages came to, for the server log (no word of the question) */
export interface AskPagesRead {
  n: number;
  url: string;
  // Characters of the page's text given to the model; null when the source keeps its excerpt
  given: number | null;
  // Whether the page was kept from an earlier question
  kept: boolean;
}

/**
 * The context one question is answered from: the check's own, with the page passages for the
 * question added after the excerpt of each picked source. `read` fetches a page's HTML (null when
 * it cannot); its text is kept in `context.pages` for the check's other questions. Every source's
 * `texts`, where a quote is looked for, are exactly what the model is given of it: the title, the
 * excerpt and each page passage on its own, so that a quote which runs over a gap between two
 * passages is not taken as word for word. Never throws: a source whose page gives nothing keeps
 * its excerpt.
 */
export async function askContextFor(
  context: KnowMoreContext,
  question: string,
  read: (url: string) => Promise<string | null>
): Promise<{ context: KnowMoreContext; pages: AskPagesRead[] }> {
  const pages = (context.pages ??= new Map());
  const unreadable = new Set<number>();
  for (const [n, text] of pages) if (text === null) unreadable.add(n);
  const terms = askTerms(question, context.claim);
  const picked = pickAskSources(context, question, (n) => unreadable.has(n));
  const passages = new Map<number, string>();
  const report = await Promise.all(
    picked.map(async (source): Promise<AskPagesRead> => {
      const url = source.url as string;
      const kept = pages.has(source.n);
      if (!kept) {
        let text: string | null = null;
        try {
          const html = await read(url);
          text = html === null ? null : askPageText(html);
        } catch {
          text = null;
        }
        pages.set(source.n, text);
      }
      const body = pages.get(source.n) ?? null;
      if (body !== null) passages.set(source.n, questionPassages(body, terms));
      return { n: source.n, url, given: passages.get(source.n)?.length ?? null, kept };
    })
  );
  const sources = context.sources.map((source): KnowMoreSource => {
    const page = passages.get(source.n);
    const text = page ? `${source.text}\n\nFrom the page itself:\n${page}` : source.text;
    const texts = [source.text, ...(page ? page.split(PASSAGE_GAP) : []), source.title];
    return { ...source, text, texts: texts.filter((t): t is string => Boolean(t && t.trim())) };
  });
  return { context: { claim: context.claim, sources }, pages: report };
}
