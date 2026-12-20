// Whether the text read in a social post's image looks like news: a headline, a quote put to a
// named person, or the name of a news outlet. A post whose own text is only an opinion is not
// searched, but its image can still carry claims (a screenshot of an article, a quote card);
// when it shows any of these, the image's text is read line by line and its claims are checked
// (see claimsInImageText in server.ts). This only decides whether that is tried, from the visual
// notes already written: the claim picker still decides which lines hold check-worthy claims.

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
 * Whether the text in a social post's own image is read for claims: the post's text is only an
 * opinion (the query writer says so, and the text does not say what the media shows), it has no
 * other media claims, the visual notes on its own image were made, and they show news-like
 * text. Returns the signs found, or null when the image's text is not read.
 */
export function postImageClaimsWanted(input: {
  isSocialPost: boolean;
  opinionOnly: boolean;
  saysWhatMediaShows: boolean;
  mediaClaims: number;
  ownImage: boolean;
  notes: (ImageNotesText & { status: string; media: string }) | null;
  newsDomains: string[];
}): string[] | null {
  if (!input.isSocialPost || !input.opinionOnly || input.saysWhatMediaShows || input.mediaClaims > 0 || !input.ownImage) return null;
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
