// A copied post's most distinctive run of words, for one search of that exact phrase. A viral
// post is copied word for word: by the accounts that reshare it, and by the fact-checks and
// news reports that quote it. A query written about the event may miss those pages (the post
// misspells a place, or the event never happened), while its own words, searched as a phrase,
// find them.

// A post or claim must have at least this many words (links, @handles and #hashtags left out)
export const EXACT_PHRASE_MIN_TEXT_WORDS = 12;
// The phrase searched: a run of this many words, never across a sentence end, a link, a
// handle, a hashtag or an emoji
export const EXACT_PHRASE_MIN_WORDS = 8;
export const EXACT_PHRASE_MAX_WORDS = 15;

// A link with or without its scheme, including X's pic.twitter.com image links
const LINK = /^(?:[a-z][a-z0-9+.-]*:\/\/|www\.|pic\.twitter\.com\/)/i;
const LEADING_PUNCTUATION = /^[^\p{L}\p{M}\p{N}]+/u;
const TRAILING_PUNCTUATION = /[^\p{L}\p{M}\p{N}]+$/u;
// Punctuation at a word's edge that does not end the run: quotation marks, apostrophes, a
// comma, a currency sign before a number and a percent sign after one
const SOFT_LEADING = /^["'“”‘’$€£₹]*$/u;
const SOFT_TRAILING = /^[,"'“”‘’%]*$/u;
// A full stop that does not end a sentence: initials (U.S.) and common abbreviations
const INITIALS = /^(?:\p{Lu}\.)+$/u;
const ABBREVIATIONS = new Set(
  "mr mrs ms dr st jr sr vs no gen gov sen rep lt col capt sgt prof inc ltd co corp dept est approx etc e.g i.e".split(" ")
);

// Words that say little on their own: they never start or end the phrase, and score nothing
const STOPWORDS = new Set(
  (
    "a an the and or but nor so yet if then than that this these those there here of in on at to for from by with without " +
    "into onto over under about after before during since until up down out off as is are was were be been being am do does " +
    "did done have has had having will would shall should can could may might must it its it's they them their theirs we us " +
    "our ours you your yours he him his she her hers i me my mine who whom whose which what when where why how all any each " +
    "every some no not just very too also only more most much many such own same other another again ever even still please " +
    "का की के में है हैं और से को पर ने यह वह ये वो था थी थे भी तो ही एक कि"
  ).split(" ")
);

interface Word {
  text: string;
  // Points toward the phrase's score (see wordScore)
  score: number;
  stop: boolean;
}

/**
 * How much a word marks the text as this one: 0 for a stopword, 2 for a capitalized word that
 * does not start its sentence (a name), 1 for any other word. A word in capitals throughout
 * scores 1: posts shout words that say nothing particular ("BREAKING"). A word with a digit
 * scores 0.5: pages that quote a post write its numbers in their own way ("16.7 per cent").
 */
function wordScore(word: string, sentenceStart: boolean): number {
  const lower = word.toLowerCase();
  if (STOPWORDS.has(lower)) return 0;
  if (/\p{N}/u.test(word)) return 0.5;
  if (!sentenceStart && /^\p{Lu}/u.test(word) && /\p{Ll}/u.test(word)) return 2;
  return 1;
}

/** The text's runs of words, each ending at a sentence end, a link, a handle, a hashtag or an emoji */
function wordRuns(text: string): Word[][] {
  const runs: Word[][] = [];
  let run: Word[] = [];
  let sentenceStart = true;
  const endRun = () => {
    if (run.length > 0) runs.push(run);
    run = [];
  };
  for (const token of text.normalize("NFC").split(/\s+/)) {
    if (!token) continue;
    if (LINK.test(token) || token.includes("://") || /^[#@＃]/u.test(token)) {
      endRun();
      continue;
    }
    const lead = token.match(LEADING_PUNCTUATION)?.[0] ?? "";
    const trail = token.match(TRAILING_PUNCTUATION)?.[0] ?? "";
    const word = token.slice(lead.length, token.length - trail.length);
    // Emoji, dashes, bars and other tokens with no letter or digit end the run
    if (!/[\p{L}\p{N}]/u.test(word)) {
      endRun();
      if (/[.!?…।]/u.test(token)) sentenceStart = true;
      continue;
    }
    if (!SOFT_LEADING.test(lead)) endRun();
    const stop = STOPWORDS.has(word.toLowerCase());
    run.push({ text: word, score: wordScore(word, sentenceStart), stop });
    sentenceStart = false;
    const abbreviation = trail.startsWith(".") && (INITIALS.test(`${word}.`) || ABBREVIATIONS.has(word.toLowerCase()));
    if (!SOFT_TRAILING.test(trail) && !abbreviation) {
      endRun();
      if (/[.!?…।]/u.test(trail)) sentenceStart = true;
    }
  }
  endRun();
  return runs;
}

/**
 * The text's most distinctive phrase: of the runs of EXACT_PHRASE_MIN_WORDS to
 * EXACT_PHRASE_MAX_WORDS words that neither start nor end with a stopword, the one with the
 * most points per word (see wordScore); a longer one on a tie, then the earlier. null when the
 * text has fewer than EXACT_PHRASE_MIN_TEXT_WORDS words, or no such run.
 */
export function exactPhraseSpan(text: string): string | null {
  const runs = wordRuns(text);
  if (runs.reduce((n, run) => n + run.length, 0) < EXACT_PHRASE_MIN_TEXT_WORDS) return null;
  let best: { words: Word[]; density: number } | null = null;
  for (const run of runs) {
    for (let start = 0; start < run.length; start++) {
      if (run[start].stop) continue;
      for (let len = EXACT_PHRASE_MIN_WORDS; len <= EXACT_PHRASE_MAX_WORDS && start + len <= run.length; len++) {
        const words = run.slice(start, start + len);
        if (words[words.length - 1].stop) continue;
        const density = words.reduce((n, w) => n + w.score, 0) / len;
        if (!best || density > best.density || (density === best.density && len > best.words.length)) best = { words, density };
      }
    }
  }
  return best ? best.words.map((w) => w.text).join(" ") : null;
}

/** The phrase as Tavily's exact-match search takes it: in double quotation marks */
export function exactPhraseQuery(span: string): string {
  return `"${span}"`;
}


/**
 * The exact-text search's matches split into those that may be numbered sources, the fact-checks
 * and debunks (`isCheckOrDebunk`: a fact-checker's page, or a page with a rating or debunk word the
 * checked text does not use, the media rule's test), and copies of the text on other sites, which
 * are never evidence: a false claim copied word for word onto three sites is still false.
 */
export function splitExactMatches<T>(matches: T[], isCheckOrDebunk: (match: T) => boolean): { evidence: T[]; copies: T[] } {
  return { evidence: matches.filter(isCheckOrDebunk), copies: matches.filter((match) => !isCheckOrDebunk(match)) };
}
