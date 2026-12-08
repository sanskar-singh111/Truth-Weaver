// The evidence rule: a decisive verdict must cite at least one numbered source that is not
// social media. What attached media shows (an image, frames of a video) is the model's own
// observation and carries no number, so it can describe the media but never by itself
// carries a decisive verdict about a real-world event.

import { containsWord } from "./relevance";
import { aboutClaimWithoutAnchors, claimNameTerms } from "./pageExcerpt";

// Verdicts that say something is true or false. "Opinion" is left out on purpose: it rates
// nothing, so the citation rule must never turn it into "Unverified".
export const DECISIVE_VERDICTS = ["Supported", "Contradicted", "Misleading", "Mixed"];

// Every source number the model's answer cites, like [2] or [1, 4], in any text field
export function citedSourceNumbers(data: any): Set<number> {
  const texts: unknown[] = [
    ...Object.values(data?.overall_verdict || {}),
    data?.scores?.confidence_rationale,
    ...(Array.isArray(data?.key_points) ? data.key_points : []),
    ...Object.values(data?.context_limitations_significance || {}),
    ...(Array.isArray(data?.atomic_claims) ? data.atomic_claims.map((a: any) => a?.reasoning) : []),
    ...(Array.isArray(data?.text_audit?.incorrect_segments) ? data.text_audit.incorrect_segments.map((seg: any) => seg?.issue) : []),
  ];
  const numbers = new Set<number>();
  for (const text of texts) {
    if (typeof text !== "string") continue;
    for (const match of text.matchAll(/\[(\d+(?:\s*,\s*\d+)*)\]/g)) {
      for (const n of match[1].split(",")) numbers.add(Number(n.trim()));
    }
  }
  return numbers;
}

export type EvidenceRuleBreach =
  // Every cited source is social media (their numbers)
  | { kind: "only_social"; cited: number[] }
  // The model was given sources but cited none of them
  | { kind: "nothing_cited" }
  // The model was given no sources to cite
  | { kind: "no_sources" };

/**
 * Why `verdictLabel` breaks the evidence rule, or null when it does not: when it is not a
 * decisive verdict, or when the answer cites a source that is not social media.
 * `citations` are the numbered sources the model was given, with the type of each.
 */
export function evidenceRuleBreach(
  verdictLabel: string,
  data: any,
  citations: Array<{ number: number; source_type: string }>
): EvidenceRuleBreach | null {
  if (!DECISIVE_VERDICTS.includes(verdictLabel)) return null;
  const cited = citedSourceNumbers(data);
  const citedSources = citations.filter((c) => cited.has(c.number));
  if (citedSources.some((c) => c.source_type !== "social media")) return null;
  if (citedSources.length > 0) return { kind: "only_social", cited: citedSources.map((c) => c.number) };
  return citations.length > 0 ? { kind: "nothing_cited" } : { kind: "no_sources" };
}

// Words that say a text is about an image or video, in English, Hindi and Arabic (the languages
// the posts checked here are written in), each whole, without case
const MEDIA_WORDS = [
  "video", "videos", "clip", "clips", "footage", "photo", "photos", "photograph", "photographs", "image", "images",
  "वीडियो", "फोटो", "तस्वीर", "तस्वीरें", "क्लिप", "फुटेज",
  "فيديو", "الفيديو", "مقطع", "المقطع", "صورة", "الصورة", "صور", "الصور", "لقطات", "اللقطات",
];

/** True when the text mentions an image or video (see MEDIA_WORDS) */
export function mentionsMedia(text: string): boolean {
  return MEDIA_WORDS.some((word) => containsWord(text, word));
}

/** True when the text names the posting account: its handle, with or without the @, as a whole word */
export function namesAccount(text: string, handle: string | null | undefined): boolean {
  const bare = (handle ?? "").trim().replace(/^@/, "");
  return bare.length >= 3 && (containsWord(text, `@${bare}`) || containsWord(text, bare));
}

/**
 * Whether a numbered source can tie a post's image or video to the event it is said to show:
 *   a) it names the posting account (it is about this post), or
 *   b) it is a fact-checker whose title, snippet or read page is about this post's media: it
 *      passes the relevance check and mentions an image or video, or
 *   c) it is about this post itself (see server/outletPost.ts): its text or read page carries
 *      the post's own video or post ID, or the post is the outlet's own (the posting account's
 *      handle is the source's site) and the source's headline closely matches the post's.
 * A news report showing its own footage or photos of the same event does not count otherwise:
 * that its footage shows the event says nothing of whether another account's post does. Nor
 * does a page that only quotes the post's text: sites that spread a viral clip copy its caption
 * word for word. Quoting the post ties a page to it only for a Contradicted or Misleading
 * verdict, and only on a fact-checker's page or a debunk (see mediaTieRule in
 * server/mediaFactCheck.ts).
 */
export function canTieMedia(source: {
  text: string;
  isFactChecker: boolean;
  passesRelevance: boolean;
  namesAccount: boolean;
  // c) above: it carries the post's video, or is the outlet's report of its own post
  isAboutPostItself?: boolean;
}): boolean {
  if (source.namesAccount || source.isAboutPostItself) return true;
  return source.isFactChecker && source.passesRelevance && mentionsMedia(source.text);
}

/**
 * The media rule, for a social post that presents an image or video as showing an event:
 * reports that the event happened do not support the post unless a source ties this media to
 * that event. The model names that source in "media_tied_by" (0 when none does). A "Supported"
 * verdict breaks the rule when the answer names no source, or names one that `canTie` refuses
 * (not a numbered source, social media, or one canTieMedia rejects), unless `aboutPostItself`
 * gives a source the server itself found to be about this post (it carries the post's video, or
 * is the outlet's report of its own post: see server/outletPost.ts). null when the rule is kept
 * or does not apply.
 */
export function mediaTieBreach(
  verdictLabel: string,
  data: any,
  postPresentsMedia: boolean,
  canTie: (sourceNumber: number) => boolean,
  aboutPostItself: number | null = null
): { kind: "media_not_tied"; named: number | null } | null {
  if (!postPresentsMedia || verdictLabel !== "Supported") return null;
  const raw = Number(data?.media_tied_by);
  const named = Number.isInteger(raw) && raw > 0 ? raw : null;
  if (named !== null && canTie(named)) return null;
  if (aboutPostItself !== null) return null;
  return { kind: "media_not_tied", named };
}

/**
 * Atomic consistency: the overall verdict can be "Supported" only when every sub-claim the
 * model rated ("atomic_claims", "Opinion" ones left out) is "Supported". Otherwise, by the
 * label definitions in the prompt:
 *   - a supported sub-claim with a contradicted or misleading one: "Mixed" (a verified factual
 *     core bundled with false assertions);
 *   - any other mix (supported with unverified, or no supported sub-claim): "Unverified".
 * Returns the label to show and the sub-claims' verdicts, or null when the rule is kept or
 * does not apply (another overall verdict, or no rated sub-claims).
 */
export function atomicConsistency(verdictLabel: string, atomicClaims: unknown): { label: "Mixed" | "Unverified"; verdicts: string[] } | null {
  if (verdictLabel !== "Supported" || !Array.isArray(atomicClaims)) return null;
  const rated = ["Supported", "Contradicted", "Misleading", "Unverified"];
  const verdicts = atomicClaims.map((a: any) => a?.verdict).filter((v): v is string => typeof v === "string" && rated.includes(v));
  if (verdicts.length === 0 || verdicts.every((v) => v === "Supported")) return null;
  const someSupported = verdicts.includes("Supported");
  const someFalse = verdicts.some((v) => v === "Contradicted" || v === "Misleading");
  return { label: someSupported && someFalse ? "Mixed" : "Unverified", verdicts };
}

/**
 * The overall verdict for a post whose text is only an opinion, from the ratings of the claims
 * its video makes ("Opinion" and unrated ones left out): every claim Supported gives Supported,
 * every one Contradicted gives Contradicted; a supported claim with a contradicted or misleading
 * one gives Mixed; contradicted or misleading claims with none supported give Misleading;
 * anything else (an unverified claim among them, with nothing false) gives Unverified. null
 * when no claim was rated, so the post stays an Opinion.
 */
export function verdictFromVideoClaims(verdicts: string[]): "Supported" | "Contradicted" | "Misleading" | "Mixed" | "Unverified" | null {
  const rated = verdicts.filter((v) => ["Supported", "Contradicted", "Misleading", "Unverified"].includes(v));
  if (rated.length === 0) return null;
  if (rated.every((v) => v === "Supported")) return "Supported";
  if (rated.every((v) => v === "Contradicted")) return "Contradicted";
  const someSupported = rated.includes("Supported");
  const someFalse = rated.some((v) => v === "Contradicted" || v === "Misleading");
  if (someSupported && someFalse) return "Mixed";
  if (someFalse) return "Misleading";
  return "Unverified";
}

// The overall verdict from a video's claims rests on this many of its most important ones
export const VIDEO_VERDICT_TOP_CLAIMS = 3;
const isFalseVerdict = (v: string | null) => v === "Contradicted" || v === "Misleading";

/**
 * The overall verdict from a video's claims, given their ratings most important first (null for
 * a claim not rated): the VIDEO_VERDICT_TOP_CLAIMS most important by the atomic rule (see
 * verdictFromVideoClaims), then any other claim rated Contradicted or Misleading stops the
 * verdict from being Supported: it becomes Mixed. Another claim rated Unverified changes
 * nothing. null when none of the most important claims was rated.
 */
export function verdictFromRankedVideoClaims(ranked: Array<string | null>): "Supported" | "Contradicted" | "Misleading" | "Mixed" | "Unverified" | null {
  const top = verdictFromVideoClaims(ranked.slice(0, VIDEO_VERDICT_TOP_CLAIMS).filter((v): v is string => typeof v === "string"));
  if (top === "Supported" && ranked.slice(VIDEO_VERDICT_TOP_CLAIMS).some(isFalseVerdict)) return "Mixed";
  return top;
}

/**
 * For a post whose own text makes a claim: an overall Supported becomes Mixed when any of its
 * video's claims was rated Contradicted or Misleading. Returns "Mixed" then, else null.
 */
export function falseVideoClaimBlocksSupported(verdictLabel: string, videoVerdicts: Array<string | null>): "Mixed" | null {
  return verdictLabel === "Supported" && videoVerdicts.some(isFalseVerdict) ? "Mixed" : null;
}

// ------------------------------------------------------------------------------
// Claims a video's speaker makes: which tie each needs
// ------------------------------------------------------------------------------
//
// A claim picked from a video's transcript is one of three kinds:
//   fact         it states a fact about the world (a number, a date, a law, something that
//                happened). Whether it is true does not depend on what the footage shows, so it
//                needs no source tying the video to anything: the evidence rule is enough.
//   footage      it says what the footage shows ("this video shows..."). Like a post that
//                presents its video as showing an event, it needs a source that ties this video
//                to that (see canTieMedia).
//   attribution  it says a named person said these words. "They said it" is its own part and
//                needs a source that ties the words to that person: a report quoting them, or the
//                original upload. The video could be edited or generated. A screenshot of a post
//                is the same: "this account posted it" needs that tie.
//   fact_check   it says a named fact-checker rated a claim (a fact-check card in an image). It
//                needs a source showing that fact-checker published it: a page on its own site,
//                or its own upload (see factCheckerTied). A card is easy to fake.
// The same kinds apply to the claims read in an uploaded image or heard in an audio file.

export type VideoClaimKind = "fact" | "footage" | "attribution" | "fact_check";

// Wording that says what a video, clip or footage shows, in English and Hindi
const FOOTAGE_PATTERNS = [
  /\b(this|the|that)\s+(video|clip|footage|recording|photo|photograph|image|picture|pic)\s+(clearly\s+)?(shows?|showing|captures?|reveals?|proves?)\b/i,
  /\b(seen|shown|visible|captured)\s+(in|on)\s+(this|the|that)\s+(video|clip|footage|recording|photo|photograph|image|picture|pic)\b/i,
  /\bfootage\s+(shows?|of)\b/i,
  /(इस|यह|ये)\s+(वीडियो|क्लिप|तस्वीर|फोटो|फ़ोटो)\s+में/,
  /(वीडियो|तस्वीर|फोटो|फ़ोटो)\s+में\s+(दिख|देख)/,
];

/** True when a text says what a video, clip or footage shows (see FOOTAGE_PATTERNS) */
export function saysWhatFootageShows(text: string): boolean {
  return FOOTAGE_PATTERNS.some((p) => p.test(text));
}

/**
 * The kind of a video claim: "footage" when the picking model says so or its wording says what
 * the footage shows, "attribution" when the model says a named person said it and names them,
 * else "fact". A claim that could be either is not given the exemption a fact gets.
 */
export function videoClaimKind(modelKind: unknown, claimText: string, speaker: string | null): VideoClaimKind {
  if (modelKind === "footage" || saysWhatFootageShows(claimText)) return "footage";
  if (modelKind === "attribution" && speaker && speaker.trim()) return "attribution";
  if (modelKind === "fact_check" && speaker && speaker.trim()) return "fact_check";
  return "fact";
}

// A name's words of at least `min` letters
function nameParts(name: string, min: number = 4): string[] {
  return name
    .normalize("NFKC")
    .split(/[^\p{L}\p{M}]+/u)
    .filter((w) => w.length >= min);
}

/** True when `text` names the speaker: the full name, or its last word (a surname) of three or more letters */
export function namesSpeaker(text: string, speaker: string): boolean {
  const name = speaker.trim();
  if (!name) return false;
  const parts = nameParts(name, 3);
  return containsWord(text, name) || (parts.length > 1 && containsWord(text, parts[parts.length - 1]));
}

/**
 * True when a social media URL is the speaker's own upload: its account (the first part of the
 * path, without "@") contains a word of the speaker's name of four or more letters.
 */
export function isOwnUpload(url: string, speaker: string): boolean {
  let account = "";
  try {
    account = new URL(url).pathname.split("/").filter(Boolean)[0] ?? "";
  } catch {
    return false;
  }
  const compact = account.replace(/^@/, "").toLowerCase();
  return compact.length >= 4 && nameParts(speaker).some((part) => compact.includes(part.toLowerCase()));
}

/**
 * Whether a numbered source ties a video's words to the person they are said to be from: it
 * names that person, and it is not social media, or it is that person's own upload.
 */
export function attributionTied(source: { source_type: string; text: string; url: string } | null | undefined, speaker: string): boolean {
  if (!source || !speaker.trim()) return false;
  if (!namesSpeaker(source.text, speaker)) return false;
  return source.source_type !== "social media" || isOwnUpload(source.url, speaker);
}

// The parts of a site's host that name it: "www.boomlive.in" gives "boomlive", "factcheck.afp.com"
// gives "factcheck" and "afp"
const HOST_ENDINGS = new Set(["www", "com", "org", "net", "in", "co", "gov", "nic", "info", "news", "uk", "us", "edu", "int", "media", "live", "tv"]);
function siteNames(url: string): string[] {
  let host = "";
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return [];
  }
  return host.split(".").filter((part) => part.length >= 3 && !HOST_ENDINGS.has(part));
}

const squash = (text: string) => text.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
// Words in many fact-checkers' names, which say nothing about which one it is
const GENERIC_NAME_WORDS = new Set(["fact", "facts", "check", "checker", "factcheck", "news", "live", "media", "team", "desk", "times", "daily"]);

/** A fact-checker's name without the words many names share: "PIB Fact Check" gives "pib" */
function distinctName(name: string): string {
  return name
    .normalize("NFKC")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w && !GENERIC_NAME_WORDS.has(w))
    .join("");
}

/** Whether two names are the same fact-checker ("PIB Fact Check" and "PIB FACT CHECK", "Alt News" and "AltNews") */
export function sameFactChecker(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = distinctName(a ?? "");
  const y = distinctName(b ?? "");
  if (!x || !y) return false;
  return x === y || (x.length >= 4 && y.includes(x)) || (y.length >= 4 && x.includes(y));
}

/**
 * Whether a numbered source shows that the named fact-checker published the rating on a
 * fact-check card: the source is on the fact-checker's own site, it is a post by the
 * fact-checker's own account on social media, or it is a Google Fact Check API entry whose
 * publisher is that fact-checker (see sameFactChecker). The card itself is never a source: a
 * card can be forged. Its own site: a site name that holds the whole name ("Alt News",
 * altnews.in), is the name's first word when that is not a word like "fact" ("PIB Fact Check",
 * pib.gov.in), begins the name and has six or more letters ("India Today Fact Check",
 * indiatoday.in), or holds a word of the name of four or more letters that is not a word like
 * "fact" or "news" ("BOOM", boomlive.in).
 */
export function factCheckerTied(
  source: { source_type: string; url: string; kind?: string; publisher?: string | null } | null | undefined,
  publisher: string
): boolean {
  if (!source || !publisher.trim()) return false;
  if (source.kind === "fact_check" && sameFactChecker(source.publisher, publisher)) return true;
  if (source.source_type === "social media") {
    // Its own account: the account's name holds the fact-checker's distinct name ("@PIBFactCheck"
    // for "PIB Fact Check"), not only a word many fact-checkers share
    const distinct = distinctName(publisher);
    let account = "";
    try {
      account = squash(new URL(source.url).pathname.split("/").filter(Boolean)[0] ?? "");
    } catch {
      return false;
    }
    return distinct.length >= 3 && account.includes(distinct);
  }
  const name = squash(publisher);
  const firstWord = squash(publisher.trim().split(/\s+/)[0] ?? "");
  const first = GENERIC_NAME_WORDS.has(firstWord) ? "" : firstWord;
  const words = nameParts(publisher).map(squash).filter((w) => !GENERIC_NAME_WORDS.has(w));
  return siteNames(source.url).some(
    (site) => site.includes(name) || site === first || (site.length >= 6 && name.startsWith(site)) || words.some((w) => site.includes(w))
  );
}

// The ratings fact-checkers give a claim, in English and Hindi
export const FACT_CHECK_RATING_WORDS = ["fake", "false", "misleading", "फर्जी", "फ़र्ज़ी", "भ्रामक", "गलत", "ग़लत"];

/**
 * The claim a card's headline rates, without the rating phrase it begins with: "Fake claim
 * about X" gives "X", "भ्रामक दावा: X" gives "X". The rating words would otherwise match any
 * report of the same fact-checker rating any claim.
 */
export function ratedClaimCore(headline: string): string {
  const rating = FACT_CHECK_RATING_WORDS.join("|");
  const lead = new RegExp(`^\\s*(?:viral\\s+)?(?:${rating})(?:\\s+|(?=\\s*[:\\-–]))(?:news\\s+|viral\\s+)?(?:claims?|दावा|दावे|ख़बर|खबर)?\\s*(?:about|that|of|regarding|on|:|-|–)?\\s*`, "iu");
  const core = headline.replace(lead, "").trim();
  return core || headline;
}

/**
 * Whether a numbered source reports that the named fact-checker rated this same claim, as a news
 * report quoting a person ties words to them: it is not social media, it names the fact-checker
 * (its whole name, or its distinct name with "Fact Check"), it uses a rating word (see
 * FACT_CHECK_RATING_WORDS), and it is about the claim the card rates, its rating phrase left
 * out (see ratedClaimCore and aboutClaimWithoutAnchors). A report of the same fact-checker
 * rating another claim fails the last test.
 */
export function reportsFactCheckRating(source: { source_type: string; text: string } | null | undefined, publisher: string, ratedClaim: string | null | undefined): boolean {
  if (!source || source.source_type === "social media" || !ratedClaim?.trim()) return false;
  // Its whole name, or its distinct name with "Fact Check" ("HPB Fact Check" for "HPB FACT
  // CHECK"); a word of its name alone can be a place or a person in the claim
  const distinct = publisher
    .normalize("NFKC")
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w && !GENERIC_NAME_WORDS.has(w.toLowerCase()))
    .join(" ");
  const named = containsWord(source.text, publisher.trim()) || (distinct !== "" && [`${distinct} Fact Check`, `${distinct} Fact-Check`, `${distinct} FactCheck`].some((n) => containsWord(source.text, n)));
  if (!named) return false;
  if (!FACT_CHECK_RATING_WORDS.some((w) => containsWord(source.text, w))) return false;
  return aboutClaimWithoutAnchors(source.text, ratedClaimCore(ratedClaim));
}

/**
 * Why a video claim's "Supported" rating breaks the tie its kind needs, or null when it keeps
 * it: a footage claim needs `tiedBy` to name a source that can tie this video to what it is said
 * to show (see canTieMedia); an attribution claim needs `tiedBy` to name a source that ties the
 * words to the speaker (see attributionTied); a fact-check claim needs `tiedBy` to be the
 * fact-checker's own page (see factCheckerTied) or a report that it rated this claim (see
 * reportsFactCheckRating). A fact claim needs none.
 */
export function videoClaimTieBreach(
  // rated_claim: for a fact-check claim, the claim the card rates (its headline)
  claim: { kind: VideoClaimKind; speaker: string | null; verdict: string | null; rated_claim?: string | null },
  tiedBy: { source_type: string; can_tie_media: boolean; text: string; url: string; kind?: string; publisher?: string | null } | null,
  // What the claim was found in: "video", "image" or "audio file"
  media: string = "video"
): string | null {
  if (claim.verdict !== "Supported" || claim.kind === "fact") return null;
  if (claim.kind === "footage") {
    if (tiedBy && tiedBy.source_type !== "social media" && tiedBy.can_tie_media) return null;
    return `This claim says what the ${media} shows, and no cited source ties this ${media} to it, so it is shown as Unverified.`;
  }
  const speaker = claim.speaker ?? "";
  if (claim.kind === "fact_check") {
    if (factCheckerTied(tiedBy, speaker) || reportsFactCheckRating(tiedBy, speaker, claim.rated_claim)) return null;
    return `This claim says ${speaker} rated it, and no cited source shows ${speaker} published that rating (a page on its own site or account, its entry in the Google Fact Check API, or a report that it rated this claim); the card itself can be forged, so it is shown as Unverified.`;
  }
  if (attributionTied(tiedBy, speaker)) return null;
  return `This claim says ${speaker} said these words, and no cited source ties the words to ${speaker} (a report quoting them, or the original upload), so it is shown as Unverified.`;
}

// The reason a claim a fact-check card rates is not Supported (see cardRatedClaimBreach)
export const CARD_RATED_CLAIM_REASON = "The image marks this claim as false, and no source confirms it.";

/**
 * Whether a claim picked from an image is the claim a fact-check card in it rates: it was picked
 * from the card's headline line, or it and the headline's claim (its rating phrase left out, see
 * ratedClaimCore) are about each other by the relevance check (see aboutClaimWithoutAnchors).
 */
export function matchesCardClaim(claim: { claim: string; transcript_line?: string | null }, ratedClaim: string | null | undefined): boolean {
  const rated = ratedClaim?.trim();
  if (!rated) return false;
  if (claim.transcript_line?.trim() === rated) return true;
  const core = ratedClaimCore(rated);
  return aboutClaimWithoutAnchors(core, claim.claim) || aboutClaimWithoutAnchors(claim.claim, core);
}

/**
 * Whether a source's text states the claim itself, not only a part of it: it has every name in
 * the claim (see claimNameTerms) and is about the claim (see aboutClaimWithoutAnchors). A
 * source on the protests alone does not state that a named person attended an event.
 */
export function statesClaimDirectly(text: string, claim: string): boolean {
  if (!text.trim()) return false;
  return claimNameTerms(claim).every((name) => containsWord(text, name)) && aboutClaimWithoutAnchors(text, claim);
}

/**
 * Why a claim an image's fact-check card rates is not "Supported", or null when it may be: a
 * claim of fact or of what the image shows that matches a claim the card rates (see
 * matchesCardClaim) is Supported only when one of its cited sources states it directly (see
 * statesClaimDirectly). The card is never evidence either way (cards can be forged), so this
 * only ever turns Supported into Unverified, never into Contradicted. `citedTexts` are the
 * texts of the numbered sources the rating rests on.
 */
export function cardRatedClaimBreach(
  claim: { kind: VideoClaimKind; verdict: string | null; claim: string; transcript_line?: string | null },
  ratedClaims: Array<string | null | undefined>,
  citedTexts: string[]
): string | null {
  if (claim.verdict !== "Supported" || (claim.kind !== "fact" && claim.kind !== "footage")) return null;
  if (!ratedClaims.some((rated) => matchesCardClaim(claim, rated))) return null;
  if (citedTexts.some((text) => statesClaimDirectly(text, claim.claim))) return null;
  return CARD_RATED_CLAIM_REASON;
}

/**
 * Whether a post's overall verdict comes from its video's claims instead of the media rule:
 * only when its own text is only an opinion (the model says so, or rated it "Opinion") or there
 * is no text at all (a video uploaded with none), that
 * text does not say what the video shows (then the post presents the video as showing it, and
 * the media rule applies), and the model rated at least one of the video's most important
 * claims (see verdictFromRankedVideoClaims). `videoVerdicts` are the ratings, most important first.
 */
export function verdictRestsOnVideoClaims(input: { postText: string; modelSaysOpinion: boolean; modelLabel: string; videoVerdicts: Array<string | null> }): boolean {
  // No text at all (a video uploaded on its own) has nothing of its own to rate either
  const opinion = !input.postText.trim() || input.modelSaysOpinion || input.modelLabel === "Opinion";
  return opinion && !saysWhatFootageShows(input.postText) && verdictFromRankedVideoClaims(input.videoVerdicts) !== null;
}
