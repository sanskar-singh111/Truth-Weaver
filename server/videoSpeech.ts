// What a linked video says, and what is on screen while it says it: the rules that decide which
// videos are transcribed and how the audio is cut out of the file, how a transcript is read,
// and which of its claims are checked. server.ts does the calls.

import { attributedWordsCheck, loadedWordsReason, missingLoadedWords, type AttributionSource } from "./loadedWords";
import { rankClaims } from "./claimRank";
import { cleanNoteText } from "./noteRedact";
import { attributionTied, cardRatedClaimBreach, DECISIVE_VERDICTS, namesSpeaker, videoClaimKind, videoClaimTieBreach, type VideoClaimKind } from "./evidenceRule";
import { sameName, textHasName } from "./nameMatch";
import { checkClaimNumbers, compareNumbers, FIGURE_TOLERANCE, keyFigures, matchingFigure, parseNumbers, queryWithNumbers, sameNumber, textHasFigure, type NumberCheck } from "./indianNumbers";
import { figureDispute } from "./figureDispute";

// Longest video whose speech is checked, in seconds
export const SPEECH_MAX_VIDEO_SECONDS = 5 * 60;

// The audio codecs Groq's speech-to-text accepts in a container ffmpeg can copy them into
// without decoding, with that container's file extension. Any other codec is re-encoded.
const COPYABLE_AUDIO: Record<string, string> = {
  aac: "m4a",
  mp3: "mp3",
  opus: "ogg",
  vorbis: "ogg",
  flac: "flac",
};

/**
 * How the audio track is written for transcription: copied as it is when its codec fits a
 * container Groq accepts, else re-encoded to 16 kHz mono FLAC (Groq downsamples to 16 kHz mono
 * anyway, and FLAC needs no extra encoder library).
 */
export function audioOutputFor(codec: string | null | undefined): { extension: string; copy: boolean } {
  const known = COPYABLE_AUDIO[(codec ?? "").toLowerCase()];
  return known ? { extension: known, copy: true } : { extension: "flac", copy: false };
}

// What a VideoSpeech's lines and claims come from: a video's speech, an audio file's speech, or
// the text read in an uploaded image (see server/imageText.ts). Absent in results saved before
// audio files and images had claims: a video.
export type ClaimMedia = "video" | "audio" | "image";

/** What to call the media the claims were found in: "video", "audio file" or "image" */
export function mediaNoun(from: ClaimMedia | null | undefined): string {
  return from === "audio" ? "audio file" : from === "image" ? "image" : "video";
}

// The speech and screen check of one video, as the report gets it
export interface VideoSpeech {
  from?: ClaimMedia;
  // Set when the claims were read in a social post's own image because it shows news-like text
  // (the signs found; decided in code, whatever the post's text is): these claims are rated on
  // their own and never change the post's verdict
  news_post_image?: { signs: string[] };
  // "done": it ran to the end. "skipped": it did not apply (see reason). "failed": a step
  // failed. "timed_out": its time limit ran out; what was finished before is kept.
  status: "done" | "skipped" | "failed" | "timed_out";
  reason: string | null;
  // The video's length as read from the file or given by the post; null when not known
  video_seconds: number | null;
  // The one download of a linked video that the frames and the audio are read from
  download: { bytes: number; seconds: number } | null;
  audio: { codec: string | null; bytes: number; copied: boolean; seconds: number } | null;
  // The machine transcript; null when none was made
  transcript: Transcript | null;
  // The rate limits Groq reported in the x-ratelimit headers of the transcription call; null
  // when no call was answered
  groq_limits: GroqLimits | null;
  // The check-worthy claims picked from the transcript, most check-worthy first
  claims: VideoClaim[];
  // The model that picked them; null when none was asked or none answered
  claim_picker: string | null;
  // How long the stage took, and its limit
  seconds: number | null;
  budget_seconds: number;
}

export function emptySpeech(status: VideoSpeech["status"], reason: string | null, budgetSeconds: number): VideoSpeech {
  return { status, reason, video_seconds: null, download: null, audio: null, transcript: null, groq_limits: null, claims: [], claim_picker: null, seconds: null, budget_seconds: budgetSeconds };
}

export function formatClock(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

/**
 * Why a video's speech is not checked, or null when it is: a length over the limit or not
 * known, or no audio track (`hasAudio` null means it could not be read, which is not a reason).
 */
export function speechSkipReason(video: { durationSeconds: number | null; hasAudio: boolean | null }, maxSeconds: number = SPEECH_MAX_VIDEO_SECONDS): string | null {
  if (video.durationSeconds === null) return "The video's length could not be read, so its speech was not checked.";
  if (video.durationSeconds > maxSeconds) {
    return `The video is ${formatClock(video.durationSeconds)} long, over the ${formatClock(maxSeconds)} limit, so its speech was not checked.`;
  }
  if (video.hasAudio === false) return "The video has no audio track, so there is no speech to check.";
  return null;
}

// An uploaded audio file's speech is checked up to SPEECH_MAX_VIDEO_SECONDS, except a lossless
// file (WAV, AIFF or FLAC): its whole track is re-encoded (or sent at its full size), which takes
// too long on a small server's CPU and can pass Groq's 25 MB limit, so it is checked only up to
// this length
export const SPEECH_MAX_LOSSLESS_AUDIO_SECONDS = 2 * 60;

/** A lossless audio codec as ffprobe names it, by the file type it comes in; null for any other */
function losslessAudioKind(codec: string | null | undefined): string | null {
  const name = (codec ?? "").toLowerCase();
  if (name.startsWith("pcm_")) return "WAV or AIFF";
  if (name === "flac") return "FLAC";
  if (name === "alac") return "ALAC";
  return null;
}

/**
 * Why an uploaded audio file's speech is not checked, or null when it is: a length not known,
 * over SPEECH_MAX_LOSSLESS_AUDIO_SECONDS for a lossless file (whose track is not re-encoded
 * then), over SPEECH_MAX_VIDEO_SECONDS for any other, or no audio stream.
 */
export function audioFileSkipReason(audio: { durationSeconds: number | null; codec: string | null; hasAudio: boolean | null }): string | null {
  if (audio.hasAudio === false) return "No audio stream could be read in the file, so there is no speech to check.";
  if (audio.durationSeconds === null) return "The audio file's length could not be read, so its speech was not checked.";
  const lossless = losslessAudioKind(audio.codec);
  if (lossless && audio.durationSeconds > SPEECH_MAX_LOSSLESS_AUDIO_SECONDS) {
    return (
      `The ${lossless} file is ${formatClock(audio.durationSeconds)} long. A ${lossless} file over ${formatClock(SPEECH_MAX_LOSSLESS_AUDIO_SECONDS)} is not re-encoded ` +
      `for transcription on this server (it takes too long on its small CPU), so its speech was not checked. MP3 and M4A files are checked up to ${formatClock(SPEECH_MAX_VIDEO_SECONDS)}.`
    );
  }
  if (audio.durationSeconds > SPEECH_MAX_VIDEO_SECONDS) {
    return `The audio file is ${formatClock(audio.durationSeconds)} long, over the ${formatClock(SPEECH_MAX_VIDEO_SECONDS)} limit, so its speech was not checked.`;
  }
  return null;
}

// ------------------------------------------------------------------------------
// Transcript (Groq speech-to-text)
// ------------------------------------------------------------------------------

export const TRANSCRIBE_MODEL = "whisper-large-v3-turbo";

export interface TranscriptSegment {
  start: number;
  end: number;
  text: string;
  // For a line read in an image: what it is (see ImageTextRole in server/imageText.ts)
  role?: string;
}

export interface Transcript {
  model: string;
  // The language of the transcript kept, as the model names it; null when it gave none
  language: string | null;
  // The language Whisper detected first, and the one it was then asked for when it detected
  // Urdu (see shouldRetranscribeAsHindi); null when it was asked once
  detected_language?: string | null;
  asked_language?: string | null;
  // The script most of the kept transcript's letters are in (see scriptOf)
  script?: "Devanagari" | "Arabic" | "Latin" | "other" | null;
  // When the Hindi transcript replaced the first one: the first, kept to compare numbers with
  // (see unclearNumbers), with the lines it left out as unlikely speech or repetition: a number
  // heard there still shows the two transcripts disagree
  first_pass?: { language: string | null; segments: TranscriptSegment[]; left_out?: TranscriptSegment[] } | null;
  segments: TranscriptSegment[];
  // Segments left out because the model marked them as unlikely to be speech, or as text
  // that repeats itself (see readWhisperSegments)
  dropped_segments: number;
  seconds: number;
}

// The rate-limit headers of a Groq answer, by name without "x-ratelimit-", as Groq sent them
export interface GroqLimits {
  headers: Record<string, string>;
  retry_after: string | null;
  // When they were read (ISO time)
  read_at: string;
}

/** The x-ratelimit-* headers of a Groq answer (and Retry-After), or null when it sent none */
export function readGroqLimits(headers: Headers, now: Date = new Date()): GroqLimits | null {
  const found: Record<string, string> = {};
  headers.forEach((value, name) => {
    const key = name.toLowerCase();
    if (key.startsWith("x-ratelimit-")) found[key.slice("x-ratelimit-".length)] = value;
  });
  const retryAfter = headers.get("retry-after");
  if (Object.keys(found).length === 0 && !retryAfter) return null;
  return { headers: found, retry_after: retryAfter, read_at: now.toISOString() };
}

/** The limits as one line for the log and the report: "limit-requests 2000, remaining-requests 1999, ..." */
export function describeGroqLimits(limits: GroqLimits | null): string {
  if (!limits) return "none reported";
  const parts = Object.keys(limits.headers)
    .sort()
    .map((name) => `${name} ${limits.headers[name]}`);
  if (limits.retry_after) parts.push(`retry-after ${limits.retry_after}`);
  return parts.join(", ") || "none reported";
}

// Whisper's own measures of a segment (verbose_json): a segment it thinks is not speech, or
// whose text repeats itself, is the kind it makes up over music or silence. The thresholds are
// the ones Whisper itself uses to judge a segment silent or a decoding failed.
const NO_SPEECH_PROB_MAX = 0.6;
const AVG_LOGPROB_MIN = -1;
const COMPRESSION_RATIO_MAX = 2.4;
const SEGMENT_MAX_CHARS = 400;
const TRANSCRIPT_MAX_SEGMENTS = 200;

/**
 * The segments of a verbose_json transcription that are kept: text present, times in order,
 * and not marked by the model as unlikely speech (no_speech_prob over 0.6 with avg_logprob under
 * -1) or repeating itself (compression_ratio over 2.4).
 */
export function readWhisperSegments(body: any): { language: string | null; segments: TranscriptSegment[]; dropped: number; left_out: TranscriptSegment[] } {
  const raw: any[] = Array.isArray(body?.segments) ? body.segments : [];
  const segments: TranscriptSegment[] = [];
  // The lines with text and times that were left out as unlikely speech or repetition
  const leftOut: TranscriptSegment[] = [];
  let dropped = 0;
  for (const seg of raw) {
    const text = typeof seg?.text === "string" ? seg.text.replace(/\s+/g, " ").trim() : "";
    const start = Number(seg?.start);
    const end = Number(seg?.end);
    const noSpeech = Number(seg?.no_speech_prob);
    const logprob = Number(seg?.avg_logprob);
    const compression = Number(seg?.compression_ratio);
    const unlikelySpeech = noSpeech > NO_SPEECH_PROB_MAX && logprob < AVG_LOGPROB_MIN;
    const repeats = compression > COMPRESSION_RATIO_MAX;
    // A line with no letter or digit (".", "...") is not speech
    const saysNothing = !/[\p{L}\p{N}]/u.test(text);
    if (!text || saysNothing || !Number.isFinite(start) || !Number.isFinite(end) || end < start || unlikelySpeech || repeats) {
      if (text && !saysNothing && Number.isFinite(start) && Number.isFinite(end) && end >= start && leftOut.length < TRANSCRIPT_MAX_SEGMENTS) {
        leftOut.push({ start: Number(start.toFixed(2)), end: Number(end.toFixed(2)), text: text.slice(0, SEGMENT_MAX_CHARS) });
      }
      dropped++;
      continue;
    }
    if (segments.length >= TRANSCRIPT_MAX_SEGMENTS) {
      dropped++;
      continue;
    }
    segments.push({ start: Number(start.toFixed(2)), end: Number(end.toFixed(2)), text: text.slice(0, SEGMENT_MAX_CHARS) });
  }
  const language = typeof body?.language === "string" && body.language.trim() ? body.language.trim() : null;
  return { language, segments, dropped, left_out: leftOut };
}

// ------------------------------------------------------------------------------
// Claims picked from the transcript
// ------------------------------------------------------------------------------

// The extra searches a video may make: one for each topic its claims are grouped under, most
// important topic first, and the shown articles share the same budget (see allocateVideoSearches)
export const VIDEO_EXTRA_SEARCH_BUDGET = 4;
// Claims picked from a video at most. Each is judged against every source found for the video,
// so a claim whose topic gets no search of its own can still be rated.
export const VIDEO_CLAIMS_MAX = 15;

// How many sources that are not social media were found for the video, how many of them the
// answering model was given, and what to call that model in a reason ("the backup model")
export interface SourceCoverage {
  found: number;
  given: number;
  reader: string;
}

// A source the backup model saw less than this many characters of, after it was trimmed, is too
// little to decide a claim on
export const THIN_SOURCE_CHARS = 200;
export const THIN_SOURCES_REASON = "The backup model saw too little of the sources to decide.";
// A backup tier (Groq, OpenRouter) is not trusted to find a video claim false: on two replays of
// one video it called a claim false that its own cited source supported
export const BACKUP_CONTRADICTION_REASON = "The backup model's contradiction couldn't be confirmed.";

// For a backup tier: whether a numbered source was trimmed to fewer than THIN_SOURCE_CHARS
export interface ThinSourceCheck {
  backup: boolean;
  isThin: (n: number) => boolean;
}

/**
 * Why a claim no numbered source speaks to is Unverified, saying what happened: when the
 * answering model was given fewer of the sources than were found, that it could read only some
 * of them; else from the claim's own search (`search`): "Searched <where>, no results." when it
 * returned nothing, "Searched <where>, nothing relevant." when what it returned did not speak to
 * the claim (where: a fact-checker's site, the web, or the article shown), "Not searched: the
 * <media>'s search limit." when its topic got no search within the limit, and "Not searched."
 * when no search ran for it at all. Only a claim left out by the limit is given the limit as its
 * reason.
 */
export function noRelevantSourceReason(coverage?: SourceCoverage | null, media: string = "video", search: VideoClaim["search"] = null): string {
  if (coverage && coverage.found > coverage.given) {
    return `Sources were found, but ${coverage.reader} could read only ${coverage.given} of the ${coverage.found}.`;
  }
  if (!search) return `Not searched. No source found for the ${media} speaks to it.`;
  if (search.status === "skipped") return `Not searched: the ${media}'s search limit. No source found for the ${media} speaks to it.`;
  const where = search.site ?? (search.for === "article" ? "for the article shown" : "the web");
  return search.results === 0 ? `Searched ${where}, no results.` : `Searched ${where}, nothing relevant.`;
}
const CLAIM_MAX_CHARS = 300;
const CLAIM_QUERY_MAX_CHARS = 160;
// The transcript a model is given is cut at this many characters
export const CLAIM_PICKER_INPUT_MAX_CHARS = 6000;

export interface VideoClaim {
  // "V1", "V2", ...: how the answering model and the report refer to it, most important first
  id: string;
  // The transcript line the claim is said in (its index in transcript.segments), and its times
  segment: number;
  start: number;
  end: number;
  transcript_line: string;
  // The words of that line the claim comes from, exactly as the line writes them (see exactQuote)
  quote: string;
  // The topic the picker put the claim under, and its group's number: groups are numbered by
  // their most important claim, and each of the first VIDEO_EXTRA_SEARCH_BUDGET gets a search
  topic: string;
  group: number;
  // The claim as one sentence, in the picking model's words
  claim: string;
  // The search query for it, with personal details removed (see cleanNoteText) and its amounts
  // written both ways (see queryWithNumbers)
  query: string;
  // The claim's numbers checked against its transcript line in code (see checkClaimNumbers)
  number_check: NumberCheck;
  // Why the claim cannot get a decisive verdict, each said in the report: a number the two
  // transcripts disagree on (see unclearNumbers), a name no nearby line, screen or post text
  // holds, or an "it" whose meaning is not clear (see checkClaimNames). Empty when none.
  uncertain: string[];
  // The names the picker said the claim has, each as the transcript or post text writes it
  named: Array<{ name: string; written: string }>;
  // Where each name in the claim was found (see checkClaimNames); null until checked
  names: NameSource[] | null;
  // A fact, what the footage shows, or what a named person said (see videoClaimKind), and
  // that person for an attribution
  kind: VideoClaimKind;
  speaker: string | null;
  // The source the answering model named as tying this video, or these words, to the claim; null when none
  tied_by: number | null;
  // Where the frame shown with the claim was cut (the middle of its line); null when none was cut
  frame_seconds: number | null;
  // That frame as a small JPEG data URL (CLAIM_FRAME_THUMBNAIL_WIDTH wide), shown on the claim's
  // card; null when no frame was cut or no thumbnail could be made
  frame_thumbnail: string | null;
  // What the visual notes read on that frame; null when it was not read (see screen_note)
  screen: ClaimScreen | null;
  screen_note: string | null;
  // The article shown on screen at the claim; null when no headline was read there
  shown_article: ShownArticle | null;
  // Its group's search (see allocateVideoSearches): for the claim query of the group's top claim,
  // or for the article shown at that claim; `lead` is that claim's id
  // site: the one site the search was limited to (a fact-checker's), when it was
  search: { status: "ran" | "skipped"; query: string; reason: string | null; results: number; added: number; lead?: string; for?: "claim" | "article"; site?: string } | null;
  // This claim's own Google Fact Check API lookup; null when none was made
  fact_check: { query: string; status: string; hits: number } | null;
  // The numbered sources found for this claim (its group's search, its shown article and its
  // own fact-check lookup)
  source_numbers: number[];
  // The numbered sources, not social media, that the answering model said speak to this claim
  // or cited for it; empty when none did
  relevant_sources: number[];
  // The answering model's rating, after the evidence rule; null when no model rated it
  verdict: "Supported" | "Contradicted" | "Misleading" | "Unverified" | null;
  reasoning: string | null;
  // Set when the server changed the model's rating, saying why
  verdict_note: string | null;
  // true for a claim made in code from an image's text (who posted it, who rated it; see
  // server/imageText.ts), not picked by a model
  made_in_code?: boolean;
  // For a fact-check claim: the claim the card rates, as read (its headline); null when none was read
  rated_claim?: string | null;
}

// Results a group's search adds to the sources, at most
export const VIDEO_CLAIM_SOURCES_MAX = 3;

// An article or headline shown on screen, and what a search found for it (see server/shownArticle.ts)
export interface ShownArticle {
  // "found": a search result matches the headline and outlet. "not_found": it was searched
  // for and nothing matched. "not_searched": see reason.
  status: "found" | "not_found" | "not_searched";
  headline: string;
  outlet: string | null;
  query: string | null;
  reason: string | null;
  url: string | null;
  title: string | null;
  publisher: string | null;
  // As the search result or the page states it (YYYY-MM-DD), and where it was read
  published_date: string | null;
  date_from: "search" | "page" | null;
  // Days from the article's date to the post's; null when either is not known
  days_before_post: number | null;
  page_read: boolean;
  // The article's number among the sources the answering model was shown; null when not shown
  source_number: number | null;
  // The answering model's reading of the article against the claim; null when it gave none
  says_claim: "yes" | "partly" | "no" | "unclear" | null;
  older_than_presented: "yes" | "no" | "unclear" | null;
  // Why a judgment above is missing for an article that was found; null when both were given
  judgment_note: string | null;
}

export const SHOWN_ARTICLE_NOT_FOUND = "The article shown in the video was not found.";

// The text on screen at a claim, as the visual notes read it, each field exactly as written
export interface ClaimScreen {
  headline: string | null;
  // The news outlet, website or channel shown with it
  outlet: string | null;
  date: string | null;
  slide_text: string | null;
}

/** The transcript as numbered, timed lines for a model: "[3] 0:12 text" */
export function transcriptForModel(segments: TranscriptSegment[], maxChars: number = CLAIM_PICKER_INPUT_MAX_CHARS): string {
  const lines: string[] = [];
  let used = 0;
  for (const [i, seg] of segments.entries()) {
    const line = `[${i}] ${formatClock(seg.start)} ${seg.text}`;
    if (used + line.length + 1 > maxChars) break;
    lines.push(line);
    used += line.length + 1;
  }
  return lines.join("\n");
}

/**
 * The claims in a picking model's answer that can be used: each names a transcript line that
 * exists, says something, and has a query. At most VIDEO_CLAIMS_MAX, one per line, in the
 * model's order (most important first), each with the words it quotes from its line and its
 * topic group (see groupVideoClaims). The query passes through the notes' redaction (no phone numbers, email
 * addresses or long digit runs go to a search engine).
 */
const quoteWords = (text: string) => text.normalize("NFC").toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter((w) => w.length > 1);

// Share of a quote's words found in a line
function quoteScore(quote: string, line: string): number {
  const wanted = quoteWords(quote);
  if (wanted.length === 0) return 0;
  const have = new Set(quoteWords(line));
  return wanted.filter((w) => have.has(w)).length / wanted.length;
}

/**
 * The transcript line a picked claim is in. A model can be off by a line, so the line it gave is
 * kept only when the words it quotes from it are there; else the line holding most of them
 * (at least 60%) is used. Then, when the claim's numbers are not in that line but all are in the
 * line before or after it, that one is used.
 */
export function anchorClaimLine(index: number, quote: string, claim: string, segments: TranscriptSegment[]): number {
  let best = index;
  if (quote.trim()) {
    const here = quoteScore(quote, segments[index].text);
    let top = { i: index, score: here };
    segments.forEach((seg, i) => {
      const score = quoteScore(quote, seg.text);
      if (score > top.score) top = { i, score };
    });
    if (top.i !== index && top.score >= 0.6 && top.score > here + 0.2) best = top.i;
  }
  if (compareNumbers(claim, segments[best].text).unsaid.length > 0) {
    for (const near of [best - 1, best + 1]) {
      if (near >= 0 && near < segments.length && parseNumbers(claim).length > 0 && compareNumbers(claim, segments[near].text).unsaid.length === 0) return near;
    }
  }
  return best;
}

// The picker's list of a claim's names, each as the transcript or the post text writes it
function readNamed(value: unknown): Array<{ name: string; written: string }> {
  return (Array.isArray(value) ? value : [])
    .map((n: any) => ({
      name: typeof n?.name === "string" ? n.name.replace(/\s+/g, " ").trim().slice(0, 80) : "",
      written: typeof n?.written === "string" ? n.written.replace(/\s+/g, " ").trim().slice(0, 80) : "",
    }))
    .filter((n) => n.name)
    .slice(0, 8);
}

// A line's words with where each starts and ends, for exactQuote
function wordSpans(text: string): Array<{ word: string; start: number; end: number }> {
  return [...text.matchAll(/[\p{L}\p{M}\p{N}]+/gu)].map((m) => ({ word: m[0].normalize("NFC").toLowerCase(), start: m.index ?? 0, end: (m.index ?? 0) + m[0].length }));
}

/**
 * The words of `line` that `quote` copies, as the line itself writes them: the quote when the
 * line holds it as it is (case aside), else the shortest stretch of the line that holds most of
 * the quote's words (at least 60%), else the whole line. The transcript is highlighted with it,
 * so it is always a piece of the line.
 */
export function exactQuote(line: string, quote: string): string {
  const wanted = quote.replace(/\s+/g, " ").trim();
  if (!wanted) return line;
  const at = line.toLowerCase().indexOf(wanted.toLowerCase());
  if (at !== -1 && line.toLowerCase().length === line.length) return line.slice(at, at + wanted.length);
  const quoteSet = new Set(quoteWords(wanted));
  if (quoteSet.size === 0) return line;
  const spans = wordSpans(line);
  let best: { from: number; to: number; found: number } | null = null;
  for (let i = 0; i < spans.length; i++) {
    if (!quoteSet.has(spans[i].word)) continue;
    const seen = new Set<string>();
    for (let j = i; j < spans.length && j - i < quoteSet.size * 2; j++) {
      if (!quoteSet.has(spans[j].word)) continue;
      seen.add(spans[j].word);
      if (!best || seen.size > best.found || (seen.size === best.found && j - i < best.to - best.from)) best = { from: i, to: j, found: seen.size };
    }
  }
  if (!best || best.found / quoteSet.size < 0.6) return line;
  return line.slice(spans[best.from].start, spans[best.to].end);
}

/**
 * A claim's transcript line cut to at most `maxChars` around the words it quotes, with "…" where
 * it was cut; the quote alone when `maxChars` is not more than the quote's length. For a prompt
 * with a small token budget.
 */
export function lineAroundQuote(line: string, quote: string, maxChars: number): string {
  if (line.length <= maxChars) return line;
  const at = quote ? line.indexOf(quote) : -1;
  if (at === -1) return `${line.slice(0, Math.max(0, maxChars)).trim()}…`;
  if (maxChars <= quote.length) return quote;
  const spare = maxChars - quote.length;
  let from = Math.max(0, at - Math.floor(spare / 2));
  const to = Math.min(line.length, from + maxChars);
  from = Math.max(0, to - maxChars);
  return `${from > 0 ? "…" : ""}${line.slice(from, to).trim()}${to < line.length ? "…" : ""}`;
}

const topicKey = (topic: string) => topic.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();

/**
 * Puts each claim in a group by its topic (case and punctuation aside; a claim without one is a
 * group of its own) and numbers the groups by their most important claim, so group 1 holds V1.
 * Returns the groups in that order with their claims' ids, most important first.
 */
export function groupVideoClaims(claims: Array<{ id: string; topic: string; group: number }>): Array<{ number: number; topic: string; ids: string[] }> {
  const groups: Array<{ number: number; topic: string; key: string; ids: string[] }> = [];
  for (const claim of claims) {
    const key = topicKey(claim.topic) || `#${claim.id}`;
    let group = groups.find((g) => g.key === key);
    if (!group) {
      group = { number: groups.length + 1, topic: claim.topic, key, ids: [] };
      groups.push(group);
    }
    group.ids.push(claim.id);
    claim.group = group.number;
  }
  return groups.map(({ number, topic, ids }) => ({ number, topic, ids }));
}

/**
 * The claims the picker returned, checked against the transcript: at most `max`, in the
 * picker's order except that claims charging someone come first (see rankClaims), numbered V1,
 * V2... in that order and grouped by topic.
 */
export function readPickedClaims(parsed: any, segments: TranscriptSegment[], max: number = VIDEO_CLAIMS_MAX): VideoClaim[] {
  const raw: any[] = Array.isArray(parsed?.claims) ? parsed.claims : [];
  const claims: VideoClaim[] = [];
  const usedLines = new Set<number>();
  for (const entry of raw) {
    if (claims.length >= max) break;
    const given = Number(entry?.segment);
    if (!Number.isInteger(given) || given < 0 || given >= segments.length) continue;
    const picked = typeof entry?.claim === "string" ? entry.claim.replace(/\s+/g, " ").trim().slice(0, CLAIM_MAX_CHARS) : "";
    // The line the claim is really in (see anchorClaimLine)
    const index = anchorClaimLine(given, typeof entry?.quote === "string" ? entry.quote : "", picked, segments);
    if (usedLines.has(index)) continue;
    const pickedQuery = cleanNoteText(typeof entry?.query === "string" ? entry.query.replace(/["#@]/g, " ") : null, CLAIM_QUERY_MAX_CHARS);
    if (picked.length < 8 || !pickedQuery || pickedQuery.replace(/\[removed\]/g, "").trim().split(/\s+/).length < 2) continue;
    usedLines.add(index);
    const seg = segments[index];
    // The numbers are the speaker's, checked in code, not the model's reading of them
    const { claim, check: numberCheck } = checkClaimNumbers(picked, seg.text, segments.map((x) => x.text).join(" "));
    const query = queryWithNumbers(pickedQuery, seg.text, parseNumbers(seg.text), CLAIM_QUERY_MAX_CHARS);
    const speaker = typeof entry?.speaker === "string" && entry.speaker.trim() ? entry.speaker.replace(/\s+/g, " ").trim().slice(0, 80) : null;
    const kind = videoClaimKind(entry?.kind, claim, speaker);
    claims.push({
      id: `V${claims.length + 1}`,
      segment: index,
      start: seg.start,
      end: seg.end,
      transcript_line: seg.text,
      quote: exactQuote(seg.text, typeof entry?.quote === "string" ? entry.quote : ""),
      topic: typeof entry?.topic === "string" ? entry.topic.replace(/\s+/g, " ").trim().slice(0, 60) : "",
      group: 0,
      claim,
      query,
      number_check: numberCheck,
      uncertain: [],
      named: readNamed(entry?.names),
      names: null,
      kind,
      speaker: kind === "attribution" ? speaker : null,
      tied_by: null,
      frame_seconds: null,
      frame_thumbnail: null,
      screen: null,
      screen_note: null,
      shown_article: null,
      search: null,
      fact_check: null,
      source_numbers: [],
      relevant_sources: [],
      verdict: null,
      reasoning: null,
      verdict_note: null,
    });
  }
  // Claims that charge someone first (see server/claimRank.ts), then numbered in that order
  const ranked = rankClaims(claims);
  ranked.forEach((claim, i) => (claim.id = `V${i + 1}`));
  groupVideoClaims(ranked);
  return ranked;
}

const SCREEN_TEXT_MAX_CHARS = 150;
const SLIDE_TEXT_MAX_CHARS = 200;

/**
 * The "claim_frames" entries of the visual notes, by claim id, for the ids that were shown.
 * Every text passes through the notes' redaction (see cleanNoteText); an entry with no text
 * left is a frame on which nothing was readable.
 */
export function readClaimScreens(value: unknown, ids: string[]): Map<string, ClaimScreen> {
  const screens = new Map<string, ClaimScreen>();
  for (const entry of Array.isArray(value) ? value : []) {
    const id = typeof entry?.frame === "string" ? entry.frame.trim().toUpperCase() : "";
    if (!ids.includes(id) || screens.has(id)) continue;
    screens.set(id, {
      headline: cleanNoteText(entry.headline, SCREEN_TEXT_MAX_CHARS),
      outlet: cleanNoteText(entry.outlet, 80),
      date: cleanNoteText(entry.date, 40),
      slide_text: cleanNoteText(entry.slide_text, SLIDE_TEXT_MAX_CHARS),
    });
  }
  return screens;
}

// ------------------------------------------------------------------------------
// The answering model's ratings of the video's claims
// ------------------------------------------------------------------------------

const RATED = ["Supported", "Contradicted", "Misleading", "Unverified"] as const;
const SAYS = ["yes", "partly", "no", "unclear"] as const;
const OLDER = ["yes", "no", "unclear"] as const;

// Source numbers like [2] or [1, 4] in a text
function citedIn(text: string): number[] {
  const numbers = new Set<number>();
  for (const match of text.matchAll(/\[(\d+(?:\s*,\s*\d+)*)\]/g)) for (const n of match[1].split(",")) numbers.add(Number(n.trim()));
  return [...numbers];
}

/**
 * Puts the answering model's "video_claims" on the claims, under the same evidence rule as the
 * overall verdict. A claim's relevant sources are the numbered ones, not social media, that the
 * model listed for it or cited; a claim with none is Unverified, with the reason
 * noRelevantSourceReason gives for `coverage` (sources found but not all given, or none found). A decisive rating must cite at least one of them, else it is shown as Unverified and
 * says why. What is on screen is never a numbered
 * source, so a rating resting on the video alone fails here too. Then the tie its kind needs
 * (see videoClaimTieBreach): a "Supported" claim about what the footage shows, or about what a
 * named person said, without the source that ties it, is shown as Unverified too. The
 * shown-article readings are kept only for an article that was found, and a missing one is
 * noted. A claim the model did not rate keeps a null verdict. Returns the ratings now on the
 * claims. `source` gives a numbered source's type, media tie, text and URL.
 */
export function applyVideoClaimAnswers(
  answer: unknown,
  claims: VideoClaim[],
  citations: Array<{ number: number; source_type: string; title?: string | null }>,
  source: (n: number) => { source_type: string; can_tie_media: boolean; text: string; url: string; kind?: string; publisher?: string | null } | null = () => null,
  coverage: SourceCoverage | null = null,
  thin: ThinSourceCheck | null = null,
  givenText: ((n: number) => string | null) | null = null,
  // What the claims were found in, for the reasons given (see mediaNoun)
  media: string = "video",
  // The claims a fact-check card in the image rates (its headlines); by default those of the
  // card's claims among `claims` (see cardRatedClaimBreach)
  ratedByCard: Array<string | null | undefined> = claims.filter((c) => c.kind === "fact_check").map((c) => c.rated_claim)
): string[] {
  const entries: any[] = Array.isArray(answer) ? answer : [];
  for (const claim of claims) {
    const entry = entries.find((e) => typeof e?.claim_id === "string" && e.claim_id.trim().toUpperCase() === claim.id);
    const shown = claim.shown_article;
    if (!entry) {
      if (shown && shown.status === "found") shown.judgment_note = "The answering model gave no entry for this claim, so the article was not judged.";
      continue;
    }
    const verdict = (RATED as readonly string[]).includes(entry.verdict) ? (entry.verdict as VideoClaim["verdict"]) : "Unverified";
    claim.reasoning = typeof entry.reasoning === "string" && entry.reasoning.trim() ? entry.reasoning.trim().slice(0, 600) : null;
    claim.verdict = verdict;
    const tied = Number(entry.tied_by);
    claim.tied_by = Number.isInteger(tied) && tied > 0 ? tied : null;
    // The sources that speak to this claim: those the model listed, and those its reasoning
    // cites, when they were given and are not social media
    const cited = citedIn(claim.reasoning ?? "");
    const listed = (Array.isArray(entry.relevant_sources) ? entry.relevant_sources : []).map(Number).filter((n: number) => Number.isInteger(n));
    const usable = (n: number) => citations.some((c) => c.number === n && c.source_type !== "social media");
    claim.relevant_sources = [...new Set<number>([...listed, ...cited])].filter(usable).sort((a, b) => a - b);
    if (claim.relevant_sources.length === 0) {
      // Nothing the model was given speaks to it: Unverified, whatever the model said
      const why = noRelevantSourceReason(coverage, media, claim.search);
      claim.verdict_note = verdict !== "Unverified" ? `The model rated this claim "${verdict}" without a numbered source that is not social media. ${why}` : why;
      claim.verdict = "Unverified";
    } else if (verdict && DECISIVE_VERDICTS.includes(verdict) && !cited.some(usable)) {
      claim.verdict_note = `The model rated this claim "${verdict}" without citing a numbered source that is not social media, so it is shown as Unverified.`;
      claim.verdict = "Unverified";
    }
    const tieBreach = videoClaimTieBreach(claim, claim.tied_by !== null ? source(claim.tied_by) : null, media);
    if (tieBreach) {
      claim.verdict_note = tieBreach;
      claim.verdict = "Unverified";
    }
    // A backup tier cannot find a claim false: its Contradicted or Misleading is not shown
    if (thin?.backup && (claim.verdict === "Contradicted" || claim.verdict === "Misleading")) {
      claim.verdict_note = `The model rated this claim "${claim.verdict}". ${BACKUP_CONTRADICTION_REASON}`;
      claim.verdict = "Unverified";
    }
    // A backup tier that saw a source it rests on trimmed to a few lines cannot decide on it
    if (thin?.backup && claim.verdict && DECISIVE_VERDICTS.includes(claim.verdict) && [...cited, ...claim.relevant_sources].some((n) => thin.isThin(n))) {
      claim.verdict_note = `The model rated this claim "${claim.verdict}", but ${THIN_SOURCES_REASON.charAt(0).toLowerCase()}${THIN_SOURCES_REASON.slice(1)}`;
      claim.verdict = "Unverified";
    }
    // On every tier: a claim whose figure a source given to the model also gives (within 5%)
    // is not shown as Contradicted, when the dispute is about the number (see figureDispute): not
    // when the claim is false for another reason, such as a quote a fact-check says was never made
    if (claim.verdict === "Contradicted") {
      for (const c of citations) {
        const given = source(c.number);
        const match = given ? matchingFigure(claim.claim, given.text) : null;
        if (!match) continue;
        const own = [...new Set([...cited, ...claim.relevant_sources])].filter(usable).map((n) => {
          const cite = citations.find((x) => x.number === n);
          return { number: n, source_type: cite?.source_type ?? "other", text: `${cite?.title ?? ""} ${givenText?.(n) ?? source(n)?.text ?? ""}` };
        });
        const dispute = figureDispute({ claim: claim.claim, reasoning: claim.reasoning, sources: own });
        if (!dispute.aboutNumber) {
          console.log(`[Evidence] Number rule not applied to ${claim.id}: source [${c.number}] gives its figure ${match.source.text}, but ${dispute.why}.`);
          break;
        }
        claim.verdict_note =
          `The model rated this claim "Contradicted", but source [${c.number}] gives ${match.source.text}, within ${FIGURE_TOLERANCE * 100}% of the claim's ${match.claim.text}, ` +
          `so the claim's figure is not shown to be false.`;
        console.log(`[Evidence] Number rule applied to ${claim.id}: ${dispute.why}; source [${c.number}] gives ${match.source.text}.`);
        claim.verdict = "Unverified";
        break;
      }
    }
    // On every tier: a claim is not Supported when a key figure of it (a percentage, or an
    // amount with a unit or a currency) is in no text the model was given (see keyFigures)
    if (claim.verdict === "Supported" && givenText) {
      const missing = keyFigures(claim.claim).filter((key) => !citations.some((c) => textHasFigure(key, givenText(c.number) ?? "")));
      if (missing.length > 0) {
        const figures = missing.map((k) => `${k.figure.text}${k.figure.percent ? "%" : ""}${k.currency && !k.figure.text.toLowerCase().includes(k.currency) ? ` ${k.currency}` : ""}`).join(", ");
        claim.verdict_note = `The model rated this claim "Supported", but ${figures} is in no source text given to the model, so the claim's figure is not shown to be right.`;
        claim.verdict = "Unverified";
      }
    }
    // On every tier: a claim that calls something fake, a fraud, illegal, deliberate, a
    // conspiracy, a scam or rigged is not Supported unless a source the model was given for it
    // uses a word of the same kind (see server/loadedWords.ts)
    if (claim.verdict === "Supported" && givenText) {
      const own = [...new Set([...cited, ...claim.relevant_sources])].filter(usable);
      let missing = missingLoadedWords(
        [claim.claim, claim.quote ?? ""],
        own.map((n) => ({ text: givenText(n) ?? "", title: citations.find((c) => c.number === n)?.title ?? null }))
      );
      // A loaded word inside an attribution in the claim's wording is exempt when a source it
      // rests on ties the attribution and a given source reports its subject using the word
      if (missing.length > 0) {
        const asSource = (n: number): AttributionSource[] => {
          const c = citations.find((x) => x.number === n);
          const s = source(n);
          return c && s ? [{ number: n, text: [s.text, givenText(n) ?? ""].join("\n"), title: c.title ?? null, source_type: c.source_type, url: s.url }] : [];
        };
        const attributed = attributedWordsCheck(claim.claim, missing, own.flatMap(asSource), citations.flatMap((c) => asSource(c.number)), attributionTied, namesSpeaker);
        if (attributed) missing = missing.filter((w) => !attributed.exempt.includes(w));
      }
      if (missing.length > 0) {
        claim.verdict_note = `The model rated this claim "Supported". ${loadedWordsReason(missing)}`;
        claim.verdict = "Unverified";
      }
    }
    // On every tier: a claim a fact-check card in the image rates is not Supported unless a
    // source it rests on states it directly; the card itself is never evidence either way
    if (claim.verdict === "Supported" && ratedByCard.some(Boolean)) {
      const own = [...new Set([...cited, ...claim.relevant_sources])].filter(usable);
      const breach = cardRatedClaimBreach(claim, ratedByCard, own.map((n) => (givenText ? givenText(n) : null) ?? source(n)?.text ?? ""));
      if (breach) {
        claim.verdict_note = breach;
        claim.verdict = "Unverified";
      }
    }
    // A claim the code found uncertain (an unclear number, name or reference) is never decisive
    if (claim.uncertain.length > 0 && claim.verdict && DECISIVE_VERDICTS.includes(claim.verdict)) {
      claim.verdict_note = `The model rated this claim "${claim.verdict}", but ${claim.uncertain.join(" ")} So it is shown as Unverified.`;
      claim.verdict = "Unverified";
    }
    if (shown && shown.status === "found") {
      shown.says_claim = (SAYS as readonly string[]).includes(entry.shown_article_says_claim) ? entry.shown_article_says_claim : null;
      shown.older_than_presented = (OLDER as readonly string[]).includes(entry.shown_article_older) ? entry.shown_article_older : null;
      const gave = (value: unknown) => (typeof value === "string" && value ? `"${value.slice(0, 20)}"` : "nothing");
      shown.judgment_note =
        shown.says_claim && shown.older_than_presented
          ? null
          : `The answering model did not judge the article: for whether it says the claim it gave ${gave(entry.shown_article_says_claim)}, and for whether it is older than presented it gave ${gave(entry.shown_article_older)}.`;
    }
  }
  return claims.map((c) => c.verdict).filter((v): v is NonNullable<VideoClaim["verdict"]> => Boolean(v));
}

// Words for amounts that a claim's query carries next to its numbers (see queryWithNumbers)
const AMOUNT_WORDS = /^(lakh|lakhs|lac|crore|crores|hazaar|hazar|thousand|million|millions|billion|billions|trillion|percent|per|cent|rs|inr|rupees?)$/i;

/**
 * A claim's query for Google's Fact Check API: its search query without numbers or amount words.
 * The API matches the words of the claims fact-checkers reviewed, and a figure written two ways
 * (as the search query has it) matches none of them; the names and the subject can.
 */
export function factCheckQueryFor(query: string): string {
  const words = query.split(/\s+/).filter((w) => w && !/\d/.test(w) && !AMOUNT_WORDS.test(w.replace(/[^\p{L}]/gu, "")));
  return (words.length >= 2 ? words.join(" ") : query).trim();
}

// ------------------------------------------------------------------------------
// Hindi that Whisper hears as Urdu
// ------------------------------------------------------------------------------

/**
 * Whether a transcript should be made again with the language set to Hindi: Whisper names the
 * language it detected in full ("Urdu") or as a code ("ur"). Spoken Hindi and Urdu sound alike,
 * and an Urdu-script transcript of Hindi speech is harder to search and to check.
 */
export function shouldRetranscribeAsHindi(language: string | null | undefined): boolean {
  return /^(urdu|ur)$/i.test((language ?? "").trim());
}

/** The script most of the segments' letters are in, or null when there are none */
export function scriptOf(segments: TranscriptSegment[]): "Devanagari" | "Arabic" | "Latin" | "other" | null {
  const text = segments.map((s) => s.text).join(" ");
  const count = (re: RegExp) => (text.match(re) ?? []).length;
  const counts: Array<["Devanagari" | "Arabic" | "Latin" | "other", number]> = [
    ["Devanagari", count(/[\u0900-\u097F]/g)],
    ["Arabic", count(/[\u0600-\u06FF\u0750-\u077F]/g)],
    ["Latin", count(/[A-Za-z]/g)],
  ];
  const letters = count(/\p{L}/gu);
  if (letters === 0) return null;
  const [name, n] = counts.sort((a, b) => b[1] - a[1])[0];
  return n / letters >= 0.5 ? name : "other";
}

// ------------------------------------------------------------------------------
// One search budget for a video
// ------------------------------------------------------------------------------

/**
 * Which of a video's topic groups and shown articles get one of its `budget` extra searches.
 * The groups come first, most important first (see groupVideoClaims), one search each. A group
 * whose top claim has an article shown on screen searches for that article instead of the
 * claim's query: one search, no extra credit. The slots no group needs go to the other shown
 * articles, in claim order. A group past the budget gets no search; its claims are still judged
 * against every source the others found.
 */
export function allocateVideoSearches(
  claims: Array<{ id: string; group: number; hasArticle: boolean }>,
  budget: number
): { groupSearches: Array<{ group: number; lead: string; for: "claim" | "article" }>; articleSearches: string[] } {
  const slots = Math.max(0, Math.floor(budget));
  const groupSearches: Array<{ group: number; lead: string; for: "claim" | "article" }> = [];
  for (const claim of claims) {
    if (groupSearches.length >= slots) break;
    if (groupSearches.some((g) => g.group === claim.group)) continue;
    groupSearches.push({ group: claim.group, lead: claim.id, for: claim.hasArticle ? "article" : "claim" });
  }
  const leads = new Set(groupSearches.map((g) => g.lead));
  const articleSearches = claims
    .filter((c) => c.hasArticle && !leads.has(c.id))
    .slice(0, slots - groupSearches.length)
    .map((c) => c.id);
  return { groupSearches, articleSearches };
}

// ------------------------------------------------------------------------------
// Numbers the two transcripts disagree on
// ------------------------------------------------------------------------------

export const UNCLEAR_NUMBER = "The spoken number is unclear in the audio";

/**
 * The numbers in a claim that the first transcript heard differently, when a second (Hindi)
 * transcript replaced it: in the first transcript's lines that overlap the claim's time (with
 * a second either side), those it kept and those it left out as unlikely speech or repetition
 * alike, there is a number, and none of them is the claim's. Which reading is
 * right is not guessed. Nothing is reported when the first transcript has no number there: a
 * reading that could not be parsed is not a different one.
 */
export function unclearNumbers(claim: { claim: string; start: number; end: number }, firstPass: TranscriptSegment[]): string[] {
  const window = firstPass.filter((seg) => seg.end >= claim.start - 1 && seg.start <= claim.end + 1);
  const other = parseNumbers(window.map((seg) => seg.text).join(" "));
  if (other.length === 0) return [];
  const mine = parseNumbers(claim.claim);
  const othersOnly = other.filter((o) => !mine.some((c) => sameNumber(c, o)));
  return mine
    .filter((n) => !other.some((o) => sameNumber(n, o)))
    .map((n) => `"${n.text}${n.percent ? "%" : ""}" (the other transcript has ${othersOnly.map((o) => `"${o.text}"`).join(", ") || "other numbers"})`);
}

// ------------------------------------------------------------------------------
// The names in a claim, and where the speaker said them
// ------------------------------------------------------------------------------

export interface NameSource {
  name: string;
  // Where it was found: the claim's own line, the 3 lines before it, elsewhere ("context": the
  // rest of the transcript, the text on screen at its frame, or the post's text), or nowhere (null)
  from: "line" | "before" | "context" | null;
}

// Capitalised words that start a sentence or describe, not name: never checked as names
const NOT_NAMES = new Set(
  (
    "the a an this that these those it its he she they there here his her their about approximately around over some many most " +
    "in on at by since for from with after before during under every all each only nearly almost more less no not also but and or " +
    "january february march april may june july august september october november december monday tuesday wednesday thursday friday saturday sunday " +
    // Groups of people, not the name of a place, person or organisation
    "indian indians pakistani pakistanis bangladeshi bangladeshis nepali nepalis chinese american americans british " +
    "hindu hindus muslim muslims sikh sikhs christian christians"
  ).split(" ")
);
// Abbreviations of general terms, which are not names of anyone or anything in particular
const TERM_ABBREVIATIONS = new Set(["FDI", "GDP", "GSDP", "GST", "CEO", "CM", "PM", "MLA", "MP", "IT", "TV", "AI", "OK", "NRI", "PSU", "PPP", "YOY"]);

/**
 * The names in an English text: runs of capitalised words ("West Bengal", "Sheikh Hasina") and
 * abbreviations in capitals ("ECI"), without sentence-start words such as "The", months, groups
 * of people ("Indians"), or abbreviations of general terms ("GDP"). The picker's own list adds
 * any it found that is not already part of a longer one.
 */
export function namesInClaim(claim: string, listed: string[] = []): string[] {
  const found: string[] = [];
  for (const m of claim.matchAll(/\b([A-Z][\p{L}'’.-]*(?:\s+(?:of\s+)?[A-Z][\p{L}'’.-]*)*)/gu)) {
    const words = m[1].split(/\s+/).filter((w) => !NOT_NAMES.has(w.toLowerCase().replace(/[’']s$/, "")));
    const name = words.join(" ").replace(/[’']s$/, "").replace(/[.]$/, "");
    if (!name || name.toLowerCase() === "of" || TERM_ABBREVIATIONS.has(name)) continue;
    if (!found.some((f) => f.toLowerCase() === name.toLowerCase())) found.push(name);
  }
  for (const name of listed) {
    if (!name || TERM_ABBREVIATIONS.has(name) || NOT_NAMES.has(name.toLowerCase())) continue;
    if (!found.some((f) => f.toLowerCase().includes(name.toLowerCase()))) found.push(name);
  }
  return found;
}

/**
 * The names in text shown on screen, for the conflict check in checkClaimNames: as namesInClaim,
 * but without the first word of each sentence. Text in Title Case (most words capitalised, as
 * many headlines are) gives none: capitals there do not tell a name from any other word.
 */
export function namesOnScreen(text: string): string[] {
  const words = text.split(/\s+/).filter((w) => /\p{L}/u.test(w));
  const capitalised = words.filter((w) => /^\p{Lu}/u.test(w)).length;
  if (words.length >= 4 && capitalised / words.length >= 0.6) return [];
  const sentences = text.split(/(?<=[.!?:;])\s+|\n+/);
  return sentences.flatMap((sentence) => namesInClaim(sentence.replace(/^\s*\S+/, (first) => first.toLowerCase())));
}

// A claim that opens with a pronoun leaves open who or what it is about; one later in the
// sentence refers back to something the claim already names
const OPEN_REFERENCE = /^(?:(?:and|but|so)\s+)?(it|its|they|their|them|he|his|him|she|her)\b/i;

/**
 * Where each name in a claim was said (see NameSource), matched after spelling noise (see
 * textHasName in server/nameMatch.ts) under its own spelling or the one the picker gave:
 *   - in the claim's line or the 3 lines before it: fine;
 *   - elsewhere in the transcript, on screen at its frame, or in the post's text: shown in the
 *     claim as "(from context)", which does not block the verdict;
 *   - nowhere: the claim is uncertain and cannot get a decisive verdict.
 * A name taken from the lines before, not said in the claim's own line, is uncertain too when
 * the headline or slide text on screen at that moment names someone or something else: the line
 * may be about that one instead. So is a claim that opens with "it", "its", "they" or "he". A
 * claim that is its transcript line itself is not checked.
 */
export function checkClaimNames(input: {
  claim: string;
  named: Array<{ name: string; written: string }>;
  line: string;
  before: string[];
  elsewhere: string[];
  screen: string;
  post: string;
}): { claim: string; names: NameSource[]; uncertain: string[] } {
  if (input.claim === input.line) return { claim: input.claim, names: [], uncertain: [] };
  const spellings = (name: string) => [name, ...input.named.filter((n) => n.name.toLowerCase() === name.toLowerCase() && n.written).map((n) => n.written)];
  const holds = (text: string, name: string) => Boolean(text) && spellings(name).some((s) => textHasName(text, s));
  const levelOf = (name: string): NameSource["from"] =>
    holds(input.line, name)
      ? "line"
      : input.before.some((t) => holds(t, name))
      ? "before"
      : [...input.elsewhere, input.screen, input.post].some((t) => holds(t, name))
      ? "context"
      : null;
  const names: NameSource[] = namesInClaim(input.claim, input.named.map((n) => n.name)).map((name) => ({ name, from: levelOf(name) }));

  let claim = input.claim;
  for (const n of names.filter((x) => x.from === "context")) {
    const at = claim.indexOf(n.name);
    if (at >= 0 && !claim.slice(at + n.name.length).startsWith(" (from context)")) claim = `${claim.slice(0, at + n.name.length)} (from context)${claim.slice(at + n.name.length)}`;
  }

  const uncertain: string[] = [];
  const nowhere = names.filter((x) => x.from === null).map((x) => `"${x.name}"`);
  if (nowhere.length > 0) uncertain.push(`The claim names ${nowhere.join(", ")}, which neither the transcript, the text on screen nor the post's text says.`);
  // Someone or something else named on screen while the line itself names no one from the claim
  const fromBefore = names.filter((x) => x.from === "before");
  if (fromBefore.length > 0 && !names.some((x) => x.from === "line")) {
    const shown = namesOnScreen(input.screen).filter((s) => !names.some((n) => spellings(n.name).some((sp) => sameName(sp, s) || textHasName(s, sp))));
    if (shown.length > 0) {
      uncertain.push(
        `The claim takes ${fromBefore.map((x) => `"${x.name}"`).join(", ")} from the lines before, but its own line names no one, and the screen at that moment names ${shown
          .slice(0, 3)
          .map((x) => `"${x}"`)
          .join(", ")}.`
      );
    }
  }
  const open = input.claim.trim().match(OPEN_REFERENCE);
  if (open) uncertain.push(`It is not clear who or what "${open[1]}" refers to in this claim.`);
  return { claim, names, uncertain };
}
