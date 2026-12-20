import { claimNameTerms, claimTerms } from "./pageExcerpt";
import { containsWord } from "./relevance";

// Whether the text read in a social post's image looks like news: a headline, a quote put to a
// named person, or the name of a news outlet. A post's image can carry claims its text does not
// make (a screenshot of an article, a quote card); when it shows any of these, the image's text
// is read line by line and its claims are checked (see claimsInImageText in server.ts), whatever
// the post's own text is. This is decided in code from the visual notes already written, never
// from a model's reading of the post's text; the claim picker still decides which lines hold
// check-worthy claims, and those the post's own text already states are left out.

// A headline or subject line needs at least this many words
const HEADLINE_MIN_WORDS = 4;
// A quoted passage needs at least this many letters inside its quote marks
const QUOTE_MIN_CHARS = 10;
// The longest entry that can be an outlet's name by its wording ("Most Widely Read Newspaper")
const OUTLET_MAX_WORDS = 6;
// Words that make a short line read as a news outlet's name or tagline
const OUTLET_WORDS = /\b(news|newspapers?|times|herald|tribune|gazette|journal|chronicle|express|tv|television|radio|broadcast(?:ing)?)\b/i;

export interface ImageNotesText {
  subject: string | null;
  names: string[];
  other_text: string[];
}

const words = (text: string) => text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w));
const fold = (text: string) => text.toLowerCase().replace(/\s+/g, " ").trim();

/** The entry of `names` that `text` contains as written (case and spacing aside), or null */
function nameIn(text: string, names: string[]): string | null {
  const hay = fold(text);
  return names.find((n) => fold(n).length >= 3 && hay.includes(fold(n))) ?? null;
}

/**
 * Who a line quotes, when it puts words to a person named in the notes: words in quote marks
 * with that name outside them, a headline ending in "- Name", or "Name: “...”". null otherwise.
 */
export function quotedPerson(text: string, names: string[]): string | null {
  const trailing = text.match(/\s[-–—]\s*([^-–—]{3,60})$/);
  if (trailing && nameIn(trailing[1], names)) return trailing[1].trim();
  const leading = text.match(/^([^:"“]{3,60}):\s*["“]/);
  if (leading && nameIn(leading[1], names)) return leading[1].trim();
  const quote = text.match(new RegExp(`["“]([^"”]{${QUOTE_MIN_CHARS},})["”]`));
  if (quote) {
    const outside = text.replace(quote[0], " ");
    const name = nameIn(outside, names);
    if (name) return name;
  }
  return null;
}

/** The entry that names a news outlet: one carrying a listed news site's address, or a short line in an outlet's wording */
export function outletName(entries: string[], newsDomains: string[]): string | null {
  for (const entry of entries) {
    const hay = fold(entry);
    if (newsDomains.some((d) => hay.includes(d.toLowerCase()))) return entry;
    if (words(entry).length <= OUTLET_MAX_WORDS && OUTLET_WORDS.test(entry)) return entry;
  }
  return null;
}

/**
 * Whether the notes on a post's image show news-like text, and which signs: a headline (a
 * subject line of at least HEADLINE_MIN_WORDS words), a quote put to a named person, or a
 * news outlet's name. `signs` is empty when there are none.
 */
export function newsLikeImageText(notes: ImageNotesText, newsDomains: string[]): { newsLike: boolean; signs: string[] } {
  const signs: string[] = [];
  const subject = notes.subject?.trim() ?? "";
  if (words(subject).length >= HEADLINE_MIN_WORDS) signs.push(`a headline ("${subject}")`);
  const person = [subject, ...notes.other_text].map((t) => (t ? quotedPerson(t, notes.names) : null)).find(Boolean);
  if (person) signs.push(`a quote put to ${person}`);
  const outlet = outletName([...notes.names, ...notes.other_text], newsDomains);
  if (outlet) signs.push(`an outlet's name ("${outlet}")`);
  return { newsLike: signs.length > 0, signs };
}

/**
 * Whether the text in a social post's own image is read for claims: the post has no other media
 * claims, the visual notes on its own image were made, and they show news-like text. What the
 * post's own text says does not matter here. Returns the signs found, or null when the image's
 * text is not read.
 */
export function postImageClaimsWanted(input: {
  isSocialPost: boolean;
  mediaClaims: number;
  ownImage: boolean;
  notes: (ImageNotesText & { status: string; media: string }) | null;
  newsDomains: string[];
}): string[] | null {
  if (!input.isSocialPost || input.mediaClaims > 0 || !input.ownImage) return null;
  if (!input.notes || input.notes.status !== "made" || input.notes.media !== "post_image") return null;
  const found = newsLikeImageText(input.notes, input.newsDomains);
  return found.newsLike ? found.signs : null;
}

/**
 * Whether a post keeps the verdict "Opinion" when the claims in its image were checked because
 * its text is only an opinion: true when the answering model says the text is only an opinion (or
 * rated it so) and the text does not say what its media shows; false when the model found a
 * checkable fact in the text itself, whose verdict then stands. The image's claims are rated on
 * their own and never change it.
 */
export function opinionPostKeepsOpinion(input: { modelLabel: string; modelSaysOpinion: boolean; saysWhatMediaShows: boolean }): boolean {
  return !input.saysWhatMediaShows && (input.modelSaysOpinion || input.modelLabel === "Opinion");
}

const QUOTE_MIN_WORDS = 4;
const foldWords = (text: string) =>
  text
    .normalize("NFC")
    .toLowerCase()
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter(Boolean);

/**
 * Whether the post's own text already states a claim picked from its image, so it is not
 * checked twice: the text holds the claim's quote from the image (at least 4 words, as written,
 * case and punctuation aside), or has every name in the claim (at least one) and two thirds of
 * its other words. An opinion text that states no fact never does.
 */
export function postTextStatesClaim(postText: string, claim: { claim: string; quote: string }): boolean {
  const text = foldWords(postText);
  const quote = foldWords(claim.quote);
  if (quote.length >= QUOTE_MIN_WORDS) {
    for (let i = 0; i + quote.length <= text.length; i++) if (quote.every((w, j) => text[i + j] === w)) return true;
  }
  const names = claimNameTerms(claim.claim);
  if (names.length === 0 || !names.every((n) => containsWord(postText, n))) return false;
  const others = claimTerms(claim.claim).filter((t) => !names.includes(t));
  return others.filter((t) => containsWord(postText, t)).length >= Math.ceil((others.length * 2) / 3);
}

/**
 * Words a line of a post's image puts to a named person (see quotedPerson) are that person's
 * words, not facts. A claim picked from such a line that leaves the person out is written again
 * in code as the person's words: `<person> said: "<the picker's quote from the line>"` (the line's
 * own words, so every "not" or "only" stays), or the line without its "- <person>" ending when the
 * quote is not the line's or has fewer than 3 words. A claim that already names the person (its
 * full name, or the last word of it) is kept. Changes the claims in place and returns what was
 * changed, for the log.
 */
export function attributeQuotedClaims(
  claims: Array<{ id: string; claim: string; quote: string | null; transcript_line: string | null }>,
  names: string[]
): Array<{ id: string; person: string; before: string; after: string }> {
  const changed: Array<{ id: string; person: string; before: string; after: string }> = [];
  for (const claim of claims) {
    const line = claim.transcript_line?.trim() ?? "";
    const person = line ? quotedPerson(line, names) : null;
    if (!person) continue;
    const surname = words(person).at(-1) ?? person;
    if (fold(claim.claim).includes(fold(person)) || containsWord(claim.claim, surname)) continue;
    const quote = claim.quote?.trim() ?? "";
    const ownLine = line.replace(/\s[-–—]\s*[^-–—]{3,60}$/, "").trim();
    const said = quote && words(quote).length >= 3 && fold(line).includes(fold(quote)) && !fold(quote).includes(fold(person)) ? quote : ownLine;
    const after = `${person} said: "${said.replace(/["“”]/g, "").replace(/[.\s]+$/, "")}"`;
    changed.push({ id: claim.id, person, before: claim.claim, after });
    claim.claim = after;
  }
  return changed;
}
