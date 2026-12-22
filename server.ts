import express, { Request, Response } from "express";
import path from "path";
import crypto from "crypto";
import multer from "multer";
import dotenv from "dotenv";
import { Readable } from "stream";
import { execFile } from "child_process";
import { promisify } from "util";
import fs from "fs";
import os from "os";
import exifr from "exifr";
import { imageSize } from "image-size";
import heicConvert from "heic-convert";
import { SIGHTENGINE_LIMIT_STATUS, SIGNAL_HIGH, SIGNAL_MEDIUM, visualSignalStatus } from "./src/lib/sensorLabels";
import { createCooldowns } from "./server/cooldowns";
import { COMPACT_VIDEO_SYSTEM_PROMPT, FACT_CHECK_SYSTEM_PROMPT } from "./server/systemPrompt";
import { keepSearchResults, pickClaimSources, textAround } from "./server/claimEvidence";
import { screenFigureConflict } from "./server/indianNumbers";
import { CLAIM_FRAME_THUMBNAIL_WIDTH, capResponseMedia, jpegDataUrl, makeThumbnail, responseBytes, uploadedMediaPreview, RESPONSE_MAX_BYTES, withThumbnailPreview } from "./server/responseMedia";
import { INSTAGRAM_NOTICE, INSTAGRAM_PHONE_STEPS, firstInstagramUrl, isInstagramUrl, withoutInstagramUrls } from "./src/lib/instagram";
import { safeFetch, BlockedUrlError } from "./server/safeFetch";
import { createTierRunner, type AttemptOutcome, type TierSpec } from "./server/tierRunner";
import { CallTimeoutError, DIRECT_CALL_TIMEOUT_COOLDOWN_MS, coolAfterDirectTimeout, directCallCooling, withCallTimeout, type DirectCallPurpose } from "./server/callTimeout";
import { CHECK_TOO_LONG_MESSAGE, CheckTooLongError, checkAborted, checkDeadlineMs, checkSignal, runWithCheckDeadline, withCheckSignal } from "./server/checkDeadline";
import {
  atomicConsistency,
  attributionTied,
  namesSpeaker,
  canTieMedia,
  citedSourceNumbers,
  evidenceRuleBreach,
  mediaTieBreach,
  namesAccount,
  saysWhatFootageShows,
  falseVideoClaimBlocksSupported,
  verdictFromRankedVideoClaims,
  verdictRestsOnVideoClaims,
  VIDEO_VERDICT_TOP_CLAIMS,
} from "./server/evidenceRule";
import { cleanNoteText, redactNoteText } from "./server/noteRedact";
import { withMediaRelay, FFMPEG_RELAY_INPUT_ARGS, FFMPEG_FILE_INPUT_ARGS, FFMPEG_AUDIO_FILE_INPUT_ARGS } from "./server/mediaRelay";
import { sniffMediaType } from "./server/mediaType";
import { createRateLimiter, knowMoreAskRateLimitConfigFromEnv, knowMoreRateLimitConfigFromEnv, rateLimitConfigFromEnv } from "./server/rateLimit";
import { collectSecrets, installConsoleRedaction, redactJson } from "./server/redact";
import { createMediaLinkSigner, mediaProxySecret, MEDIA_LINK_TTL_MS } from "./server/mediaLinks";
import { accessConfigFromEnv, createAccessGuard, ACCESS_EXEMPT_PATH, type AccessConfig } from "./server/accessAuth";
import { forwardedForEntries, parseTrustProxy } from "./server/trustProxy";
import { MONTH_NAMES_EN, describeAnchors, isRelevantFactCheckPage, isRelevantNewsResult, isRelevantResult, postMonthOf, postPlaceTerms, readRelevanceTerms, type RelevanceTerms } from "./server/relevance";
import { describeNewsWindow, newsWindowAroundPost, newsWindowForClaimDate, type NewsWindow } from "./server/newsWindow";
import { addOnTop, fitSourcesToLimit, assembleSources, pickPagesToRead, rankAboveNews, type SourceType } from "./server/sourceOrder";
import { classifySourceType, FACT_CHECK_DOMAINS, NEWS_DOMAINS, notASourceReason, onListedFactChecker, onListedNewsOrFactChecker } from "./server/sourceType";
import { captionQueryText, captionResultsToAdd, quotesCaption } from "./server/captionQuery";
import { exactPhraseQuery, exactPhraseSpan, splitExactMatches } from "./server/exactPhrase";
import { aboutPostFirst, carriesPostMedia, headlinesMatch, mediaIdsInHtml, onOutletSite, outletDomainsFor, outletOwnPost, postMediaId } from "./server/outletPost";
import { isYouTubeThumbnailUrl, YOUTUBE_SPEECH_NOT_CHECKED, youTubeThumbnailUrl } from "./server/youTubeLink";
import { factCheckQueries } from "./server/factCheckQuery";
import { aboutClaimWithoutAnchors, claimNameTerms, matchingExcerpt } from "./server/pageExcerpt";
import { notePageImage, withSourceImages, type ImageKind, type SourceImageDeps } from "./server/sourceImages";
import { handleFromProfileUrl, oembedPostText, xAuthor } from "./server/postAuthor";
import { cleanLlmJson, readVerdictJson } from "./server/llmJson";
import { geminiSchemaModels, VERDICT_JSON_SCHEMA } from "./server/verdictSchema";
import { createKnowMoreStore, isKnowMoreId, KNOW_MORE_PROMPT, KNOW_MORE_SCHEMA, KNOW_MORE_TTL_MS, knowMorePoints, knowMoreUserMessage, withoutRepeatedQuotes, type KnowMoreContext } from "./server/knowMore";
import { askContextFor } from "./server/askPages";
import { ASK_TRANSLATE_PROMPT, ASK_TRANSLATE_SCHEMA, questionToAnswer } from "./server/askTranslate";
import { askAnswer, cleanQuestion, KNOW_MORE_ASK_MAX_CHARS, KNOW_MORE_ASK_PER_CHECK, KNOW_MORE_ASK_PROMPT, KNOW_MORE_ASK_SCHEMA, knowMoreAskUserMessage, questionCounts, questionRefusal, refusedAnswer, type KnowMoreAnswer } from "./server/knowMoreAsk";
import { firstQuotaLogToday, geminiQuotaCooldown, readGeminiQuota429 } from "./server/geminiQuota";
import { GEMINI_MIN_DEADLINE_MS, geminiCallFits, geminiDeadlineMs, geminiModelDeadline } from "./server/geminiDeadline";
import { EVAL_GEMINI_MODEL_HEADER, answeringGeminiModels, forcedGeminiModel, parseForcedGeminiModel, runWithForcedGeminiModel } from "./server/evalGeminiModel";
import { readFfmpegThreads, readHeicMaxDecodeMegapixels } from "./server/memorySettings";
import { frameRunArgs, framesPerRun, frameTimeIn, inRuns, isWholeJpeg, readClaimFrameLimit, readVideoLayout, videoSlices, type VideoLayout } from "./server/claimFrames";
import { downloadVideoToFile, removeStaleTempFiles, withTempDir } from "./server/videoFile";
import { FileTags, fileTagsFromProbe } from "./server/mediaTags";
import { attributedWordsCheck, describeAttributedWords, loadedWordsReason, missingLoadedWords, type AttributionSource } from "./server/loadedWords";
import { createMonthlyCounter } from "./server/monthlyCount";
import { createSearchCache, normalizeQuery, searchCacheKey } from "./server/searchCache";
import { emptyTape, readTape, runWithTape, taped, tapedModel, tapePath, writeTape, type Tape } from "./server/evalTape";
import {
  createSearchQuota,
  extraSearchesAllowed,
  hedgedSearch,
  isQuotaError,
  isRecentClaim,
  SEARCH_LIMIT_USED_UP,
  skipSearchForOpinion,
  verdictUnderSearchLimit,
} from "./server/webSearch";
import { authorTerms, mentionsAuthor, removeTerms } from "./server/authorQuery";
import { daysBetween, isoDay, matchShownArticle, readPublishedDate } from "./server/shownArticle";
import { dateQueryTerm, pageDate, publishedPromptLines, withDateTerm, youTubePublishedDay } from "./server/postDate";
import { xPostUnavailableReason } from "./server/postUnavailable";
import { articleBody } from "./server/articleBody";
import { POST_IMAGES_MAX, REDDIT_BODY_MAX_CHARS, REDDIT_OEMBED_USER_AGENT, REDDIT_TITLE_ONLY_NOTE, isRedditMediaUrl, redditOembedPost, redditOembedUrl, subredditOf, redditImageUrls, redditLinkedPage, redditPostDate, tiktokDateFromId, xAltTexts, xFirstLink, xPhotoUrls, xQuotedPost, xReplyParent, xReplyParentId } from "./server/postExtras";
import {
  CHECKED_CONTENT_LIMITS_BACKUP,
  CHECKED_CONTENT_LIMITS_FULL,
  checkedContentBlock,
  checkedContentKeys,
  isCheckedContentUrl,
  keepNumberedSources,
  type CheckedContentItem,
  type EarlierCopy,
  type CheckedContentLimits,
} from "./server/checkedContent";
import { describeTimeMatch, sameTimeAs, timeMatchCheck, timeMatchPostDay, TIME_MATCH_NOTICE, TIME_MATCH_NOTICE_HINDI, type TimeMatchCheck, type TimeMatchSource } from "./server/timeMatch";
import {
  audioOutputFor,
  describeGroqLimits,
  emptySpeech,
  readGroqLimits,
  readClaimScreens,
  readPickedClaims,
  readWhisperSegments,
  scriptOf,
  shouldRetranscribeAsHindi,
  speechSkipReason,
  audioFileSkipReason,
  transcriptForModel,
  mediaNoun,
  CLAIM_PICKER_INPUT_MAX_CHARS,
  VIDEO_CLAIMS_MAX,
  SPEECH_MAX_VIDEO_SECONDS,
  SHOWN_ARTICLE_NOT_FOUND,
  TRANSCRIBE_MODEL,
  VIDEO_EXTRA_SEARCH_BUDGET,
  allocateVideoSearches,
  VIDEO_CLAIM_SOURCES_MAX,
  applyVideoClaimAnswers,
  formatClock,
  UNCLEAR_NUMBER,
  checkClaimNames,
  factCheckQueryFor,
  lineAroundQuote,
  THIN_SOURCE_CHARS,
  unclearNumbers,
  type ClaimScreen,
  type ShownArticle,
  type VideoClaim,
  type GroqLimits,
  type VideoSpeech,
  type ClaimMedia,
  type TranscriptSegment,
} from "./server/videoSpeech";
import { GROQ_VISION_IMAGE_TOKENS, GROQ_VISION_MODEL, groqVisionOutputRoom, groqVisionSkipReason } from "./server/groqVision";
import { AUDIO_CLAIM_PICKER_INSTRUCTION, CLAIM_PICKER_INSTRUCTION, IMAGE_CLAIM_PICKER_INSTRUCTION } from "./server/claimPicker";
import { NEGATION_REPICK_INSTRUCTION, describeMismatch, negationMismatch, negationRepickInput, readNegationRepick, sourceSpan } from "./server/negationGuard";
import { exifDateCheck } from "./server/dateGap";
import { GROQ_RETRY_MAX_WAIT_MS, groqResetMs, groqRetryWait } from "./server/groqRetry";
import {
  VERIFY_INPUT_MAX_TOKENS,
  VERIFY_INSTRUCTION,
  VERIFY_OUTPUT_MAX_TOKENS,
  applyToAnswer as applyBackupCheck,
  describeCheck,
  describeParts,
  finishCheck,
  prepareCheck,
  checkedClaims,
  overallFailure,
  readVerifyAnswer,
  verifyInput,
  verifyModelOrder,
  type BackupCheckResult,
  type BackupTimeCheck,
  type CheckedClaim,
  type QuotedPart,
  type VerifyOutcome,
  type VerifySource,
} from "./server/backupCheck";
import {
  LENS_FACT_CHECK_NOT_READ,
  LENS_MATCH_NOTE,
  MEDIA_FACT_CHECK_MAX_ADDED,
  aboutThisEvent,
  lensFactCheckLookups,
  lensPageReturned,
  lensTitleQuery,
  siteKey,
  mediaFactCheckQuery,
  mediaFactCheckRating,
  aboutMediaPage,
  mediaRatingOf,
  ratesClaimOrMedia,
  mediaTieRule,
  mergeSameClipWarnings,
  sameClipRule,
  sameClipTie,
  specificEventTerms,
  specificEventWords,
  titleNamesEventMedia,
  sightengineFinding,
  withSightengineFinding,
  type MediaFactCheck,
  type MediaTieSource,
} from "./server/mediaFactCheck";
import { describeClaimText, describeNotesContent, describeTextLines, LOG_USER_TEXT, quotedOrLength } from "./server/logContent";
import { applySpelling, readSpellingFixes, SPELLING_INSTRUCTION, spellingRetryQuery, spellWrittenFields, type SpellingFix } from "./server/spelling";
import { createResultCache, notCacheableReason, RESULT_CACHE_TTL_MS, uploadCacheKey } from "./server/resultCache";
import {
  LENS_REDIRECT_TIMEOUT_MS,
  isXPostImageUrl,
  isXVideoPosterUrl,
  lensPagesToKeep,
  readLensMatches,
  redirectTarget,
  redirectsToResolve,
  reverseImageResult,
  unwrapRedirect,
  withoutDates,
  type LensMatch,
  type ReverseImageResult,
} from "./server/reverseImage";
import { attributeQuotedClaims, opinionPostKeepsOpinion, postImageClaimsWanted, postTextStatesClaim } from "./server/imageNewsText";
import { mediaInspectionNote, type ModelMediaInput } from "./server/mediaInspection";
import { IMAGE_TEXT_LINE_MAX_CHARS, IMAGE_TEXT_MAX_LINES, imageLinePlace, imageTextForModel, factCheckerDomain, labelFactCheckCard, linkFactCheckCardSources, readImageTextLines, withWhoSaysWhat } from "./server/imageText";

const execFileAsync = promisify(execFile);

// A PORT given when the server is started (PORT=3917 npm run dev, or the host's own) is read
// before .env is loaded, since .env overrides the environment
const PORT_AT_START = process.env.PORT;
dotenv.config({ override: true });

// Every log line from here on has API key values and key-shaped strings replaced
const SECRET_VALUES = collectSecrets();
installConsoleRedaction(SECRET_VALUES);

import { GoogleGenAI } from "@google/genai";

// Uploaded media is kept in memory (no temp file is written for it). One file of at most
// UPLOAD_MAX_MB megabytes (default 25), and a few short text fields; the file's real type is
// checked in the route. A model call carries the file base64-encoded, and each attempt has been
// measured to hold about four times the file's size until the attempts end, so a server with
// little memory needs a lower limit.
const UPLOAD_MAX_BYTES = envMs("UPLOAD_MAX_MB", 25) * 1024 * 1024;
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: UPLOAD_MAX_BYTES, files: 1, fields: 10, fieldSize: 64 * 1024, parts: 12 },
});

// Hosts such as Render set PORT; 3000 is the local default. A PORT given at start wins over one
// in .env, so the eval server can run on its own port (see "How to run it" in the README).
const PORT = Number.parseInt(PORT_AT_START ?? "", 10) || Number.parseInt(process.env.PORT ?? "", 10) || 3000;

// ==============================================================================
// 1. ACCOUNT KEY POOL CLASS (TypeScript)
// ==============================================================================

// One key per provider. Groq's and OpenRouter's terms forbid using several accounts to get
// around their limits, Google's API terms forbid circumventing limits, and Tavily's terms give
// one account per customer. The variable names that take a list (GEMINI_API_KEYS, ...) still
// work, so existing deployments keep running: when one holds several keys, only the first is
// used and a warning names the variable (never a key).
class AccountKeyPool {
  name: string;
  // Empty, or the one key in use
  keys: string[] = [];

  constructor(name: string, multiEnvVar: string, singleEnvVar?: string) {
    this.name = name;
    const sources = [multiEnvVar, singleEnvVar].filter(Boolean) as string[];

    for (const envVar of sources) {
      const raw = process.env[envVar] || "";
      if (!raw.trim()) continue;
      // Split by commas, newlines, or semicolons
      const found = raw
        .split(/[\r\n,;]+/)
        .map((k) => k.trim().replace(/^["']|["']$/g, ""))
        .filter(Boolean);
      if (found.length === 0) continue;
      if (this.keys.length > 0) {
        if (!found.every((k) => this.keys.includes(k))) {
          console.warn(`[KeyPool] ${name}: ${envVar} is ignored because ${sources[0]} is set. One key per provider is used.`);
        }
        continue;
      }
      if (new Set(found).size > 1) {
        console.warn(
          `[KeyPool] ${name}: ${envVar} holds ${new Set(found).size} keys; only the first is used. ` +
            "One key per provider: the providers' terms do not allow several accounts to get around their limits."
        );
      }
      this.keys = [found[0]];
    }
    console.log(`[KeyPool] ${name}: ${this.keys.length > 0 ? "key configured" : "no key"}.`);
  }

  hasKeys(): boolean {
    return this.keys.length > 0;
  }

  getKey(): string | null {
    return this.keys[0] ?? null;
  }

  count(): number {
    return this.keys.length;
  }
}

// Initialize pools
const geminiPool = new AccountKeyPool("Google Gemini", "GEMINI_API_KEYS", "GEMINI_API_KEY");
const groqPool = new AccountKeyPool("Groq", "GROQ_API_KEYS", "GROQ_API_KEY");
const openrouterPool = new AccountKeyPool("OpenRouter", "OPENROUTER_API_KEYS", "OPENROUTER_API_KEY");
const tavilyPool = new AccountKeyPool("Tavily Search", "TAVILY_API_KEYS", "TAVILY_API_KEY");
const serpApiPool = new AccountKeyPool("SerpAPI", "SERPAPI_API_KEYS", "SERPAPI_API_KEY");

// ==============================================================================
// 2. RESILIENT REGEX JSON EXTRACTOR & URL UNFURLER
// ==============================================================================

export interface UnfurledPost {
  isSocialOrWeb: boolean;
  platform: string;
  authorName?: string;
  authorHandle?: string;
  // The author's profile bio and location, when the unfurl API returns them (FxTwitter does).
  // They go to the query writer only, as clues to which place or organisation a name means.
  authorBio?: string;
  authorLocation?: string;
  verbatimContent: string;
  mediaUrls: string[];
  isVideo?: boolean;
  videoUrl?: string;
  rawVideoUrl?: string;
  rawMediaUrl?: string;
  videoThumbnail?: string;
  videoDurationSeconds?: number;
  videoResolution?: string;
  canonicalUrl: string;
  publishedDate?: string;
  // Where publishedDate was read: the platform's API (or an X post's id), the page's own
  // metadata, or the date in the page's address
  publishedDateFrom?: "platform" | "page" | "url";
  extractedSearchQuery: string;
  tweetId?: string;
  videoEmbedUrl?: string;
  // true when verbatimContent is a description written here (no text could be read from the
  // post itself). Such content is not searched for evidence.
  contentIsPlaceholder?: boolean;
  // Set when verbatimContent is the words of the URL's slug and not text from the page:
  // says why (the page could not be fetched, or it gave no usable headline)
  urlOnlyReason?: string;
  // Set when only the post's title and author could be read (a Reddit post whose details Reddit
  // refused, read through its oEmbed): says so, for the report and the answering model
  titleOnlyNote?: string;
  // The first image of a social post that has no video. It is sent to answering models that
  // accept images, and is the one image Sightengine and Lens check.
  postImageUrl?: string;
  // Up to POST_IMAGES_MAX images of the post, the first being postImageUrl: all of them go to
  // the visual notes and the Gemini answer
  postImageUrls?: string[];
  // A video's own title, without the channel line verbatimContent adds (YouTube)
  postTitle?: string;
  // Set when the post itself could not be read (deleted, made private, or no reader answered):
  // why, as one sentence for the report. verbatimContent is then a placeholder.
  unavailable?: string;
  // What else was read from the post or page itself besides verbatimContent (see
  // server/checkedContent.ts): content being checked, never a source
  checkedExtras?: CheckedContentItem[];
  // An image for the visual notes only, when the post has no image of its own: the first photo
  // of the post it quotes, or a TikTok video's thumbnail. Never sent to the answering model.
  notesImage?: { url: string; label: string; note: string; media?: "post_image" | "video_thumbnail" };
  // For the backup tiers: the post's text is cut to this many characters (a Reddit post's title
  // and the first 600 characters of its body)
  postTextBackupChars?: number;
}

// Everything read from the post or page itself, for the "content being checked" block: its text
// (unless it is a placeholder or only the words of its address), then what else was read
function checkedContentOf(post: UnfurledPost | null | undefined): CheckedContentItem[] {
  if (!post) return [];
  const own: CheckedContentItem[] =
    post.contentIsPlaceholder || post.urlOnlyReason || !post.verbatimContent.trim() ? [] : [{ kind: "post_text", text: post.verbatimContent, backupMaxChars: post.postTextBackupChars }];
  return [...own, ...(post.checkedExtras ?? [])];
}

// The addresses of what is being checked: the post or page itself, and every page or post read
// from it. A search result at one of them is not a source (see isCheckedContentUrl).
function checkedContentUrlKeys(post: UnfurledPost | null | undefined): Set<string> {
  if (!post) return new Set();
  return checkedContentKeys([post.canonicalUrl, ...(post.checkedExtras ?? []).map((item) => item.url)]);
}

function extractUrlFromString(text: string): string | null {
  if (!text) return null;
  const match = text.match(/https?:\/\/[^\s"'<>]+/i);
  return match ? match[0] : null;
}

// Named and numeric character references, as they turn up in page titles
const HTML_ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "\u2013", mdash: "\u2014",
  lsquo: "\u2018", rsquo: "\u2019", ldquo: "\u201c", rdquo: "\u201d", hellip: "\u2026",
};
function decodeHtmlEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, ref: string) => {
    if (ref[0] !== "#") return HTML_ENTITIES[ref.toLowerCase()] ?? whole;
    const code = /^#x/i.test(ref) ? parseInt(ref.slice(2), 16) : parseInt(ref.slice(1), 10);
    return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });
}

// Text from a page as one clean line: tags removed, entities decoded, whitespace collapsed
function cleanPageText(raw: string | undefined): string {
  return decodeHtmlEntities((raw ?? "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
}

// A page's <meta> tags by their property or name (lower-cased), whichever order the
// attributes are written in. The first tag with a given key wins.
function readMetaTags(html: string): Map<string, string> {
  const tags = new Map<string, string>();
  for (const tag of html.matchAll(/<meta\b[^>]*>/gi)) {
    const attrs: Record<string, string> = {};
    for (const attr of tag[0].matchAll(/([a-zA-Z_:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) {
      attrs[attr[1].toLowerCase()] = attr[2] ?? attr[3] ?? attr[4] ?? "";
    }
    const key = (attrs.property || attrs.name || "").toLowerCase();
    const content = cleanPageText(attrs.content);
    if (key && content && !tags.has(key)) tags.set(key, content);
  }
  return tags;
}

// A headline needs at least this many words: "play", "Home" or "Watch live" is a label
const HEADLINE_MIN_WORDS = 3;
function isUsableHeadline(text: string): boolean {
  if (text.split(/\s+/).filter(Boolean).length >= HEADLINE_MIN_WORDS) return true;
  // Scripts written without spaces between words: go by length instead
  return text.length >= 8 && /[\u0e00-\u0e7f\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(text);
}

// The page's headline: og:title, then twitter:title, then the <title> in <head>, then the
// first <h1>. An inline <svg> icon carries a <title> of its own ("play", "search"), so SVGs
// are removed before looking. Candidates of one or two words are skipped.
function extractPageHeadline(html: string, meta: Map<string, string>): string | null {
  const withoutSvg = html.replace(/<svg\b[\s\S]*?<\/svg>/gi, " ");
  const headEnd = withoutSvg.search(/<\/head>/i);
  const head = headEnd === -1 ? withoutSvg : withoutSvg.slice(0, headEnd);
  const candidates = [
    meta.get("og:title"),
    meta.get("twitter:title"),
    cleanPageText(head.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1]),
    cleanPageText(withoutSvg.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1]),
  ];
  return candidates.find((c): c is string => Boolean(c) && isUsableHeadline(c as string)) ?? null;
}

// The words of a URL's slug ("/2026/03/14/ferry-capsizes-off-harbour-mouth" gives
// "ferry capsizes off harbour mouth"), for when the page itself gave no headline. The path
// segment with the most words is used; ids, hashes and file extensions are dropped.
// null when no segment has enough words to search for.
function slugWordsFromUrl(rawUrl: string): string | null {
  let pathName: string;
  try {
    pathName = new URL(rawUrl).pathname;
  } catch {
    return null;
  }
  try {
    pathName = decodeURIComponent(pathName);
  } catch {}
  let best: string[] = [];
  for (const segment of pathName.split("/")) {
    const words = segment
      .replace(/\.(html?|php|aspx?|jsp|cms|ece|amp)$/i, "")
      .split(/[-_+.\s]+/)
      // Kept: words, and short numbers such as a year. Dropped: long numeric ids and
      // letter-and-digit hashes. \p{M} covers the vowel signs of Devanagari and similar scripts.
      .filter((w) => /^[\p{L}\p{M}]+$/u.test(w) || /^\d{1,4}$/.test(w) || /^\p{L}{1,3}\d{1,3}$/u.test(w));
    if (words.filter((w) => /\p{L}/u.test(w)).length > best.filter((w) => /\p{L}/u.test(w)).length) best = words;
  }
  return best.filter((w) => /\p{L}/u.test(w)).length >= HEADLINE_MIN_WORDS ? best.join(" ") : null;
}

// When an X post was made, read from its id. The id is a "snowflake": its top bits are the
// milliseconds since 2010-11-04T01:42:54.657Z. null for an id that carries no date (the short
// sequential ids used before then) or gives one in the future.
const X_ID_EPOCH_MS = 1288834974657n;
function xPostDateFromId(id: string): Date | null {
  try {
    const sinceEpochMs = Number(BigInt(id) >> 22n);
    const date = new Date(sinceEpochMs + Number(X_ID_EPOCH_MS));
    return sinceEpochMs >= 24 * 60 * 60_000 && date.getTime() <= Date.now() + 24 * 60 * 60_000 ? date : null;
  } catch {
    return null;
  }
}

const POST_QUERY_SENTENCE_MAX_CHARS = 140;

// "October 2026"
function monthYear(date: Date): string {
  return date.toLocaleString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
}

// The month and year of a post's publishedDate ("2026-10-16 03:59 UTC"), or null without one
function postedMonthYear(publishedDate?: string): string | null {
  const match = publishedDate?.match(/^(\d{4})-(\d{2})-/);
  return match ? monthYear(new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, 1))) : null;
}

// Platforms whose posts get a search query written by a model (see writeSearchQuery)
const SOCIAL_POST_PLATFORMS = new Set(["X (Twitter)", "Reddit", "TikTok", "YouTube"]);

// Search query for a social post: the post's first distinct sentence and the month and year it
// was posted. The raw text makes a poor query: a slogan repeated three times finds other uses
// of the slogan, not reporting about this post. The author's name is left out (see
// server/authorQuery.ts). A model-written query (see writeSearchQuery) is used in its place
// when one comes back.
function buildPostSearchQuery(text: string, postedAt?: Date | null): string {
  const seen = new Set<string>();
  const sentences: string[] = [];
  for (const raw of text.replace(/https?:\/\/\S+/g, " ").split(/\n+|(?<=[.!?\u0964])\s+/)) {
    const sentence = raw.replace(/\s+/g, " ").trim();
    // Repeated lines are compared without case, spacing or punctuation
    const key = sentence.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, "");
    if (!key || seen.has(key)) continue;
    seen.add(key);
    sentences.push(sentence);
  }
  // A short opener ("BREAKING: Big news.", "Wow.") says little, so the first fuller sentence is preferred
  const first = sentences.find((sentence) => sentence.split(" ").length >= 4) ?? sentences[0] ?? "";
  const when = postedAt ? monthYear(postedAt) : "";
  return [first.slice(0, POST_QUERY_SENTENCE_MAX_CHARS).trim(), when].filter(Boolean).join(" ");
}

const PAGE_FETCH_TIMEOUT_MS = 6_000;
// Tries before giving up. A site's CDN can fail a first request and answer the next one normally.
const PAGE_FETCH_ATTEMPTS = 2;
const PAGE_FETCH_RETRY_DELAY_MS = 800;
// The headers a desktop Chrome sends when it opens a page
const BROWSER_PAGE_HEADERS: Record<string, string> = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7",
  "Accept-Language": "en-US,en;q=0.9",
};
// Some CDNs answer HTTP 406 to a request that names a browser but does not come from one
// (seen: Euronews, for every page not already in its cache, whatever the Accept headers).
// The retry after a 406 names this server instead.
const PLAIN_PAGE_HEADERS: Record<string, string> = {
  ...BROWSER_PAGE_HEADERS,
  "User-Agent": "TruthWeaver/2.5 page fetch",
};

// Fetches a web page's HTML. Every failed attempt is logged with its HTTP status or error.
async function fetchPageHtml(url: string): Promise<{ html: string | null; error: string | null }> {
  let lastError = "no attempt was made";
  let headers = BROWSER_PAGE_HEADERS;
  for (let attempt = 1; attempt <= PAGE_FETCH_ATTEMPTS; attempt++) {
    const startedAt = Date.now();
    // "Not found" and "gone" will not change on a second try
    let final = false;
    try {
      const resp = await safeFetch(url, {
        headers,
        signal: AbortSignal.timeout(PAGE_FETCH_TIMEOUT_MS),
      });
      if (resp.ok) return { html: await resp.text(), error: null };
      lastError = `HTTP ${resp.status}`;
      final = resp.status === 404 || resp.status === 410;
      if (resp.status === 406) headers = PLAIN_PAGE_HEADERS;
      await resp.body?.cancel().catch(() => {});
    } catch (e: any) {
      lastError =
        e?.name === "TimeoutError"
          ? `timed out after ${PAGE_FETCH_TIMEOUT_MS / 1000}s`
          : [e?.cause?.code, e?.cause?.message || e?.message].filter(Boolean).join(": ") || "fetch error";
      // A refused address will be refused again
      final = e instanceof BlockedUrlError;
    }
    const retrying = !final && attempt < PAGE_FETCH_ATTEMPTS;
    console.warn(
      `[Unfurl] Page fetch failed for ${url}: ${lastError} after ${((Date.now() - startedAt) / 1000).toFixed(2)}s ` +
        `(attempt ${attempt} of ${PAGE_FETCH_ATTEMPTS})` +
        (retrying ? `; retrying in ${PAGE_FETCH_RETRY_DELAY_MS / 1000}s${headers === PLAIN_PAGE_HEADERS ? " without a browser User-Agent" : ""}` : "")
    );
    if (!retrying) break;
    await new Promise((resolve) => setTimeout(resolve, PAGE_FETCH_RETRY_DELAY_MS));
  }
  return { html: null, error: lastError };
}

// A web page's publication day, from its metadata or else its address (see server/postDate.ts),
// as the fields of the unfurled page; empty when neither gives one
function datedPage(html: string | null, url: string): Pick<UnfurledPost, "publishedDate" | "publishedDateFrom"> {
  const found = pageDate(html, url);
  console.log(`[Unfurl] Page date: ${found ? `${found.day} (from the ${found.from === "page" ? "page's metadata" : "date in its address"})` : "none found in the page's metadata or its address"}.`);
  return found ? { publishedDate: found.day, publishedDateFrom: found.from } : {};
}

// A YouTube video's watch page, read once for its upload date; null when it cannot be read
async function fetchYouTubeWatchPage(videoId: string): Promise<string | null> {
  try {
    const resp = await safeFetch(`https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`, {
      headers: BROWSER_PAGE_HEADERS,
      signal: AbortSignal.timeout(YOUTUBE_WATCH_PAGE_TIMEOUT_MS),
    });
    if (resp.ok) return await resp.text();
    console.warn(`[Unfurl] YouTube watch page answered HTTP ${resp.status}.`);
    await resp.body?.cancel().catch(() => {});
  } catch (e: any) {
    console.warn(`[Unfurl] YouTube watch page failed: ${e?.name === "TimeoutError" ? `timed out after ${YOUTUBE_WATCH_PAGE_TIMEOUT_MS / 1000}s` : e?.message}`);
  }
  return null;
}
const YOUTUBE_WATCH_PAGE_TIMEOUT_MS = 5_000;

// The page a post links to, read through the same page reader as a source's page (and the eval
// tape): its headline, description and main text (see server/articleBody.ts), as content being
// checked. null when it cannot be read or says nothing.
const LINKED_PAGE_TIMEOUT_MS = 5_000;
async function readLinkedPage(url: string): Promise<CheckedContentItem | null> {
  const page = await readPageHtml(url, LINKED_PAGE_TIMEOUT_MS);
  if ("error" in page) {
    console.warn(`[Unfurl] The linked page ${url} could not be read: ${page.error}.`);
    return null;
  }
  const meta = readMetaTags(page.html);
  const headline = extractPageHeadline(page.html, meta);
  const description = meta.get("og:description") || meta.get("description") || meta.get("twitter:description") || "";
  const body = articleBody(page.html);
  const parts = [headline, description && !body?.startsWith(description) ? description : null, body].filter((p): p is string => Boolean(p && p.trim()));
  console.log(`[Unfurl] Linked page ${url}: headline ${headline ? "read" : "none"}, description ${description ? "read" : "none"}, body ${body ? `${body.length} chars` : "none"}.`);
  return parts.length > 0 ? { kind: "linked_page", text: parts.join(" — "), url } : null;
}

// The post an X post replies to, read with one FxTwitter call; null when it cannot be read
const X_REPLY_PARENT_TIMEOUT_MS = 5_000;
async function readXReplyParent(id: string): Promise<{ text: string; author: string | null; url: string | null } | null> {
  try {
    const resp = await fetch(`https://api.fxtwitter.com/status/${id}`, {
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36" },
      signal: AbortSignal.timeout(X_REPLY_PARENT_TIMEOUT_MS),
    });
    if (!resp.ok) {
      console.warn(`[Unfurl] FxTwitter answered HTTP ${resp.status} for the replied-to post ${id}.`);
      await resp.body?.cancel().catch(() => {});
      return null;
    }
    return xReplyParent((await resp.json())?.tweet);
  } catch (e: any) {
    console.warn(`[Unfurl] The replied-to post ${id} could not be read: ${e?.name === "TimeoutError" ? `timed out after ${X_REPLY_PARENT_TIMEOUT_MS / 1000}s` : e?.message}`);
    return null;
  }
}

async function unfurlUrlContent(rawUrl: string): Promise<UnfurledPost | null> {
  if (!rawUrl) return null;
  const cleanUrl = rawUrl.trim();

  // 0. Direct Video Files (.mp4, .webm, .mov, etc.)
  if (/\.(mp4|webm|mov|m3u8)(\?.*)?$/i.test(cleanUrl)) {
    const rawFileName = cleanUrl.split("/").pop()?.split("?")[0] || "video_source.mp4";
    // An X video only plays through the media proxy, which takes signed links only
    let onXCdn = false;
    try {
      onXCdn = isStreamProxyHost(new URL(cleanUrl).hostname);
    } catch {}
    return {
      isSocialOrWeb: true,
      platform: "Direct Video Stream Ingest",
      contentIsPlaceholder: true,
      verbatimContent: `Direct digital video stream ingest: ${rawFileName}`,
      mediaUrls: [cleanUrl],
      isVideo: true,
      videoUrl: onXCdn ? mediaLinks.sign(cleanUrl) : cleanUrl,
      // The sensors read the video from here when videoUrl is the proxy link
      rawVideoUrl: onXCdn ? cleanUrl : undefined,
      canonicalUrl: cleanUrl,
      extractedSearchQuery: rawFileName.replace(/\.(mp4|webm|mov|m3u8)/, "").replace(/[_\-]+/g, " "),
    };
  }

  // 0b. Direct image files. Without this entry the image would be checked by the sensors but
  // the response would not know the request had media, and the readings would not be shown.
  if (/\.(jpe?g|png|webp|gif|avif|bmp|heic|heif)(\?.*)?$/i.test(cleanUrl)) {
    const rawFileName = cleanUrl.split("/").pop()?.split("?")[0] || "image";
    return {
      isSocialOrWeb: true,
      platform: "Direct Image Link",
      contentIsPlaceholder: true,
      verbatimContent: `Linked image file: ${rawFileName}`,
      mediaUrls: [cleanUrl],
      isVideo: false,
      rawMediaUrl: cleanUrl,
      canonicalUrl: cleanUrl,
      extractedSearchQuery: "",
    };
  }

  // 1. Twitter / X Posts (e.g. x.com/user/status/123, twitter.com/user/status/123, or x.com/i/status/123)
  const twMatch = cleanUrl.match(/(?:twitter\.com|x\.com)(?:\/([A-Za-z0-9_]+))?\/status(?:es)?\/(\d+)/i);
  if (twMatch) {
    const user = twMatch[1] || "i";
    const id = twMatch[2];
    console.log(`[Unfurl] Detected Twitter/X status URL: user=${user}, id=${id}`);
    const twitterEmbedUrl = `https://platform.twitter.com/embed/Tweet.html?id=${id}`;
    // The post's date: what the API reports when it reports one, else read from the id
    const idDate = xPostDateFromId(id);
    const postedAt = (reported: unknown): Date | null => {
      const parsed = typeof reported === "string" ? Date.parse(reported) : NaN;
      return Number.isFinite(parsed) ? new Date(parsed) : idDate;
    };
    const dateText = (date: Date | null) => (date ? `${date.toISOString().slice(0, 16).replace("T", " ")} UTC` : undefined);
    // The name to search with; the handle when the API gave no display name
    // Helper for Twitter Syndication API token
    const getSyndicationToken = (tweetId: string) => {
      return ((Number(tweetId) / 1e15) * Math.PI).toString(36).replace(/(0+|\.)/g, "");
    };

    // What FxTwitter answered for each endpoint: both "not found" means the post is gone
    const fxStatuses: Array<number | null> = [];
    // Method A: FxTwitter JSON API (try /status/:id and /:user/status/:id)
    try {
      const endpoints = [
        `https://api.fxtwitter.com/status/${id}`,
        `https://api.fxtwitter.com/${user}/status/${id}`,
      ];
      for (const ep of endpoints) {
        try {
          const resp = await fetch(ep, {
            headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36" },
            signal: AbortSignal.timeout(6000),
          });
          if (resp.ok) {
            const data = await resp.json();
            const tweet = data?.tweet;
            if (tweet?.text) {
              const mediaList: string[] = [];
              let isVideo = false;
              let videoUrl: string | undefined = undefined;
              let rawVideoUrl: string | undefined = undefined;
              let rawMediaUrl: string | undefined = undefined;
              let videoThumbnail: string | undefined = undefined;
              let videoDurationSeconds: number | undefined = undefined;
              let videoResolution: string | undefined = undefined;

              if (tweet.media?.videos?.length) {
                const v = tweet.media.videos[0];
                isVideo = true;
                rawVideoUrl = v.url;
                rawMediaUrl = v.url;
                videoUrl = v.url ? mediaLinks.sign(v.url) : undefined;
                videoThumbnail = v.thumbnail_url;
                videoDurationSeconds = typeof v.duration === "number" && v.duration > 0 ? Math.round(v.duration) : undefined;
                if (v.width && v.height) {
                  videoResolution = `${v.width}x${v.height}`;
                }
                if (v.url) mediaList.push(v.url);
                if (v.thumbnail_url) mediaList.push(v.thumbnail_url);
              }

              if (tweet.media?.photos?.length) {
                if (!rawMediaUrl && tweet.media.photos[0]?.url) {
                  rawMediaUrl = tweet.media.photos[0].url;
                }
                tweet.media.photos.forEach((p: any) => {
                  if (p.url) mediaList.push(p.url);
                });
              }

              const { authorName: author, authorHandle: handle } = xAuthor(tweet.author?.name, tweet.author?.screen_name);
              const profileText = (value: unknown) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, 200) : "") || undefined;
              console.log(`[Unfurl] FxTwitter extracted tweet from ${author ?? handle ?? "an author it did not give"}: ${quotedOrLength(String(tweet.text ?? ""), 60)} (isVideo=${isVideo}, hasRawVid=${Boolean(rawVideoUrl)})`);
              // What else the post carries (see server/postExtras.ts): the post it quotes, the
              // post it replies to (one more FxTwitter call, only for a reply) and its alt text,
              // all content being checked
              const checkedExtras: CheckedContentItem[] = [];
              const quoted = xQuotedPost(tweet);
              if (quoted) checkedExtras.push({ kind: "quoted_post", text: quoted.text, author: quoted.author, url: quoted.url });
              const parentId = xReplyParentId(tweet);
              // The first link in its text that is not the post, a profile or X itself, read as a page
              const link = xFirstLink(tweet, tweet.url || cleanUrl);
              const [parent, linked] = await Promise.all([parentId ? readXReplyParent(parentId) : Promise.resolve(null), link ? readLinkedPage(link) : Promise.resolve(null)]);
              if (parent) checkedExtras.push({ kind: "reply_parent", text: parent.text, author: parent.author, url: parent.url ?? `https://x.com/i/status/${parentId}` });
              if (linked) checkedExtras.push(linked);
              const altTexts = xAltTexts(tweet);
              if (altTexts.length > 0) checkedExtras.push({ kind: "alt_text", text: altTexts.join(" | ") });
              console.log(
                `[Unfurl] X post extras: quoted post ${quoted ? `by ${quoted.author ?? "an author not given"}` : "none"}; ` +
                  `replies to ${parentId ? (parent ? `${parent.author ?? "a post"} (read)` : `post ${parentId} (not read)`) : "nothing"}; alt text on ${altTexts.length} image(s); ` +
                  `links to ${link ? `${link} (${linked ? "read" : "not read"})` : "no page"}.`
              );
              // The quoted post's first photo goes to the visual notes when this post has no media of its own
              const notesImage = mediaList.length === 0 && quoted?.imageUrl ? { url: quoted.imageUrl, label: "The image of the post it quotes (not this post's own media):", note: "the image of the post it quotes" } : undefined;

              return {
                isSocialOrWeb: true,
                platform: "X (Twitter)",
                authorName: author,
                authorHandle: handle,
                authorBio: profileText(tweet.author?.description),
                authorLocation: profileText(tweet.author?.location),
                verbatimContent: tweet.text.trim(),
                mediaUrls: mediaList,
                isVideo,
                videoUrl: isVideo ? (videoUrl || twitterEmbedUrl) : undefined,
                rawVideoUrl,
                rawMediaUrl: rawMediaUrl || rawVideoUrl,
                postImageUrl: isVideo ? undefined : tweet.media?.photos?.[0]?.url || undefined,
                postImageUrls: isVideo ? undefined : xPhotoUrls(tweet),
                videoThumbnail,
                videoDurationSeconds: isVideo ? videoDurationSeconds : undefined,
                videoResolution: isVideo ? videoResolution : undefined,
                canonicalUrl: tweet.url || cleanUrl,
                publishedDate: dateText(postedAt(tweet.created_at)),
                publishedDateFrom: postedAt(tweet.created_at) ? "platform" : undefined,
                extractedSearchQuery: buildPostSearchQuery(tweet.text, postedAt(tweet.created_at)),
                tweetId: id,
                videoEmbedUrl: isVideo ? twitterEmbedUrl : undefined,
                checkedExtras,
                notesImage,
              };
            }
          } else {
            fxStatuses.push(resp.status);
            console.warn(`[Unfurl] FxTwitter ${ep} answered HTTP ${resp.status}`);
          }
        } catch (e: any) {
          fxStatuses.push(null);
          console.warn(`[Unfurl] FxTwitter ${ep} failed: ${e?.message}`);
        }
      }
    } catch (e: any) {
      console.warn(`[Unfurl] FxTwitter failed: ${e.message}`);
    }

    // Method B: VxTwitter API
    try {
      const vxResp = await fetch(`https://api.vxtwitter.com/status/${id}`, {
        headers: { "User-Agent": "Mozilla/5.0" },
        signal: AbortSignal.timeout(6000),
      });
      if (vxResp.ok) {
        const vxData = await vxResp.json();
        if (vxData?.text) {
          const vidDetail = vxData.mediaDetails?.find((m: any) => m.type === "video");
          const directVid = vidDetail?.url || vxData.media_URLs?.find((u: string) => /\.(mp4|webm|mov)(\?.*)?$/i.test(u));
          const hasDirectVid = Boolean(directVid);
          const proxiedVid = directVid ? mediaLinks.sign(directVid) : undefined;
          const mediaList = vxData.media_URLs || [];

          return {
            isSocialOrWeb: true,
            platform: "X (Twitter)",
            ...xAuthor(vxData.user_name, vxData.user_screen_name),
            verbatimContent: vxData.text.trim(),
            mediaUrls: mediaList,
            isVideo: hasDirectVid,
            videoUrl: hasDirectVid ? (proxiedVid || twitterEmbedUrl) : undefined,
            rawVideoUrl: directVid,
            rawMediaUrl: directVid || mediaList[0],
            postImageUrl: hasDirectVid ? undefined : vxData.mediaDetails?.find((m: any) => m.type === "image" && m.url)?.url,
            canonicalUrl: cleanUrl,
            publishedDate: dateText(postedAt(vxData.date)),
            publishedDateFrom: postedAt(vxData.date) ? "platform" : undefined,
            extractedSearchQuery: buildPostSearchQuery(vxData.text, postedAt(vxData.date)),
            tweetId: id,
            videoEmbedUrl: hasDirectVid ? twitterEmbedUrl : undefined,
          };
        }
      }
    } catch (e: any) {
      console.warn(`[Unfurl] VxTwitter failed: ${e.message}`);
    }

    // Method C: Twitter Syndication API (CDN)
    try {
      const token = getSyndicationToken(id);
      const synResp = await fetch(`https://cdn.syndication.twimg.com/tweet-result?id=${id}&token=${token}&lang=en`, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
          "Referer": "https://platform.twitter.com/",
        },
        signal: AbortSignal.timeout(6000),
      });
      if (synResp.ok) {
        const synData = await synResp.json();
        if (synData?.text) {
          const mediaDetails = synData.mediaDetails || [];
          let isVideo = false;
          let rawVideoUrl: string | undefined = undefined;
          let videoThumbnail: string | undefined = undefined;
          const mediaList: string[] = [];

          for (const m of mediaDetails) {
            if (m.type === "video" && m.video_info?.variants) {
              isVideo = true;
              const mp4s = m.video_info.variants
                .filter((v: any) => v.content_type === "video/mp4")
                .sort((a: any, b: any) => (b.bitrate || 0) - (a.bitrate || 0));
              if (mp4s.length > 0) {
                rawVideoUrl = mp4s[0].url;
                videoThumbnail = m.media_url_https;
                mediaList.push(rawVideoUrl);
              }
            } else if (m.media_url_https) {
              mediaList.push(m.media_url_https);
            }
          }

          const proxiedVid = rawVideoUrl ? mediaLinks.sign(rawVideoUrl) : undefined;
          const { authorName: author, authorHandle: handle } = xAuthor(synData.user?.name, synData.user?.screen_name);

          return {
            isSocialOrWeb: true,
            platform: "X (Twitter)",
            authorName: author,
            authorHandle: handle,
            verbatimContent: synData.text.trim(),
            mediaUrls: mediaList,
            isVideo,
            videoUrl: isVideo ? (proxiedVid || twitterEmbedUrl) : undefined,
            rawVideoUrl,
            rawMediaUrl: rawVideoUrl || mediaList[0],
            postImageUrl: isVideo ? undefined : mediaDetails.find((m: any) => m.type === "photo" && m.media_url_https)?.media_url_https,
            videoThumbnail,
            canonicalUrl: cleanUrl,
            publishedDate: dateText(postedAt(synData.created_at)),
            publishedDateFrom: postedAt(synData.created_at) ? "platform" : undefined,
            extractedSearchQuery: buildPostSearchQuery(synData.text, postedAt(synData.created_at)),
            tweetId: id,
            videoEmbedUrl: isVideo ? twitterEmbedUrl : undefined,
          };
        }
      }
    } catch (e: any) {
      console.warn(`[Unfurl] Twitter Syndication failed: ${e.message}`);
    }

    // Method D: Twitter official publish oEmbed
    try {
      const oResp = await fetch(`https://publish.twitter.com/oembed?url=${encodeURIComponent(cleanUrl)}`, {
        signal: AbortSignal.timeout(5000),
      });
      if (oResp.ok) {
        const oData = await oResp.json();
        const html = oData.html || "";
        const cleanText = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
        if (cleanText) {
          console.log(`[Unfurl] Twitter oEmbed extracted: "${cleanText.slice(0, 60)}..."`);
          return {
            isSocialOrWeb: true,
            platform: "X (Twitter)",
            authorName: typeof oData.author_name === "string" && oData.author_name.trim() ? oData.author_name.trim() : undefined,
            authorHandle: handleFromProfileUrl(oData.author_url, "x"),
            verbatimContent: cleanText,
            mediaUrls: [],
            isVideo: false,
            videoUrl: undefined,
            canonicalUrl: cleanUrl,
            publishedDate: dateText(idDate),
            publishedDateFrom: idDate ? "platform" : undefined,
            extractedSearchQuery: buildPostSearchQuery(cleanText, idDate),
            tweetId: id,
            videoEmbedUrl: undefined,
          };
        }
      }
    } catch (e: any) {
      console.warn(`[Unfurl] Twitter oEmbed failed: ${e.message}`);
    }

    // Fallback if APIs are restricted: Return Twitter/X with text context
    const unavailable = xPostUnavailableReason(fxStatuses);
    console.warn(`[Unfurl] The X post could not be read: ${unavailable}`);
    return {
      unavailable,
      isSocialOrWeb: true,
      platform: "X (Twitter)",
      authorName: user !== "i" ? user : "X Post",
      authorHandle: user !== "i" ? `@${user}` : undefined,
      contentIsPlaceholder: true,
      verbatimContent: `Social post on X from @${user}`,
      mediaUrls: [],
      isVideo: false,
      videoUrl: undefined,
      canonicalUrl: cleanUrl,
      extractedSearchQuery: `tweet by ${user}`,
      tweetId: id,
      videoEmbedUrl: undefined,
    };
  }

  // 2. YouTube Video (e.g. youtube.com/watch, youtu.be, shorts)
  if (/youtube\.com\/watch|youtu\.be\/|youtube\.com\/shorts/i.test(cleanUrl)) {
    try {
      const ytIdMatch = cleanUrl.match(/(?:youtube\.com\/(?:watch\?.*v=|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/i);
      const ytId = ytIdMatch ? ytIdMatch[1] : null;
      const embedUrl = ytId ? `https://www.youtube.com/embed/${ytId}?autoplay=0` : undefined;

      // oEmbed gives no date: the watch page, read at the same time, carries the upload date
      const watchPage = ytId ? fetchYouTubeWatchPage(ytId) : Promise.resolve(null);
      const yResp = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(cleanUrl)}&format=json`, {
        signal: AbortSignal.timeout(5000),
      });
      if (yResp.ok) {
        const yData = await yResp.json();
        const content = oembedPostText(yData.title, yData.author_name, "published by channel");
        // The channel's name and its @handle (from its address; a channel's name is not its handle)
        const author = typeof yData.author_name === "string" && yData.author_name.trim() ? yData.author_name.trim() : undefined;
        if (content) {
          console.log(`[Unfurl] YouTube extracted: ${content}`);
          const watchHtml = await watchPage;
          const uploadDay = watchHtml ? youTubePublishedDay(watchHtml) : null;
          console.log(`[Unfurl] YouTube upload date: ${uploadDay ?? (watchHtml ? "not found on the watch page" : "the watch page could not be read")}.`);
          // The uploader's description, from the watch page already read: content being checked
          const description = watchHtml ? (readMetaTags(watchHtml).get("og:description") || readMetaTags(watchHtml).get("description") || "").trim() : "";
          console.log(`[Unfurl] YouTube description: ${description ? `${description.length} chars` : "none on the watch page"}.`);
          return {
            isSocialOrWeb: true,
            platform: "YouTube",
            authorName: author,
            authorHandle: handleFromProfileUrl(yData.author_url, "youtube"),
            verbatimContent: content,
            postTitle: String(yData.title).trim(),
            mediaUrls: yData.thumbnail_url ? [yData.thumbnail_url] : [],
            isVideo: true,
            videoUrl: embedUrl || cleanUrl,
            videoThumbnail: yData.thumbnail_url || (ytId ? `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg` : undefined),
            canonicalUrl: cleanUrl,
            publishedDate: uploadDay ?? undefined,
            publishedDateFrom: uploadDay ? "platform" : undefined,
            extractedSearchQuery: `${String(yData.title).trim()} fact check`,
            checkedExtras: description ? [{ kind: "description", text: description }] : undefined,
          };
        }
        console.warn("[Unfurl] YouTube oEmbed gave no title; the page is read instead.");
      }
    } catch (e: any) {
      console.warn(`[Unfurl] YouTube oEmbed failed: ${e.message}`);
    }
  }

  // 3. Reddit Post (e.g. reddit.com/r/news/comments/...)
  if (/reddit\.com\/r\/[^\/]+\/comments\/[a-z0-9]+/i.test(cleanUrl)) {
    try {
      const jsonUrl = cleanUrl.split("?")[0].replace(/\/+$/, "") + ".json";
      const rResp = await safeFetch(jsonUrl, {
        headers: { "User-Agent": "TruthWeaver/2.5 OSINT Verifier Bot" },
        signal: AbortSignal.timeout(5000),
      });
      if (rResp.ok) {
        const rData = await rResp.json();
        const post = rData?.[0]?.data?.children?.[0]?.data;
        if (post) {
          const title = post.title || "";
          const selftext = post.selftext ? post.selftext.slice(0, REDDIT_BODY_MAX_CHARS) : "";
          const content = selftext ? `${title} - ${selftext}` : title;
          const createdAt = redditPostDate(post);
          const isRedditVid = Boolean(post.is_video || post.media?.reddit_video);
          const rVidUrl = post.media?.reddit_video?.fallback_url || (post.url?.match(/\.(mp4|webm)/i) ? post.url : undefined);
          // A link post's page is read as content being checked; its address is never media
          const linkUrl = redditLinkedPage(post, cleanUrl);
          // Its image, or up to POST_IMAGES_MAX of a gallery's, from the JSON already fetched
          const images = redditImageUrls(post);
          const linked = linkUrl ? await readLinkedPage(linkUrl) : null;
          if (linkUrl) console.log(`[Unfurl] Reddit link post: links to ${linkUrl} (${linked ? "read" : "not read"}).`);
          return {
            isSocialOrWeb: true,
            platform: "Reddit",
            authorName: post.author ? `u/${post.author}` : "Reddit User",
            authorHandle: post.subreddit ? `r/${post.subreddit}` : undefined,
            verbatimContent: content.trim(),
            // A gallery's images are its media; its first is the one Sightengine checks
            mediaUrls: isRedditMediaUrl(post.url) ? [post.url] : isRedditVid ? [] : images,
            postImageUrl: isRedditVid ? undefined : images[0],
            postImageUrls: isRedditVid ? undefined : images,
            isVideo: isRedditVid,
            videoUrl: rVidUrl,
            videoThumbnail: post.thumbnail && post.thumbnail.startsWith("http") ? post.thumbnail : undefined,
            canonicalUrl: cleanUrl,
            extractedSearchQuery: `${title.slice(0, 140)}`,
            checkedExtras: linked ? [linked] : undefined,
            publishedDate: createdAt ? `${createdAt.toISOString().slice(0, 16).replace("T", " ")} UTC` : undefined,
            publishedDateFrom: createdAt ? "platform" : undefined,
            // The backup tiers see the title and the body's first 600 characters
            postTextBackupChars: selftext ? title.trim().length + 3 + 600 : undefined,
          };
        }
      } else {
        console.warn(`[Unfurl] Reddit answered HTTP ${rResp.status} for ${jsonUrl}`);
        await rResp.body?.cancel().catch(() => {});
        // Refused: Reddit's oEmbed may still give the title and author (see REDDIT_TITLE_ONLY_NOTE)
        if (rResp.status === 403) {
          const postUrl = cleanUrl.split("?")[0];
          const oResp = await safeFetch(redditOembedUrl(postUrl), {
            headers: { "User-Agent": REDDIT_OEMBED_USER_AGENT },
            signal: AbortSignal.timeout(5000),
          });
          const found = oResp.ok ? redditOembedPost(await oResp.json()) : null;
          if (!oResp.ok) await oResp.body?.cancel().catch(() => {});
          console.log(`[Unfurl] Reddit oEmbed ${found ? `gave the title and author (u/${found.author ?? "not given"}); the post is read from its title only` : `answered HTTP ${oResp.status} with no title`}.`);
          if (found) {
            return {
              isSocialOrWeb: true,
              platform: "Reddit",
              authorName: found.author ? `u/${found.author}` : "Reddit User",
              authorHandle: subredditOf(postUrl) ?? undefined,
              verbatimContent: found.title,
              mediaUrls: [],
              isVideo: false,
              canonicalUrl: cleanUrl,
              extractedSearchQuery: found.title.slice(0, 140),
              titleOnlyNote: REDDIT_TITLE_ONLY_NOTE,
            };
          }
        }
      }
    } catch (e: any) {
      console.warn(`[Unfurl] Reddit fetch failed: ${e?.message}`);
    }
  }

  // 4. TikTok Video
  if (/tiktok\.com\/@[^\/]+\/video\/\d+/i.test(cleanUrl)) {
    try {
      const ttResp = await fetch(`https://www.tiktok.com/oembed?url=${encodeURIComponent(cleanUrl)}`, {
        signal: AbortSignal.timeout(5000),
      });
      if (ttResp.ok) {
        const ttData = await ttResp.json();
        const content = oembedPostText(ttData.title, ttData.author_name, "by");
        if (content) {
          const handle = typeof ttData.author_unique_id === "string" && ttData.author_unique_id.trim() ? `@${ttData.author_unique_id.trim().replace(/^@/, "")}` : undefined;
          // When it was posted, from the video's ID (see tiktokDateFromId)
          const postedAt = tiktokDateFromId(cleanUrl.match(/\/video\/(\d+)/i)?.[1]);
          console.log(`[Unfurl] TikTok post date: ${postedAt ? `${postedAt.toISOString().slice(0, 10)} (from the video ID)` : "not read from the video ID"}.`);
          return {
            isSocialOrWeb: true,
            platform: "TikTok",
            authorName: typeof ttData.author_name === "string" && ttData.author_name.trim() ? ttData.author_name.trim() : undefined,
            authorHandle: handle,
            verbatimContent: content,
            mediaUrls: ttData.thumbnail_url ? [ttData.thumbnail_url] : [],
            canonicalUrl: cleanUrl,
            extractedSearchQuery: String(ttData.title).trim().slice(0, 140),
            publishedDate: postedAt ? `${postedAt.toISOString().slice(0, 16).replace("T", " ")} UTC` : undefined,
            publishedDateFrom: postedAt ? "platform" : undefined,
            // Its thumbnail goes to the visual notes, as a thumbnail (the video is not downloaded)
            notesImage:
              typeof ttData.thumbnail_url === "string" && /^https:\/\//i.test(ttData.thumbnail_url)
                ? { url: ttData.thumbnail_url, label: "The TikTok video's thumbnail (the video itself was not downloaded):", note: "the TikTok video's thumbnail", media: "video_thumbnail" }
                : undefined,
          };
        }
        console.warn("[Unfurl] TikTok oEmbed gave no title; the page is read instead.");
      } else {
        console.warn(`[Unfurl] TikTok oEmbed answered HTTP ${ttResp.status}`);
      }
    } catch (e: any) {
      console.warn(`[Unfurl] TikTok oEmbed failed: ${e?.message}`);
    }
  }

  // 5. General Web Articles / News Releases
  let host = cleanUrl;
  try {
    host = new URL(cleanUrl).hostname.replace(/^www\./, "");
  } catch {}
  const page = await fetchPageHtml(cleanUrl);
  let desc = "";
  let platform = host;
  let image: string | undefined;
  // The page's main text, from the HTML just fetched (see server/articleBody.ts): content being
  // checked, never a source
  let bodyItems: CheckedContentItem[] | undefined;
  if (page.html) {
    const meta = readMetaTags(page.html);
    const title = extractPageHeadline(page.html, meta);
    desc = meta.get("og:description") || meta.get("description") || meta.get("twitter:description") || "";
    platform = meta.get("og:site_name") || host;
    image = meta.get("og:image");
    const body = articleBody(page.html);
    console.log(`[Unfurl] Article body: ${body ? `${body.length} chars read` : "none found (no <article> or run of paragraphs long enough)"}.`);
    bodyItems = body ? [{ kind: "article_body", text: body }] : undefined;
    if (title) {
      return {
        isSocialOrWeb: true,
        platform,
        verbatimContent: [title, desc].filter(Boolean).join(" - "),
        mediaUrls: image ? [image] : [],
        canonicalUrl: cleanUrl,
        ...datedPage(page.html, cleanUrl),
        extractedSearchQuery: title.slice(0, 140),
        checkedExtras: bodyItems,
      };
    }
    console.warn(`[Unfurl] No usable headline on ${cleanUrl}: og:title, twitter:title, <title> and <h1> are missing or only one or two words.`);
  }

  // No headline from the page: the claim and the search query are the words in the URL
  const slug = slugWordsFromUrl(cleanUrl);
  if (slug) {
    const urlOnlyReason = page.html
      ? "The page was fetched but no headline could be read from it."
      : `The page could not be fetched (${page.error}).`;
    console.log(`[Unfurl] ${urlOnlyReason} Using the words in the URL as the claim: "${slug}"`);
    return {
      isSocialOrWeb: true,
      platform,
      verbatimContent: slug,
      urlOnlyReason,
      mediaUrls: image ? [image] : [],
      canonicalUrl: cleanUrl,
      ...datedPage(page.html, cleanUrl),
      extractedSearchQuery: slug.slice(0, 140),
    };
  }
  if (desc) {
    return {
      isSocialOrWeb: true,
      platform,
      verbatimContent: desc,
      mediaUrls: image ? [image] : [],
      canonicalUrl: cleanUrl,
      ...datedPage(page.html, cleanUrl),
      extractedSearchQuery: desc.slice(0, 140),
      checkedExtras: bodyItems,
    };
  }

  console.warn(`[Unfurl] Nothing to verify could be read from ${cleanUrl}: no page text and no words in the URL.`);
  return null;
}

// ==============================================================================
// 3. TAVILY LIVE SEARCH RUNNER
// ==============================================================================

// Social and Q&A platforms whose pages are dropped from search results here, in our own code:
// they can show that a claim is circulating but cannot confirm or refute it, and they
// otherwise crowd out reporting. youtube.com and x.com are not on the list: their results are
// kept after the non-social ones (see selectSearchSources), and they still count as social
// media for the citation rule.
// Tavily's own exclude_domains parameter is not used: with it, some queries came back with
// pages that had nothing to do with the query.
const DROPPED_SOCIAL_DOMAINS = [
  "facebook.com", "instagram.com", "threads.net", "tiktok.com", "pinterest.com", "quora.com", "linkedin.com", "sharechat.com",
];
const onDroppedDomain = (rawUrl: unknown): boolean => {
  try {
    const host = new URL(String(rawUrl)).hostname.toLowerCase();
    return DROPPED_SOCIAL_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`));
  } catch {
    return false;
  }
};
// Tavily is asked for more results than are kept, so that enough are left once social media
// is dropped. A basic search costs one credit per request, whatever this number is.
const TAVILY_RESULTS_REQUESTED = 10;
// Successful Tavily requests since the server started: one credit each
let tavilyRequestCount = 0;
// Tavily and SerpAPI answers for 24 hours, by normalized query (see server/searchCache.ts). A
// hit spends no credit and is not counted below.
const searchCache = createSearchCache();
// Lets the eval runner record and replay a request's searches (see server/evalTape.ts). For
// local evaluation only: it reads and writes files under eval/results/tapes.
const EVAL_TAPES_ENABLED = /^(1|true|yes|on)$/i.test(String(process.env.EVAL_TAPES_ENABLED ?? "").trim()) && !process.env.RENDER;
// Tavily searches in Tavily's current billing cycle, saved next to the daily verification count:
// set to what Tavily's usage endpoint reports (see readTavilyUsage), with this server's own
// searches added between reads. Until the endpoint is read it is this server's count for the UTC
// month. When it reaches TAVILY_VIDEO_SEARCH_MONTHLY_LIMIT, a video's extra searches are skipped.
const tavilyMonth = createMonthlyCounter(path.join(process.cwd(), ".data", "tavily-usage.json"));
const TAVILY_VIDEO_SEARCH_MONTHLY_LIMIT = envMs("TAVILY_VIDEO_SEARCH_MONTHLY_LIMIT", 800);
// What Tavily's own usage endpoint reported when it was last read; null when it never was
// How often Tavily's usage endpoint is read again (it runs no search and spends no credit), so
// the count follows Tavily's cycle, a cycle that starts again included
const TAVILY_USAGE_REFRESH_MS = envMs("TAVILY_USAGE_REFRESH_MS", 30 * 60_000);
let tavilyReportedUsage: { search_credits: number | null; plan_credits: number | null; plan_limit: number | null; read_at: string } | null = null;

/**
 * Reads this key's usage from Tavily's /usage endpoint, logs it, and brings the count up to the
 * search credits Tavily reports for its current billing cycle (a basic search is one credit). A
 * lower figure lowers it only when Tavily's cycle started again (see syncReported). Never throws.
 */
async function readTavilyUsage(): Promise<void> {
  const key = tavilyPool.keys[0];
  if (!key) return;
  try {
    const resp = await fetch("https://api.tavily.com/usage", { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(8_000) });
    if (resp.status !== 200) {
      console.warn(`[Usage] Tavily's usage endpoint answered HTTP ${resp.status}; this month's count stays at ${tavilyMonth.get().count}.`);
      return;
    }
    const body: any = await resp.json();
    const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
    tavilyReportedUsage = {
      search_credits: num(body?.key?.search_usage) ?? num(body?.account?.search_usage),
      plan_credits: num(body?.account?.plan_usage) ?? num(body?.key?.usage),
      plan_limit: num(body?.account?.plan_limit) ?? num(body?.key?.limit),
      read_at: new Date().toISOString(),
    };
    const before = tavilyMonth.get().count;
    // Never lowered by a figure that lags this server's own searches (see syncReported)
    if (tavilyReportedUsage.search_credits !== null) tavilyMonth.syncReported(tavilyReportedUsage.search_credits);
    console.log(
      `[Usage] Tavily reports for this billing cycle: ${tavilyReportedUsage.search_credits ?? "?"} search credit(s), ` +
        `${tavilyReportedUsage.plan_credits ?? "?"} of ${tavilyReportedUsage.plan_limit ?? "?"} plan credits used. ` +
        `The count the search limit uses: ${tavilyMonth.get().count}${before !== tavilyMonth.get().count ? ` (was ${before})` : ""} (media searches stop at ${TAVILY_VIDEO_SEARCH_MONTHLY_LIMIT}).`
    );
  } catch (err: any) {
    console.warn(`[Usage] Tavily's usage endpoint was not read (${err?.message || err}).`);
  }
}

// The number of Tavily searches the plan allows a month: TAVILY_PLAN_MONTHLY_CREDITS when it is
// set, else what Tavily's usage endpoint reported at start, else 1000 (the free plan)
const TAVILY_PLAN_SET = String(process.env.TAVILY_PLAN_MONTHLY_CREDITS ?? "").trim() !== "";
const TAVILY_PLAN_MONTHLY_CREDITS = envMs("TAVILY_PLAN_MONTHLY_CREDITS", 1000);
// Which providers have used up their monthly quota (see server/webSearch.ts): Tavily when it
// answers 432 or 433 or this month's count reaches the plan's size, SerpAPI when it says the
// account has run out of searches. Searches then go to the other one, or nowhere.
const searchQuota = createSearchQuota({
  tavilyCount: () => tavilyMonth.get().count,
  tavilyPlanSize: () => (TAVILY_PLAN_SET ? TAVILY_PLAN_MONTHLY_CREDITS : tavilyReportedUsage?.plan_limit ?? TAVILY_PLAN_MONTHLY_CREDITS),
});

/** Why a video's extra searches are skipped this month, or null when they may run */
// `noun` names the media the claims are in: "video", "audio file" or "image" (see mediaNoun)
function videoSearchesRefused(noun: string = "video"): string | null {
  const month = tavilyMonth.get();
  if (month.count < TAVILY_VIDEO_SEARCH_MONTHLY_LIMIT) return null;
  return `This month's Tavily searches (${month.count}) have reached the limit of ${TAVILY_VIDEO_SEARCH_MONTHLY_LIMIT} set for this server's ${noun} checks, so the ${noun}'s extra searches were skipped.`;
}

// The start of the search note on a claim that was not searched because of that limit
const SEARCH_LIMIT_NOT_SEARCHED = "Not searched: this month's search limit";

/** The search note on a claim the limit above kept from being searched */
function searchLimitNote(noun: string): string {
  return `${SEARCH_LIMIT_NOT_SEARCHED} (${tavilyMonth.get().count} of the ${TAVILY_VIDEO_SEARCH_MONTHLY_LIMIT} Tavily searches set for this server's ${noun} checks). It is judged against the sources this request already has.`;
}

/**
 * The sources to keep from search results, which arrive best first, up to maxResults:
 * sources that are not social media fill the slots first, and social results that are not on
 * DROPPED_SOCIAL_DOMAINS (YouTube and X uploads, for instance) take any slots that remain.
 * Results on the dropped domains are used only when nothing else came back.
 */
function selectSearchSources(results: any[], maxResults: number): any[] {
  const notSocial = results.filter((r) => classifySourceType(r.url) !== "social media");
  const keptSocial = results.filter((r) => classifySourceType(r.url) === "social media" && !onDroppedDomain(r.url));
  const kept = [...notSocial, ...keptSocial].slice(0, maxResults);
  return kept.length > 0 ? kept : results.filter((r) => onDroppedDomain(r.url)).slice(0, maxResults);
}

interface SearchOutcome {
  results: any[];
  // Why there are no results, when a call failed; null when the provider answered
  error: string | null;
  // true when the provider said its quota for the month is used up (see server/webSearch.ts)
  quotaUsedUp?: boolean;
}

// A provider's results without the pages that are never sources (see notASourceReason), each
// one dropped logged. Applied after the tape, so a replayed search is filtered the same way.
function withoutNonSources(provider: string, outcome: SearchOutcome): SearchOutcome {
  const kept = outcome.results.filter((r) => {
    const why = notASourceReason(r?.url);
    if (why) console.log(`[Search] Dropped ${provider} result ${r.url}: ${why}, never a source.`);
    return !why;
  });
  return kept.length === outcome.results.length ? outcome : { ...outcome, results: kept };
}

// A Tavily search through the evaluation tape (see server/evalTape.ts): recorded or replayed
// when the eval runner asks, else simply run
function runTavilySearch(
  query: string,
  maxResults: number,
  deadlineAt: number,
  cancel: AbortSignal,
  options: { news?: NewsWindow; includeDomains?: string[]; exactMatch?: boolean } = {}
): Promise<SearchOutcome> {
  return taped(
    `search|${searchCacheKey("Tavily", query, { maxResults, news: options.news, includeDomains: options.includeDomains, exactMatch: options.exactMatch })}`,
    () => runTavilySearchLive(query, maxResults, deadlineAt, cancel, options),
    () => ({ results: [], error: "not on the replay tape" })
  ).then((outcome) => withoutNonSources("Tavily", outcome));
}

async function runTavilySearchLive(
  query: string,
  maxResults: number,
  deadlineAt: number,
  cancel: AbortSignal,
  options: {
    // Tavily's news search: its "news" topic, limited to articles published (or updated) in this window
    news?: NewsWindow;
    // Only results from these sites (Tavily's include_domains)
    includeDomains?: string[];
    // Only pages that have the query's quoted phrase word for word (Tavily's exact_match)
    exactMatch?: boolean;
  } = {}
): Promise<SearchOutcome> {
  const { news, includeDomains, exactMatch } = options;
  if (!tavilyPool.hasKeys()) {
    return { results: [], error: "no key configured" };
  }
  const cacheKey = searchCacheKey("Tavily", query, { maxResults, news, includeDomains, exactMatch });
  const cached = searchCache.get<any[]>(cacheKey);
  if (cached) {
    console.log(`[Search] Tavily ${news ? "news " : includeDomains ? "fact-checker sites " : exactMatch ? "exact-text " : ""}answer for "${clipText(query, 80)}" from the cache (${cached.length} result(s); no credit spent, not counted).`);
    return { results: cached, error: null };
  }

  let lastError = "no attempt was made";
  const maxAttempts = tavilyPool.count();
  let attempts = 0;

  while (attempts < maxAttempts) {
    const key = tavilyPool.getKey();
    if (!key) break;
    const timeoutMs = Math.min(SEARCH_TIMEOUT_MS, deadlineAt - Date.now());
    if (timeoutMs <= 0) {
      lastError = "ran out of time";
      break;
    }

    try {
      const resp = await fetch("https://api.tavily.com/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          api_key: key,
          query,
          // "basic" is Tavily's balanced depth: half the credits of "advanced", lower latency,
          // and still several relevant snippets per URL, which is all the prompt uses.
          // The LLM-written answer is not requested because nothing here reads it.
          search_depth: "basic",
          include_answer: false,
          max_results: maxResults,
          ...(news
            ? { topic: "news", ...("timeRange" in news ? { time_range: news.timeRange } : { start_date: news.startDate, end_date: news.endDate }) }
            : {}),
          ...(includeDomains ? { include_domains: includeDomains } : {}),
          ...(exactMatch ? { exact_match: true } : {}),
        }),
        signal: withCheckSignal(AbortSignal.any([AbortSignal.timeout(timeoutMs), cancel])),
      });

      if (resp.status === 200) {
        const data = await resp.json();
        const results = data.results || [];
        tavilyRequestCount++;
        const month = tavilyMonth.add();
        console.log(
          `[Search] Tavily ${news ? `news search (${describeNewsWindow(news)}) ` : includeDomains ? "fact-checker sites search " : exactMatch ? "exact-text search " : ""}request ${tavilyRequestCount} since the server started ` +
            `(${month.count} in ${month.month}) ` +
            `returned ${results.length} result(s) for "${clipText(query, 80)}".`
        );
        const mapped = results.map((r: any, idx: number) => {
          let domain = "web-source";
          try {
            domain = new URL(r.url).hostname.replace("www.", "");
          } catch {}
          return {
            id: `src-${idx + 1}`,
            title: r.title || domain,
            publisher: domain,
            domain,
            url: r.url || "",
            snippet: r.content || "",
            score: typeof r.score === "number" ? r.score : null,
            date: typeof r.published_date === "string" ? r.published_date : undefined,
            origin: "retrieved",
            retrieved_via: "tavily",
            // Found by Tavily's news search: typed "news" when its domain is on no list (see sourceTypeOf)
            ...(news ? { news_search: true } : {}),
          };
        });
        searchCache.set(cacheKey, mapped);
        return { results: mapped, error: null };
      } else if (isQuotaError("Tavily", resp.status, "")) {
        await resp.body?.cancel().catch(() => {});
        searchQuota.markUsedUp("Tavily", `Tavily answered HTTP ${resp.status} (the plan's usage limit is reached)`);
        return { results: [], error: `HTTP ${resp.status}: the plan's usage limit is reached`, quotaUsedUp: true };
      } else if ([401, 403, 429, 500].includes(resp.status)) {
        lastError = `HTTP ${resp.status}`;
        attempts++;
      } else {
        lastError = `HTTP ${resp.status}`;
        break;
      }
    } catch (ex: any) {
      // Dropped by the caller because the other provider answered first: not a fault of this key
      if (cancel.aborted) return { results: [], error: "cancelled" };
      lastError = ex?.name === "TimeoutError" ? `timed out after ${(timeoutMs / 1000).toFixed(1)}s` : ex?.message || "fetch error";
      attempts++;
    }
  }

  return { results: [], error: lastError };
}

// A SerpAPI search through the evaluation tape (see runTavilySearch)
function runSerpApiSearch(query: string, maxResults: number, deadlineAt: number, cancel: AbortSignal): Promise<SearchOutcome> {
  return taped(
    `search|${searchCacheKey("SerpAPI", query, { maxResults })}`,
    () => runSerpApiSearchLive(query, maxResults, deadlineAt, cancel),
    () => ({ results: [], error: "not on the replay tape" })
  ).then((outcome) => withoutNonSources("SerpAPI", outcome));
}

async function runSerpApiSearchLive(
  query: string,
  maxResults: number,
  deadlineAt: number,
  cancel: AbortSignal
): Promise<SearchOutcome> {
  if (!serpApiPool.hasKeys()) {
    return { results: [], error: "no key configured" };
  }
  const cacheKey = searchCacheKey("SerpAPI", query, { maxResults });
  const cached = searchCache.get<any[]>(cacheKey);
  if (cached) {
    console.log(`[Search] SerpAPI answer for "${clipText(query, 80)}" from the cache (${cached.length} result(s); no search spent).`);
    return { results: cached, error: null };
  }

  let lastError = "no attempt was made";
  const maxAttempts = serpApiPool.count();
  let attempts = 0;

  while (attempts < maxAttempts) {
    const key = serpApiPool.getKey();
    if (!key) break;
    const timeoutMs = Math.min(SEARCH_TIMEOUT_MS, deadlineAt - Date.now());
    if (timeoutMs <= 0) {
      lastError = "ran out of time";
      break;
    }

    try {
      const url = new URL("https://serpapi.com/search.json");
      url.searchParams.set("q", query);
      url.searchParams.set("api_key", key);
      url.searchParams.set("engine", "google");
      url.searchParams.set("num", String(maxResults));

      const resp = await fetch(url.toString(), {
        signal: withCheckSignal(AbortSignal.any([AbortSignal.timeout(timeoutMs), cancel])),
      });
      if (resp.status === 200) {
        const data = await resp.json();
        const organic = data.organic_results || [];
        const mapped = organic.slice(0, maxResults).map((r: any, idx: number) => {
          let domain = "google-search";
          try {
            if (r.link) domain = new URL(r.link).hostname.replace("www.", "");
          } catch {}
          return {
            id: `src-serp-${idx + 1}`,
            title: r.title || domain,
            publisher: r.source || domain,
            domain,
            url: r.link || "",
            snippet: r.snippet || "",
            score: null,
            date: typeof r.date === "string" ? r.date : undefined,
            origin: "retrieved",
            retrieved_via: "serpapi",
          };
        });
        searchCache.set(cacheKey, mapped);
        console.log(`[Search] SerpAPI request returned ${mapped.length} result(s) for "${clipText(query, 80)}".`);
        return { results: mapped, error: null };
      } else if (resp.status === 429 && isQuotaError("SerpAPI", resp.status, await resp.text().catch(() => ""))) {
        searchQuota.markUsedUp("SerpAPI", "SerpAPI answered HTTP 429: the account has run out of searches");
        return { results: [], error: "HTTP 429: the account has run out of searches", quotaUsedUp: true };
      } else if ([401, 403, 429, 500].includes(resp.status)) {
        lastError = `HTTP ${resp.status}`;
        attempts++;
      } else {
        lastError = `HTTP ${resp.status}`;
        break;
      }
    } catch (ex: any) {
      // Dropped by the caller because the other provider answered first: not a fault of this key
      if (cancel.aborted) {
        console.log(`[Search] SerpAPI request cancelled for "${clipText(query, 80)}".`);
        return { results: [], error: "cancelled" };
      }
      lastError = ex?.name === "TimeoutError" ? `timed out after ${(timeoutMs / 1000).toFixed(1)}s` : ex?.message || "fetch error";
      attempts++;
    }
  }

  if (lastError !== "no attempt was made") console.log(`[Search] SerpAPI request failed for "${clipText(query, 80)}": ${lastError}.`);
  return { results: [], error: lastError };
}

// Longest the whole web-search step may take. Each provider gets this once, shared across
// its keys, so a slow key cannot stack timeouts.
const SEARCH_TIMEOUT_MS = 12_000;

// Results of uploads, by the file's SHA-256 and the text sent with it, for 24 hours (see
// server/resultCache.ts). Results only: no copy of a file is kept.
const resultCache = createResultCache();
// Checks' claims and sources kept in memory for an hour so background points can be loaded (see server/knowMore.ts)
const knowMoreStore = createKnowMoreStore();

// Google Lens searches (SerpAPI's google_lens engine) are counted apart from web searches and
// stop at LENS_MONTHLY_LIMIT this UTC month, so SerpAPI's web-search fallback keeps the rest of
// the plan's searches. The count is kept in .data/lens-usage.json; only a search SerpAPI answers
// is counted (it does not charge for cached or failed ones).
const lensMonth = createMonthlyCounter(path.join(process.cwd(), ".data", "lens-usage.json"));
const LENS_MONTHLY_LIMIT = envMs("LENS_MONTHLY_LIMIT", 100);

/**
 * The similar images Google Lens lists for an X post's public image (see server/reverseImage.ts). Only an X post's own image address is sent; never an uploaded file.
 * Never throws.
 */
function reverseImageSearch(imageUrl: string, deadlineAt: number, outletDomains: string[] = []): Promise<ReverseImageResult> {
  return taped(
    `lens|${imageUrl}`,
    () => reverseImageSearchLive(imageUrl, deadlineAt, outletDomains),
    () => reverseImageResult("failed", "not on the replay tape", imageUrl)
  ).then(withoutDates);
}

/**
 * A few of Lens's encoded redirect links resolved, in place (see redirectsToResolve): only a
 * match whose source label or title names a fact-checker on our list or the post's own outlet,
 * at most LENS_REDIRECTS_RESOLVED_MAX. Each gets one request to the Google link, with no cookies,
 * a LENS_REDIRECT_TIMEOUT_MS wait and no redirect followed; only its Location header is read and
 * the page itself is never fetched. The resolved address then goes through the same site checks
 * as any other (the label never counts by itself). A link that cannot be resolved stays as it is.
 */
async function resolveLensRedirects(matches: LensMatch[], outletDomains: string[]): Promise<void> {
  const picked = redirectsToResolve(matches, [...FACT_CHECK_DOMAINS, ...outletDomains]);
  await Promise.all(
    picked.map(async ({ match, named }) => {
      const label = `"${match.source ?? "no label"}"${match.title ? ` ("${clipText(match.title, 80)}")` : ""}, naming ${named}`;
      try {
        const resp = await fetch(match.link, {
          redirect: "manual",
          headers: { "User-Agent": "Mozilla/5.0" },
          signal: AbortSignal.timeout(LENS_REDIRECT_TIMEOUT_MS),
        });
        const target = redirectTarget(resp.status, resp.headers.get("location"));
        await resp.body?.cancel().catch(() => {});
        if ("url" in target) {
          match.link = target.url;
          console.log(`[Lens] Redirect resolved: ${label} -> ${siteOf(target.url)}.`);
        } else {
          console.log(`[Lens] Redirect not resolved: ${label}: ${target.why}.`);
        }
      } catch (err: any) {
        console.log(`[Lens] Redirect not resolved: ${label}: ${describeLlmError(err, LENS_REDIRECT_TIMEOUT_MS)}.`);
      }
    })
  );
}

async function reverseImageSearchLive(imageUrl: string, deadlineAt: number, outletDomains: string[]): Promise<ReverseImageResult> {
  if (!isXPostImageUrl(imageUrl) && !isXVideoPosterUrl(imageUrl) && !isYouTubeThumbnailUrl(imageUrl)) {
    return reverseImageResult("skipped", "Only an X post's own image, an X video's poster image or a YouTube video's thumbnail is searched.", imageUrl);
  }
  if (!serpApiPool.hasKeys()) return reverseImageResult("skipped", "No SerpAPI key is set on this server.", imageUrl);
  const cacheKey = searchCacheKey("SerpAPI-lens", imageUrl, {});
  const cached = searchCache.get<ReverseImageResult>(cacheKey);
  if (cached) {
    console.log(`[Lens] Answer for the post's image from the cache (${cached.matches} similar image(s); no search spent).`);
    return cached;
  }
  const month = lensMonth.get();
  if (month.count >= LENS_MONTHLY_LIMIT) {
    console.log(`[Lens] Skipped: this month's Google Lens searches (${month.count}) have reached the limit of ${LENS_MONTHLY_LIMIT}.`);
    return reverseImageResult("limit_reached", `This month's Google Lens searches (${month.count}) have reached this server's limit of ${LENS_MONTHLY_LIMIT}.`, imageUrl);
  }
  if (searchQuota.usedUp("SerpAPI")) return reverseImageResult("limit_reached", "SerpAPI's searches for this month are used up.", imageUrl);
  const key = serpApiPool.getKey();
  const timeoutMs = Math.min(SEARCH_TIMEOUT_MS, deadlineAt - Date.now());
  if (!key || timeoutMs <= 0) return reverseImageResult("skipped", key ? "No time was left for it." : "No SerpAPI key could be used.", imageUrl);
  const startedAt = Date.now();
  try {
    const url = new URL("https://serpapi.com/search.json");
    url.searchParams.set("engine", "google_lens");
    url.searchParams.set("type", "exact_matches");
    url.searchParams.set("url", imageUrl);
    url.searchParams.set("api_key", key);
    const resp = await fetch(url.toString(), { signal: AbortSignal.timeout(timeoutMs) });
    const body: any = await resp.json().catch(() => null);
    if (resp.status !== 200 || body?.error) {
      const why = `SerpAPI answered HTTP ${resp.status}${body?.error ? `: ${clipText(String(body.error), 200)}` : ""}`;
      if (resp.status === 429) searchQuota.markUsedUp("SerpAPI", "SerpAPI answered HTTP 429: the account has run out of searches");
      console.warn(`[Lens] No reverse image search: ${why}.`);
      return reverseImageResult("failed", `${why}.`, imageUrl);
    }
    const count = lensMonth.add();
    const { matches } = readLensMatches(body);
    // Before the list is cut, so a resolved match on a checked site is kept (see lensPagesToKeep)
    await resolveLensRedirects(matches, outletDomains);
    const result: ReverseImageResult = {
      ...reverseImageResult(matches.length === 0 ? "no_matches" : "found", null, imageUrl),
      matches: matches.length,
      // The site checks run on every match before the list is cut (see lensPagesToKeep)
      pages: lensPagesToKeep(matches, (page) => ["fact-checker", "news"].includes(classifySourceType(page))).map((m) => ({ link: m.link, source: m.source, title: m.title })),
    };
    searchCache.set(cacheKey, result);
    console.log(
      `[Lens] ${matches.length} similar image(s) in ${secondsSince(startedAt)}s (not checked to be the same image; never a tie). ` +
        `This month's Lens searches: ${count.count} of ${LENS_MONTHLY_LIMIT}.`
    );
    return result;
  } catch (err: any) {
    return reverseImageResult("failed", `The search failed: ${describeLlmError(err, timeoutMs)}.`, imageUrl);
  }
}
// Results asked of SerpAPI. Tavily is asked for TAVILY_RESULTS_REQUESTED.
const SEARCH_RESULTS_PER_PROVIDER = 5;
// SerpAPI is the backup: it is only called when Tavily fails, returns fewer than this many
// results (counted before social media is dropped), or has not answered after the hedge
// delay. Its free quota is small.
const SEARCH_MIN_RESULTS = 3;
// How long Tavily may stay silent before SerpAPI is started alongside it. Tavily usually
// answers in 2 to 4 seconds, so a shorter delay starts SerpAPI searches that are then dropped.
const SEARCH_HEDGE_DELAY_MS = 5_000;
// Once one provider has results, how long to wait for the other if it is already running
const SEARCH_GRACE_MS = 1_000;

// Alternates the two lists (first list leading) and drops duplicates: the same normalized URL,
// or a near-identical title on the same site. Of two copies the canonical one is kept (the
// regular URL rather than an amp., m. or /amp version), in the place of the copy seen first.
// Copies that are equally canonical keep the first one seen.
function mergeSearchResults(first: any[], second: any[], maxResults: number): any[] {
  const merged: any[] = [];
  // Every entry is looked at, even once the list is full: a later one may be the canonical
  // copy of an entry already kept
  for (let i = 0; i < Math.max(first.length, second.length); i++) {
    for (const item of [first[i], second[i]]) {
      if (!item || !item.url) continue;
      const keptAt = merged.findIndex((kept) => isSameSource(kept, item));
      if (keptAt === -1) {
        if (merged.length < maxResults) merged.push(item);
        continue;
      }
      const kept = merged[keptAt];
      if (urlVariantRank(item.url) < urlVariantRank(kept.url)) {
        console.log(`[Search] Kept canonical source ${item.url} in place of its duplicate ${kept.url}.`);
        merged[keptAt] = item;
      } else {
        console.log(`[Search] Dropped duplicate source ${item.url} (same article as ${kept.url}).`);
      }
    }
  }
  return merged;
}

/**
 * Live web search, Tavily first with SerpAPI as a hedge (see hedgedSearch in
 * server/webSearch.ts). SerpAPI is started only if Tavily is not usable (no key, or its quota
 * used up), fails, returns too few results, or is still silent after SEARCH_HEDGE_DELAY_MS.
 * Whichever provider returns results first is used; the other is merged in only if it finishes
 * within SEARCH_GRACE_MS. With both quotas used up nothing is searched and the list is empty
 * (see searchQuota). `timeoutMs` is the time this step may use, derived from the request budget.
 */
async function runLiveWebSearch(query: string, maxResults: number, timeoutMs: number): Promise<any[]> {
  const hasTavily = tavilyPool.hasKeys();
  const hasSerp = serpApiPool.hasKeys();
  if (!hasTavily && !hasSerp) return [];

  // Duplicates out, then the sources to keep (see selectSearchSources). The kept list is logged.
  const keep = (first: any[], second: any[]): any[] => {
    const all = mergeSearchResults(first, second, first.length + second.length);
    const kept = selectSearchSources(all, maxResults);
    const social = kept.filter((r) => classifySourceType(r.url) === "social media").length;
    console.log(
      `[Search] Kept ${kept.length} of ${all.length} result(s) for "${clipText(query, 80)}"` +
        `${kept.length > 0 && social === kept.length ? " (all social media: nothing else came back)" : ""}: ${kept.map((r) => r.url).join(" | ") || "none"}`
    );
    return kept;
  };
  const outcome = await hedgedSearch(
    {
      name: "Tavily",
      configured: hasTavily,
      call: (deadlineAt, cancel) => runTavilySearch(query, TAVILY_RESULTS_REQUESTED, deadlineAt, cancel),
    },
    {
      name: "SerpAPI",
      configured: hasSerp,
      call: (deadlineAt, cancel) => runSerpApiSearch(query, SEARCH_RESULTS_PER_PROVIDER, deadlineAt, cancel),
    },
    {
      timeoutMs: Math.min(SEARCH_TIMEOUT_MS, timeoutMs),
      hedgeDelayMs: SEARCH_HEDGE_DELAY_MS,
      graceMs: SEARCH_GRACE_MS,
      minResults: SEARCH_MIN_RESULTS,
      quota: searchQuota,
      log: (line) => console.log(line),
    }
  );
  return keep(outcome.first, outcome.second);
}

/**
 * Tavily's news search within a date window, for a post whose first search found too little
 * on the event. Tavily only (SerpAPI is not asked); social media is handled as in
 * runLiveWebSearch. An empty list when there is no Tavily key or the call fails.
 */
async function runTavilyNewsSearch(query: string, window: NewsWindow, maxResults: number, timeoutMs: number): Promise<any[]> {
  if (!tavilyPool.hasKeys()) return [];
  const usedUp = searchQuota.usedUp("Tavily");
  if (usedUp) {
    console.warn(`[Search] No Tavily news search: ${usedUp}.`);
    return [];
  }
  const startedAt = Date.now();
  const outcome = await runTavilySearch(query, TAVILY_RESULTS_REQUESTED, startedAt + Math.min(SEARCH_TIMEOUT_MS, timeoutMs), new AbortController().signal, { news: window });
  if (outcome.error && outcome.results.length === 0) {
    console.warn(`[Search] Tavily news search failed (${outcome.error}) after ${((Date.now() - startedAt) / 1000).toFixed(1)}s.`);
    return [];
  }
  const kept = selectSearchSources(mergeSearchResults(outcome.results, [], outcome.results.length), maxResults);
  console.log(`[Search] Kept ${kept.length} of ${outcome.results.length} news result(s) for "${clipText(query, 80)}": ${kept.map((r) => r.url).join(" | ") || "none"}`);
  return kept;
}

// The extra searches (news, Hindi or "fact check" second search, mainstream fallback) run only
// when the first search, the caption search and the Fact Check API found fewer relevant sources
// that are not social media than this, or no fact-checker source for a recent claim (see
// extraSearchesAllowed in server/webSearch.ts)
const EXTRA_SEARCH_MIN_RELEVANT = envMs("EXTRA_SEARCH_MIN_RELEVANT", 3);
// A claim is about a recent event when its post, or the date it names, is this many days old or less
const EXTRA_SEARCH_RECENT_DAYS = 30;

// Characters of a video's transcript given to a model that is not sent the media (see
// mediaReadingsBlock); about 300 tokens, so Groq's per-minute token limit keeps room for sources
const MEDIA_READINGS_TRANSCRIPT_CHARS = 1_200;

// Results of the caption search added on top of the other sources (see addOnTop in
// server/sourceOrder.ts), in Tavily's own order. They never take a slot from another search.
const CAPTION_SEARCH_MAX_ADDED = 2;
// The exact-text search's results added on top of the other sources at most (see runTavilyExactSearch)
const EXACT_SEARCH_MAX_ADDED = 3;
// Earlier copies of the checked text shown to the model as content being checked, one per site
const EARLIER_COPIES_MAX = 5;
// The platforms whose posts are searched by their exact text: posts there are copied word for word
const EXACT_SEARCH_PLATFORMS = new Set(["X (Twitter)", "Reddit"]);
// Results of the outlet site search (an outlet's own post looked up on its own site) added on
// top of the other sources, the way the caption search's are
const OUTLET_SITE_SEARCH_MAX_ADDED = 2;
// Places among the sources the model is given kept for the post's own outlet's pages, whatever
// their order (see keepWithReserved in server/sourceOrder.ts)
const OUTLET_RESERVED_SLOTS = 2;
// Words of the post's headline or caption the outlet site search is run with
const OUTLET_SITE_QUERY_WORDS = 20;
// Sources a model is given at most: the other searches' (DEFAULT_EVIDENCE_LIMITS.maxSources),
// the mainstream fallback's additions and the caption search's additions
const MAX_SOURCES_IN_ALL = 10;

/**
 * Tavily search limited to the fact-checkers' sites in server/sourceType.ts, for a post's own
 * words (see server/captionQuery.ts). Tavily only; every result, duplicates dropped, in
 * Tavily's order. An empty list when there is no Tavily key or the call fails.
 */
async function runTavilyCaptionSearch(query: string, timeoutMs: number): Promise<any[]> {
  if (!tavilyPool.hasKeys()) return [];
  const usedUp = searchQuota.usedUp("Tavily");
  if (usedUp) {
    console.warn(`[Search] No caption search: ${usedUp}.`);
    return [];
  }
  const startedAt = Date.now();
  const outcome = await runTavilySearch(query, TAVILY_RESULTS_REQUESTED, startedAt + Math.min(SEARCH_TIMEOUT_MS, timeoutMs), new AbortController().signal, {
    includeDomains: FACT_CHECK_DOMAINS,
  });
  if (outcome.error && outcome.results.length === 0) {
    console.warn(`[Search] Caption search failed (${outcome.error}) after ${((Date.now() - startedAt) / 1000).toFixed(1)}s.`);
    return [];
  }
  const results = mergeSearchResults(outcome.results, [], outcome.results.length);
  console.log(
    `[Search] Caption search returned ${results.length} fact-checker result(s) for "${clipText(query, 80)}": ${results.map((r) => r.url).join(" | ") || "none"}`
  );
  return results;
}

/**
 * Tavily search for the pages that have a copied post's or a typed claim's most distinctive
 * phrase word for word (see server/exactPhrase.ts): the phrase in quotation marks, with Tavily's
 * exact match on, on any site. One credit, through the cache and the tape like any Tavily
 * search. An empty list when there is no Tavily key, this month's searches are used up, or the
 * call fails.
 */
async function runTavilyExactSearch(span: string, timeoutMs: number): Promise<any[]> {
  if (!tavilyPool.hasKeys()) return [];
  const usedUp = searchQuota.usedUp("Tavily");
  if (usedUp) {
    console.warn(`[Search] No exact-text search: ${usedUp}.`);
    return [];
  }
  const startedAt = Date.now();
  const outcome = await runTavilySearch(exactPhraseQuery(span), TAVILY_RESULTS_REQUESTED, startedAt + Math.min(SEARCH_TIMEOUT_MS, timeoutMs), new AbortController().signal, {
    exactMatch: true,
  });
  if (outcome.error && outcome.results.length === 0) {
    console.warn(`[Search] Exact-text search failed (${outcome.error}) after ${((Date.now() - startedAt) / 1000).toFixed(1)}s.`);
    return [];
  }
  const results = mergeSearchResults(outcome.results, [], outcome.results.length);
  console.log(`[Search] Exact-text search returned ${results.length} result(s) for "${clipText(span, 80)}": ${results.map((r) => r.url).join(" | ") || "none"}`);
  return results;
}

/**
 * Tavily search limited to the fact-checkers' sites in server/sourceType.ts, for a claim that
 * rests on media: the event, the media's noun and the words fact-checkers rate media with (see
 * server/mediaFactCheck.ts). One credit, through the cache and the tape like any Tavily search,
 * and not run once this month's Tavily searches reach the limit for media checks. An empty list
 * when there is no key, the limit is reached, or the call fails.
 */
async function runTavilyMediaFactCheckSearch(query: string, noun: string, timeoutMs: number): Promise<any[]> {
  if (!tavilyPool.hasKeys()) return [];
  const refused = searchQuota.usedUp("Tavily") ?? videoSearchesRefused(noun);
  if (refused) {
    console.warn(`[Search] No fact-checkers' sites search for the ${noun}: ${refused}`);
    return [];
  }
  const startedAt = Date.now();
  const outcome = await runTavilySearch(query, TAVILY_RESULTS_REQUESTED, startedAt + Math.min(SEARCH_TIMEOUT_MS, timeoutMs), new AbortController().signal, {
    includeDomains: FACT_CHECK_DOMAINS,
  });
  if (outcome.error && outcome.results.length === 0) {
    console.warn(`[Search] Fact-checkers' sites search for the ${noun} failed (${outcome.error}) after ${((Date.now() - startedAt) / 1000).toFixed(1)}s.`);
    return [];
  }
  const results = mergeSearchResults(outcome.results, [], outcome.results.length);
  console.log(`[Search] Fact-checkers' sites search for the ${noun} returned ${results.length} result(s) for "${clipText(query, 100)}": ${results.map((r) => r.url).join(" | ") || "none"}`);
  return results;
}

/**
 * Tavily search limited to one fact-checker's site (Tavily's include_domains, one credit for a
 * basic search like any other: https://docs.tavily.com/documentation/api-reference/endpoint/search),
 * for a fact-check card's rated claim when its fact-checker is on the list (see
 * factCheckerDomain). Tavily only; every result, duplicates dropped, in Tavily's order. An empty
 * list when there is no Tavily key, this month's limit is reached, or the call fails.
 */
async function runTavilySiteSearch(query: string, domains: string | string[], timeoutMs: number): Promise<any[]> {
  if (!tavilyPool.hasKeys()) return [];
  const domain = Array.isArray(domains) ? domains.join(", ") : domains;
  const usedUp = searchQuota.usedUp("Tavily");
  if (usedUp) {
    console.warn(`[Search] No search of ${domain}: ${usedUp}.`);
    return [];
  }
  const startedAt = Date.now();
  const outcome = await runTavilySearch(query, TAVILY_RESULTS_REQUESTED, startedAt + Math.min(SEARCH_TIMEOUT_MS, timeoutMs), new AbortController().signal, {
    includeDomains: Array.isArray(domains) ? domains : [domains],
  });
  if (outcome.error && outcome.results.length === 0) {
    console.warn(`[Search] Search of ${domain} failed (${outcome.error}) after ${((Date.now() - startedAt) / 1000).toFixed(1)}s.`);
    return [];
  }
  const results = mergeSearchResults(outcome.results, [], outcome.results.length);
  console.log(`[Search] Search of ${domain} returned ${results.length} result(s) for "${clipText(query, 80)}": ${results.map((r) => r.url).join(" | ") || "none"}`);
  return results;
}

// ==============================================================================
// 3.0 READING A TOP SOURCE'S PAGE
// ==============================================================================

// Up to PAGE_READ_MAX_PAGES sources the model is shown are read from their own pages: those about
// the claim (see isAboutClaim in verifyClaimCascade), fact-checkers first, then news,
// whatever the length of their snippets (see pickPagesToRead in server/sourceOrder.ts). The
// page's sentences that match the claim (see server/pageExcerpt.ts) are added to what the model
// is shown of the source.
const PAGE_READ_MAX_PAGES = 2;
const PAGE_READ_TIMEOUT_MS = 4_000;
// Bytes of a page read at most; the rest is not downloaded
const PAGE_READ_MAX_BYTES = 1024 * 1024;
// Characters of matching sentences kept from a page
const PAGE_EXCERPT_MAX_CHARS = 600;

// Up to PAGE_READ_MAX_BYTES of a page's HTML, through safeFetch (a search result's URL is not ours)
// A page read through the evaluation tape (see runTavilySearch)
function readPageHtml(url: string, timeoutMs: number): Promise<{ html: string; bytes: number; cut: boolean } | { error: string }> {
  return taped(`page|${url}`, () => readPageHtmlLive(url, timeoutMs), () => ({ error: "not on the replay tape" }));
}

async function readPageHtmlLive(url: string, timeoutMs: number): Promise<{ html: string; bytes: number; cut: boolean } | { error: string }> {
  if (timeoutMs <= 0) return { error: "no time left" };
  try {
    const resp = await safeFetch(url, { headers: BROWSER_PAGE_HEADERS, signal: AbortSignal.timeout(timeoutMs) });
    if (!resp.ok || !resp.body) {
      await resp.body?.cancel().catch(() => {});
      return { error: `HTTP ${resp.status}` };
    }
    const type = (resp.headers.get("content-type") || "").toLowerCase();
    if (type && !/html|xml/.test(type)) {
      await resp.body.cancel().catch(() => {});
      return { error: `not a web page (${type.split(";")[0]})` };
    }
    const chunks: Buffer[] = [];
    let bytes = 0;
    let cut = false;
    const reader = resp.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(Buffer.from(value));
      bytes += value.byteLength;
      if (bytes >= PAGE_READ_MAX_BYTES) {
        cut = true;
        await reader.cancel().catch(() => {});
        break;
      }
    }
    return { html: Buffer.concat(chunks).subarray(0, PAGE_READ_MAX_BYTES).toString("utf8"), bytes: Math.min(bytes, PAGE_READ_MAX_BYTES), cut };
  } catch (err: any) {
    return {
      error:
        err?.name === "TimeoutError"
          ? `timed out after ${(timeoutMs / 1000).toFixed(1)}s`
          : [err?.cause?.code, err?.cause?.message || err?.message].filter(Boolean).join(": ") || "fetch error",
    };
  }
}

/**
 * Reads the pages of up to PAGE_READ_MAX_PAGES sources (see pickPagesToRead), at the same time,
 * and sets `page_excerpt` on each source whose page has matching sentences. A source whose page
 * cannot be read, or has none, keeps its snippet alone. Every read is logged.
 */
async function addPageExcerpts(
  sources: any[],
  claim: string,
  relevance: RelevanceTerms | null,
  isAboutClaim: (source: any) => boolean,
  deadlineAt: number
): Promise<void> {
  const toRead = pickPagesToRead(sources, (s) => sourceTypeOf(s), isAboutClaim, PAGE_READ_MAX_PAGES);
  const candidates = sources.filter((s) => ["fact-checker", "news"].includes(sourceTypeOf(s)));
  if (candidates.length > 0 && toRead.length === 0) {
    console.log(`[Search] No page read: none of the ${candidates.length} fact-checker or news source(s) passes the relevance check or quotes the post.`);
  }
  await Promise.all(
    toRead.map(async (source) => {
      const startedAt = Date.now();
      const read = await readPageHtml(String(source.url), Math.min(PAGE_READ_TIMEOUT_MS, deadlineAt - Date.now()));
      const took = `${((Date.now() - startedAt) / 1000).toFixed(1)}s`;
      const why = `${sourceTypeOf(source)}, [${sources.indexOf(source) + 1}], ${source.retrieved_via === "serpapi" ? "SerpAPI" : "Tavily"} snippet of ${String(source.snippet ?? "").length} chars`;
      if ("error" in read) {
        console.warn(`[Search] Page read failed for ${source.url} (${why}): ${read.error} after ${took}; its snippet is used alone.`);
        return;
      }
      const excerpt = matchingExcerpt(read.html, claim, relevance, String(source.snippet ?? ""), PAGE_EXCERPT_MAX_CHARS);
      if (excerpt) source.page_excerpt = excerpt;
      // The page's own date, for a result its search gave none (see the time-match rule)
      if (!source.date) {
        const found = pageDate(read.html, String(source.url));
        if (found) source.date = found.day;
      }
      notePageImage(source, read.html);
      // The videos and posts the page embeds or links, for the media rule (see carriesPostMedia)
      source.page_media_ids = mediaIdsInHtml(read.html);
      console.log(
        `[Search] Page read for ${source.url} (${why}): ${Math.round(read.bytes / 1024)} KB${read.cut ? " (cut at the limit)" : ""} in ${took}, ` +
          (excerpt ? `${excerpt.length} chars of matching sentences added: "${clipText(excerpt, 160)}"` : "no sentence matches the claim; its snippet is used alone")
      );
    })
  );
}

// A source's preview image (see server/sourceImages.ts) is fetched like a page, with the page
// reads' browser headers, and resized by ffmpeg one image at a time, told the image's kind (from
// its checked signature) so ffmpeg never guesses the format
const SOURCE_IMAGE_DEMUXERS: Record<ImageKind, string> = { jpeg: "jpeg_pipe", png: "png_pipe", webp: "webp_pipe" };
let sourceImageQueue: Promise<unknown> = Promise.resolve();
const sourceImageDeps: SourceImageDeps = {
  fetch: (url, options) =>
    safeFetch(url, {
      ...options,
      headers: { "User-Agent": BROWSER_PAGE_HEADERS["User-Agent"], "Accept-Language": BROWSER_PAGE_HEADERS["Accept-Language"], Accept: options.headers.accept },
    }),
  thumbnail: (image, kind, width) => {
    const run = sourceImageQueue.then(() => makeThumbnail(FFMPEG_BIN, image, [...FFMPEG_THREAD_ARGS, "-f", SOURCE_IMAGE_DEMUXERS[kind]], width));
    sourceImageQueue = run.catch(() => {});
    return run;
  },
};

// ==============================================================================
// 3.1 SOURCE TYPES
// ==============================================================================

// Every source is given a type from its address, using the fixed lists in server/sourceType.ts.
// It is a label derived from the URL, not a judgement of the article.

// A search result's type: from its domain, except that a result of Tavily's news search whose
// domain is on no list counts as "news"
function sourceTypeOf(source: { url?: unknown; news_search?: unknown }, fromFactCheckApi: boolean = false): SourceType {
  const type = classifySourceType(source.url, fromFactCheckApi);
  return type === "other" && source.news_search === true ? "news" : type;
}

// A result of a search after the first one (news, Hindi or "fact check", mainstream fallback).
// The first search, a second reading's search and the English search of a Devanagari claim
// all run at the start, and count as the first search. (The caption search's results are not
// put in order with the others: they are added on top, see CAPTION_SEARCH_MAX_ADDED.)
const isExtraSearchResult = (source: { id?: unknown }) => /-(n|b|m)$/.test(String(source.id ?? ""));
// Results of the mainstream fallback added on top of what the other searches kept (see
// assembleSources in server/sourceOrder.ts), so a model sees up to 6 + 2 sources
const MAINSTREAM_FALLBACK_MAX_ADDED = 2;

// ==============================================================================
// 3.2 PUBLISHED FACT-CHECKS (Google Fact Check Tools API)
// ==============================================================================

const GOOGLE_FACTCHECK_API_KEY = (process.env.GOOGLE_FACTCHECK_API_KEY || "").trim().replace(/^["']|["']$/g, "");
const FACTCHECK_TIMEOUT_MS = 10_000;
const FACTCHECK_MAX_RESULTS = 10;
const FACTCHECK_MAX_QUERY_CHARS = 500;

// One published fact-check article, exactly as the API returned it (missing fields are null)
export interface PublishedFactCheck {
  publisher: string | null;
  publisher_site: string | null;
  title: string | null;
  url: string;
  textual_rating: string | null;
  review_date: string | null;
  // The claim the publisher reviewed, which may differ from the claim submitted here
  claim_text: string | null;
  claimant: string | null;
  claim_date: string | null;
  language: string | null;
  // Where an entry of "Other fact-checks" came from, when not the Fact Check API, and what the report says of it
  found_by?: string;
  note?: string;
}

export interface FactCheckLookup {
  // found / none_found: the API answered. Every other status means no answer exists.
  status: "found" | "none_found" | "not_configured" | "skipped_no_claim_text" | "error" | "not_run";
  query: string | null;
  error: string | null;
  items: PublishedFactCheck[];
  // Each query sent (see server/factCheckQuery.ts), with how many entries it returned
  lookups?: Array<{ query: string; hits: number; error: string | null }>;
}

/**
 * Searches Google's Fact Check Tools API for published fact-checks matching the claim text.
 * Returns only entries the API returned. A failed or skipped lookup is reported as such,
 * never as "none found".
 */
// A Fact Check API lookup through the evaluation tape (see runTavilySearch)
function lookupPublishedFactChecks(claimText: string, timeoutMs: number): Promise<FactCheckLookup> {
  return taped(`factcheck|${normalizeQuery(claimText)}`, () => lookupPublishedFactChecksLive(claimText, timeoutMs), () => ({
    status: "error" as const,
    query: claimText,
    error: "not on the replay tape",
    items: [],
  }));
}

async function lookupPublishedFactChecksLive(claimText: string, timeoutMs: number): Promise<FactCheckLookup> {
  if (!GOOGLE_FACTCHECK_API_KEY) {
    return { status: "not_configured", query: null, error: null, items: [] };
  }
  const query = claimText.trim().slice(0, FACTCHECK_MAX_QUERY_CHARS);
  if (query.length <= 3) {
    return { status: "skipped_no_claim_text", query: null, error: null, items: [] };
  }
  if (timeoutMs <= 0) {
    return { status: "error", query, error: "The verification time budget ran out before the lookup", items: [] };
  }

  const text = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
  try {
    const url = new URL("https://factchecktools.googleapis.com/v1alpha1/claims:search");
    url.searchParams.set("query", query);
    url.searchParams.set("pageSize", String(FACTCHECK_MAX_RESULTS));

    // The key travels in a header, so it never appears in a URL that could end up in a log
    const resp = await fetch(url.toString(), {
      headers: { "X-Goog-Api-Key": GOOGLE_FACTCHECK_API_KEY, Accept: "application/json" },
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!resp.ok) {
      const detail = (await describeLlmHttpError(resp)).split(GOOGLE_FACTCHECK_API_KEY).join("[key]");
      console.warn(`[FactCheck] Lookup failed: ${detail}`);
      // The response carries the status only: the upstream message stays in the log
      return { status: "error", query, error: `HTTP ${resp.status}`, items: [] };
    }

    const data = await resp.json();
    const claims: any[] = Array.isArray(data?.claims) ? data.claims : [];
    const items: PublishedFactCheck[] = [];
    // Position in `items` of each review already listed, by normalized URL
    const seenUrls = new Map<string, number>();

    collect: for (const claim of claims) {
      const reviews: any[] = Array.isArray(claim?.claimReview) ? claim.claimReview : [];
      for (const review of reviews) {
        const reviewUrl = text(review?.url);
        if (!reviewUrl || !/^https?:\/\//i.test(reviewUrl)) continue;
        const reviewKey = urlKey(reviewUrl) || reviewUrl;
        const listedAt = seenUrls.get(reviewKey);
        // The same review again: only a more canonical URL (not an AMP or mobile copy) replaces it
        if (listedAt !== undefined && urlVariantRank(reviewUrl) >= urlVariantRank(items[listedAt].url)) continue;
        const item: PublishedFactCheck = {
          publisher: text(review?.publisher?.name) ?? text(review?.publisher?.site),
          publisher_site: text(review?.publisher?.site),
          title: text(review?.title),
          url: reviewUrl,
          textual_rating: text(review?.textualRating),
          review_date: text(review?.reviewDate),
          claim_text: text(claim?.text),
          claimant: text(claim?.claimant),
          claim_date: text(claim?.claimDate),
          language: text(review?.languageCode),
        };
        if (listedAt !== undefined) {
          items[listedAt] = item;
          continue;
        }
        seenUrls.set(reviewKey, items.length);
        items.push(item);
        if (items.length >= FACTCHECK_MAX_RESULTS) break collect;
      }
    }

    console.log(`[FactCheck] ${items.length} published fact-check(s) returned for "${query}".`);
    return { status: items.length > 0 ? "found" : "none_found", query, error: null, items };
  } catch (err: any) {
    const detail = describeLlmError(err, timeoutMs);
    console.warn(`[FactCheck] Lookup failed: ${detail}`);
    return { status: "error", query, error: detail, items: [] };
  }
}

/**
 * The Fact Check API asked with each query at the same time (the written query, and a post's
 * own words), as one lookup: the lists alternate, first query leading, each review listed once,
 * up to FACTCHECK_MAX_RESULTS. Found when any list has an entry; otherwise an error when any
 * lookup failed (whether a fact-check exists is then not known); otherwise as the first lookup.
 */
async function lookupPublishedFactChecksFor(queries: string[], timeoutMs: number): Promise<FactCheckLookup> {
  const distinct = queries.map((q) => q.trim()).filter((q, i, all) => q && all.findIndex((other) => other.toLowerCase() === q.toLowerCase()) === i);
  const lookups = await Promise.all((distinct.length > 0 ? distinct : [""]).map((q) => lookupPublishedFactChecks(q, timeoutMs)));
  const sent = lookups.filter((l) => l.query).map((l) => ({ query: l.query as string, hits: l.items.length, error: l.error }));
  if (sent.length > 0) {
    console.log(`[FactCheck] Queries sent: ${sent.map((l, i) => `${i + 1}) "${l.query}" (${l.error ? `failed: ${l.error}` : `${l.hits} hit(s)`})`).join(" ")}`);
  }
  if (lookups.length === 1) return { ...lookups[0], lookups: sent };
  const items: PublishedFactCheck[] = [];
  for (let i = 0; i < Math.max(...lookups.map((l) => l.items.length)); i++) {
    for (const lookup of lookups) {
      const item = lookup.items[i];
      if (item && !items.some((kept) => urlKey(kept.url) === urlKey(item.url)) && items.length < FACTCHECK_MAX_RESULTS) items.push(item);
    }
  }
  const asked = lookups.filter((l) => l.query);
  const failed = lookups.filter((l) => l.status === "error");
  const status: FactCheckLookup["status"] =
    items.length > 0 ? "found" : failed.length > 0 ? "error" : lookups.some((l) => l.status === "none_found") ? "none_found" : lookups[0].status;
  if (asked.length > 1) console.log(`[FactCheck] ${items.length} published fact-check(s) from ${asked.length} lookups.`);
  return {
    status,
    query: asked.map((l) => l.query).join(" | ") || null,
    error: failed.map((l) => l.error).filter(Boolean).join("; ") || null,
    items,
    lookups: sent,
  };
}

// ==============================================================================
// 3.5 HARD FORENSIC SENSOR TELEMETRY (Sightengine)
// ==============================================================================

const SIGHTENGINE_API_USER = process.env.SIGHTENGINE_API_USER?.trim() || "";
const SIGHTENGINE_API_SECRET = process.env.SIGHTENGINE_API_SECRET?.trim() || "";

// Statuses for a sensor that produced no measurement. None of them ever carries a score.
const SENSOR_NOT_APPLICABLE = "N/A - Text Claim";
const SENSOR_NOT_CHECKED = "Not checked (no API key)";
const SENSOR_ERROR = "Not checked (sensor error)";
const SENSOR_UNAVAILABLE = "Not checked (sensor unavailable)";
const SENSOR_QUOTA_REACHED = SIGHTENGINE_LIMIT_STATUS;
const SENSOR_TURNED_OFF = "Not checked (Sightengine is turned off on this server)";

// Locate a media tool: explicit env override first, then the directories on PATH
function resolveBinary(name: string, envVar: string): string | null {
  const override = process.env[envVar]?.trim();
  const exe = process.platform === "win32" ? `${name}.exe` : name;
  const candidates = override
    ? [override]
    : (process.env.PATH || "").split(path.delimiter).filter(Boolean).map((dir) => path.join(dir, exe));
  for (const candidate of candidates) {
    try {
      if (fs.statSync(candidate).isFile()) {
        fs.accessSync(candidate, fs.constants.X_OK);
        return candidate;
      }
    } catch {}
  }
  if (override) console.warn(`[Media] ${envVar}="${override}" is not an executable file.`);
  return null;
}

const FFMPEG_BIN = resolveBinary("ffmpeg", "FFMPEG_PATH");

/**
 * Logs a response's size, and takes data URLs out of any response while it is over
 * RESPONSE_MAX_BYTES (see capResponseMedia), saying what was taken out.
 */
function guardResponseSize<T extends Record<string, any>>(result: T): T {
  const bytes = responseBytes(result);
  if (bytes > RESPONSE_MAX_BYTES) {
    const removed = capResponseMedia(result);
    console.warn(`[Response] ${bytes} bytes, over the ${RESPONSE_MAX_BYTES} limit; taken out: ${removed.join(", ") || "nothing"}; now ${responseBytes(result)} bytes.`);
  } else {
    console.log(`[Response] ${bytes} bytes (limit ${RESPONSE_MAX_BYTES}).`);
  }
  return result;
}

// A frame as a small JPEG thumbnail data URL for the response; undefined when none could be made
async function frameThumbnailUrl(frame: Buffer): Promise<string | undefined> {
  const thumbnail = await makeThumbnail(FFMPEG_BIN, frame, FFMPEG_THREAD_ARGS);
  return thumbnail ? jpegDataUrl(thumbnail) : undefined;
}
const FFPROBE_BIN = resolveBinary("ffprobe", "FFPROBE_PATH");
console.log(`[Media] ffmpeg: ${FFMPEG_BIN || "not found"} | ffprobe: ${FFPROBE_BIN || "not found"}`);

export interface TemporalBreakdownItem {
  timestamp: string;
  ai_generated: number;
  deepfake: number | null;
  frame_url?: string;
}

export interface VisualForensicsResult {
  // true only when Sightengine returned at least one score for this media
  checked: boolean;
  ai_generated_score: number | null;
  deepfake_score: number | null;
  manipulation_status: string;
  detail?: string;
  frames_analyzed: number | null;
  peak_ai_percent: number | null;
  detected_timestamps: string[];
  temporal_breakdown: TemporalBreakdownItem[];
  raw_response?: any;
  // How many check.json calls were made for this request, and the operations Sightengine
  // reported for them (null when it reported none)
  sightengine_checks?: number;
  sightengine_operations?: number | null;
}

export interface MediaProbe {
  duration_seconds: number | null;
  fps: number | null;
  resolution: string | null;
  codec: string | null;
  has_audio: boolean | null;
  // The first audio stream's codec, as ffprobe names it ("aac"); null without audio
  audio_codec?: string | null;
  // The file's metadata tags, for the report only: never put in a prompt or a verdict rule
  tags?: FileTags | null;
}

function visualNotMeasured(status: string, extra: Partial<VisualForensicsResult> = {}): VisualForensicsResult {
  return {
    checked: false,
    ai_generated_score: null,
    deepfake_score: null,
    manipulation_status: status,
    frames_analyzed: null,
    peak_ai_percent: null,
    detected_timestamps: [],
    temporal_breakdown: [],
    ...extra,
  };
}

// Sightengine reports each score as a 0..1 float; a missing field means that model returned nothing
function sightengineScores(item: any): { ai: number | null; deepfake: number | null } {
  const ai = typeof item?.type?.ai_generated === "number" ? Math.round(item.type.ai_generated * 100) : null;
  const rawDf =
    typeof item?.type?.deepfake === "number"
      ? item.type.deepfake
      : typeof item?.faces?.[0]?.features?.deepfake === "number"
      ? item.faces[0].features.deepfake
      : null;
  return { ai, deepfake: rawDf === null ? null : Math.round(rawDf * 100) };
}

function isLikelyVideoUrl(url?: string | null): boolean {
  if (!url) return false;
  return (
    /\.(mp4|webm|mov|m3u8)(\?.*)?$/i.test(url) ||
    url.includes("video.twimg.com") ||
    url.includes("amplify_video") ||
    url.includes("/stream-proxy") ||
    url.includes("tiktok.com") ||
    url.includes("youtube.com") ||
    url.includes("youtu.be")
  );
}

// ffmpeg input options for `input`: an http URL here is always the address of the media relay
// (see withMediaRelay), never a URL from a user; anything else is a file on disk
function ffmpegInputArgs(input: string): string[] {
  return /^https?:\/\//i.test(input) ? FFMPEG_RELAY_INPUT_ARGS : FFMPEG_FILE_INPUT_ARGS;
}

// `videoUrl` is the media relay's URL for a linked video, or the path of an uploaded file on disk
async function extractFrameWithFfmpeg(videoUrl: string, seconds: number, outDir: string = os.tmpdir(), signal?: AbortSignal): Promise<Buffer | null> {
  if (!FFMPEG_BIN) return null;
  const tmpFile = path.join(outDir, `truth_frame_${Date.now()}_${Math.random().toString(36).slice(2)}.jpg`);
  try {
    await execFileAsync(FFMPEG_BIN, [
      "-v", "error",
      "-ss", String(seconds),
      ...ffmpegInputArgs(videoUrl),
      ...FFMPEG_THREAD_ARGS,
      "-i", videoUrl,
      "-frames:v", "1",
      "-q:v", "2",
      tmpFile,
      "-y"
    ], { timeout: FRAME_CUT_TIMEOUT_MS, signal });

    if (fs.existsSync(tmpFile)) {
      const buf = await fs.promises.readFile(tmpFile);
      try { await fs.promises.unlink(tmpFile); } catch {}
      return buf;
    }
  } catch (e: any) {
    if (fs.existsSync(tmpFile)) {
      try { await fs.promises.unlink(tmpFile); } catch {}
    }
    // Killed at the time limit, ffmpeg wrote no error of its own: say so rather than quote the command
    const why = e?.killed ? `ffmpeg did not finish within ${FRAME_CUT_TIMEOUT_MS / 1000} s and was stopped` : clipText(String(e?.stderr || e?.message || e).trim(), 200);
    console.warn(`[Forensics: ffmpeg] Frame extraction failed at ${seconds}s: ${why}`);
  }
  return null;
}

function parseFrameRate(rate?: string): number | null {
  if (!rate) return null;
  const [num, den] = rate.split("/").map(Number);
  const fps = den ? num / den : num;
  return Number.isFinite(fps) && fps > 0 ? Number(fps.toFixed(2)) : null;
}

/**
 * Reads the real container/stream metadata of a video file with ffprobe.
 * Returns null when ffprobe is not installed or cannot read the file.
 */
async function probeVideoFile(filePath: string): Promise<MediaProbe | null> {
  if (!FFPROBE_BIN) {
    console.log("[Media] ffprobe not found; uploaded video metadata left unmeasured.");
    return null;
  }
  try {
    const { stdout } = await execFileAsync(
      FFPROBE_BIN,
      ["-v", "error", ...ffmpegInputArgs(filePath), "-print_format", "json", "-show_format", "-show_streams", filePath],
      { timeout: 8000, maxBuffer: 4 * 1024 * 1024 }
    );
    const info = JSON.parse(stdout);
    const streams: any[] = Array.isArray(info.streams) ? info.streams : [];
    const video = streams.find((s) => s.codec_type === "video" && s.disposition?.attached_pic !== 1);
    if (!video) {
      console.warn("[Media] ffprobe found no video stream in the uploaded file.");
      return null;
    }
    const duration = Number(info.format?.duration ?? video.duration);
    return {
      duration_seconds: Number.isFinite(duration) && duration > 0 ? Number(duration.toFixed(2)) : null,
      fps: parseFrameRate(video.avg_frame_rate) ?? parseFrameRate(video.r_frame_rate),
      resolution: video.width && video.height ? `${video.width}x${video.height}` : null,
      codec: typeof video.codec_name === "string" ? video.codec_name : null,
      has_audio: streams.some((s) => s.codec_type === "audio"),
      audio_codec: streams.find((s) => s.codec_type === "audio")?.codec_name ?? null,
      tags: fileTagsFromProbe(info),
    };
  } catch (e: any) {
    console.warn(`[Media] ffprobe failed on the uploaded video: ${e.message}`);
    return null;
  }
}

/** An uploaded audio file's length and audio codec, read by ffprobe; null when it cannot be read */
async function probeAudioFile(filePath: string): Promise<{ duration_seconds: number | null; has_audio: boolean; audio_codec: string | null } | null> {
  if (!FFPROBE_BIN) {
    console.log("[Media] ffprobe not found; the audio file's length is not known.");
    return null;
  }
  try {
    const { stdout } = await execFileAsync(
      FFPROBE_BIN,
      ["-v", "error", ...FFMPEG_AUDIO_FILE_INPUT_ARGS, "-print_format", "json", "-show_format", "-show_streams", filePath],
      { timeout: 8000, maxBuffer: 4 * 1024 * 1024 }
    );
    const info = JSON.parse(stdout);
    const streams: any[] = Array.isArray(info.streams) ? info.streams : [];
    const audio = streams.find((s) => s.codec_type === "audio");
    const duration = Number(info.format?.duration ?? audio?.duration);
    return {
      duration_seconds: Number.isFinite(duration) && duration > 0 ? Number(duration.toFixed(2)) : null,
      has_audio: Boolean(audio),
      audio_codec: typeof audio?.codec_name === "string" ? audio.codec_name : null,
    };
  } catch (e: any) {
    console.warn(`[Media] ffprobe failed on the uploaded audio file: ${e.message}`);
    return null;
  }
}

/**
 * An uploaded audio file's metadata tags, read by ffprobe from a temp file that is removed at
 * once; null when ffprobe is missing or cannot read it. For the report only.
 */
async function readAudioFileTags(buffer: Buffer, extension: string): Promise<FileTags | null> {
  if (!FFPROBE_BIN) return null;
  try {
    return await withTempDir(async (dir) => {
      const filePath = path.join(dir, `tags${extension}`);
      await fs.promises.writeFile(filePath, buffer);
      const { stdout } = await execFileAsync(
        FFPROBE_BIN!,
        ["-v", "error", ...FFMPEG_AUDIO_FILE_INPUT_ARGS, "-print_format", "json", "-show_format", "-show_streams", filePath],
        { timeout: 8000, maxBuffer: 4 * 1024 * 1024 }
      );
      return fileTagsFromProbe(JSON.parse(stdout));
    });
  } catch (e: any) {
    console.warn(`[Media] ffprobe could not read the uploaded audio file's tags: ${clipText(String(e?.message || e), 160)}`);
    return null;
  }
}

// A plain reason for an HTTP status that means the sensor cannot be used with this server's
// account at all (key refused, no credits, access denied), or null for any other status.
// Such a sensor is reported as unavailable, not as a sensor error.
function sensorUnavailableReason(service: string, status: number): string | null {
  if (status === 401) return `${service} did not accept this server's API key (HTTP 401).`;
  if (status === 402) return `${service} reports that this server's account has no credits left (HTTP 402).`;
  if (status === 403) return `${service} refused access for this server's account (HTTP 403).`;
  return null;
}

function describeSensorError(err: any): string {
  if (err?.name === "TimeoutError" || err?.name === "AbortError") return "Request timed out";
  return String(err?.message || err).replace(/\s+/g, " ").slice(0, 120);
}

// ==============================================================================
// 3.6 SIGHTENGINE CHECKS (UPLOADED AND LINKED MEDIA) AND LOCAL METADATA
// ==============================================================================

// Sightengine counts usage in operations. Its FAQ ("What is an operation?") prices the genai
// and deepfake models at 5 operations each per image, so one check.json call with both is
// documented as 10, and a video costs that once per frame checked. The free plan allows 2,000
// operations a month, 500 a day and 1 request a second. An image is documented as 10
// operations and, at the default of 2 frames, a video as 20.
// The count logged and returned for a request is the one Sightengine itself reports. This
// server keeps no running total: other servers on the same account spend from the same
// allowance, and only Sightengine sees all of it (see sightengineLimitUntil).
const SIGHTENGINE_CHECK_URL = "https://api.sightengine.com/1.0/check.json";
const SIGHTENGINE_MODELS = "genai,deepfake";
const SIGHTENGINE_DOCUMENTED_OPS_PER_CHECK = 10;
// Frames of a video checked, spread across it, taken from the frames cut for the answering model
const SIGHTENGINE_MAX_VIDEO_FRAMES = Math.min(10, envMs("SIGHTENGINE_MAX_VIDEO_FRAMES", 2));
// After Sightengine answers that a usage limit is reached, it is not called again for this long
const SIGHTENGINE_LIMIT_COOLDOWN_MS = 60 * 60_000;
// SIGHTENGINE_DISABLED turns Sightengine off on this server even when its keys are set, so a
// local or evaluation server does not spend the live site's allowance
const SIGHTENGINE_DISABLED = /^(1|true|yes|on)$/i.test(String(process.env.SIGHTENGINE_DISABLED ?? "").trim());
// Calls are spaced out to stay under the free plan's 1 request a second
const SIGHTENGINE_MIN_INTERVAL_MS = 1100;
const SIGHTENGINE_CALL_TIMEOUT_MS = 15_000;
// Sightengine's advice after an HTTP 429 is to wait 4 seconds before trying again
const SIGHTENGINE_THROTTLE_RETRY_MS = 4_000;
// Longest the checks on one piece of media may take, so the model tiers keep most of the time budget
const MEDIA_SENSOR_BUDGET_MS = 45_000;
// A linked image is downloaded to be checked; same size cap as an upload
const LINKED_IMAGE_MAX_BYTES = 25 * 1024 * 1024;
const LINKED_IMAGE_TIMEOUT_MS = 10_000;

// Settings for a server with little memory, such as a 512 MB instance. Unset, ffmpeg uses one
// thread and HEIC images are not decoded (both safe on 512 MB; see server/memorySettings.ts),
// while a video's frames are cut all at once. None of them changes a frame or a decoded image,
// only whether and how it is made.
// FFMPEG_THREADS: decoder threads per ffmpeg process; 0 leaves the count to ffmpeg, whose own
// choice follows the machine's core count, not the container's CPU share: one 4K HEVC frame
// took 640 MB with 8 threads and 203 MB with one, and came out byte for byte the same.
const FFMPEG_THREADS_SETTING = readFfmpegThreads(process.env.FFMPEG_THREADS);
const FFMPEG_THREADS = FFMPEG_THREADS_SETTING.value;
const FFMPEG_THREAD_ARGS = FFMPEG_THREADS > 0 ? ["-threads", String(FFMPEG_THREADS)] : [];
// VIDEO_FRAME_CONCURRENCY: how many of a video's sampled frames are cut at the same time, each by
// its own ffmpeg process (unset: all of them)
const VIDEO_FRAME_CONCURRENCY = envMs("VIDEO_FRAME_CONCURRENCY", 0);
// HEIC_MAX_DECODE_MEGAPIXELS: largest HEIC image decoded to JPEG (for Sightengine, which does not
// accept HEIC, or for a model), in megapixels; 0 (the default) decodes none, "any" sets no limit
// (null). The decoder needs about 30 MB per megapixel (12 MP took 440 MB) and keeps part of it
// afterwards. A larger image is reported as not checked; a model that accepts HEIC is still
// sent the file itself.
const HEIC_MAX_DECODE_SETTING = readHeicMaxDecodeMegapixels(process.env.HEIC_MAX_DECODE_MEGAPIXELS);
const HEIC_MAX_DECODE_MEGAPIXELS = HEIC_MAX_DECODE_SETTING.value;

/** Why a HEIC image of this size is not decoded on this server, or null when it may be. */
function heicDecodeRefusal(dimensions: { width: number; height: number } | null | undefined): string | null {
  if (HEIC_MAX_DECODE_MEGAPIXELS === null) return null;
  if (HEIC_MAX_DECODE_MEGAPIXELS === 0) return "This server does not decode HEIC images (HEIC_MAX_DECODE_MEGAPIXELS is 0), to keep its memory use down.";
  const limit = `This server decodes HEIC images of up to ${HEIC_MAX_DECODE_MEGAPIXELS} megapixels (HEIC_MAX_DECODE_MEGAPIXELS), to keep its memory use down`;
  if (!dimensions) return `${limit}, and this image's size could not be read.`;
  const megapixels = (dimensions.width * dimensions.height) / 1_000_000;
  if (megapixels <= HEIC_MAX_DECODE_MEGAPIXELS) return null;
  return `${limit}; this one is ${dimensions.width} x ${dimensions.height} px (${megapixels.toFixed(1)} megapixels).`;
}

// Runs fn on every item, at most `limit` at a time (all at once when limit is 0), and returns
// the results in the items' order
async function mapLimited<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  if (!(limit > 0) || limit >= items.length) return Promise.all(items.map(fn));
  const results: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: limit }, async () => {
      while (next < items.length) {
        const i = next++;
        results[i] = await fn(items[i]);
      }
    })
  );
  return results;
}

const SIGHTENGINE_KEYS_MISSING = "Sightengine keys are not set (SIGHTENGINE_API_USER and SIGHTENGINE_API_SECRET).";

// Why Sightengine is not called on this server at all, as a not-measured result; null when it may be
function sightengineOff(): VisualForensicsResult | null {
  if (SIGHTENGINE_DISABLED) {
    return visualNotMeasured(SENSOR_TURNED_OFF, { detail: "SIGHTENGINE_DISABLED is set on this server, so media is not sent to Sightengine." });
  }
  if (!SIGHTENGINE_API_USER || !SIGHTENGINE_API_SECRET) return visualNotMeasured(SENSOR_NOT_CHECKED, { detail: SIGHTENGINE_KEYS_MISSING });
  return null;
}

// Image formats sent to Sightengine as they are, keyed by the format read from the file's
// bytes. HEIC is not on Sightengine's list of accepted formats, so it is decoded first; a GIF
// is billed once per frame, so only its first frame is sent.
const SIGHTENGINE_DIRECT_TYPES: Record<string, string> = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  avif: "image/avif",
  bmp: "image/bmp",
  tiff: "image/tiff",
};
const HEIC_FORMATS = ["heic", "heif"];
const HEIC_JPEG_QUALITY = 0.95;

// What was read locally from an uploaded image. Nothing here leaves the server except as
// shown: GPS coordinates are never kept, only whether the file carries them.
export interface ImageMetadata {
  // Container format detected from the file's bytes, not from its name or MIME type
  format: string | null;
  dimensions: { width: number; height: number } | null;
  // read: the file was parsed for EXIF (any tag may still be absent). error: it could not be parsed.
  exif_status: "read" | "error";
  camera_make: string | null;
  camera_model: string | null;
  date_taken: string | null;
  // The program that wrote or last saved the file (EXIF Software), as written
  software: string | null;
  gps_present: boolean | null;
  error: string | null;
}

// EXIF text is written by whoever made or edited the file: keep it short and printable
function cleanMetadataText(value: unknown, maxChars: number): string | null {
  if (typeof value !== "string") return null;
  const clean = value.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
  return clean ? clean.slice(0, maxChars) : null;
}

// EXIF dates are "YYYY:MM:DD HH:MM:SS" in the camera's local time, with the zone in a
// separate optional tag. Reported as written, never converted to another zone.
function formatExifDate(raw: unknown, offset: unknown): string | null {
  const text = cleanMetadataText(raw, 40);
  if (!text) return null;
  const m = text.match(/^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/);
  if (!m) return text;
  // Cameras with no clock set write zeros
  if (m[1] === "0000") return null;
  const zone = cleanMetadataText(offset, 10);
  return `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}:${m[6]}${zone && /^[+-]\d{2}:\d{2}$/.test(zone) ? ` ${zone}` : " (no time zone recorded)"}`;
}

/**
 * Reads an image's pixel dimensions (image-size) and its EXIF camera make, model and date
 * taken (exifr), from the bytes in memory. For GPS only the presence of a position is
 * recorded; the coordinates are discarded here and never logged or returned.
 */
async function readImageMetadata(buffer: Buffer): Promise<ImageMetadata> {
  const meta: ImageMetadata = {
    format: null,
    dimensions: null,
    exif_status: "read",
    camera_make: null,
    camera_model: null,
    date_taken: null,
    software: null,
    gps_present: null,
    error: null,
  };
  try {
    const size = imageSize(buffer);
    meta.format = typeof size.type === "string" ? size.type : null;
    if (Number.isFinite(size.width) && Number.isFinite(size.height) && size.width > 0 && size.height > 0) {
      meta.dimensions = { width: size.width, height: size.height };
    }
  } catch (e: any) {
    console.warn(`[Media] Could not read the image's dimensions: ${describeSensorError(e)}`);
  }
  try {
    const tags = await exifr.parse(buffer, {
      pick: ["Make", "Model", "Software", "DateTimeOriginal", "CreateDate", "OffsetTimeOriginal", "GPSLatitude", "GPSLongitude"],
      reviveValues: false,
      translateValues: false,
    });
    meta.camera_make = cleanMetadataText(tags?.Make, 80);
    meta.camera_model = cleanMetadataText(tags?.Model, 80);
    meta.date_taken = formatExifDate(tags?.DateTimeOriginal ?? tags?.CreateDate, tags?.OffsetTimeOriginal);
    meta.software = cleanMetadataText(tags?.Software, 80);
    meta.gps_present = tags?.GPSLatitude != null || tags?.GPSLongitude != null;
  } catch (e: any) {
    meta.exif_status = "error";
    meta.error = describeSensorError(e);
    console.warn(`[Media] Could not read EXIF from the image: ${meta.error}`);
  }
  return meta;
}

// Removes temp directories and frames left by a run of the server that was killed mid-request
// (each request removes its own; this catches a crash). Only entries over an hour old.
/**
 * Decodes a HEIC / HEIF image with libheif (heic-convert) and re-encodes it as a high-quality
 * JPEG of the same pixel size. Returns null when the file cannot be decoded, or when the
 * decoded picture is not the size the file declares: a picture of another size is not sent.
 */
async function decodeHeicToJpeg(buffer: Buffer, expected: ImageMetadata["dimensions"]): Promise<Buffer | null> {
  try {
    const jpeg = Buffer.from(await heicConvert({ buffer, format: "JPEG", quality: HEIC_JPEG_QUALITY }));
    if (expected) {
      const got = imageSize(jpeg);
      // libheif applies the file's rotation, so a rotated photo comes out with its sides swapped
      const same = got.width === expected.width && got.height === expected.height;
      const rotated = got.width === expected.height && got.height === expected.width;
      if (!same && !rotated) {
        console.warn(`[Media] HEIC decoded to ${got.width}x${got.height}, expected ${expected.width}x${expected.height}; not using it.`);
        return null;
      }
    }
    return jpeg;
  } catch (e: any) {
    console.warn(`[Media] Could not decode the HEIC image: ${describeSensorError(e)}`);
    return null;
  }
}

/**
 * Converts the first frame of an image (a GIF, or a format read by neither Sightengine nor the
 * HEIC decoder) to JPEG with ffmpeg. Returns null when ffmpeg is missing, fails, or produces
 * a picture of a different size.
 */
async function convertFirstFrameToJpeg(buffer: Buffer, expected: ImageMetadata["dimensions"]): Promise<Buffer | null> {
  const ffmpeg = FFMPEG_BIN;
  if (!ffmpeg) return null;
  return withTempDir(async (dir) => {
    const source = path.join(dir, "upload");
    const target = path.join(dir, "converted.jpg");
    try {
      await fs.promises.writeFile(source, buffer);
      await execFileAsync(ffmpeg, ["-v", "error", "-protocol_whitelist", "file", ...FFMPEG_THREAD_ARGS, "-i", source, "-frames:v", "1", "-q:v", "2", "-y", target], { timeout: 10_000 });
      const jpeg = await fs.promises.readFile(target);
      if (expected) {
        // Chroma subsampling can round an odd side down by one pixel
        const got = imageSize(jpeg);
        const close = (a: number, b: number) => Math.abs(a - b) <= 1;
        if (!close(got.width, expected.width) || !close(got.height, expected.height)) {
          console.warn(`[Media] JPEG conversion gave ${got.width}x${got.height}, expected ${expected.width}x${expected.height}; not using it.`);
          return null;
        }
      }
      return jpeg;
    } catch (e: any) {
      console.warn(`[Media] Could not convert the image to JPEG: ${describeSensorError(e)}`);
      return null;
    }
  });
}

// Sightengine's own count is the only one that sees every server on the account, so this server
// keeps none of its own. When Sightengine answers that a usage limit is reached (the free plan
// allows 500 operations a day and 2,000 a month), it is not called again until this time. The
// pause is kept in memory: after a restart the first call finds out again.
let sightengineLimitUntil = 0;

function sightengineLimitDetail(): string {
  return (
    "Sightengine answered that this account's usage limit is reached (its free plan allows 500 operations a day and 2,000 a month). " +
    `It is not called again until ${new Date(sightengineLimitUntil).toISOString().slice(11, 16)} UTC.`
  );
}

// Whether a failed Sightengine response says a usage limit is reached, as opposed to the
// one-request-a-second throttle (a plain 429, retried once)
function isSightengineLimitError(body: any): boolean {
  return /usage[_ ]limit|limit (?:is )?reached|quota/i.test(`${body?.error?.type ?? ""} ${body?.error?.message ?? ""}`);
}

// Calls made to Sightengine for one request, and the operations it reported for them
interface SightengineUsage {
  checks: number;
  operations: number | null;
  unreported: number;
}

interface SightengineCheck {
  ai: number | null;
  deepfake: number | null;
  // Why there is no score at all; null when at least one score came back
  error: string | null;
  // true when Sightengine said a usage limit is reached, now or within the last hour
  quotaReached?: boolean;
  // true when Sightengine answered 401, 402 or 403: the account cannot be used at all, and
  // `error` is the plain reason (see sensorUnavailableReason)
  unavailable?: boolean;
}

let sightengineNextSlotAt = 0;
// Hands out start times at least SIGHTENGINE_MIN_INTERVAL_MS apart, across all requests
async function sightengineSlot(): Promise<void> {
  const now = Date.now();
  const startAt = Math.max(now, sightengineNextSlotAt);
  sightengineNextSlotAt = startAt + SIGHTENGINE_MIN_INTERVAL_MS;
  if (startAt > now) await new Promise((resolve) => setTimeout(resolve, startAt - now));
}

/**
 * Sends one image (a picture, or a frame of a video) to Sightengine's check.json as multipart
 * "media". Every Sightengine call goes through here, so each one is spaced from the last and
 * none is sent while Sightengine's usage limit is reached. Never throws: a failure comes back as `error`, with no score.
 */
async function sightengineCheckImage(
  image: Buffer,
  mime: string,
  name: string,
  deadlineAt: number,
  usage: SightengineUsage
): Promise<SightengineCheck> {
  const failed = (error: string): SightengineCheck => ({
    ai: null,
    deepfake: null,
    // Sightengine does not echo credentials, but nothing it sends back should be able to leak them
    error: error.split(SIGHTENGINE_API_SECRET).join("[secret]").split(SIGHTENGINE_API_USER).join("[user]").replace(/\s+/g, " ").slice(0, 320),
  });

  for (let attempt = 1; ; attempt++) {
    if (Date.now() < sightengineLimitUntil) return { ...failed(sightengineLimitDetail()), quotaReached: true };
    try {
      await sightengineSlot();
      const timeoutMs = Math.min(SIGHTENGINE_CALL_TIMEOUT_MS, deadlineAt - Date.now());
      if (timeoutMs <= 0) return failed("Ran out of time before this check could be sent");

      const form = new FormData();
      form.append("media", new Blob([image], { type: mime }), name);
      form.append("models", SIGHTENGINE_MODELS);
      form.append("api_user", SIGHTENGINE_API_USER);
      form.append("api_secret", SIGHTENGINE_API_SECRET);

      usage.checks++;
      const resp = await fetch(SIGHTENGINE_CHECK_URL, { method: "POST", body: form, signal: AbortSignal.timeout(timeoutMs) });
      const body: any = await resp.json().catch(() => null);
      if (typeof body?.request?.operations === "number") {
        usage.operations = (usage.operations ?? 0) + body.request.operations;
      } else {
        usage.unreported++;
      }

      if (!resp.ok && isSightengineLimitError(body)) {
        sightengineLimitUntil = Date.now() + SIGHTENGINE_LIMIT_COOLDOWN_MS;
        console.warn(
          `[Sightengine] Usage limit reached: HTTP ${resp.status} (${String(body?.error?.message ?? body?.error?.type ?? "").replace(/\s+/g, " ").slice(0, 200)}). ` +
            `Not called again for ${SIGHTENGINE_LIMIT_COOLDOWN_MS / 60_000} minutes.`
        );
        return { ...failed(sightengineLimitDetail()), quotaReached: true };
      }
      if (resp.status === 429 && attempt === 1 && deadlineAt - Date.now() > SIGHTENGINE_THROTTLE_RETRY_MS + 2000) {
        console.warn(`[Sightengine] HTTP 429 (throttled); retrying once in ${SIGHTENGINE_THROTTLE_RETRY_MS / 1000}s.`);
        sightengineNextSlotAt = Date.now() + SIGHTENGINE_THROTTLE_RETRY_MS;
        continue;
      }
      if (!resp.ok || body?.status !== "success") {
        const why = body?.error
          ? `${body.error.type ?? "error"}: ${body.error.message ?? "no message"}`
          : "no error detail in the response";
        console.warn(`[Sightengine] Check failed: HTTP ${resp.status} (${String(why).replace(/\s+/g, " ").slice(0, 300)})`);
        const unavailable = sensorUnavailableReason("Sightengine", resp.status);
        if (unavailable) return { ...failed(unavailable), unavailable: true };
        // The response names the error type only: the upstream message stays in the log
        return failed(`Sightengine HTTP ${resp.status} (${typeof body?.error?.type === "string" ? body.error.type.slice(0, 60) : "error"})`);
      }
      const { ai, deepfake } = sightengineScores(body);
      return ai === null && deepfake === null
        ? failed("Sightengine answered without an AI-generated or deepfake score")
        : { ai, deepfake, error: null };
    } catch (err: any) {
      return failed(`Sightengine request failed (${describeSensorError(err)})`);
    }
  }
}

// Media to check: a file the user uploaded, or media a post or link points to
type MediaSource =
  // speech: for an uploaded video whose speech is to be checked (see runSpeechStage)
  | { kind: "upload"; buffer: Buffer; mime?: string; fileName?: string; isVideo: boolean; isAudio?: boolean; speech?: SpeechRequest }
  // download: the linked image's download, when it was already started for another use
  | {
      kind: "url";
      url: string;
      isVideo: boolean;
      durationSeconds?: number;
      download?: Promise<{ buffer: Buffer; mime: string } | { error: string }>;
      // For a linked video whose speech is to be checked (see runSpeechStage)
      speech?: SpeechRequest;
    };

interface MediaAnalysis {
  visual: VisualForensicsResult;
  // ffprobe output, uploaded videos only
  probe: MediaProbe | null;
  // Dimensions and EXIF, uploaded images only
  imageMetadata: ImageMetadata | null;
  // The frames ffmpeg cut from a video, in time order, whether or not Sightengine scored them
  videoFrames?: SampledFrame[];
  // An uploaded audio file's metadata tags (a video's are in `probe`); for the report only
  fileTags?: FileTags | null;
}

/**
 * Checks one image with Sightengine: an uploaded file's bytes, or the bytes downloaded from a
 * linked image. A format Sightengine does not take is converted first, and the result says so.
 */
async function checkImageBytes(buffer: Buffer, mime: string | undefined, deadlineAt: number, usage: SightengineUsage): Promise<MediaAnalysis> {
  const imageMetadata = await readImageMetadata(buffer);
  const done = (visual: VisualForensicsResult): MediaAnalysis => ({ visual, probe: null, imageMetadata });

  if (!imageMetadata.format && !mime?.startsWith("image/")) {
    return done(
      visualNotMeasured("Not checked (not an image or video)", {
        detail: `Sightengine checks images and video frames. This file's type is ${mime || "unknown"}.`,
      })
    );
  }
  const off = sightengineOff();
  if (off) return done(off);

  const format = imageMetadata.format ?? (mime === "image/jpeg" ? "jpg" : mime?.slice("image/".length) || "unknown");
  let toSend = buffer;
  let sendMime = SIGHTENGINE_DIRECT_TYPES[format];
  let note: string | undefined;
  if (!sendMime) {
    const label = format.toUpperCase();
    const isHeic = HEIC_FORMATS.includes(format);
    const refusal = isHeic ? heicDecodeRefusal(imageMetadata.dimensions) : null;
    if (refusal) {
      return done(
        visualNotMeasured("Not checked (HEIC not decoded on this server)", {
          detail: `Sightengine does not accept HEIC, so a HEIC image is decoded to JPEG first. ${refusal}`,
        })
      );
    }
    const jpeg = isHeic
      ? await decodeHeicToJpeg(buffer, imageMetadata.dimensions)
      : await convertFirstFrameToJpeg(buffer, imageMetadata.dimensions);
    if (!jpeg) {
      return done(
        visualNotMeasured("Not checked (image format not accepted)", {
          detail: isHeic
            ? "Sightengine does not accept HEIC, and this file could not be decoded at its original size."
            : `Sightengine is not sent ${label} files as they are, and ${FFMPEG_BIN ? "ffmpeg could not convert this one to JPEG" : "ffmpeg was not found to convert it to JPEG"}.`,
        })
      );
    }
    toSend = jpeg;
    sendMime = "image/jpeg";
    const size = imageMetadata.dimensions ? ` at its original ${imageMetadata.dimensions.width} x ${imageMetadata.dimensions.height} px` : "";
    note = isHeic
      ? `Sightengine does not accept HEIC, so the file was decoded with libheif${size} and sent as a JPEG (quality ${Math.round(HEIC_JPEG_QUALITY * 100)}). The scores are for that JPEG.`
      : format === "gif"
      ? "Only the first frame of the GIF was checked, converted to JPEG with ffmpeg (Sightengine bills a GIF once per frame)."
      : `The ${label} file was converted to JPEG with ffmpeg before the check, because ${label} is not on Sightengine's list of accepted formats.`;
  }

  // The original file name stays here: Sightengine is sent the bytes under a generic name
  const check = await sightengineCheckImage(toSend, sendMime, `image.${sendMime === "image/jpeg" ? "jpg" : format}`, deadlineAt, usage);
  if (check.quotaReached) return done(visualNotMeasured(SENSOR_QUOTA_REACHED, { detail: check.error ?? undefined }));
  if (check.unavailable) return done(visualNotMeasured(SENSOR_UNAVAILABLE, { detail: check.error ?? undefined }));
  if (check.error) return done(visualNotMeasured(SENSOR_ERROR, { detail: check.error }));

  return done({
    checked: true,
    ai_generated_score: check.ai,
    deepfake_score: check.deepfake,
    manipulation_status: visualSignalStatus(check.ai, check.deepfake),
    detail: note,
    frames_analyzed: 1,
    peak_ai_percent: check.ai,
    detected_timestamps: [],
    temporal_breakdown: [],
  });
}

// Fetches a linked image so it can be checked the same way as an upload
async function downloadLinkedImage(url: string, deadlineAt: number): Promise<{ buffer: Buffer; mime: string } | { error: string }> {
  const timeoutMs = Math.min(LINKED_IMAGE_TIMEOUT_MS, deadlineAt - Date.now());
  if (timeoutMs <= 0) return { error: "Ran out of time before the linked image could be downloaded" };
  try {
    const resp = await safeFetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36",
        Accept: "image/*,*/*;q=0.5",
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!resp.ok || !resp.body) return { error: `The linked image could not be downloaded (HTTP ${resp.status})` };
    const tooLarge = { error: `The linked image is larger than ${LINKED_IMAGE_MAX_BYTES / (1024 * 1024)} MB` };
    if (Number(resp.headers.get("content-length")) > LINKED_IMAGE_MAX_BYTES) return tooLarge;

    const chunks: Buffer[] = [];
    let total = 0;
    const reader = resp.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > LINKED_IMAGE_MAX_BYTES) {
        await reader.cancel().catch(() => {});
        return tooLarge;
      }
      chunks.push(Buffer.from(value));
    }
    return { buffer: Buffer.concat(chunks), mime: (resp.headers.get("content-type") || "").split(";")[0].trim().toLowerCase() };
  } catch (err: any) {
    return { error: `The linked image could not be downloaded (${describeSensorError(err)})` };
  }
}

// Longest side, in pixels, of a post's image as an answering model is sent it. A larger image
// is scaled down: at this size the text of a photographed document stays readable, and the
// request stays small.
const MODEL_IMAGE_MAX_SIDE = 1536;
// Largest image sent unscaled when it needs scaling but ffmpeg is not available
const MODEL_IMAGE_MAX_UNSCALED_BYTES = 4 * 1024 * 1024;
// Formats sent to a model as they are; any other is converted to JPEG first
const MODEL_IMAGE_TYPES: Record<string, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };

export interface ModelImage {
  buffer: Buffer;
  mime: string;
  width: number;
  height: number;
  // The downloaded image's size, when it was scaled down or converted
  original?: { width: number; height: number; format: string };
}

// The first frame of an image as a JPEG whose longest side is at most `maxSide`, made with
// ffmpeg. null when ffmpeg is missing or fails.
async function scaleImageWithFfmpeg(buffer: Buffer, landscape: boolean, maxSide: number): Promise<Buffer | null> {
  const ffmpeg = FFMPEG_BIN;
  if (!ffmpeg) return null;
  return withTempDir(async (dir) => {
    const source = path.join(dir, "image");
    const target = path.join(dir, "scaled.jpg");
    try {
      await fs.promises.writeFile(source, buffer);
      // "-2" keeps the aspect ratio, rounded to an even number of pixels
      const scale = landscape ? `scale='min(${maxSide},iw)':-2` : `scale=-2:'min(${maxSide},ih)'`;
      await execFileAsync(ffmpeg, ["-v", "error", "-protocol_whitelist", "file", ...FFMPEG_THREAD_ARGS, "-i", source, "-frames:v", "1", "-vf", scale, "-q:v", "3", "-y", target], { timeout: 10_000 });
      return await fs.promises.readFile(target);
    } catch (e: any) {
      console.warn(`[Media] Could not scale the image with ffmpeg: ${describeSensorError(e)}`);
      return null;
    }
  });
}

/**
 * A post's image as an answering model is sent it: a JPEG, PNG or WebP no larger than
 * MODEL_IMAGE_MAX_SIDE on its longest side. A larger image is scaled down and any other
 * format converted to JPEG (HEIC with libheif, the rest with ffmpeg). Without ffmpeg, an
 * image that needs scaling is sent as it is when it is small enough in bytes.
 */
async function prepareImageForModel(buffer: Buffer): Promise<ModelImage | { error: string }> {
  let format = "";
  let width = 0;
  let height = 0;
  try {
    const size = imageSize(buffer);
    format = typeof size.type === "string" ? size.type : "";
    width = size.width;
    height = size.height;
  } catch {}
  if (!format || !(width > 0) || !(height > 0)) return { error: "it is not an image whose size could be read" };

  const directMime = MODEL_IMAGE_TYPES[format];
  const tooLarge = Math.max(width, height) > MODEL_IMAGE_MAX_SIDE;
  if (directMime && !tooLarge) return { buffer, mime: directMime, width, height };

  let source = buffer;
  if (HEIC_FORMATS.includes(format)) {
    const refusal = heicDecodeRefusal({ width, height });
    if (refusal) return { error: `the HEIC image was not decoded. ${refusal.replace(/\.$/, "")}` };
    const jpeg = await decodeHeicToJpeg(buffer, { width, height });
    if (!jpeg) return { error: "the HEIC image could not be decoded" };
    if (!tooLarge) return { buffer: jpeg, mime: "image/jpeg", width, height, original: { width, height, format } };
    source = jpeg;
  }
  const scaled = await scaleImageWithFfmpeg(source, width >= height, MODEL_IMAGE_MAX_SIDE);
  if (scaled) {
    try {
      const size = imageSize(scaled);
      return { buffer: scaled, mime: "image/jpeg", width: size.width, height: size.height, original: { width, height, format } };
    } catch {}
  }
  if (directMime && buffer.length <= MODEL_IMAGE_MAX_UNSCALED_BYTES) {
    console.warn(`[Media] The post's image (${width}x${height}) could not be scaled down; sending it at its own size.`);
    return { buffer, mime: directMime, width, height };
  }
  return { error: `the ${format.toUpperCase()} image (${width}x${height}) could not be ${directMime ? "scaled down" : "converted to JPEG"}${FFMPEG_BIN ? "" : " (ffmpeg not found)"}` };
}

// A still cut from a video by ffmpeg, and where in the video it was cut
export interface SampledFrame {
  seconds: number;
  buffer: Buffer;
}

// Frames of a linked video sent to an answering model, spread across the video. They are taken
// from the frames sampled for Sightengine, so the video is cut max(this, Sightengine's count)
// times, as many processes at once as VIDEO_FRAME_CONCURRENCY allows.
const MODEL_VIDEO_FRAMES = 4;

// `count` of the items, evenly spread from first to last (all of them when there are no more)
export function spreadPick<T>(items: T[], count: number): T[] {
  if (items.length <= count) return items;
  if (count <= 0) return [];
  return Array.from({ length: count }, (_, i) => items[Math.floor(((i + 0.5) * items.length) / count)]);
}

// Frames sampled from a video: as many as Sightengine or the models are given, whichever is more
const VIDEO_SAMPLE_FRAMES = Math.max(SIGHTENGINE_MAX_VIDEO_FRAMES, MODEL_VIDEO_FRAMES);

// Timestamps to sample from a video: evenly spread, one per equal slice of its length
function frameTimestamps(durationSeconds: number | null): number[] {
  const count = VIDEO_SAMPLE_FRAMES;
  const raw = durationSeconds
    ? Array.from({ length: count }, (_, i) => (durationSeconds * (i + 0.5)) / count)
    : // Length unknown: early timestamps. One past the end simply yields no frame.
      [0, 2, 5, 10].slice(0, count);
  return Array.from(new Set(raw.map((t) => Number(t.toFixed(1)))));
}

/**
 * Samples frames from a video with ffmpeg, evenly spread across it. `input` is anything ffmpeg
 * can open: the path of an uploaded file, or a linked video's URL. Frames are written to `dir`,
 * which the caller removes. Returns the frames in time order, or why none could be cut.
 */
async function sampleVideoFrames(input: string, durationSeconds: number | null, dir: string): Promise<SampledFrame[] | VisualForensicsResult> {
  if (!FFMPEG_BIN) {
    return visualNotMeasured("Not checked (ffmpeg not found)", {
      detail: "ffmpeg is needed to sample frames from a video, and it was not found on this server.",
    });
  }
  const isFile = !/^https?:\/\//i.test(input);
  let frames: SampledFrame[];
  if (isFile && durationSeconds) {
    // A file on disk: one frame per slice of the video, at a keyframe in it when there is one,
    // in as few ffmpeg runs as fit (see cutFramesFromFile)
    const layout = await videoLayoutOf(input);
    const cuts = videoSlices(durationSeconds, VIDEO_SAMPLE_FRAMES).map((slice) => frameTimeIn(slice, durationSeconds, layout?.keyframes));
    const startedAt = Date.now();
    const buffers = await cutFramesFromFile(input, cuts, layout, dir, "sampled");
    frames = cuts.map((cut, i) => ({ seconds: cut.seconds, buffer: buffers[i] })).filter((f): f is SampledFrame => f.buffer !== null);
    console.log(
      `[Media] ${frames.length} of ${cuts.length} sampled frame(s) cut in ${secondsSince(startedAt)}s ` +
        `(${cuts.filter((c, i) => c.keyframe !== null && buffers[i]).length} at a keyframe${layout ? "" : "; keyframes not listed"}): ${frames.map((f) => `${f.seconds.toFixed(1)}s`).join(", ") || "none"}.`
    );
  } else {
    // A linked video read through the relay, or one of unknown length: one cut per timestamp
    const timestamps = frameTimestamps(durationSeconds);
    frames = (
      await mapLimited(timestamps, VIDEO_FRAME_CONCURRENCY, async (seconds) => ({ seconds, buffer: await extractFrameWithFfmpeg(input, seconds, dir) }))
    ).filter((f): f is SampledFrame => Boolean(f.buffer && f.buffer.length > 1000));
  }
  if (frames.length === 0) {
    return visualNotMeasured("Not checked (no frame could be sampled)", {
      detail: "ffmpeg could not extract a frame from the video.",
    });
  }
  return frames;
}

/**
 * Checks sampled frames of a video with Sightengine one at a time: up to
 * SIGHTENGINE_MAX_VIDEO_FRAMES of them, evenly spread.
 */
async function checkVideoFrames(sampled: SampledFrame[], deadlineAt: number, usage: SightengineUsage): Promise<VisualForensicsResult> {
  const off = sightengineOff();
  if (off) return off;
  const frames = spreadPick(sampled, SIGHTENGINE_MAX_VIDEO_FRAMES);
  console.log(`[Sightengine] Video: checking ${frames.length} frame(s) at ${frames.map((f) => `${f.seconds.toFixed(1)}s`).join(", ")}.`);

  // One frame at a time: the free plan allows 1 request a second
  const scored: Array<TemporalBreakdownItem & { buffer: Buffer }> = [];
  const failures: string[] = [];
  let quotaReached = false;
  // Set when Sightengine answered 401, 402 or 403: the plain reason
  let unavailable: string | null = null;
  for (const frame of frames) {
    const timestamp = `${frame.seconds.toFixed(1)}s`;
    const check = await sightengineCheckImage(frame.buffer, "image/jpeg", "frame.jpg", deadlineAt, usage);
    if (check.quotaReached) {
      // The rest of the frames would be refused too
      quotaReached = true;
      failures.push(check.error ?? "Sightengine's usage limit is reached");
      break;
    }
    if (check.unavailable) {
      // Every other frame would be refused the same way
      unavailable = check.error;
      break;
    }
    if (check.ai === null) {
      failures.push(`${timestamp}: ${check.error ?? "no AI-generated score returned"}`);
      // A failure before any frame has been scored is a fault of the account or the service,
      // not of one frame, so the remaining calls are not spent on it
      if (scored.length === 0) break;
      continue;
    }
    scored.push({
      timestamp,
      ai_generated: check.ai,
      deepfake: check.deepfake,
      // A small thumbnail, not the frame itself (see server/responseMedia.ts)
      frame_url: await frameThumbnailUrl(frame.buffer),
      buffer: frame.buffer,
    });
  }

  if (scored.length === 0) {
    return quotaReached
      ? visualNotMeasured(SENSOR_QUOTA_REACHED, { detail: failures[0] })
      : unavailable
      ? visualNotMeasured(SENSOR_UNAVAILABLE, { detail: unavailable })
      : visualNotMeasured(SENSOR_ERROR, { detail: `No sampled frame was scored. ${failures[0]}` });
  }

  const peakAi = Math.max(...scored.map((f) => f.ai_generated));
  const deepfakes = scored.map((f) => f.deepfake).filter((d): d is number => d !== null);
  const peakDeepfake = deepfakes.length > 0 ? Math.max(...deepfakes) : null;
  const unchecked = frames.length - scored.length;
  return {
    checked: true,
    ai_generated_score: peakAi,
    deepfake_score: peakDeepfake,
    manipulation_status: visualSignalStatus(peakAi, peakDeepfake, scored.length),
    detail:
      unchecked > 0
        ? quotaReached
          ? `${unchecked} of ${frames.length} sampled frame(s) were not checked: Sightengine's free limit is used up. ${failures[failures.length - 1]}`
          : unavailable
          ? `${unchecked} of ${frames.length} sampled frame(s) were not checked: ${unavailable}`
          : `${unchecked} of ${frames.length} sampled frame(s) were not scored (${failures[0]}).`
        : undefined,
    frames_analyzed: scored.length,
    peak_ai_percent: peakAi,
    // Frames where either score is a strong signal
    detected_timestamps: scored
      .filter((f) => f.ai_generated >= SIGNAL_HIGH || (f.deepfake !== null && f.deepfake >= SIGNAL_HIGH))
      .map((f) => f.timestamp),
    temporal_breakdown: scored.map(({ buffer: _frame, ...item }) => item),
  };
}

// ==============================================================================
// 3.8 SPEECH AND SCREEN CHECK OF A LINKED VIDEO (see server/videoSpeech.ts)
// ==============================================================================

// The whole stage, for a linked or an uploaded video (a linked video's download, then the audio,
// transcript, claims and their frames), has this long; when it runs out, the request goes on
// without what was not finished
const SPEECH_STAGE_BUDGET_MS = envMs("SPEECH_STAGE_BUDGET_MS", 25_000);
// Largest linked video downloaded for the stage. It is streamed to the request's temp
// directory, never held in memory; a larger one keeps the ranged frame reads and no speech check.
const VIDEO_DOWNLOAD_MAX_BYTES = 100 * 1024 * 1024;
const AUDIO_EXTRACT_TIMEOUT_MS = 15_000;
// Longest wait for the download, so the frames the notes need are not held up long
const VIDEO_DOWNLOAD_TIMEOUT_MS = Math.min(15_000, SPEECH_STAGE_BUDGET_MS);

interface DownloadedVideo {
  path: string;
  // The request's temp directory, removed when the media checks end
  dir: string;
  durationSeconds: number;
  // An uploaded audio file, not a video: its own length limits apply (see audioFileSkipReason)
  audioFile?: boolean;
}

interface SpeechStage {
  signal: AbortSignal;
  deadlineAt: number;
  // What the stage is doing, for the report when its time runs out
  step: string;
  // Filled in as the stage goes, so a timeout keeps what was finished
  result: VideoSpeech;
}

// Asked of analyzeMedia for a linked video whose speech is to be checked
interface SpeechRequest {
  // The steps after the audio is cut out: the transcript and what follows from it
  run: (video: DownloadedVideo, audio: { path: string; bytes: number; mime: string }, stage: SpeechStage) => Promise<void>;
  // Given the stage's outcome as soon as it is known; called exactly once
  done: (speech: VideoSpeech) => void;
}

/**
 * Writes the audio track of a video file on its own: copied as it is when Groq accepts its
 * codec, else re-encoded to 16 kHz mono FLAC (see audioOutputFor). One ffmpeg process.
 */
async function extractAudioTrack(
  videoPath: string,
  codec: string | null,
  dir: string,
  signal: AbortSignal,
  // The input options for the file: a video's, or an uploaded audio file's
  inputArgs: string[] = FFMPEG_FILE_INPUT_ARGS
): Promise<{ path: string; bytes: number; mime: string; copied: boolean } | { error: string }> {
  if (!FFMPEG_BIN) return { error: "ffmpeg was not found on this server" };
  const output = audioOutputFor(codec);
  const outPath = path.join(dir, `audio.${output.extension}`);
  const mimeByExtension: Record<string, string> = { m4a: "audio/mp4", mp3: "audio/mpeg", ogg: "audio/ogg", flac: "audio/flac" };
  try {
    await execFileAsync(
      FFMPEG_BIN,
      [
        "-v", "error",
        ...inputArgs,
        ...FFMPEG_THREAD_ARGS,
        "-i", videoPath,
        "-vn", "-sn", "-dn",
        "-map", "0:a:0",
        ...(output.copy ? ["-c:a", "copy"] : ["-ac", "1", "-ar", "16000", "-c:a", "flac"]),
        "-y", outPath,
      ],
      { timeout: AUDIO_EXTRACT_TIMEOUT_MS, signal }
    );
    const bytes = (await fs.promises.stat(outPath)).size;
    if (bytes < 1000) return { error: "ffmpeg wrote an empty audio track" };
    return { path: outPath, bytes, mime: mimeByExtension[output.extension], copied: output.copy };
  } catch (e: any) {
    return { error: e?.name === "AbortError" ? "stopped at the time limit" : clipText(String(e?.stderr || e?.message || e), 200) };
  }
}

// Longest wait for Groq's transcription; the stage's own limit may end it sooner
const TRANSCRIBE_TIMEOUT_MS = 15_000;
// Groq accepts files of up to 25 MB on its free tier
const TRANSCRIBE_MAX_BYTES = 25 * 1024 * 1024;
// The limits Groq reported on the first transcription since the server started, logged once
let firstGroqAudioLimitsLogged = false;

/**
 * Why the speech cannot be transcribed on this request before anything is downloaded, or null
 * when it can: no Groq key, or Groq's speech model is cooling down after a 429.
 */
function transcriptionUnavailableReason(noun: string = "video"): string | null {
  if (!groqPool.hasKeys()) return `No Groq key is set on this server, so the ${noun}'s speech was not transcribed.`;
  const keyIdx = groqPool.keys.findIndex((_key, i) => !directCallCooling(cooldowns, "groq", "transcription", TRANSCRIBE_MODEL, i));
  if (keyIdx === -1) {
    const cooling = directCallCooling(cooldowns, "groq", "transcription", TRANSCRIBE_MODEL, 0);
    return `Groq's speech model is resting after ${cooling?.reason === "HTTP 429" || !cooling ? "a rate limit" : "a timeout"}${cooling ? ` (${cooling.secondsLeft}s left)` : ""}, so the ${noun}'s speech was not transcribed.`;
  }
  return null;
}

/**
 * Sends the audio to Groq's speech-to-text with segment timestamps and puts the transcript and
 * the rate limits Groq reported on `stage.result`. A failure sets the result to "failed".
 */
// The transcription through the evaluation tape (see askQuickModel), keyed by the audio itself
async function transcribeAudio(audio: { path: string; bytes: number; mime: string }, stage: SpeechStage): Promise<void> {
  const key = `model|transcribe|${sha256(await fs.promises.readFile(audio.path))}`;
  const outcome = await tapedModel(key, async () => {
    await transcribeAudioLive(audio, stage);
    const r = stage.result;
    return { transcript: r.transcript, groq_limits: r.groq_limits, status: r.status, reason: r.reason };
  });
  Object.assign(stage.result, outcome);
}

async function transcribeAudioLive(audio: { path: string; bytes: number; mime: string }, stage: SpeechStage): Promise<void> {
  const result = stage.result;
  stage.step = "transcribing the speech";
  if (audio.bytes > TRANSCRIBE_MAX_BYTES) {
    result.status = "failed";
    result.reason = `The audio is ${(audio.bytes / 1024 / 1024).toFixed(1)} MB, over Groq's 25 MB limit, so it was not transcribed.`;
    return;
  }
  const keyIdx = groqPool.keys.findIndex((_key, i) => !directCallCooling(cooldowns, "groq", "transcription", TRANSCRIBE_MODEL, i));
  if (keyIdx === -1) {
    result.status = "failed";
    result.reason = transcriptionUnavailableReason();
    return;
  }
  const startedAt = Date.now();
  const audioBytes = await fs.promises.readFile(audio.path);
  // One Whisper call, with the language set when `language` is given (ISO-639-1, such as "hi")
  const whisper = async (language?: string): Promise<{ body: any; seconds: number } | { error: string }> => {
    const callStartedAt = Date.now();
    // One call under our own timer (see timedModelCall); a timeout is reported as no answer
    return timedModelCall("transcription", "groq", TRANSCRIBE_MODEL, groqPool.keys.length, TRANSCRIBE_TIMEOUT_MS, async (signal): Promise<{ body: any; seconds: number } | { error: string }> => {
      const form = new FormData();
      form.append("file", new Blob([audioBytes], { type: audio.mime }), path.basename(audio.path));
      form.append("model", TRANSCRIBE_MODEL);
      form.append("response_format", "verbose_json");
      form.append("timestamp_granularities[]", "segment");
      form.append("temperature", "0");
      if (language) form.append("language", language);
      let resp: globalThis.Response;
      try {
        resp = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
          method: "POST",
          headers: { Authorization: `Bearer ${groqPool.keys[keyIdx]}` },
          body: form,
          signal: AbortSignal.any([stage.signal, signal]),
        });
      } catch (err: any) {
        if (stage.signal.aborted) throw err;
        return { error: `Groq's speech-to-text did not answer (${describeLlmError(err, TRANSCRIBE_TIMEOUT_MS)}).` };
      }
      const limits: GroqLimits | null = readGroqLimits(resp.headers);
      if (limits) result.groq_limits = limits;
      if (!firstGroqAudioLimitsLogged && limits) {
        firstGroqAudioLimitsLogged = true;
        console.log(`[Speech] Groq limits reported by the first transcription since the server started (${TRANSCRIBE_MODEL}): ${describeGroqLimits(limits)}.`);
      }
      if (resp.status !== 200) {
        const error = await describeLlmHttpError(resp);
        if (resp.status === 429) setCooldown("groq", TRANSCRIBE_MODEL, keyIdx, retryAfterHeaderMs(resp) ?? RATE_LIMIT_COOLDOWN_MS, "HTTP 429");
        console.warn(`[Speech] Transcription${language ? ` (language ${language})` : ""} failed after ${secondsSince(callStartedAt)}s: ${error}. Limits: ${describeGroqLimits(limits)}.`);
        return { error: `Groq's speech-to-text refused the audio (${error}).` };
      }
      return { body: await resp.json(), seconds: Number(secondsSince(callStartedAt)) };
    }).catch((err: unknown) => {
      if (err instanceof CallTimeoutError && !stage.signal.aborted) return { error: `Groq's speech-to-text did not answer (${err.message}).` };
      throw err;
    });
  };

  const first = await whisper();
  if ("error" in first) {
    result.status = "failed";
    result.reason = first.error;
    return;
  }
  let read = readWhisperSegments(first.body);
  const firstRead = read;
  const detected = read.language;
  let asked: string | null = null;
  let keptHindi = false;
  console.log(
    `[Speech] Transcribed by Groq (${TRANSCRIBE_MODEL}) in ${first.seconds}s: ${read.segments.length} segment(s) kept, ` +
      `${read.dropped} left out as unlikely speech, language ${detected ?? "not given"}, script ${scriptOf(read.segments) ?? "none"}. ` +
      `Limits: ${describeGroqLimits(result.groq_limits)}.`
  );
  // Hindi that Whisper heard as Urdu is transcribed once more, as Hindi, and that transcript is
  // kept when it comes back in Devanagari (one more call, of the same audio, at most)
  if (shouldRetranscribeAsHindi(detected) && read.segments.length > 0) {
    if (stage.deadlineAt - Date.now() < 5_000) {
      console.warn("[Speech] Whisper detected Urdu, but too little of the stage's time is left to transcribe it again as Hindi.");
    } else {
      stage.step = "transcribing the speech again as Hindi";
      asked = "hi";
      const again = await whisper("hi");
      const reread = "error" in again ? null : readWhisperSegments(again.body);
      if (reread && reread.segments.length > 0 && scriptOf(reread.segments) === "Devanagari") {
        console.log(`[Speech] Whisper detected Urdu; transcribed again as Hindi in ${"error" in again ? "?" : again.seconds}s: ${reread.segments.length} segment(s), in Devanagari. That transcript is kept.`);
        read = reread;
        keptHindi = true;
      } else {
        console.warn(
          `[Speech] Whisper detected Urdu; transcribing it again as Hindi ${reread ? `gave ${reread.segments.length} segment(s) in ${scriptOf(reread.segments) ?? "no"} script` : `failed (${"error" in again ? again.error : ""})`}, so the first transcript is kept.`
        );
      }
    }
  }
  result.transcript = {
    model: TRANSCRIBE_MODEL,
    // The kept transcript's language: the Hindi one when it replaced the Urdu one
    language: keptHindi ? read.language ?? "Hindi" : detected,
    first_pass: keptHindi ? { language: detected, segments: firstRead.segments, left_out: firstRead.left_out } : null,
    detected_language: detected,
    asked_language: asked,
    script: scriptOf(read.segments),
    segments: read.segments,
    dropped_segments: read.dropped,
    seconds: Number(secondsSince(startedAt)),
  };
  if (read.segments.length === 0) {
    result.status = "done";
    result.reason = result.from === "audio" ? "No speech was found in the audio file." : "No speech was found in the video's audio.";
  }
}

// How many claims a video, audio file or image may have picked: up to VIDEO_CLAIMS_MAX, none
// when no search provider is configured. Claims are picked even past this month's Tavily limit
// for their searches: each is then marked not searched, is still looked up in the Fact Check
// API, and is judged against the sources the request already has (see runVideoSearches).
function claimsToPick(): number {
  if (!tavilyPool.hasKeys() && !serpApiPool.hasKeys()) return 0;
  return VIDEO_CLAIMS_MAX;
}

// Claims are picked by Groq's gpt-oss-20b, so the call does not draw on gpt-oss-120b's
// per-minute token limit, which the query writer and the Groq answering tier share. When it
// fails or gives no usable answer, Gemini's lite model is asked once. Groq counts the output
// room asked for against its per-minute token limit, so the room is what the limit leaves after
// the prompt, up to CLAIM_PICKER_MAX_TOKENS; with less than CLAIM_PICKER_MIN_TOKENS left (a long
// Hindi transcript) Groq is not asked and Gemini's lite model picks them.
const CLAIM_PICKER_GROQ_MODEL = "openai/gpt-oss-20b";
const CLAIM_PICKER_TIMEOUT_MS = 10_000;
// The picker runs at temperature 0 (as every quick-model call does) with a fixed seed, so a video
// gets the same claims from run to run as far as the provider allows; claims that charge
// someone are then moved first in code (see server/claimRank.ts)
const CLAIM_PICKER_SEED = 1;
const CLAIM_PICKER_MAX_TOKENS = 4_000;
const CLAIM_PICKER_MIN_TOKENS = 2_500;

/**
 * Picks up to VIDEO_CLAIMS_MAX check-worthy claims from the transcript on `stage.result` and puts
 * them there. The post's text and month are context only. A failure leaves the claims empty and
 * says why in the result's reason; the stage still counts as done.
 */
async function pickVideoClaims(stage: SpeechStage, post: { text: string; postedMonth: string | null }, from: ClaimMedia = "video"): Promise<void> {
  const result = stage.result;
  const segments = result.transcript?.segments ?? [];
  if (segments.length === 0) return;
  const tag = from === "image" ? "[Image]" : "[Speech]";
  if (claimsToPick() === 0) {
    result.reason = "No claims were picked: none could be searched. No search provider is configured.";
    console.warn(`${tag} ${result.reason}`);
    return;
  }
  if (videoSearchesRefused()) console.warn(`${tag} ${videoSearchesRefused(mediaNoun(from))} Its claims are still picked, and each is marked not searched.`);
  stage.step = "picking the claims";
  const startedAt = Date.now();
  // An image's text: the lines with their roles, and who says what in it added in code
  const instruction = from === "image" ? IMAGE_CLAIM_PICKER_INSTRUCTION : from === "audio" ? AUDIO_CLAIM_PICKER_INSTRUCTION : CLAIM_PICKER_INSTRUCTION;
  const input =
    from === "image"
      ? `Text read in the image:\n${imageTextForModel(segments, CLAIM_PICKER_INPUT_MAX_CHARS)}`
      : `Post text (context only): "${clipText(post.text, 400)}"\n` + `Posted: ${post.postedMonth ?? "not known"}\n` + `Transcript:\n${transcriptForModel(segments)}`;
  const withCodeClaims = (claims: VideoClaim[]) => (from === "image" ? withWhoSaysWhat(claims, segments, claimsToPick()) : claims);
  const failures: string[] = [];
  // The output room Groq's per-minute token limit leaves after the prompt
  const room = Math.min(CLAIM_PICKER_MAX_TOKENS, GROQ_TPM_LIMIT - estimateTokens(instruction + input) - GROQ_TOKEN_MARGIN);
  const tries = room >= CLAIM_PICKER_MIN_TOKENS ? [false, true] : [true];
  if (room < CLAIM_PICKER_MIN_TOKENS) {
    failures.push(`Groq not asked: its ${GROQ_TPM_LIMIT} tokens a minute leave ${Math.max(0, room)} for the answer after this transcript`);
    console.log(`${tag} Claim picker: ${failures[0]}; Gemini's lite model is asked.`);
  }
  for (const skipGroq of tries) {
    const timeoutMs = Math.min(CLAIM_PICKER_TIMEOUT_MS, stage.deadlineAt - Date.now());
    if (timeoutMs <= 500) {
      failures.push(`no time left: the ${mediaNoun(from)}'s time limit for this step ran out`);
      break;
    }
    const answer = await askQuickModel(instruction, input, {
      maxTokens: Math.max(CLAIM_PICKER_MIN_TOKENS, room),
      json: true,
      timeoutMs,
      groqModel: CLAIM_PICKER_GROQ_MODEL,
      skipGroq,
      seed: CLAIM_PICKER_SEED,
    });
    if (stage.signal.aborted) return;
    if ("error" in answer) {
      failures.push(answer.who ? `${answer.who}: ${answer.error}` : answer.error);
      continue;
    }
    const parsed = cleanLlmJson(answer.text);
    if (!parsed || !Array.isArray(parsed.claims)) {
      failures.push(`${answer.who} gave no claims list; answer began: "${clipText(answer.text, 120)}"`);
      continue;
    }
    const picked = readPickedClaims(parsed, segments, claimsToPick());
    // A claim whose negation differs from its source's is re-picked, else set to the source's words
    await guardClaimNegations(picked, stage, tag);
    if (stage.signal.aborted) return;
    result.claims = withCodeClaims(picked);
    // A number the two transcripts heard differently is not guessed (see unclearNumbers)
    // The first transcript's lines, those it left out included (see unclearNumbers)
    const first = result.transcript?.first_pass ?? null;
    const firstPass = first ? [...first.segments, ...(first.left_out ?? [])].sort((a, b) => a.start - b.start) : null;
    if (firstPass) {
      for (const claim of result.claims) {
        const unclear = unclearNumbers(claim, firstPass);
        if (unclear.length === 0) continue;
        claim.uncertain.push(`${UNCLEAR_NUMBER}: the two machine transcripts differ on ${unclear.join(", ")}.`);
        console.warn(`[Speech] ${claim.id}: ${UNCLEAR_NUMBER}: the Hindi and the first transcript differ on ${unclear.join(", ")}.`);
      }
    }
    result.claim_picker = answer.who;
    for (const claim of result.claims) {
      if (claim.number_check.status === "ok") continue;
      console.warn(
        `[Speech] ${claim.id}: the picked claim's number(s) ${claim.number_check.picked.join(", ")} were not said in its line, which says ` +
          `${claim.number_check.said.join(", ") || "no matching number"}; ` +
          (claim.number_check.status === "fixed" ? `the claim now uses the spoken number: ${quotedOrLength(claim.claim, 160)}.` : "the claim is now the transcript line itself.")
      );
    }
    console.log(
      `${tag} Claims picked by ${answer.who} in ${secondsSince(startedAt)}s${answer.detail ? ` (${answer.detail})` : ""}: ` +
        (result.claims
          .map((c) => `${c.id} (group ${c.group}${LOG_USER_TEXT ? ` "${c.topic}"` : ""}${c.kind !== "fact" ? `, ${c.kind}` : ""}) ${from === "image" ? `in ${imageLinePlace(segments[c.segment], c.segment)}` : `at ${c.start.toFixed(1)}s`} ${describeClaimText(c.claim)} -> query "${c.query}"`)
          .join(" | ") || "none")
    );
    return;
  }
  console.warn(`${tag} No claims picked: ${failures.join("; ")}.`);
  // Who says what in an image does not need the picker
  result.claims = withCodeClaims([]);
  result.reason =
    from === "image"
      ? `The image's text was read, but the check stopped while picking its claims: no model could pick them (${clipText(failures.join("; "), 200)}).${result.claims.length > 0 ? " Only who says what in it is checked." : " None of its claims is checked."}`
      : `The transcript was made, but no model could pick its claims (${clipText(failures.join("; "), 200)}).`;
}

// Output room for the re-pick of a claim the negation guard rejected (gpt-oss-20b reasons first)
const NEGATION_REPICK_MAX_TOKENS = 1_500;

/**
 * The negation guard (see server/negationGuard.ts): each picked claim is compared with the span
 * of its line it came from. A claim that lost the span's negation, or added one, is re-picked
 * once with an instruction to keep the wording; when that fails, or the new claim fails the same
 * test, the claim becomes the span word for word. Each case is logged. Never throws.
 */
async function guardClaimNegations(claims: VideoClaim[], stage: SpeechStage, tag: string): Promise<void> {
  for (const claim of claims) {
    const span = sourceSpan(claim.transcript_line, claim.quote);
    const mismatch = negationMismatch(claim.claim, span);
    if (!mismatch) continue;
    console.warn(`[Negation guard] ${tag} ${claim.id}: claim rejected, ${describeMismatch(mismatch)}: claim ${quotedOrLength(claim.claim, 160)}, source ${quotedOrLength(span, 160)}; re-picking it once.`);
    const timeoutMs = Math.min(CLAIM_PICKER_TIMEOUT_MS, stage.deadlineAt - Date.now());
    let why: string;
    if (timeoutMs <= 500) {
      why = "no time was left for the re-pick";
    } else {
      const answer = await askQuickModel(NEGATION_REPICK_INSTRUCTION, negationRepickInput(span, claim.transcript_line, claim.claim, mismatch), {
        maxTokens: NEGATION_REPICK_MAX_TOKENS,
        json: true,
        timeoutMs,
        groqModel: CLAIM_PICKER_GROQ_MODEL,
        seed: CLAIM_PICKER_SEED,
      });
      if (stage.signal.aborted) return;
      const repicked = "error" in answer ? null : readNegationRepick(cleanLlmJson(answer.text));
      const again = repicked ? negationMismatch(repicked, span) : null;
      if (repicked && !again) {
        console.log(`[Negation guard] ${tag} ${claim.id}: re-picked by ${answer.who}: ${quotedOrLength(repicked, 160)}.`);
        claim.claim = repicked;
        continue;
      }
      why =
        "error" in answer
          ? `the re-pick failed (${answer.who ? `${answer.who}: ` : ""}${answer.error})`
          : !repicked
          ? `the re-pick gave no claim (${answer.who})`
          : `the re-picked claim failed again: ${describeMismatch(again!)}`;
    }
    console.warn(`[Negation guard] ${tag} ${claim.id}: ${why}; the claim is now the source's words: ${quotedOrLength(span, 160)}.`);
    claim.claim = span;
  }
}

// The claim frames stop being cut this long before the stage's limit, so that the stage ends
// with what was cut instead of running out of time
const CLAIM_FRAMES_RESERVE_MS = 1_000;
// Longest wait for the keyframe listing; without it frames are cut in the middle of their
// spans, one per ffmpeg run
const VIDEO_LAYOUT_PROBE_TIMEOUT_MS = 5_000;
// CLAIM_FRAME_LIMIT: see server/claimFrames.ts
const CLAIM_FRAME_LIMIT_SETTING = readClaimFrameLimit(process.env.CLAIM_FRAME_LIMIT);
const CLAIM_FRAME_LIMIT = CLAIM_FRAME_LIMIT_SETTING.value;

// The layout of each video file listed, so the sampled frames and the claim frames of one
// request share one ffprobe run. Each temp file's entry is dropped after VIDEO_LAYOUT_KEEP_MS.
const videoLayouts = new Map<string, Promise<VideoLayout | null>>();
const VIDEO_LAYOUT_KEEP_MS = 10 * 60_000;

/**
 * The keyframe times and frame size of a video file on disk, from one ffprobe run that reads
 * its packets without decoding them; null when ffprobe is missing or fails. Never called for a
 * linked video read through the relay: listing its packets would download all of it.
 */
/** mediaNoun in Hindi, for the notices written in Hindi: "वीडियो", "ऑडियो फ़ाइल" or "तस्वीर" */
function hindiMediaNoun(from: ClaimMedia | null | undefined): string {
  return from === "audio" ? "ऑडियो फ़ाइल" : from === "image" ? "तस्वीर" : "वीडियो";
}

// Longest the claims in an uploaded image's text may take to pick, once the text is read
const IMAGE_CLAIMS_BUDGET_MS = envMs("IMAGE_CLAIMS_BUDGET_MS", 15_000);

/**
 * The claims in the text read from an uploaded image sent with no claim (see
 * VISUAL_NOTES_IMAGE_TEXT_INSTRUCTION), in the form a video's claims take: the text, line by
 * line, stands as the transcript, the claim picker picks its claims, and who says what in it is
 * added in code (see server/imageText.ts). Never throws.
 */
async function claimsInImageText(notes: VisualNotes | null): Promise<VideoSpeech> {
  const startedAt = Date.now();
  const result = emptySpeech("done", null, IMAGE_CLAIMS_BUDGET_MS / 1000);
  result.from = "image";
  if (!notes || notes.status !== "made") {
    result.status = "failed";
    result.reason = `The image's text was not read (${notes?.error ?? "no notes were asked for"}), so its claims were not checked.`;
    console.warn(`[Image] ${result.reason}`);
    return result;
  }
  if (notes.text_lines.length === 0) {
    result.reason = "No text could be read in the image, so there are no claims in it to check.";
    console.log(`[Image] ${result.reason}`);
    return result;
  }
  // A fact-check card's parts, when the model did not label them (see labelFactCheckCard)
  const labelled = labelFactCheckCard(notes.text_lines);
  const relabelled = labelled.map((l, i) => (l.role !== notes.text_lines[i].role ? `[${i}] ${notes.text_lines[i].role} -> ${l.role}` : null)).filter(Boolean);
  if (relabelled.length > 0) console.log(`[Image] A fact-check card was found in the text; roles set in code: ${relabelled.join(", ")}.`);
  notes.text_lines = labelled;
  result.transcript = { model: `${notes.provider} ${notes.model}`, language: null, segments: notes.text_lines, dropped_segments: 0, seconds: notes.seconds ?? 0 };
  console.log(`[Image] ${notes.text_lines.length} line(s) of text read in the image: ${describeTextLines(notes.text_lines)}`);
  const stage: SpeechStage = { signal: new AbortController().signal, deadlineAt: startedAt + IMAGE_CLAIMS_BUDGET_MS, step: "picking the claims", result };
  try {
    await pickVideoClaims(stage, { text: "", postedMonth: null }, "image");
  } catch (err: any) {
    result.status = "failed";
    result.reason = `The image's text was read, but the check stopped while picking its claims: ${clipText(String(err?.message || err), 200)}. None of its claims is checked.`;
    console.warn(`[Image] ${result.reason}`);
  }
  result.seconds = Number(secondsSince(startedAt));
  return result;
}

function videoLayoutOf(file: string): Promise<VideoLayout | null> {
  const known = videoLayouts.get(file);
  if (known) return known;
  const listed = (async () => {
    if (!FFPROBE_BIN) return null;
    try {
      const { stdout } = await execFileAsync(
        FFPROBE_BIN,
        ["-v", "error", ...FFMPEG_FILE_INPUT_ARGS, "-select_streams", "v:0", "-show_entries", "stream=width,height:packet=pts_time,flags", "-of", "compact", file],
        { timeout: VIDEO_LAYOUT_PROBE_TIMEOUT_MS, maxBuffer: 32 * 1024 * 1024 }
      );
      return readVideoLayout(String(stdout));
    } catch (e: any) {
      console.warn(`[Media] The video's keyframes could not be listed: ${clipText(String(e?.message || e), 160)}`);
      return null;
    }
  })();
  videoLayouts.set(file, listed);
  setTimeout(() => videoLayouts.delete(file), VIDEO_LAYOUT_KEEP_MS).unref();
  return listed;
}

// A run's time limit for each frame it cuts, as one cut by itself had (see extractFrameWithFfmpeg)
const FRAME_CUT_TIMEOUT_MS = 6_000;

/**
 * Cuts one JPEG per cut from a video file on disk, in as few ffmpeg runs as the frame size
 * allows (see framesPerRun), as many runs at once as VIDEO_FRAME_CONCURRENCY allows. Returns
 * each cut's frame, or null when it was not cut. A run stopped by `signal` or its time limit
 * keeps the frames it had finished; after `signal`, no further run starts.
 */
async function cutFramesFromFile(
  file: string,
  cuts: Array<{ seconds: number; keyframe: number | null }>,
  layout: VideoLayout | null,
  dir: string,
  label: string,
  signal?: AbortSignal
): Promise<Array<Buffer | null>> {
  const frames: Array<Buffer | null> = cuts.map(() => null);
  if (!FFMPEG_BIN || cuts.length === 0) return frames;
  const ffmpeg = FFMPEG_BIN;
  const tag = `${label}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const numbered = cuts.map((cut, i) => ({ ...cut, i, out: path.join(dir, `${tag}_${i}.jpg`) }));
  const runs = inRuns(numbered, framesPerRun(layout?.width ?? null, layout?.height ?? null));
  await mapLimited(runs, VIDEO_FRAME_CONCURRENCY, async (run) => {
    if (signal?.aborted) return;
    try {
      await execFileAsync(ffmpeg, frameRunArgs(file, run, FFMPEG_FILE_INPUT_ARGS, FFMPEG_THREAD_ARGS), { signal, timeout: FRAME_CUT_TIMEOUT_MS * run.length });
    } catch (e: any) {
      if (e?.name !== "AbortError") {
        const why = e?.killed ? `ffmpeg did not finish within ${(FRAME_CUT_TIMEOUT_MS * run.length) / 1000} s and was stopped` : clipText(String(e?.stderr || e?.message || e).trim(), 200);
        console.warn(`[Media] Cutting ${label} frame(s) at ${run.map((c) => `${c.seconds}s`).join(", ")}: ${why}.`);
      }
    }
    // A run that was stopped keeps the frames it had finished
    for (const cut of run) {
      const buffer = await fs.promises.readFile(cut.out).catch(() => null);
      if (isWholeJpeg(buffer)) frames[cut.i] = buffer;
      fs.promises.unlink(cut.out).catch(() => {});
    }
  });
  return frames;
}

/**
 * Cuts one frame at each of the CLAIM_FRAME_LIMIT most important claims on `stage.result` from
 * the downloaded video, at a keyframe inside the claim's line when there is one, else in its
 * middle (see frameTimeIn), and records where each was cut. The frames go into as few
 * ffmpeg runs as the frame size allows (see framesPerRun), as many runs at once as
 * VIDEO_FRAME_CONCURRENCY allows. It stops CLAIM_FRAMES_RESERVE_MS before the stage's limit,
 * keeping the frames a stopped run had finished: a frame not cut by then, a frame that cannot
 * be cut and a claim past the first CLAIM_FRAME_LIMIT are each noted on their claim as not read.
 */
async function cutClaimFrames(video: DownloadedVideo, stage: SpeechStage): Promise<ClaimFrame[]> {
  const claims = stage.result.claims;
  if (claims.length === 0) return [];
  const toCut = claims.slice(0, CLAIM_FRAME_LIMIT);
  for (const claim of claims.slice(CLAIM_FRAME_LIMIT)) {
    claim.screen_note =
      CLAIM_FRAME_LIMIT === 0 ? "Not read: this server cuts no frames at claims (CLAIM_FRAME_LIMIT is 0)." : `Not read: frames are cut at the ${CLAIM_FRAME_LIMIT} most important claims only.`;
  }
  if (toCut.length === 0 || !FFMPEG_BIN) {
    for (const claim of toCut) claim.screen_note = "No frame could be cut at this claim (ffmpeg not found).";
    return [];
  }
  stage.step = "cutting the frames at the claims";
  const startedAt = Date.now();
  const stop = new AbortController();
  const onStageAbort = () => stop.abort();
  stage.signal.addEventListener("abort", onStageAbort);
  const layout = await videoLayoutOf(video.path);
  const cuts = toCut.map((claim) => ({ claim, ...frameTimeIn(claim, stage.result.video_seconds, layout?.keyframes) }));
  const runCount = inRuns(cuts, framesPerRun(layout?.width ?? null, layout?.height ?? null)).length;
  const work = cutFramesFromFile(video.path, cuts, layout, video.dir, "claim", stop.signal);
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<void>((resolve) => (timer = setTimeout(resolve, Math.max(0, stage.deadlineAt - CLAIM_FRAMES_RESERVE_MS - Date.now()))));
  const finished = await Promise.race([work.then(() => true), late.then(() => false)]);
  clearTimeout(timer);
  stop.abort();
  // The stopped runs' finished frames are read before the stage ends
  const cut = await Promise.race([work, new Promise<null>((resolve) => setTimeout(() => resolve(null), CLAIM_FRAMES_RESERVE_MS / 2))]);
  stage.signal.removeEventListener("abort", onStageAbort);
  const frames: ClaimFrame[] = [];
  cuts.forEach((c, i) => {
    const buffer = cut?.[i] ?? null;
    if (!buffer) {
      // Not cut although every run ended in time: it could not be cut
      if (finished) c.claim.screen_note = "No frame could be cut at this claim.";
      return;
    }
    c.claim.frame_seconds = c.seconds;
    frames.push({ id: c.claim.id, seconds: c.seconds, line: c.claim.transcript_line, buffer });
  });
  const notCut = toCut.filter((c) => c.frame_seconds === null && !c.screen_note);
  for (const claim of notCut) claim.screen_note = `Not read: the frame was not cut within the speech check's ${SPEECH_STAGE_BUDGET_MS / 1000} s limit.`;
  // In claim order, as the visual notes label them
  frames.sort((a, b) => claims.findIndex((c) => c.id === a.id) - claims.findIndex((c) => c.id === b.id));
  const atKeyframes = cuts.filter((c) => c.keyframe !== null && c.claim.frame_seconds !== null).length;
  console.log(
    `[Speech] ${frames.length} of ${toCut.length} claim frame(s) cut in ${secondsSince(startedAt)}s in ${runCount} ffmpeg run(s)` +
      ` (${atKeyframes} at a keyframe in the claim's line${layout ? "" : "; keyframes not listed"}): ${frames.map((f) => `${f.id} at ${f.seconds.toFixed(1)}s`).join(", ") || "none"}` +
      `${notCut.length > 0 ? `; not cut in time: ${notCut.map((c) => c.id).join(", ")}` : ""}` +
      `${claims.length > toCut.length ? `; no frame for ${claims.slice(CLAIM_FRAME_LIMIT).map((c) => c.id).join(", ")} (past the first ${CLAIM_FRAME_LIMIT})` : ""}.`
  );
  return frames;
}

// A headline read on screen needs this many words to be searched for
const SHOWN_HEADLINE_MIN_WORDS = 3;
const SHOWN_ARTICLE_SEARCH_RESULTS = 5;

/**
 * Searches for the article shown on screen at a claim (its headline and outlet), and, when a
 * result matches (see matchShownArticle), reads its page with the usual page-read limits and
 * its publication date. Sets claim.shown_article and returns the article as a source, or null.
 * The screenshot is never a source: only the article the search finds is.
 */
async function searchShownArticle(claim: VideoClaim, postDate: string | null, deadlineAt: number): Promise<any | null> {
  const shown = claim.shown_article as ShownArticle;
  const query = [shown.headline, shown.outlet].filter(Boolean).join(" ");
  shown.query = query;
  const startedAt = Date.now();
  const results = await runLiveWebSearch(query, SHOWN_ARTICLE_SEARCH_RESULTS, Math.min(SEARCH_TIMEOUT_MS + SEARCH_GRACE_MS, deadlineAt - Date.now()));
  const match = matchShownArticle(shown.headline, shown.outlet, results);
  if (!match) {
    shown.status = "not_found";
    shown.reason = `${SHOWN_ARTICLE_NOT_FOUND} The search for its headline${shown.outlet ? " and outlet" : ""} returned ${results.length} result(s), none with that headline${shown.outlet ? ` on ${shown.outlet}` : ""}.`;
    console.log(`[Speech] Shown article for ${claim.id} not found in ${secondsSince(startedAt)}s for "${clipText(query, 100)}" (${results.length} result(s)).`);
    return null;
  }
  shown.status = "found";
  shown.url = String(match.url);
  shown.title = match.title ?? null;
  shown.publisher = match.publisher ?? null;
  const source: any = { ...match, id: `${match.id}-sa`, shown_article_for: claim.id };
  const read = await readPageHtml(shown.url, Math.min(PAGE_READ_TIMEOUT_MS, deadlineAt - Date.now()));
  if (!("error" in read)) {
    shown.page_read = true;
    const excerpt = matchingExcerpt(read.html, claim.claim, null, String(match.snippet ?? ""), PAGE_EXCERPT_MAX_CHARS);
    if (excerpt) source.page_excerpt = excerpt;
    notePageImage(source, read.html);
    source.page_media_ids = mediaIdsInHtml(read.html);
  }
  const fromSearch = isoDay(match.date);
  const fromPage = "error" in read ? null : readPublishedDate(read.html);
  shown.published_date = fromSearch ?? fromPage;
  shown.date_from = fromSearch ? "search" : fromPage ? "page" : null;
  shown.days_before_post = daysBetween(shown.published_date, postDate);
  if (shown.published_date) source.date = shown.published_date;
  console.log(
    `[Speech] Shown article for ${claim.id} found in ${secondsSince(startedAt)}s: ${shown.url}` +
      ` | page ${shown.page_read ? `read${source.page_excerpt ? `, ${source.page_excerpt.length} chars of matching sentences` : ", no sentence matches the claim"}` : `not read (${"error" in read ? read.error : ""})`}` +
      ` | published ${shown.published_date ?? "not stated"}${shown.date_from ? ` (from the ${shown.date_from})` : ""}` +
      `${shown.days_before_post !== null ? `, ${shown.days_before_post} day(s) before the post` : ""}.`
  );
  return source;
}

/**
 * A topic group's search: its top claim's query, and up to VIDEO_CLAIM_SOURCES_MAX results that
 * are not social media (see keepSearchResults), each tagged with every claim in the group. Sets
 * the search on each of them.
 */
async function searchVideoGroup(lead: VideoClaim, members: VideoClaim[], deadlineAt: number, dateTerm: string | null = null): Promise<any[]> {
  const startedAt = Date.now();
  // The post's date, as every search built for it names it (see server/postDate.ts)
  // (the claim's own Fact Check API lookup keeps its words)
  const query = withDateTerm(lead.query, dateTerm);
  // "This fact-checker rated it", for a fact-checker on the list: its own site, for the rated claim
  const site = lead.kind === "fact_check" && lead.speaker ? factCheckerDomain(lead.speaker) : null;
  const timeoutMs = Math.min(SEARCH_TIMEOUT_MS + SEARCH_GRACE_MS, deadlineAt - Date.now());
  const results = site ? await runTavilySiteSearch(query, site, timeoutMs) : await runLiveWebSearch(query, DEFAULT_EVIDENCE_LIMITS.maxSources, timeoutMs);
  // Fact-checkers, official sites and news first, and both sides when some headlines deny
  const kept = keepSearchResults(
    results.filter((r) => classifySourceType(r.url) !== "social media"),
    VIDEO_CLAIM_SOURCES_MAX,
    (r) => classifySourceType(r.url),
    (r) => String(r.title ?? "")
  );
  for (const claim of members) claim.search = { status: "ran", query, reason: null, results: results.length, added: kept.length, lead: lead.id, for: "claim", ...(site ? { site } : {}) };
  console.log(
    `[Speech] Search for group ${lead.group} ("${clipText(lead.topic, 40)}": ${members.map((c) => c.id).join(", ")}) in ${secondsSince(startedAt)}s: "${clipText(query, 100)}"${site ? ` on ${site}` : ""} returned ${results.length} result(s); ` +
      `${kept.length} kept: ${kept.map((r) => siteOf(r.url)).join(", ") || "none"}.`
  );
  return kept.map((r) => ({ ...r, id: `${r.id}-g${lead.group}`, video_claims: members.map((c) => c.id) }));
}

// A claim's own Fact Check API lookup keeps this many entries, and a video this many in all
const VIDEO_CLAIM_FACT_CHECKS_MAX = 2;
const VIDEO_FACT_CHECKS_MAX = 12;

/**
 * Each claim's own Google Fact Check API lookup, for its query without numbers (see
 * factCheckQueryFor), all at once: up to
 * VIDEO_CLAIM_FACT_CHECKS_MAX entries each, VIDEO_FACT_CHECKS_MAX in all, each listed once and
 * tagged with every claim whose lookup returned it. Sets each claim's fact_check.
 */
async function lookupVideoClaimFactChecks(claims: VideoClaim[], deadlineAt: number, noun: string = "video"): Promise<Array<PublishedFactCheck & { video_claims: string[] }>> {
  const startedAt = Date.now();
  const queries = claims.map((claim) => factCheckQueryFor(claim.query));
  const lookups = await Promise.all(queries.map((query) => lookupPublishedFactChecks(query, Math.min(FACTCHECK_TIMEOUT_MS, deadlineAt - Date.now()))));
  const found: Array<PublishedFactCheck & { video_claims: string[] }> = [];
  claims.forEach((claim, i) => {
    const lookup = lookups[i];
    claim.fact_check = { query: queries[i], status: lookup.status, hits: lookup.items.length };
    for (const item of lookup.items.slice(0, VIDEO_CLAIM_FACT_CHECKS_MAX)) {
      const listed = found.find((f) => urlKey(f.url) === urlKey(item.url));
      if (listed) {
        if (!listed.video_claims.includes(claim.id)) listed.video_claims.push(claim.id);
      } else if (found.length < VIDEO_FACT_CHECKS_MAX) {
        found.push({ ...item, video_claims: [claim.id] });
      }
    }
  });
  console.log(
    `[FactCheck] The ${noun}'s ${claims.length} claim lookup(s) in ${secondsSince(startedAt)}s: ` +
      `${claims.map((c) => `${c.id} ${c.fact_check?.status === "error" ? "failed" : `${c.fact_check?.hits ?? 0} hit(s)`}`).join(", ")}; ${found.length} kept.`
  );
  return found;
}

/**
 * The searches a video's claims add, all at once, within its VIDEO_EXTRA_SEARCH_BUDGET (see
 * allocateVideoSearches): one for each topic group, most important first, for the group's top
 * claim, or for the article shown at that claim (see searchShownArticle) when one is; then one
 * for each other article shown on screen while the budget lasts. A headline counts as an
 * article shown on screen only when an outlet or site name was read with it: a headline alone
 * is as likely a slide's title. Every claim says what was done for it. The searches are skipped,
 * with the reason on each claim, when this month's Tavily searches have reached their limit.
 * Each claim's own Fact Check API lookup runs alongside (see lookupVideoClaimFactChecks).
 */
async function runVideoSearches(speech: VideoSpeech, postDate: string | null, deadlineAt: number, dateTerm: string | null = null): Promise<{ sources: any[]; factChecks: Array<PublishedFactCheck & { video_claims: string[] }> }> {
  const refused = videoSearchesRefused(mediaNoun(speech.from));
  if (refused) console.warn(`[Speech] ${refused}`);
  // The claims picked past the limit (see claimsToPick) say so, each and together
  const limitNote = refused ? searchLimitNote(mediaNoun(speech.from)) : null;
  if (refused && speech.claims.length > 0) {
    const note = `This month's search limit was reached, so none of the ${mediaNoun(speech.from)}'s claims was searched; each is judged against the sources this request already has and its own Fact Check API lookup.`;
    speech.reason = [speech.reason, note].filter(Boolean).join(" ");
  }
  // Each claim with an article on screen that can be searched for
  for (const claim of speech.claims) {
    const headline = claim.screen?.headline ?? null;
    if (!headline || !claim.screen?.outlet) continue;
    claim.shown_article = {
      status: "not_searched",
      headline,
      outlet: claim.screen.outlet,
      query: null,
      reason: null,
      url: null,
      title: null,
      publisher: null,
      published_date: null,
      date_from: null,
      days_before_post: null,
      page_read: false,
      source_number: null,
      says_claim: null,
      older_than_presented: null,
      judgment_note: null,
    };
    if (headline.split(/\s+/).length < SHOWN_HEADLINE_MIN_WORDS) claim.shown_article.reason = "The headline read on screen is too short to search for.";
  }
  const budget = refused ? 0 : VIDEO_EXTRA_SEARCH_BUDGET;
  const plan = allocateVideoSearches(
    speech.claims.map((c) => ({ id: c.id, group: c.group, hasArticle: Boolean(c.shown_article && !c.shown_article.reason) })),
    budget
  );
  const groupCount = new Set(speech.claims.map((c) => c.group)).size;
  console.log(
    `[Speech] Search budget of ${budget} for ${groupCount} topic group(s): ` +
      `${plan.groupSearches.map((g) => `group ${g.group} (${g.for === "article" ? `article shown at ${g.lead}` : `${g.lead}'s query`})`).join(", ") || "none"}; ` +
      `other shown articles ${plan.articleSearches.join(", ") || "none"}.`
  );
  const work: Array<Promise<any[]>> = [];
  for (const g of plan.groupSearches) {
    const members = speech.claims.filter((c) => c.group === g.group);
    const lead = members.find((c) => c.id === g.lead) as VideoClaim;
    if (g.for === "claim") {
      work.push(searchVideoGroup(lead, members, deadlineAt, dateTerm));
      continue;
    }
    // The group's one search looks for the article shown at its top claim
    const query = [lead.shown_article?.headline, lead.shown_article?.outlet].filter(Boolean).join(" ");
    work.push(
      searchShownArticle(lead, postDate, deadlineAt).then((source) => {
        for (const claim of members) claim.search = { status: "ran", query, reason: null, results: source ? 1 : 0, added: source ? 1 : 0, lead: lead.id, for: "article" };
        return source ? [{ ...source, video_claims: members.map((c) => c.id) }] : [];
      })
    );
  }
  const searchedGroups = new Set(plan.groupSearches.map((g) => g.group));
  for (const claim of speech.claims) {
    if (!searchedGroups.has(claim.group)) {
      claim.search = {
        status: "skipped",
        query: claim.query,
        reason:
          limitNote ??
          `No search of its own: the ${mediaNoun(speech.from)}'s ${VIDEO_EXTRA_SEARCH_BUDGET} extra searches went to more important topics. It is judged against every source found for the ${mediaNoun(speech.from)}.`,
        results: 0,
        added: 0,
      };
    }
    const shown = claim.shown_article;
    if (!shown || shown.reason || plan.groupSearches.some((g) => g.lead === claim.id)) continue;
    if (plan.articleSearches.includes(claim.id)) work.push(searchShownArticle(claim, postDate, deadlineAt).then((source) => (source ? [source] : [])));
    else shown.reason = refused ?? `The video's ${VIDEO_EXTRA_SEARCH_BUDGET} extra searches went to its topics first, so this article was not searched for.`;
  }
  const [found, factChecks] = await Promise.all([Promise.all(work).then((lists) => lists.flat()), lookupVideoClaimFactChecks(speech.claims, deadlineAt, mediaNoun(speech.from))]);
  // A fact-check card in an image: its fact-checker's own page, when found, is a source for the
  // card's claim and for the claims the card rates (see linkFactCheckCardSources)
  const card = speech.claims.find((c) => c.kind === "fact_check");
  if (card) {
    const genuine = linkFactCheckCardSources(speech.claims, found, factChecks);
    console.log(
      `[Image] Fact-check card by ${card.speaker} (${card.id}): ` +
        (genuine.length > 0
          ? `${genuine.length} source(s) from the fact-checker itself found, listed for ${card.id} and the claims it rates: ${genuine.join(", ")}.`
          : "no source from the fact-checker itself was found; the card alone is not evidence.")
    );
  }
  return { sources: found, factChecks };
}

/**
 * The speech and screen check of a downloaded linked video, within SPEECH_STAGE_BUDGET_MS of
 * `startedAt`: the audio is cut out, then `request.run` does the rest. Never throws. When the
 * time runs out the running step is stopped, and the result keeps what was finished.
 */
async function runSpeechStage(request: SpeechRequest, video: DownloadedVideo, startedAt: number, result: VideoSpeech): Promise<VideoSpeech> {
  const controller = new AbortController();
  const stage: SpeechStage = { signal: controller.signal, deadlineAt: startedAt + SPEECH_STAGE_BUDGET_MS, step: "cutting out the audio", result };
  const finish = (speech: VideoSpeech): VideoSpeech => {
    speech.seconds = Number(secondsSince(startedAt));
    return speech;
  };
  const work = (async () => {
    const probe = video.audioFile ? await probeAudioFile(video.path) : await probeVideoFile(video.path);
    result.video_seconds = probe?.duration_seconds ?? (video.audioFile ? null : video.durationSeconds);
    const skip = video.audioFile
      ? audioFileSkipReason({ durationSeconds: result.video_seconds, codec: probe?.audio_codec ?? null, hasAudio: probe?.has_audio ?? null })
      : speechSkipReason({ durationSeconds: result.video_seconds, hasAudio: probe?.has_audio ?? null });
    if (skip) {
      result.status = "skipped";
      result.reason = skip;
      return;
    }
    const audioStartedAt = Date.now();
    const audio = await extractAudioTrack(video.path, probe?.audio_codec ?? null, video.dir, stage.signal, video.audioFile ? FFMPEG_AUDIO_FILE_INPUT_ARGS : FFMPEG_FILE_INPUT_ARGS);
    if ("error" in audio) {
      result.status = "failed";
      result.reason = `The audio could not be cut out of the ${video.audioFile ? "file" : "video"} (${audio.error}).`;
      return;
    }
    result.audio = { codec: probe?.audio_codec ?? null, bytes: audio.bytes, copied: audio.copied, seconds: Number(secondsSince(audioStartedAt)) };
    console.log(
      `[Speech] Audio cut out in ${result.audio.seconds}s: ${Math.round(audio.bytes / 1024)} KB, ` +
        `${audio.copied ? `${result.audio.codec} copied as it is` : `${result.audio.codec ?? "unknown codec"} re-encoded to 16 kHz mono FLAC`}.`
    );
    await request.run(video, audio, stage);
  })();
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<"late">((resolve) => (timer = setTimeout(() => resolve("late"), Math.max(0, stage.deadlineAt - Date.now()))));
  try {
    const outcome = await Promise.race([work.then(() => "ok" as const), late]);
    if (outcome === "late") {
      controller.abort();
      work.catch(() => {});
      console.warn(`[Speech] The ${SPEECH_STAGE_BUDGET_MS / 1000}s limit ran out while ${stage.step}; going on without the rest.`);
      return finish({
        ...structuredClone(result),
        status: "timed_out",
        reason: `The speech and screen check stopped at its ${SPEECH_STAGE_BUDGET_MS / 1000} s limit while ${stage.step}. The report goes on without what was not finished.`,
      });
    }
    return finish(result);
  } catch (err: any) {
    console.warn(`[Speech] The speech and screen check failed: ${err?.message || err}`);
    return finish({ ...result, status: "failed", reason: `The speech and screen check failed (${clipText(String(err?.message || err), 160)}).` });
  } finally {
    clearTimeout(timer);
  }
}

// The extension an uploaded audio file is written with, by its type (see server/mediaType.ts)
const AUDIO_FILE_EXTENSIONS: Record<string, string> = {
  "audio/mpeg": ".mp3",
  "audio/mp4": ".m4a",
  "audio/x-m4a": ".m4a",
  "audio/aac": ".aac",
  "audio/wav": ".wav",
  "audio/x-wav": ".wav",
  "audio/ogg": ".ogg",
  "audio/flac": ".flac",
  "audio/aiff": ".aiff",
  "audio/x-aiff": ".aiff",
};

/**
 * Checks one piece of media with Sightengine, whether it was uploaded or linked: the image
 * itself, or frames sampled from the video. For an upload it also returns what can be read
 * locally (image dimensions and EXIF, or ffprobe for a video). `onFrames` is given a video's
 * frames as soon as they are cut, before Sightengine sees them.
 * Never throws. Logs the Sightengine operations the request used.
 */
async function analyzeMedia(source: MediaSource, onFrames?: (frames: SampledFrame[]) => void): Promise<MediaAnalysis> {
  const usage: SightengineUsage = { checks: 0, operations: null, unreported: 0 };
  const deadlineAt = Date.now() + MEDIA_SENSOR_BUDGET_MS;
  let analysis: MediaAnalysis;
  try {
    if (source.kind === "upload" && source.isAudio) {
      // An audio file: no image or frame for Sightengine. When its speech is to be checked, it is
      // written to a temp file for ffprobe and ffmpeg, removed when the stage ends.
      const visual = visualNotMeasured("Not checked (audio file)", { detail: "Sightengine checks images and video frames; this is an audio file." });
      const speech = source.speech;
      const extension = AUDIO_FILE_EXTENSIONS[source.mime ?? ""] ?? ".bin";
      const fileTags = await readAudioFileTags(source.buffer, extension);
      if (speech) {
        const done = await withTempDir(async (dir) => {
          const audioPath = path.join(dir, `upload${extension}`);
          await fs.promises.writeFile(audioPath, source.buffer);
          const begun = emptySpeech("done", null, SPEECH_STAGE_BUDGET_MS / 1000);
          begun.from = "audio";
          return runSpeechStage(speech, { path: audioPath, dir, durationSeconds: 0, audioFile: true }, Date.now(), begun);
        }).catch((err: any) => {
          const failed = emptySpeech("failed", `The speech check did not run (${clipText(String(err?.message || err), 160)}).`, SPEECH_STAGE_BUDGET_MS / 1000);
          failed.from = "audio";
          return failed;
        });
        speech.done(done);
      }
      analysis = { visual, probe: null, imageMetadata: null, fileTags };
    } else if (source.kind === "upload" && !source.isVideo) {
      analysis = await checkImageBytes(source.buffer, source.mime, deadlineAt, usage);
    } else if (source.kind === "upload") {
      // The upload is written to a temp file because ffprobe and ffmpeg read from disk. The file
      // and every frame cut from it live in one directory that is removed when this returns. When
      // its speech is to be checked, the stage reads the same file (see runSpeechStage), and the
      // directory is kept until the stage ends.
      const speech = source.speech;
      let speechReported = false;
      const reportSpeech = (result: VideoSpeech) => {
        if (speechReported) return;
        speechReported = true;
        speech?.done(result);
      };
      try {
        analysis = await withTempDir(async (dir) => {
          const extension = source.fileName?.match(/\.(mp4|mov|webm|avi|mkv)$/i)?.[0].toLowerCase() ?? ".bin";
          const videoPath = path.join(dir, `upload${extension}`);
          await fs.promises.writeFile(videoPath, source.buffer);
          const probe = await probeVideoFile(videoPath);
          // The stage checks the length and the audio track itself, and says why when it skips
          const speechWork = speech
            ? runSpeechStage(
                speech,
                { path: videoPath, dir, durationSeconds: probe?.duration_seconds ?? 0 },
                Date.now(),
                emptySpeech("done", null, SPEECH_STAGE_BUDGET_MS / 1000)
              ).then((done) => {
                reportSpeech(done);
                return done;
              })
            : null;
          const sampled = await sampleVideoFrames(videoPath, probe?.duration_seconds ?? null, dir);
          if (!Array.isArray(sampled)) {
            await speechWork;
            return { visual: sampled, probe, imageMetadata: null };
          }
          onFrames?.(sampled);
          const visual = await checkVideoFrames(sampled, deadlineAt, usage);
          await speechWork;
          return { visual, probe, imageMetadata: null, videoFrames: sampled };
        });
      } finally {
        reportSpeech(emptySpeech("failed", "The speech and screen check did not run to the end.", SPEECH_STAGE_BUDGET_MS / 1000));
      }
    } else if (source.isVideo) {
      // ffprobe and ffmpeg read the linked video through the media relay, which fetches it
      // with the same private-address checks as every other user-supplied URL. When its speech
      // is to be checked, the video is downloaded once instead (through safeFetch too), and its
      // frames and audio are read from that file.
      const speech = source.speech;
      let speechReported = false;
      const reportSpeech = (result: VideoSpeech) => {
        if (speechReported) return;
        speechReported = true;
        speech?.done(result);
      };
      try {
        analysis = await withTempDir((dir) =>
          withMediaRelay(source.url, async (relayUrl) => {
            // The length decides which frames to sample: the post's own figure, else ffprobe on the URL
            const duration = source.durationSeconds ?? (await probeVideoFile(relayUrl))?.duration_seconds ?? null;
            let frameInput = relayUrl;
            let speechWork: Promise<VideoSpeech> | null = null;
            if (speech) {
              const stageStartedAt = Date.now();
              // "done" until a step fails or the time runs out
              const result = emptySpeech("done", null, SPEECH_STAGE_BUDGET_MS / 1000);
              result.video_seconds = duration;
              const skip = duration === null || duration > SPEECH_MAX_VIDEO_SECONDS ? speechSkipReason({ durationSeconds: duration, hasAudio: null }) : null;
              if (skip) {
                reportSpeech({ ...result, status: "skipped", reason: skip });
              } else {
                const videoPath = path.join(dir, "linked-video.mp4");
                const download = await downloadVideoToFile(source.url, videoPath, { maxBytes: VIDEO_DOWNLOAD_MAX_BYTES, timeoutMs: VIDEO_DOWNLOAD_TIMEOUT_MS });
                if ("error" in download) {
                  console.warn(`[Speech] The video was not downloaded (${download.error}); its frames are read through the relay and its speech is not checked.`);
                  reportSpeech({ ...result, status: "failed", reason: `The video could not be downloaded for the speech check (${download.error}).`, seconds: Number(secondsSince(stageStartedAt)) });
                } else {
                  console.log(`[Speech] Video downloaded once in ${download.seconds}s: ${(download.bytes / 1024 / 1024).toFixed(1)} MB; its frames and audio are read from it.`);
                  result.download = { bytes: download.bytes, seconds: download.seconds };
                  frameInput = videoPath;
                  speechWork = runSpeechStage(speech, { path: videoPath, dir, durationSeconds: duration as number }, stageStartedAt, result).then((done) => {
                    reportSpeech(done);
                    return done;
                  });
                }
              }
            }
            const sampled = await sampleVideoFrames(frameInput, duration, dir);
            if (!Array.isArray(sampled)) {
              await speechWork;
              return { visual: sampled, probe: null, imageMetadata: null };
            }
            onFrames?.(sampled);
            const visual = await checkVideoFrames(sampled, deadlineAt, usage);
            // The temp directory, and the downloaded video in it, are kept until the stage ends
            await speechWork;
            return { visual, probe: null, imageMetadata: null, videoFrames: sampled };
          })
        );
      } finally {
        // Whatever happened above, the request is told the stage is over
        reportSpeech(emptySpeech("failed", "The speech and screen check did not run to the end.", SPEECH_STAGE_BUDGET_MS / 1000));
      }
    } else {
      const off = sightengineOff();
      if (off) {
        analysis = { visual: off, probe: null, imageMetadata: null };
      } else {
        const image = await (source.download ?? downloadLinkedImage(source.url, deadlineAt));
        analysis =
          "error" in image
            ? { visual: visualNotMeasured(SENSOR_ERROR, { detail: image.error }), probe: null, imageMetadata: null }
            : // File facts are reported for uploads only, so a linked image's metadata is not kept
              { ...(await checkImageBytes(image.buffer, image.mime, deadlineAt, usage)), imageMetadata: null };
      }
    }
  } catch (err: any) {
    console.warn(`[Sightengine] Media check failed: ${describeSensorError(err)}`);
    analysis = {
      visual: visualNotMeasured(SENSOR_ERROR, { detail: `The media could not be checked (${describeSensorError(err)})` }),
      probe: null,
      imageMetadata: null,
    };
  }
  analysis.visual.sightengine_checks = usage.checks;
  analysis.visual.sightengine_operations = usage.operations;

  if (usage.checks === 0) {
    console.log(`[Sightengine] Operations used for this request: 0 (no check was sent: ${analysis.visual.manipulation_status}).`);
  } else {
    console.log(
      `[Sightengine] Operations used for this request: ${usage.operations ?? "not reported by Sightengine"} ` +
        `(${usage.checks} check.json call(s) with models ${SIGHTENGINE_MODELS}; documented cost ${SIGHTENGINE_DOCUMENTED_OPS_PER_CHECK} per successful call` +
        `${usage.unreported > 0 ? `; ${usage.unreported} response(s) carried no operations count` : ""}).`
    );
  }
  return analysis;
}

// ==============================================================================
// 4. FACT-CHECK SYSTEM PROMPT
// ==============================================================================

// The system prompt and its compact form for video answers live in server/systemPrompt.ts


// ==============================================================================
// 5. RESPONSE FORMATTER
// Shapes the response for the UI. It fills gaps with null / "Not provided" /
// "Not checked" only; it never substitutes a value that looks like a result.
// ==============================================================================

const NOT_PROVIDED = "Not provided by the model.";
const VERDICT_LABELS = ["Supported", "Contradicted", "Misleading", "Unverified", "Mixed", "Opinion"];
const SOURCE_STANCES = ["supports", "refutes", "neutral", "unclear"];

interface ResponseExtras {
  // The claim as submitted, used for the scope line when the model gives none
  claimText?: string;
  // The post's own text or what the user typed, without stand-ins; "" for a file with no text
  ownText?: string;
  // false when the request carried no claim text or post text (a bare file or media link)
  hasClaimText?: boolean;
  // ffprobe metadata of an uploaded video (null when ffprobe is missing or failed)
  mediaProbe?: MediaProbe | null;
  // An uploaded audio file's metadata tags (null when not read); for the report only
  fileTags?: FileTags | null;
  // A small JPEG thumbnail (data URL) of an uploaded video's first sampled frame; null when none was made
  uploadedVideoThumbnail?: string | null;
  // Dimensions and EXIF read from an uploaded image (null when no image was uploaded)
  imageMetadata?: ImageMetadata | null;
  // What media, if any, was attached to the request the answering model received
  modelMediaInput?: ModelMediaInput;
  // How the post's image was changed before it was sent ("scaled down from ..."); null when it was not
  postImageChange?: string | null;
  // How many of the post's images the answering model was sent (Gemini: up to POST_IMAGES_MAX;
  // other models: the first only), and how many the post has, up to that many
  postImagesSent?: number;
  postImagesInPost?: number;
  // true when the post's image is a YouTube video's thumbnail (the video is not downloaded)
  postImageIsVideoThumbnail?: boolean;
  // Where the video frames sent to a model were cut ("2.5s"), in time order
  modelFrameTimes?: string[];
  // Notes on the post's media given to the query writer; null when none were asked for
  visualNotes?: VisualNotes | null;
  // Google Lens's exact matches for an X post's image (see reverseImageSearch); null when not searched
  reverseImage?: ReverseImageResult | null;
  // The speech and screen check of a linked video; null when it was not asked for
  videoSpeech?: VideoSpeech | null;
  // true for a social post with an image or video, or a video uploaded with a claim: the media
  // rule applies (see mediaTieBreach)
  postPresentsMedia?: boolean;
  // true for a social post's video or an uploaded video: who speaks in it is checked (see attributionTied)
  mediaIsVideo?: boolean;
  // Display name of the model that produced `data`; omitted when no model answered
  answeredBy?: string;
  // The fact-checks of matching media the fact-checkers' sites search added, with their ties to
  // this post (see server/mediaFactCheck.ts), and the media's noun
  mediaFactChecks?: Array<Omit<MediaFactCheck, "number">>;
  mediaFactCheckNoun?: "video" | "photo";
  // Fact-checkers' pages that search found about a different or earlier event: listed under
  // "Other fact-checks" only
  otherMediaFactChecks?: PublishedFactCheck[];
  // For a backup tier's answer: whether its Supported, Contradicted and Misleading claims were
  // shown part by part by quoted sources (see server/backupCheck.ts); omitted for Gemini, and
  // when nothing had one of those verdicts
  backupCheck?: BackupCheckResult | null;
  isFallback?: boolean;
  fallbackReason?: string;
  // Outcome of the Fact Check Tools API lookup for this request
  factCheckLookup?: FactCheckLookup;
  // Outcome of the live web search for this request
  searchStatus?: WebSearchStatus;
  // Every query the web search was run with: one, or two when a second search was needed
  searchQueries?: string[];
  // How much of the retrieved evidence was actually put into the answering model's prompt
  // (a tier with a small token limit may be given less than was retrieved)
  evidenceGiven?: {
    search_results: number;
    fact_checks: number;
    snippet_chars: number;
    citations: Citation[];
    source_texts?: Record<number, string>;
    video_claims_rated?: number;
    // Sources that are not social media found for this request, numbered for this tier or not
    usable_found?: number;
    // The text of each numbered source as the model was shown it
    given_texts?: Record<number, string>;
  };
}

// One numbered source as the answering model saw it
interface Citation {
  number: number;
  kind: string;
  url: string;
  publisher: string | null;
  title: string | null;
  source_type: SourceType;
  // Whether this source can tie a post's image or video to the event (see canTieMedia)
  can_tie_media: boolean;
  // Whether it is about the post itself: it carries the post's video, or is the outlet's report
  // of its own post (see server/outletPost.ts). Such a source ties the media whichever source
  // the model names.
  about_post_itself?: boolean;
  // Whether it is tied to this exact media: it names the post's URL or account, carries its video
  // or post ID, or quotes the post's text on a fact-checker's page or a debunk (see mediaTieRule)
  tied_to_post?: boolean;
  // The rating it gives a video or image when it is a fact-checker's page rating media (see
  // mediaRatingOf); null otherwise
  media_rating?: string | null;
  // Whether it is a fact-checker's page about a video or image, rated or not (see aboutMediaPage)
  about_media?: boolean;
  // The video claims whose group search or fact-check lookup found it, and the claim whose
  // shown article it is
  video_claims?: string[];
  // For a search result: how many characters of it the model saw, and whether it was trimmed
  seen_chars?: number;
  trimmed?: boolean;
  shown_article_for?: string;
  // The source's date as its search result, its page or the fact-check gave it; null when unknown
  date?: string | null;
}

// The model returns the sources it relied on as { n, stance }. Replace each number with the
// URL it stands for, so the usual merge can match it to the retrieved entry.
function sourcesByNumber(modelSources: unknown, citations: Citation[]): unknown {
  if (!Array.isArray(modelSources)) return modelSources;
  const byNumber = new Map(citations.map((c) => [c.number, c]));
  return modelSources.map((raw) => {
    if (!raw || typeof raw !== "object") return raw;
    const entry = raw as Record<string, unknown>;
    const cited = byNumber.get(Number(String(entry.n ?? entry.number ?? "").replace(/[^\d]/g, "")));
    return cited && !entry.url ? { ...entry, url: cited.url } : entry;
  });
}

// ok: results came back. no_results: the search ran and returned nothing (or failed).
// "limit_reached": nothing came back because every configured provider has used up its quota this month
// "skipped_opinion": not searched because the post's text is only an opinion with no video claims to check
type WebSearchStatus = "ok" | "no_results" | "not_configured" | "skipped_no_claim_text" | "limit_reached" | "skipped_opinion";

// A 0-100 score only when one was actually supplied; never a stand-in number
function percentOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : null;
}

function textOr(value: unknown, fallback: string): string {
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

// Comparable form of a URL, or "" when the string is not a plausible web address
// Query parameters that track where a visitor came from and do not change the page
const TRACKING_PARAM =
  /^(utm_.*|fbclid|gclid|gclsrc|dclid|msclkid|yclid|twclid|igshid|mc_cid|mc_eid|_ga|_gl|ref|ref_src|ref_url|cid|cmpid|ito|ocid|smid|ncid|spm|taid|amp|outputtype|guccounter|guce_referrer|guce_referrer_sig)$/i;

// Comparison key for a URL: host without www./m./amp. prefixes, path without AMP or index
// suffixes, tracking parameters and the fragment dropped. Used only to match links; the URL
// shown to the reader is never rewritten.
function urlKey(rawUrl: unknown): string {
  if (typeof rawUrl !== "string" || !/^https?:\/\//i.test(rawUrl.trim())) return "";
  try {
    const u = new URL(rawUrl.trim());
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(u.hostname)) return "";
    const host = u.hostname.toLowerCase().replace(/^((www|m|mobile|amp)\.)+/, "");
    const path = u.pathname
      .toLowerCase()
      .replace(/\/index\.(html?|php)$/, "")
      .replace(/\/+$/, "")
      .replace(/(\/amp|\.amp)$/, "")
      .replace(/^\/amp(?=\/)/, "");
    const params = Array.from(u.searchParams.entries())
      .filter(([name]) => !TRACKING_PARAM.test(name))
      .map(([name, value]) => `${name.toLowerCase()}=${value.toLowerCase()}`)
      .sort();
    return `${host}${path}${params.length > 0 ? `?${params.join("&")}` : ""}`;
  } catch {
    return "";
  }
}

// How far a URL is from the page's regular address: 0 for the regular URL, and one more for
// each mark of an AMP or mobile copy (an amp. / m. / mobile. host, an /amp path, an amp
// parameter). These are the same variations urlKey() ignores when it matches two links.
function urlVariantRank(rawUrl: unknown): number {
  try {
    const u = new URL(String(rawUrl).trim());
    const host = u.hostname.toLowerCase().replace(/^www\./, "");
    const pathName = u.pathname.toLowerCase().replace(/\/+$/, "");
    let rank = 0;
    if (/^(amp|m|mobile)\./.test(host)) rank++;
    if (/(^|\/)amp(\/|$)/.test(pathName) || /\.amp$/.test(pathName)) rank++;
    if (u.searchParams.has("amp") || (u.searchParams.get("outputType") ?? u.searchParams.get("outputtype") ?? "").toLowerCase() === "amp") rank++;
    return rank;
  } catch {
    return 0;
  }
}

// The part of a host that names the site: "edition.cnn.com" and "amp.cnn.com" are both "cnn.com"
function siteOf(rawUrl: unknown): string {
  try {
    const labels = new URL(String(rawUrl)).hostname.toLowerCase().split(".");
    const twoPartSuffix = labels.length >= 3 && labels[labels.length - 1].length === 2 && /^(co|com|org|net|gov|ac|edu)$/.test(labels[labels.length - 2]);
    return labels.slice(twoPartSuffix ? -3 : -2).join(".");
  } catch {
    return "";
  }
}

// A title reduced to its words, without a trailing site name ("... | CNN") or a search
// engine's cut-off marker ("...")
function titleWords(rawTitle: unknown): string[] {
  let title = String(rawTitle ?? "").normalize("NFKC").toLowerCase().replace(/(\.{3}|\u2026)\s*$/, "");
  const parts = title.split(/\s+[|\u2013\u2014-]\s+/);
  if (parts.length > 1 && parts[parts.length - 1].split(/\s+/).length <= 4) title = parts.slice(0, -1).join(" ");
  return title.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

const TITLE_MATCH_MIN_WORDS = 5;
const TITLE_MATCH_MIN_OVERLAP = 0.85;

// Near-identical titles: one is the other cut short, or they share almost all their words.
// Short titles are never matched this way, since they are too easy to share by chance.
function titlesNearlyIdentical(a: unknown, b: unknown): boolean {
  const wordsA = titleWords(a);
  const wordsB = titleWords(b);
  const [shorter, longer] = wordsA.length <= wordsB.length ? [wordsA, wordsB] : [wordsB, wordsA];
  if (shorter.length < TITLE_MATCH_MIN_WORDS) return false;
  // The last word may itself be cut short ("... harbour mou...")
  const lastIndex = shorter.length - 1;
  if (shorter.every((word, i) => longer[i] === word || (i === lastIndex && longer[i]?.startsWith(word)))) return true;
  const setA = new Set(wordsA);
  const setB = new Set(wordsB);
  const shared = Array.from(setA).filter((word) => setB.has(word)).length;
  return shared / (setA.size + setB.size - shared) >= TITLE_MATCH_MIN_OVERLAP;
}

// Two entries are the same source when their normalized URLs match or, failing that, when
// they are on the same site with near-identical titles.
function isSameSource(a: { url?: unknown; title?: unknown }, b: { url?: unknown; title?: unknown }): boolean {
  const keyA = urlKey(a.url);
  const keyB = urlKey(b.url);
  if (keyA && keyA === keyB) return true;
  const site = siteOf(a.url);
  return site !== "" && site === siteOf(b.url) && titlesNearlyIdentical(a.title, b.title);
}

/**
 * Combines search results with the sources the model wrote. Every entry is tagged with its
 * origin: "retrieved" (returned by Tavily/SerpAPI in this request) or "model-cited" (written
 * by the model; the link was not fetched or checked by this server).
 */
function mergeSources(retrieved: any[], modelSources: unknown, factChecks: PublishedFactCheck[] = []): any[] {
  const merged = retrieved.map((s) => ({ ...s }));
  const byUrl = new Map<string, any>();
  for (const s of merged) {
    const key = urlKey(s.url);
    if (key) byUrl.set(key, s);
  }
  if (!Array.isArray(modelSources)) return merged;

  const factCheckByUrl = new Map<string, PublishedFactCheck>();
  for (const fc of factChecks) {
    const key = urlKey(fc.url);
    if (key) factCheckByUrl.set(key, fc);
  }

  for (const raw of modelSources) {
    if (!raw || typeof raw !== "object") continue;
    const m = raw as Record<string, unknown>;
    const stanceText = typeof m.stance === "string" ? m.stance.trim().toLowerCase() : "";
    const stance = SOURCE_STANCES.includes(stanceText) ? stanceText : undefined;

    // The model citing one of the search results: keep the retrieved entry, attach the model's stance
    const key = urlKey(m.url);
    const match = key ? byUrl.get(key) : undefined;
    if (match) {
      if (stance) match.stance = stance;
      continue;
    }

    // The model citing a fact-check the Fact Check API returned: that link was retrieved in this
    // request, so it is listed with the API's own details rather than as an unchecked citation
    const factCheck = key ? factCheckByUrl.get(key) : undefined;
    if (factCheck) {
      let fcDomain = factCheck.publisher_site || "";
      if (!fcDomain) {
        try {
          fcDomain = new URL(factCheck.url).hostname.replace(/^www\./, "");
        } catch {}
      }
      const entry = {
        title: factCheck.title || undefined,
        publisher: factCheck.publisher || fcDomain,
        domain: fcDomain || undefined,
        url: factCheck.url,
        snippet: `Rated "${factCheck.textual_rating ?? "no rating given"}"${factCheck.claim_text ? `. Claim reviewed: ${factCheck.claim_text}` : ""}`,
        date: factCheck.review_date || undefined,
        relevance: textOr(m.relevance, "") || undefined,
        role: textOr(m.role, "") || undefined,
        stance,
        origin: "retrieved",
        retrieved_via: "google_factcheck",
      };
      merged.push(entry);
      byUrl.set(key, entry);
      continue;
    }

    const url = key ? String(m.url).trim() : "";
    let domain = textOr(m.domain, "");
    if (!domain && url) {
      try {
        domain = new URL(url).hostname.replace(/^www\./, "");
      } catch {}
    }
    const publisher = textOr(m.publisher, domain);
    if (!publisher && !url) continue;

    const entry = {
      title: textOr(m.title, "") || undefined,
      publisher,
      domain: domain || undefined,
      url,
      snippet: textOr(m.snippet, "") || undefined,
      date: textOr(m.date, "") || undefined,
      relevance: textOr(m.relevance, "") || undefined,
      role: textOr(m.role, "") || undefined,
      stance,
      origin: "model-cited",
    };
    merged.push(entry);
    if (key) byUrl.set(key, entry);
  }

  return merged;
}

function formatVerificationResponse(
  fingerprint: string,
  data: any,
  sources: any[],
  engine: string,
  duration: number,
  isMedia: boolean,
  unfurled?: UnfurledPost | null,
  mediaBuffer?: Buffer,
  mediaMime?: string,
  fileName?: string,
  forensicsTelemetry?: { visual: VisualForensicsResult },
  extras: ResponseExtras = {}
) {
  // Scores pass through only when supplied; a missing score stays null
  const scores = data.scores || {};
  const reportedScores = {
    claim_support_percent: percentOrNull(scores.claim_support_percent),
    evidence_quality_percent: percentOrNull(scores.evidence_quality_percent),
    source_independence_percent: percentOrNull(scores.source_independence_percent),
    overall_confidence_percent: percentOrNull(scores.overall_confidence_percent),
    confidence_rationale: textOr(scores.confidence_rationale, ""),
  };

  const ov = data.overall_verdict || {};
  const submittedClaim = unfurled?.verbatimContent || extras.claimText || "";
  const reportedVerdict = {
    verdict_label: VERDICT_LABELS.includes(ov.verdict_label) ? ov.verdict_label : "Unverified",
    scope: textOr(ov.scope, submittedClaim ? submittedClaim.slice(0, 160) : NOT_PROVIDED),
    what_is_confirmed: textOr(ov.what_is_confirmed, NOT_PROVIDED),
    what_is_disputed_or_needs_context: textOr(ov.what_is_disputed_or_needs_context, NOT_PROVIDED),
    what_remains_unknown: textOr(ov.what_remains_unknown, NOT_PROVIDED),
    takeaway: textOr(ov.takeaway, NOT_PROVIDED),
    confidence_score: percentOrNull(ov.confidence_score) ?? reportedScores.overall_confidence_percent,
  };

  // The content being checked has no number (see server/checkedContent.ts): an entry of the
  // model's "sources" that names no numbered source, or names the post or a page read from it,
  // is dropped before any rule counts it
  if (Array.isArray(data.sources) && extras.evidenceGiven) {
    const citations = extras.evidenceGiven.citations;
    const { kept, dropped } = keepNumberedSources(data.sources, (n) => citations.find((c) => c.number === n)?.url ?? null, checkedContentUrlKeys(unfurled));
    if (dropped.length > 0) console.warn(`[Evidence] Dropped the answer's "sources" entries ${dropped.map((n) => `[${n}]`).join(", ")}: not a numbered source, or the content being checked.`);
    data.sources = kept;
  }

  // Media with no claim text: there is no claim, so there is no verdict to give. The response
  // is a media check (sensor readings and file facts), and the label is held at Unverified.
  const requestHasMedia =
    Boolean(isMedia && mediaBuffer) ||
    Boolean(unfurled && ((unfurled.isVideo && unfurled.videoUrl) || (unfurled.mediaUrls && unfurled.mediaUrls.length > 0)));
  const mediaCheckOnly = requestHasMedia && extras.hasClaimText === false;
  if (mediaCheckOnly) reportedVerdict.verdict_label = "Unverified";

  // With every search provider's quota used up, nothing was searched, so no verdict is
  // decisive: a decisive answer (resting on a published fact-check alone, say) is shown as
  // Unverified, and the response says why
  let verdictAdjustment: { original_verdict: string; reason: string; unshown?: { claim: string; why: string } } | null = null;
  const underLimit = verdictUnderSearchLimit(reportedVerdict.verdict_label, extras.searchStatus);
  if (underLimit) {
    verdictAdjustment = { original_verdict: reportedVerdict.verdict_label, reason: underLimit.reason };
    console.warn(`[Evidence] Verdict changed from ${reportedVerdict.verdict_label} to Unverified: ${SEARCH_LIMIT_USED_UP}.`);
    reportedVerdict.verdict_label = underLimit.label;
  }

  // Evidence rule: a decisive verdict must cite at least one source that is not social media.
  // The prompt asks for this; this check enforces it. A verdict that fails is shown as
  // Unverified, and the response says what the model originally answered and why it changed.
  // What the model saw in attached media carries no number, so a verdict resting on it alone
  // (with no source cited) fails here too (see server/evidenceRule.ts).
  const breach = extras.answeredBy ? evidenceRuleBreach(reportedVerdict.verdict_label, data, extras.evidenceGiven?.citations ?? []) : null;
  if (breach) {
    const original = reportedVerdict.verdict_label;
    const citedList = breach.kind === "only_social" ? breach.cited.map((n) => `[${n}]`).join(", ") : "";
    const why =
      breach.kind === "only_social"
        ? `it cited only social media posts (${citedList}), which can show that a claim is circulating but cannot confirm or refute it`
        : breach.kind === "nothing_cited"
        ? "it did not cite any of the sources it was given"
        : "it was given no sources to cite";
    // The notice is written in Hindi for a claim in Devanagari, like the rest of the reply
    const whyInHindi =
      breach.kind === "only_social"
        ? `उसने केवल सोशल मीडिया पोस्ट का हवाला दिया (${citedList}), जो यह तो दिखा सकती हैं कि दावा फैल रहा है, पर उसकी पुष्टि या खंडन नहीं कर सकतीं`
        : breach.kind === "nothing_cited"
        ? "उसने दिए गए किसी भी स्रोत का हवाला नहीं दिया"
        : "उसे हवाला देने के लिए कोई स्रोत नहीं दिया गया था";
    verdictAdjustment = {
      original_verdict: original,
      reason: isMostlyDevanagari(extras.claimText ?? "")
        ? `मॉडल ने "${original}" जवाब दिया था, लेकिन ${whyInHindi}। किसी भी निष्कर्ष के लिए कम से कम एक ऐसे स्रोत का हवाला ज़रूरी है जो सोशल मीडिया न हो, इसलिए यह नतीजा Unverified दिखाया गया है।`
        : `The model answered "${original}", but ${why}. A verdict needs at least one cited source that is not social media, so this result is shown as Unverified.`,
    };
    reportedVerdict.verdict_label = "Unverified";
    // Statements the model flagged as false rested on the same unsupported verdict
    data.text_audit = { has_inaccuracies: false, incorrect_segments: [] };
    console.warn(`[Evidence] Verdict downgraded from ${original} to Unverified: ${why}.`);
  }

  // Loaded words, on every tier: a claim that calls something fake, a fraud, illegal,
  // deliberate, a conspiracy, a scam or rigged is not Supported unless a source the model cited
  // uses a word of the same kind in what it was shown (see server/loadedWords.ts). A video's
  // claims get the same check one by one (see applyVideoClaimAnswers).
  const shownTexts = extras.evidenceGiven?.given_texts ?? null;
  if (!verdictAdjustment && extras.answeredBy && reportedVerdict.verdict_label === "Supported" && extras.claimText && shownTexts) {
    const cited = [...citedSourceNumbers(data)].map((n) => ({
      text: shownTexts[n] ?? "",
      title: extras.evidenceGiven?.citations.find((c) => c.number === n)?.title ?? null,
    }));
    let missing = missingLoadedWords([extras.claimText], cited);
    // A loaded word inside an attribution ("X alleged illegal ...") is exempt when a cited source
    // ties the attribution to X and a source reports X using that word (see attributedWordsCheck)
    if (missing.length > 0) {
      const citations = extras.evidenceGiven?.citations ?? [];
      const asSource = (c: Citation): AttributionSource => ({
        number: c.number,
        text: [extras.evidenceGiven?.source_texts?.[c.number], shownTexts[c.number]].filter(Boolean).join("\n"),
        title: c.title,
        source_type: c.source_type,
        url: c.url,
      });
      const citedNumbers = citedSourceNumbers(data);
      const attributed = attributedWordsCheck(
        extras.claimText,
        missing,
        citations.filter((c) => citedNumbers.has(c.number)).map(asSource),
        citations.map(asSource),
        (src, name) => attributionTied(src, name),
        namesSpeaker
      );
      if (attributed) {
        console.log(`[Evidence] ${describeAttributedWords(attributed)}`);
        missing = missing.filter((w) => !attributed.exempt.includes(w));
      }
    }
    if (missing.length > 0) {
      const hindi = isMostlyDevanagari(extras.claimText);
      verdictAdjustment = {
        original_verdict: "Supported",
        reason: hindi ? `मॉडल ने "Supported" जवाब दिया था। ${loadedWordsReason(missing, true)}` : `The model answered "Supported". ${loadedWordsReason(missing)}`,
      };
      reportedVerdict.verdict_label = "Unverified";
      console.warn(`[Evidence] Verdict changed from Supported to Unverified: no cited source says it was ${missing.join(" or ")}.`);
    }
  }

  // A backup tier's Supported, Contradicted or Misleading stands only when the overall claim and
  // every claim given the same verdict were shown part by part by a quoted source, in a verify
  // call to another backup model (see server/backupCheck.ts); the claims that failed were made
  // Unverified in the answer before it got here
  const backupFailure = overallFailure(extras.backupCheck ?? null, reportedVerdict.verdict_label);
  if (backupFailure) {
    verdictAdjustment = { original_verdict: verdictAdjustment?.original_verdict ?? backupFailure.verdict, reason: backupFailure.notice };
    reportedVerdict.verdict_label = "Unverified";
    console.warn(`[Evidence] Verdict changed from ${backupFailure.verdict} to Unverified: ${backupFailure.failed.map((c) => `${c.id} ${c.why}`).join("; ")}.`);
  }

  // The video's claims (see applyVideoClaimAnswers): each rating under the same evidence rule,
  // with the numbers of the sources found for it in the tier that answered
  // For the media-tie rule (see mediaTieRule): every numbered source with its media rating and
  // whether it is tied to this exact media, for a post with an image or video
  const mediaTieApplies = Boolean(extras.answeredBy) && !mediaCheckOnly && (Boolean(extras.postPresentsMedia) || Boolean(isMedia && mediaBuffer));
  const mediaTieSources: MediaTieSource[] = (extras.evidenceGiven?.citations ?? []).map((c) => {
    // A page the fact-checkers' sites search found for the media keeps the tie and rating read then
    const found = (extras.mediaFactChecks ?? []).find((fc) => urlKey(fc.url) === urlKey(c.url));
    return {
      number: c.number,
      url: c.url,
      title: c.title,
      publisher: c.publisher,
      fact_checker: c.source_type === "fact-checker",
      about_media: Boolean(c.about_media) || (c.source_type === "fact-checker" && (c.media_rating ?? found?.rating ?? null) !== null),
      media_rating: c.media_rating ?? found?.rating ?? null,
      tied: Boolean(c.tied_to_post) || found?.tie === "names_post",
    };
  });
  const mediaTieResting = (numbers: number[]) =>
    numbers.map((n) => ({ number: n, social: (extras.evidenceGiven?.citations ?? []).find((c) => c.number === n)?.source_type === "social media" }));
  let mediaTieWarning: ReturnType<typeof mediaTieRule>["warning"] = null;
  const speech = extras.videoSpeech ?? null;
  let videoVerdicts: string[] = [];
  if (speech) {
    const citations = extras.evidenceGiven?.citations ?? [];
    for (const claim of speech.claims) {
      claim.verdict = null;
      claim.reasoning = null;
      claim.verdict_note = null;
      claim.relevant_sources = [];
      claim.source_numbers = extras.answeredBy ? citations.filter((c) => c.video_claims?.includes(claim.id) || c.shown_article_for === claim.id).map((c) => c.number) : [];
      if (claim.shown_article) claim.shown_article.source_number = extras.answeredBy ? citations.find((c) => c.shown_article_for === claim.id)?.number ?? null : null;
    }
    const texts = extras.evidenceGiven?.source_texts ?? {};
    const sourceFor = (n: number) => {
      const c = citations.find((x) => x.number === n);
      return c ? { source_type: c.source_type, can_tie_media: c.can_tie_media, text: texts[n] ?? `${c.title ?? ""} ${c.publisher ?? ""}`, url: c.url, kind: c.kind, publisher: c.publisher } : null;
    };
    // A tier with a small token limit is asked to rate only the most important claims
    const asked = extras.evidenceGiven?.video_claims_rated ?? speech.claims.length;
    const ratedClaims = speech.claims.slice(0, asked);
    // How many usable sources the tier was given of those found (see noRelevantSourceReason)
    const usableGiven = citations.filter((c) => c.source_type !== "social media").length;
    const coverage = {
      found: Math.max(usableGiven, extras.evidenceGiven?.usable_found ?? usableGiven),
      given: usableGiven,
      reader: extras.answeredBy?.startsWith("Gemini") ? "the answering model" : "the backup model",
    };
    // A backup tier (not Gemini) cannot decide a claim on a source it saw only a few lines of
    const thin = {
      backup: !extras.answeredBy?.startsWith("Gemini"),
      isThin: (n: number) => citations.some((c) => c.number === n && c.trimmed === true && (c.seen_chars ?? 0) < THIN_SOURCE_CHARS),
    };
    const givenTexts = extras.evidenceGiven?.given_texts ?? null;
    const givenText = givenTexts ? (n: number) => givenTexts[n] ?? null : null;
    videoVerdicts = extras.answeredBy && !mediaCheckOnly ? applyVideoClaimAnswers(data.video_claims, ratedClaims, citations, sourceFor, coverage, thin, givenText, mediaNoun(speech?.from), speech.claims.filter((c) => c.kind === "fact_check").map((c) => c.rated_claim)) : [];
    if (extras.answeredBy && !mediaCheckOnly) {
      for (const claim of speech.claims.slice(asked)) {
        claim.verdict_note = `Not rated: ${extras.answeredBy} answered this report, and its token limit leaves room to rate the ${asked} most important claims only.`;
      }
    }
    if (videoVerdicts.length > 0) {
      console.log(
        `[Evidence] Video claims rated: ${speech.claims
          .map((c) => `${c.id} ${c.verdict ?? "not rated"}${c.relevant_sources.length > 0 ? ` [${c.relevant_sources.join(", ")}]` : ""}${c.verdict_note ? ` (${clipText(c.verdict_note, 80)})` : ""}`)
          .join(", ")}.`
      );
    }
  }
  // Media-tie rule on each of the media's own claims (see mediaTieRule): a Contradicted or
  // Misleading claim resting only on fact-checkers' pages that rate media needs one tied to it
  if (speech && mediaTieApplies) {
    for (const claim of speech.claims) {
      if (claim.verdict !== "Contradicted" && claim.verdict !== "Misleading") continue;
      const rule = mediaTieRule(claim.verdict, mediaTieResting(claim.relevant_sources), mediaTieSources);
      console.log(`[Evidence] Media tie check (media claim ${claim.id}): ${rule.log}.`);
      if (rule.label && rule.reason) {
        claim.verdict = rule.label;
        claim.verdict_note = rule.reason;
        mediaTieWarning = mergeSameClipWarnings(mediaTieWarning, rule.warning);
      }
    }
  }
  delete data.video_claims;
  // The claims' ratings, most important first (null for one not rated), and as "V1 Supported"
  const rankedVideo = speech ? speech.claims.map((c) => c.verdict) : [];
  const rankedList = (speech?.claims ?? []).filter((c) => c.verdict).map((c) => `${c.id} ${c.verdict}`).join(", ");
  if (speech && speech.claims.length > 0) {
    const checked = speech.claims.filter((c) => c.verdict && c.relevant_sources.length > 0).length;
    console.log(`[Evidence] Video claims: ${speech.claims.length} found, ${checked} checked (rated with at least one relevant source).`);
  }

  // A post whose text is only an opinion takes its overall verdict from its video's claims
  // (see verdictFromRankedVideoClaims: the 3 most important by the atomic rule, and any other
  // rated false stops it from being Supported), when the model rated any of the 3. The model says whether the text is
  // only an opinion ("post_text_is_opinion"), or rated the post "Opinion".
  // A post text that says what its video shows presents the video as showing it, so it is never
  // taken as only an opinion here (see verdictRestsOnVideoClaims)
  // A post whose own image's news-like text was checked: the image's claims are rated on their own
  // and never change the post's verdict, and an opinion text keeps Opinion (see opinionPostKeepsOpinion)
  const opinionPostImage = Boolean(speech?.news_post_image) && (speech?.claims.length ?? 0) > 0;
  const keepsOpinion =
    opinionPostImage &&
    Boolean(extras.answeredBy) &&
    !breach &&
    opinionPostKeepsOpinion({
      modelLabel: reportedVerdict.verdict_label,
      modelSaysOpinion: data.post_text_is_opinion === true,
      saysWhatMediaShows: saysWhatFootageShows(extras.ownText ?? unfurled?.verbatimContent ?? ""),
    });
  const verdictFromVideo =
    !opinionPostImage &&
    Boolean(extras.answeredBy) &&
    !breach &&
    verdictRestsOnVideoClaims({
      postText: extras.ownText ?? unfurled?.verbatimContent ?? extras.claimText ?? "",
      modelSaysOpinion: data.post_text_is_opinion === true,
      modelLabel: reportedVerdict.verdict_label,
      videoVerdicts: rankedVideo,
    });
  delete data.post_text_is_opinion;
  if (keepsOpinion) {
    if (reportedVerdict.verdict_label !== "Opinion") {
      const original = reportedVerdict.verdict_label;
      verdictAdjustment = {
        original_verdict: original,
        reason: `The post's own text is an opinion, so the post is rated Opinion. The claims in its image were checked on their own${rankedList ? ` (${rankedList})` : ""} and do not change that.`,
      };
      console.warn(`[Evidence] Verdict changed from ${original} to Opinion: the post's text is an opinion; its image's claims (${rankedList || "none rated"}) are rated on their own.`);
    } else {
      console.log(`[Evidence] The post's text is an opinion and stays rated Opinion; its image's claims are rated on their own (${rankedList || "none rated"}).`);
    }
    reportedVerdict.verdict_label = "Opinion";
  } else if (verdictFromVideo) {
    const fromVideo = verdictFromRankedVideoClaims(rankedVideo) as string;
    const original = reportedVerdict.verdict_label;
    // A video sent with no text at all has no text of its own to be an opinion
    const noText = !(extras.ownText ?? "").trim();
    const noun = mediaNoun(speech?.from);
    // For the log: why the verdict follows the media's claims
    const whyFromClaims = noText ? `no text was sent with this ${noun}, so its own claims` : `the post's text is an opinion and its ${noun}'s claims`;
    if (original !== fromVideo) {
      verdictAdjustment = {
        original_verdict: original,
        reason: isMostlyDevanagari(extras.claimText ?? "")
          ? `पोस्ट का पाठ एक राय है, पर उसके ${hindiMediaNoun(speech?.from)} में तथ्य के दावे हैं (${rankedList}), इसलिए कुल नतीजा उन्हीं से तय हुआ: ${fromVideo}।`
          : noText
          ? `No text was sent with this ${mediaNoun(speech?.from)}, so its own claims were rated (${rankedList}); the overall verdict follows them: ${fromVideo}.`
          : `The post's text is an opinion, but its ${mediaNoun(speech?.from)} makes factual claims, rated ${rankedList}; the overall verdict follows them: ${fromVideo}.`,
      };
      console.warn(`[Evidence] Verdict changed from ${original} to ${fromVideo}: ${whyFromClaims} were rated ${rankedList}.`);
    } else {
      console.log(`[Evidence] ${noText ? `No text was sent with this ${noun}` : "The post's text is an opinion"}; the overall verdict ${fromVideo} follows its ${noun}'s claims (${rankedList}).`);
    }
    reportedVerdict.verdict_label = fromVideo;
  }

  // Who the post, or a claim in its video, says spoke the video's words: that they said it is its
  // own part, Supported only with a source that ties the words to them (see attributionTied)
  let speakerAttribution: { speaker: string; tied_by: number | null; tied: boolean; note: string } | null = null;
  const sa = data.speaker_attribution;
  delete data.speaker_attribution;
  if (extras.answeredBy && !breach && (extras.postPresentsMedia || extras.mediaIsVideo) && typeof sa?.speaker === "string" && sa.speaker.trim()) {
    const speakerName = sa.speaker.trim().slice(0, 80);
    const n = Number(sa.tied_by);
    const tiedBy = Number.isInteger(n) && n > 0 ? n : null;
    const citation = tiedBy !== null ? (extras.evidenceGiven?.citations ?? []).find((c) => c.number === tiedBy) : undefined;
    const tied = Boolean(
      citation &&
        attributionTied(
          { source_type: citation.source_type, text: extras.evidenceGiven?.source_texts?.[citation.number] ?? `${citation.title ?? ""}`, url: citation.url },
          speakerName
        )
    );
    speakerAttribution = {
      speaker: speakerName,
      tied_by: tied ? tiedBy : null,
      tied,
      note: tied
        ? `Source [${tiedBy}] ties the video's words to ${speakerName}.`
        : `No cited source ties the video's words to ${speakerName} (a report quoting them, or the original upload), so "${speakerName} said it" is unverified: the video could be edited or generated.`,
    };
    console.log(`[Evidence] Speaker attribution to ${speakerName}: ${tied ? `tied by [${tiedBy}]` : `not tied${tiedBy !== null ? ` ([${tiedBy}] does not name them, or is social media that is not their own upload)` : ""}`}.`);
  }

  // Atomic consistency: "Supported" only when every sub-claim the model rated is Supported
  // (see atomicConsistency in server/evidenceRule.ts); otherwise Mixed or Unverified. When the
  // verdict rests on the video's claims, its 3 most important claims count as sub-claims, and
  // any other claim only when it is rated false; when the post's own text makes the claim, the
  // video's claims are left to the step after this one.
  const videoForAtomic = verdictFromVideo
    ? [...rankedVideo.slice(0, VIDEO_VERDICT_TOP_CLAIMS), ...rankedVideo.slice(VIDEO_VERDICT_TOP_CLAIMS).filter((v) => v === "Contradicted" || v === "Misleading")].filter(Boolean)
    : [];
  const atomic =
    extras.answeredBy && !breach
      ? atomicConsistency(reportedVerdict.verdict_label, [
          ...(Array.isArray(data.atomic_claims) ? data.atomic_claims : []),
          ...videoForAtomic.map((verdict) => ({ verdict })),
          ...(speakerAttribution ? [{ verdict: speakerAttribution.tied ? "Supported" : "Unverified" }] : []),
        ])
      : null;
  if (atomic) {
    const original = reportedVerdict.verdict_label;
    const list = atomic.verdicts.join(", ");
    verdictAdjustment = {
      original_verdict: original,
      reason: isMostlyDevanagari(extras.claimText ?? "")
        ? `मॉडल ने "${original}" जवाब दिया था, लेकिन उसने दावे के हिस्सों को ${list} आँका; "Supported" के लिए हर हिस्से का Supported होना ज़रूरी है, इसलिए यह नतीजा ${atomic.label} दिखाया गया है।`
        : `The model answered "${original}", but rated the claim's parts ${list}; "Supported" needs every part supported, so this result is shown as ${atomic.label}.`,
    };
    reportedVerdict.verdict_label = atomic.label;
    console.warn(`[Evidence] Verdict changed from ${original} to ${atomic.label}: the claim's parts were rated ${list}.`);
  }

  // A post whose own text makes the claim: a video claim rated false stops it from being Supported
  // (see falseVideoClaimBlocksSupported)
  const blocked = extras.answeredBy && !breach && !verdictFromVideo && !opinionPostImage ? falseVideoClaimBlocksSupported(reportedVerdict.verdict_label, rankedVideo) : null;
  if (blocked) {
    const original = reportedVerdict.verdict_label;
    const falseOnes = (speech?.claims ?? []).filter((c) => c.verdict === "Contradicted" || c.verdict === "Misleading").map((c) => `${c.id} ${c.verdict}`).join(", ");
    verdictAdjustment = {
      original_verdict: verdictAdjustment?.original_verdict ?? original,
      reason: isMostlyDevanagari(extras.claimText ?? "")
        ? `पोस्ट का दावा Supported आँका गया, पर उसके ${hindiMediaNoun(speech?.from)} के दावे ${falseOnes} आँके गए, इसलिए यह नतीजा Mixed दिखाया गया है।`
        : `The post's claim was rated Supported, but claims made in its ${mediaNoun(speech?.from)} were rated ${falseOnes}, so this result is shown as Mixed.`,
    };
    reportedVerdict.verdict_label = blocked;
    console.warn(`[Evidence] Verdict changed from ${original} to Mixed: the video's claims ${falseOnes} were rated false.`);
  }

  // Media rule: a post's image or video is not shown to depict an event by reports that the
  // event happened. A "Supported" verdict needs a source that ties this media to the event
  // (see mediaTieBreach in server/evidenceRule.ts); without one it is shown as Unverified.
  // Not applied when the verdict came from the video's claims of an opinion post: each of those
  // carried the tie its kind needs (see videoClaimTieBreach), and a claim that states a fact does
  // not depend on what the footage shows. The post's own claim stays under the rule.
  if (verdictFromVideo && extras.postPresentsMedia && reportedVerdict.verdict_label === "Supported") {
    console.log(
      `[Evidence] Media rule not applied: the verdict rests on the video's claims (${speech?.claims.map((c) => `${c.id} ${c.kind}`).join(", ")}), each checked for the tie its kind needs.`
    );
  }
  // A source the server found to be about the post itself (see server/outletPost.ts), if any
  const aboutPostSource = (extras.evidenceGiven?.citations ?? []).find((c) => c.source_type !== "social media" && c.about_post_itself) ?? null;
  const mediaBreach =
    extras.answeredBy && !breach && !verdictFromVideo
      ? mediaTieBreach(
          reportedVerdict.verdict_label,
          data,
          Boolean(extras.postPresentsMedia),
          (n) => (extras.evidenceGiven?.citations ?? []).some((c) => c.number === n && c.source_type !== "social media" && c.can_tie_media),
          aboutPostSource?.number ?? null
        )
      : null;
  if (!mediaBreach && aboutPostSource && extras.postPresentsMedia && reportedVerdict.verdict_label === "Supported" && !verdictFromVideo) {
    console.log(
      `[Evidence] Media rule kept: source [${aboutPostSource.number}] ${aboutPostSource.url} is about the post itself (it carries the post's video, or is the outlet's report of its own post).`
    );
  }
  if (mediaBreach) {
    const original = reportedVerdict.verdict_label;
    const named = mediaBreach.named === null ? "" : ` (the model named [${mediaBreach.named}], which is not about this post or its media)`;
    const hindi = isMostlyDevanagari(extras.claimText ?? "");
    verdictAdjustment = {
      original_verdict: original,
      reason: hindi
        ? "स्रोत घटना की पुष्टि करते हैं, पर कोई यह नहीं दिखाता कि यह तस्वीर या वीडियो उसी घटना का है।"
        : "Sources confirm the event, but none shows that this media is from it.",
      // The part of the claim no source showed, for the report's list of what is unproven
      unshown: hindi
        ? { claim: extras.mediaIsVideo ? "यह वीडियो उसी घटना का है" : "यह तस्वीर उसी घटना की है", why: "किसी स्रोत ने यह नहीं दिखाया" }
        : { claim: `This ${extras.mediaIsVideo ? "video" : "image"} is from that event`, why: "not shown by any source" },
    };
    reportedVerdict.verdict_label = "Unverified";
    console.warn(`[Evidence] Verdict downgraded from ${original} to Unverified: no source ties the post's media to the event${named}.`);
  }
  delete data.media_tied_by;

  // Same-clip rule: a fact-check of matching media found by the fact-checkers' sites search
  // moves the verdict to Misleading or Contradicted only when it names this post; otherwise it keeps the verdict from being Supported, and the
  // report says the clip it rated is not confirmed to be this one (see sameClipRule)
  let sameClipWarningOut: ReturnType<typeof sameClipRule>["warning"] = null;
  if (extras.answeredBy && !mediaCheckOnly && (extras.mediaFactChecks ?? []).length > 0) {
    const citations = extras.evidenceGiven?.citations ?? [];
    const checks: MediaFactCheck[] = (extras.mediaFactChecks ?? []).map((fc) => ({ ...fc, number: citations.find((c) => urlKey(c.url) === urlKey(fc.url))?.number ?? null }));
    const stances = (Array.isArray(data.sources) ? data.sources : [])
      .map((e: any) => ({ n: Number(String(e?.n ?? e?.number ?? "").replace(/[^\d]/g, "")), stance: typeof e?.stance === "string" ? e.stance.trim().toLowerCase() : "" }))
      .filter((e: { n: number }) => Number.isInteger(e.n) && e.n > 0);
    const refutingNumbers = stances.some((e: { stance: string }) => e.stance) ? stances.filter((e: { stance: string }) => e.stance === "refutes").map((e: { n: number }) => e.n) : [...citedSourceNumbers(data)];
    const refuting = refutingNumbers.map((n: number) => ({ number: n, social: citations.find((c) => c.number === n)?.source_type === "social media" }));
    const rule = sameClipRule(reportedVerdict.verdict_label, checks, refuting, extras.mediaFactCheckNoun ?? "video");
    sameClipWarningOut = rule.warning;
    if (rule.label && rule.reason) {
      const original = reportedVerdict.verdict_label;
      verdictAdjustment = { original_verdict: verdictAdjustment?.original_verdict ?? original, reason: rule.reason };
      reportedVerdict.verdict_label = rule.label;
      console.warn(`[Evidence] Verdict changed from ${original} to ${rule.label}: ${rule.reason}`);
    } else if (rule.warning) {
      console.log(`[Evidence] Same-clip warning shown: ${rule.warning.text}`);
    }
  }
  // Media-tie rule on the overall verdict (see mediaTieRule), on every tier: the sources the
  // answer says refute the claim (or cites, when it gave no stances)
  if (mediaTieApplies) {
    const stances = (Array.isArray(data.sources) ? data.sources : [])
      .map((e: any) => ({ n: Number(String(e?.n ?? e?.number ?? "").replace(/[^\d]/g, "")), stance: typeof e?.stance === "string" ? e.stance.trim().toLowerCase() : "" }))
      .filter((e: { n: number }) => Number.isInteger(e.n) && e.n > 0);
    const resting: number[] = stances.some((e: { stance: string }) => e.stance) ? stances.filter((e: { stance: string }) => e.stance === "refutes").map((e: { n: number }) => e.n) : [...citedSourceNumbers(data)];
    const rule = mediaTieRule(reportedVerdict.verdict_label, mediaTieResting(resting), mediaTieSources);
    console.log(`[Evidence] Media tie check (overall verdict): ${rule.log}.`);
    if (rule.label && rule.reason) {
      const original = reportedVerdict.verdict_label;
      verdictAdjustment = { original_verdict: verdictAdjustment?.original_verdict ?? original, reason: rule.reason };
      reportedVerdict.verdict_label = rule.label;
      mediaTieWarning = mergeSameClipWarnings(mediaTieWarning, rule.warning);
      console.warn(`[Evidence] Verdict changed from ${original} to ${rule.label}: ${rule.reason}`);
    }
  }
  sameClipWarningOut = mergeSameClipWarnings(sameClipWarningOut, mediaTieWarning);

  // Time-match rule, on every tier: for a post published at least 30 days before this run, a
  // Supported, Contradicted or Misleading verdict needs a source the answer relied on, with that
  // verdict's stance, that is about the post's time (see server/timeMatch.ts)
  let timeMatch: TimeMatchCheck | null = null;
  if (extras.answeredBy && !mediaCheckOnly) {
    const citations = extras.evidenceGiven?.citations ?? [];
    const entries = (Array.isArray(data.sources) ? data.sources : [])
      .map((e: any) => ({ n: Number(String(e?.n ?? e?.number ?? "").replace(/[^\d]/g, "")), stance: typeof e?.stance === "string" ? e.stance.trim().toLowerCase() : "" }))
      .filter((e: { n: number }) => Number.isInteger(e.n) && e.n > 0);
    // The sources the answer relied on: its "sources" list, else the numbers its text cites
    const relied: Array<{ n: number; stance: string }> = entries.length > 0 ? entries : [...citedSourceNumbers(data)].map((n) => ({ n, stance: "" }));
    const sources: TimeMatchSource[] = relied.flatMap((e) => {
      const c = citations.find((x) => x.number === e.n);
      if (!c) return [];
      const text = [extras.evidenceGiven?.source_texts?.[c.number], extras.evidenceGiven?.given_texts?.[c.number]].filter(Boolean).join(" ");
      return [{ number: c.number, stance: e.stance || null, date: c.date ?? null, url: c.url, title: c.title, text }];
    });
    timeMatch = timeMatchCheck({ verdict: reportedVerdict.verdict_label, postDate: unfurled?.publishedDate ?? null, now: new Date(), sources });
    if (timeMatch) {
      console.log(`[Evidence] ${describeTimeMatch(timeMatch, sources.some((x) => x.stance))}`);
      if (timeMatch.label) {
        const original = reportedVerdict.verdict_label;
        verdictAdjustment = {
          original_verdict: verdictAdjustment?.original_verdict ?? original,
          reason: isMostlyDevanagari(extras.claimText ?? "") ? TIME_MATCH_NOTICE_HINDI[timeMatch.stance] : TIME_MATCH_NOTICE[timeMatch.stance],
        };
        reportedVerdict.verdict_label = timeMatch.label;
        console.warn(`[Evidence] Verdict changed from ${original} to Unverified: ${TIME_MATCH_NOTICE[timeMatch.stance]}`);
      }
    }
  }

  // Investigative findings breakdown, falling back to the model's own verdict fields
  const ifb = data.investigative_findings_breakdown || {};
  const reportedFindings = {
    independently_confirmed: textOr(ifb.independently_confirmed, reportedVerdict.what_is_confirmed),
    disputed_or_context: textOr(ifb.disputed_or_context, reportedVerdict.what_is_disputed_or_needs_context),
    remains_unknown: textOr(ifb.remains_unknown, reportedVerdict.what_remains_unknown),
  };
  data.investigative_findings_breakdown = reportedFindings;
  (reportedVerdict as any).investigative_findings_breakdown = reportedFindings;

  data.scores = reportedScores;
  data.overall_verdict = reportedVerdict;

  const keyPoints = Array.isArray(data.key_points)
    ? data.key_points.filter((k: unknown) => typeof k === "string" && k.trim())
    : [];
  // Sightengine's reading is written into the key findings by the server, from the measured
  // scores, in place of whatever the model wrote about it (see sightengineFinding): a low score
  // is said to be no sign that the media is real
  const sensed = forensicsTelemetry?.visual;
  const detectorFinding = sensed?.checked
    ? sightengineFinding({ ai: sensed.ai_generated_score, deepfake: sensed.deepfake_score, frames: sensed.temporal_breakdown.length > 0 ? sensed.frames_analyzed : null }, SIGNAL_MEDIUM)
    : null;
  data.key_points = withSightengineFinding(
    keyPoints.length > 0
      ? keyPoints
      : [
          reportedVerdict.what_is_confirmed,
          reportedVerdict.what_is_disputed_or_needs_context,
          reportedVerdict.takeaway,
        ].filter((t) => t !== NOT_PROVIDED),
    detectorFinding
  );
  // What the model says is missing and would change the verdict: 2 to 4 lines, or null when it
  // gave fewer (the report then says it was not given) and for a media check, which has no verdict
  const couldChange = (Array.isArray(data.what_could_change) ? data.what_could_change : [])
    .filter((line: unknown): line is string => typeof line === "string" && line.trim().length > 0)
    .map((line: string) => clipText(line.trim(), 240))
    .slice(0, 4);
  data.what_could_change = extras.answeredBy && !mediaCheckOnly && couldChange.length >= 2 ? couldChange : null;
  // "Know more" is never part of the verdict answer, so whatever a model puts here is dropped.
  // With KNOW_MORE_ENABLED, a model's answer that cites numbered sources keeps the claim and those
  // sources' texts in memory for an hour (see server/knowMore.ts), under the id the report sends
  // to POST /api/know-more to load background points. null: no button.
  delete data.know_more;
  data.know_more_id = null;
  const knowMoreCitations = extras.evidenceGiven?.citations ?? [];
  if (KNOW_MORE_ENABLED && extras.answeredBy && !mediaCheckOnly && knowMoreCitations.length > 0) {
    const given = extras.evidenceGiven;
    const claim = submittedClaim.trim() || reportedVerdict.scope;
    const context: KnowMoreContext = {
      claim: clipText(claim, 2000),
      sources: knowMoreCitations.map((c) => {
        const seen = given?.given_texts?.[c.number] ?? given?.source_texts?.[c.number] ?? "";
        const texts = [given?.given_texts?.[c.number], given?.source_texts?.[c.number], c.title].filter((t): t is string => typeof t === "string" && t.trim() !== "");
        return { n: c.number, title: c.title, publisher: c.publisher, date: c.date ?? null, url: c.url ?? null, text: seen || c.title || "", texts };
      }),
    };
    data.know_more_id = knowMoreStore.put(context);
    console.log(`[Know more] The claim and ${context.sources.length} numbered source(s) are kept in memory for ${Math.round(KNOW_MORE_TTL_MS / 60_000)} minutes; ${knowMoreStore.size()} check(s) kept.`);
  }
  if (!Array.isArray(data.atomic_claims)) {
    data.atomic_claims = [];
  }

  // This server has no semantic memory, narrative clustering, trend tracking, or entity
  // resolution. Drop such fields if a model volunteers them, so they are never shown as results.
  delete data.semantic_memory_match;
  delete data.narrative_cluster;
  delete data.trend_propagation;
  delete data.entity_resolution;
  // The model's source list is returned once, at the top level, with every entry tagged by origin
  delete data.sources;

  // Text audit for factual highlighting: segments the model flagged, or (when the model sent
  // no audit) its own Contradicted / Misleading atomic claims. Nothing is flagged by default.
  const isOverallSupported = reportedVerdict.verdict_label === "Supported";
  // An opinion is not rated true or false, so no part of it is flagged as false
  const isOpinion = reportedVerdict.verdict_label === "Opinion";
  const incorrectSegments: any[] = [];
  if (!isOverallSupported && !isOpinion) {
    if (data.text_audit && typeof data.text_audit === "object") {
      const modelSegments = Array.isArray(data.text_audit.incorrect_segments) ? data.text_audit.incorrect_segments : [];
      for (const seg of modelSegments) {
        if (seg && typeof seg.segment_text === "string" && seg.segment_text.trim()) {
          incorrectSegments.push({
            segment_text: seg.segment_text,
            issue: textOr(seg.issue, NOT_PROVIDED),
            verdict: textOr(seg.verdict, reportedVerdict.verdict_label),
          });
        }
      }
    } else {
      for (const ac of data.atomic_claims) {
        if (ac && (ac.verdict === "Contradicted" || ac.verdict === "Misleading") && typeof ac.claim_text === "string") {
          incorrectSegments.push({
            segment_text: ac.claim_text,
            issue: textOr(ac.reasoning, NOT_PROVIDED),
            verdict: ac.verdict,
          });
        }
      }
    }
  }
  data.text_audit = {
    has_inaccuracies: incorrectSegments.length > 0,
    incorrect_segments: incorrectSegments,
    audit_summary:
      incorrectSegments.length > 0
        ? `${incorrectSegments.length} statement(s) flagged as inaccurate.`
        : isOverallSupported
        ? "No inaccurate statement was flagged."
        : isOpinion
        ? "Rated Opinion: a view, not a factual claim, so no statement is flagged."
        : "No specific false statement was identified.",
  };

  // Strict Media Classification
  const isUploadedVideo = Boolean(
    isMedia && (mediaMime?.startsWith("video/") || fileName?.match(/\.(mp4|mov|webm|avi|mkv)$/i))
  );
  // An audio file is neither an image nor a video: it gets its own facts and is never called either
  const isUploadedAudio = Boolean(isMedia && !isUploadedVideo && mediaMime?.startsWith("audio/"));
  const isUploadedImage = Boolean(
    isMedia && !isUploadedAudio && (mediaMime?.startsWith("image/") || fileName?.match(/\.(jpg|jpeg|png|webp|gif|bmp|svg)$/i) || (!isUploadedVideo && !!mediaBuffer))
  );

  let isVideo = false;
  let isImage = false;
  let isAudio = false;
  let hasMedia = false;

  if (isUploadedVideo) {
    isVideo = true;
    hasMedia = true;
  } else if (isUploadedAudio) {
    isAudio = true;
    hasMedia = true;
  } else if (isUploadedImage) {
    isImage = true;
    hasMedia = true;
  } else if (unfurled) {
    if (unfurled.isVideo && unfurled.videoUrl) {
      isVideo = true;
      hasMedia = true;
    } else if (unfurled.mediaUrls && unfurled.mediaUrls.length > 0) {
      isImage = true;
      hasMedia = true;
    }
  }

  const isUploadedMedia = isUploadedVideo || isUploadedImage || isUploadedAudio;
  const uploadedBytes = isUploadedMedia && mediaBuffer ? mediaBuffer : null;
  const uploadedSha256 = uploadedBytes ? crypto.createHash("sha256").update(uploadedBytes).digest("hex") : null;

  // An uploaded image is shown from the response; an uploaded video never goes back in it (the
  // browser plays its own copy of the file), only a small thumbnail of one of its frames
  const mediaPreviewUri = uploadedMediaPreview({ isVideo: isUploadedVideo, buffer: mediaBuffer, mime: mediaMime, videoThumbnail: extras.uploadedVideoThumbnail });

  // Image facts: only what was computed or read from the uploaded bytes. This server has no
  // C2PA validator or perceptual hash, so those stay null. File facts are reported for uploads
  // only: for a linked image every field is null.
  if (isImage) {
    const meta = uploadedBytes ? extras.imageMetadata ?? null : null;
    // One-line summary of the EXIF fields below, for places that show a single value
    const exifSummary = !meta
      ? null
      : meta.exif_status === "error"
      ? `Could not be read (${meta.error ?? "unknown error"})`
      : [
          meta.camera_make || meta.camera_model ? `Camera: ${[meta.camera_make, meta.camera_model].filter(Boolean).join(" ")}` : null,
          meta.date_taken ? `Taken: ${meta.date_taken}` : null,
          meta.software ? `Software: ${meta.software}` : null,
          meta.gps_present ? "GPS location present" : null,
        ]
          .filter(Boolean)
          .join(" | ") || "No camera, date, software or GPS tags in the file";
    // The EXIF date taken against the dates the claim states: the user's own text, and the
    // claims read in an image sent without one (see server/dateGap.ts)
    const speechClaims = extras.videoSpeech?.from === "image" ? extras.videoSpeech.claims : [];
    const exifDate = meta && meta.exif_status === "read" ? exifDateCheck(meta.date_taken, [extras.ownText ?? "", ...speechClaims.flatMap((c) => [c.claim, c.transcript_line])]) : null;
    if (exifDate?.flagged) console.warn(`[Media] ${exifDate.note}`);
    data.image_forensics = {
      file_name: uploadedBytes ? fileName || null : null,
      mime_type: uploadedBytes ? mediaMime || null : null,
      file_size_bytes: uploadedBytes ? uploadedBytes.length : null,
      sha256: uploadedSha256,
      dimensions: meta?.dimensions ?? null,
      // null: no uploaded file to read. Otherwise each field is what the file holds (null = tag absent).
      exif: meta
        ? {
            status: meta.exif_status,
            camera_make: meta.camera_make,
            camera_model: meta.camera_model,
            date_taken: meta.date_taken,
            software: meta.software,
            // Presence only. The coordinates are never read into the response.
            gps_present: meta.gps_present,
            error: meta.error,
          }
        : null,
      exif_data: exifSummary,
      // The EXIF date against a date the claim states; null when either is missing
      exif_date_check: exifDate,
      content_credentials_c2pa: null,
      perceptual_hash: null,
      manipulation_status: null,
    };
  } else {
    delete data.image_forensics;
  }

  // No speech-to-text or audio analysis runs on this server, so no transcript,
  // speech segments, or audio assessment is ever reported.
  delete data.video_analysis;

  // With the media proxy off, a proxy link for a linked video is left out of the result (it
  // would not play); the page shows the thumbnail and a link to the post instead
  const videoProxyOff = isVideo && STREAM_PROXY_DISABLED && Boolean(unfurled?.videoUrl?.startsWith("/api/stream-proxy"));
  const videoUrl = isVideo ? (videoProxyOff ? undefined : unfurled?.videoUrl) : undefined;

  const videoThumbnail = isVideo ? (
    unfurled?.videoThumbnail ||
    unfurled?.mediaUrls?.find((u: string) => !/\.(mp4|webm|mov|m3u8)(\?.*)?$/i.test(u)) ||
    mediaPreviewUri
  ) : undefined;

  // Populate social media context if an external post was analyzed
  if (unfurled) {
    data.social_context = {
      platform: unfurled.platform,
      author: unfurled.authorName,
      handle: unfurled.authorHandle,
      // When the post was published, as the platform reported it ("2026-10-16 03:59 UTC"); null when not read
      posted_at: unfurled.publishedDate ?? null,
      // Where that date was read: "platform" (its API, or an X post's id), "page" (the page's
      // metadata) or "url" (the date in the page's address); null without a date
      posted_at_from: unfurled.publishedDate ? unfurled.publishedDateFrom ?? null : null,
      original_post_content: unfurled.verbatimContent,
      // Set when that text is the words in the URL, not text read from the page
      content_note: unfurled.urlOnlyReason
        ? `${unfurled.urlOnlyReason} The text shown is the words in its URL, not the page's own text.`
        : unfurled.titleOnlyNote ?? undefined,
      post_url: unfurled.canonicalUrl,
      media_preview_url: isVideo ? (videoThumbnail || videoUrl) : (unfurled.mediaUrls?.[0] || mediaPreviewUri),
      video_url: videoUrl,
      raw_video_url: unfurled.rawVideoUrl,
      video_thumbnail: videoThumbnail,
      is_video: isVideo,
      tweet_id: unfurled.tweetId,
      video_embed_url: isVideo ? unfurled.videoEmbedUrl : undefined,
    };
  }

  // Whether the answering model actually received the media. When it did not, the UI must say
  // so instead of presenting the verdict as a visual inspection.
  let mediaInspection: Record<string, unknown> | null = null;
  if (hasMedia) {
    const kind = isVideo ? "video" : isAudio ? "audio file" : "image";
    const who = extras.answeredBy;
    const input: ModelMediaInput = who ? extras.modelMediaInput ?? "none" : "none";
    // The same input as the report's "Media given" line (see server/mediaInspection.ts)
    const note = mediaInspectionNote({
      kind,
      answeredBy: who,
      input,
      isUploadedMedia,
      frameTimes: extras.modelFrameTimes ?? [],
      postImageChange: extras.postImageChange,
      postImageIsVideoThumbnail: Boolean(extras.postImageIsVideoThumbnail),
      postImagesSent: extras.postImagesSent ?? 1,
      postImagesInPost: extras.postImagesInPost ?? 0,
      reverseImageSearched: Boolean(extras.reverseImage && (extras.reverseImage.status === "found" || extras.reverseImage.status === "no_matches")),
      youTubeSpeechNote: YOUTUBE_SPEECH_NOT_CHECKED,
    });
    mediaInspection = {
      media_kind: isAudio ? "audio" : kind,
      media_source: isUploadedMedia ? "upload" : "url",
      model_saw_media: input !== "none",
      model_input: input,
      // How many video frames the model was sent; null unless it was sent frames
      frames_sent: input === "sampled_frame" ? (extras.modelFrameTimes ?? []).length : null,
      answered_by: who ?? null,
      note,
    };
  }

  // Sensor telemetry comes from Sightengine only. Whatever the model wrote under
  // "video_forensics" is discarded: a model cannot measure these, and an unmeasured score must
  // stay null instead of being filled from model text or a default.
  const visual = forensicsTelemetry?.visual;
  const sensorStatus = (status: string | undefined) => {
    if (!hasMedia) return SENSOR_NOT_APPLICABLE;
    return status && status !== SENSOR_NOT_APPLICABLE ? status : "Not checked";
  };
  const manipulationStatus = sensorStatus(visual?.manipulation_status);
  data.video_forensics = {
    visual_checked: Boolean(hasMedia && visual?.checked),
    manipulation_status: manipulationStatus,
    frames_analyzed: visual?.frames_analyzed ?? null,
    peak_ai_percent: visual?.peak_ai_percent ?? null,
    detected_timestamps: visual?.detected_timestamps ?? [],
    temporal_breakdown: visual?.temporal_breakdown ?? [],
    visual_analysis: {
      ai_generated_score_percent: visual?.ai_generated_score ?? null,
      deepfake_score_percent: visual?.deepfake_score ?? null,
      manipulation_status: manipulationStatus,
      details: visual?.detail ?? null,
    },
    // check.json calls made for this request and the operations Sightengine reported for them.
    // null where there was no media to check, or Sightengine reported no count.
    sightengine_usage: {
      checks: visual?.sightengine_checks ?? null,
      operations: visual?.sightengine_operations ?? null,
    },
  };

  // Keyframes are listed only when ffmpeg actually extracted that frame
  const extractedKeyframes = (visual?.temporal_breakdown ?? [])
    .filter((tb) => Boolean(tb.frame_url))
    .map((tb) => ({ timestamp: tb.timestamp, image_url: tb.frame_url }));

  // Video facts: ffprobe output for an uploaded file, or the duration/size the post's API
  // reported for a linked video. Anything that was not read stays null.
  const probe = isUploadedVideo ? extras.mediaProbe ?? null : null;
  const postVideo = isUploadedVideo ? null : unfurled;
  const backendVidData = isVideo
    ? {
        file_name: uploadedBytes ? fileName || null : null,
        mime_type: uploadedBytes ? mediaMime || null : null,
        file_size_bytes: uploadedBytes ? uploadedBytes.length : null,
        sha256: uploadedSha256,
        duration_seconds: probe?.duration_seconds ?? postVideo?.videoDurationSeconds ?? null,
        fps: probe?.fps ?? null,
        resolution: probe?.resolution ?? postVideo?.videoResolution ?? null,
        codec: probe?.codec ?? null,
        has_audio: probe?.has_audio ?? null,
        // Its metadata tags, shown in the file facts only
        file_tags: probe?.tags ?? null,
        metadata_source: probe
          ? "ffprobe"
          : postVideo?.videoDurationSeconds || postVideo?.videoResolution
          ? "post"
          : null,
        frames_analyzed: visual?.frames_analyzed ?? null,
        extracted_keyframes: extractedKeyframes,
      }
    : undefined;

  const backendImgData = isImage
    ? data.image_forensics
    : undefined;

  const resolvedPreview = isVideo
    ? (videoThumbnail || mediaPreviewUri || videoUrl)
    : (isImage ? (mediaPreviewUri || unfurled?.mediaUrls?.[0]) : undefined);

  const taggedSources = (sources || []).map((s) => ({
    ...s,
    origin: s.origin === "retrieved" ? "retrieved" : "model-cited",
    source_type: sourceTypeOf(s, s.retrieved_via === "google_factcheck"),
  }));
  // "grounding" describes the live web search only; fact-checks are reported in their own list
  const searchSources = taggedSources.filter((s) => s.retrieved_via === "tavily" || s.retrieved_via === "serpapi");
  const factCheckLookup: FactCheckLookup =
    extras.factCheckLookup ?? { status: "not_run", query: null, error: null, items: [] };

  // Which of the returned fact-checks the answering model judged to review this same claim.
  // true / false is the model's judgement; null means no model judged that entry (no model
  // answered, the model left the list out, or the entry was trimmed from its prompt).
  const modelJudgedFactChecks = Boolean(extras.answeredBy) && Array.isArray(data.relevant_fact_checks);
  const relevantNumbers = new Set<number>(
    (modelJudgedFactChecks ? data.relevant_fact_checks : [])
      .map((n: unknown) => Number(String(n).replace(/[^\d]/g, "")))
      .filter((n: number) => Number.isInteger(n) && n >= 1)
  );
  // Fact-checks are numbered after the search results in the model's prompt
  const factChecksShownToModel = extras.evidenceGiven?.fact_checks ?? 0;
  const firstFactCheckNumber = (extras.evidenceGiven?.search_results ?? 0) + 1;
  const publishedFactChecks = [
    ...factCheckLookup.items.map((fc, i) => ({
      ...fc,
      source_type: classifySourceType(fc.url, true),
      addresses_claim:
        modelJudgedFactChecks && i < factChecksShownToModel ? relevantNumbers.has(firstFactCheckNumber + i) : null,
    })),
    // Fact-checkers' pages about a different or earlier event, from the media search: never sources
    ...(extras.otherMediaFactChecks ?? []).map((fc) => ({ ...fc, source_type: classifySourceType(fc.url, true), addresses_claim: false, found_by: fc.found_by ?? "media_fact_check_search" })),
  ];
  delete data.relevant_fact_checks;

  return {
    fingerprint,
    status: extras.isFallback ? "not_verified" : "completed",
    // The claim exactly as it was submitted (the verdict's "scope" is the model's paraphrase)
    submitted_claim: extras.claimText ?? null,
    is_fallback: Boolean(extras.isFallback),
    fallback_reason: extras.isFallback ? extras.fallbackReason ?? null : null,
    // Set when the server changed the model's verdict because it broke the evidence rule
    verdict_adjustment: verdictAdjustment,
    // Set when fact-checkers rated media matching this post's, and none is tied to this post
    // (see server/mediaFactCheck.ts): the warning, with the fact-checks' links
    same_clip_warning: sameClipWarningOut,
    // true when the overall verdict follows the media's own claims (no text was sent, or the
    // post's text is only an opinion; see verdictRestsOnVideoClaims)
    verdict_from_media_claims: verdictFromVideo || undefined,
    // true when the request had media but no claim text: there was nothing to verify, so the
    // result is the sensor readings and file facts, not a verdict
    media_check_only: mediaCheckOnly,
    is_video: isVideo,
    // An uploaded audio file, with what was read from it; absent for anything else
    is_audio: isAudio || undefined,
    audio_file: isAudio
      ? {
          file_name: fileName || null,
          mime_type: mediaMime || null,
          file_size_bytes: uploadedBytes ? uploadedBytes.length : null,
          sha256: uploadedSha256,
          // Read by ffprobe for the speech check; null when it was not read
          duration_seconds: (extras.videoSpeech?.from === "audio" ? extras.videoSpeech.video_seconds : null) ?? extras.fileTags?.duration_seconds ?? null,
          codec: (extras.videoSpeech?.from === "audio" ? extras.videoSpeech.audio?.codec ?? null : null) ?? extras.fileTags?.audio_codec ?? null,
          // Its metadata tags, shown in the file facts only
          file_tags: extras.fileTags ?? null,
        }
      : undefined,
    video_url: videoUrl,
    // Only present (true) when the media proxy is off and the video had a proxy link
    video_proxy_off: videoProxyOff || undefined,
    raw_video_url: isVideo ? unfurled?.rawVideoUrl : undefined,
    video_embed_url: isVideo ? unfurled?.videoEmbedUrl : undefined,
    media_preview: resolvedPreview,
    engine_used: engine,
    duration_seconds: duration,
    grounding: {
      status: extras.searchStatus ?? null,
      queries: extras.searchQueries ?? [],
      retrieved_count: searchSources.length,
      providers: Array.from(new Set(searchSources.map((s) => s.retrieved_via))),
    },
    // Published fact-checks returned by the Fact Check Tools API, as their own list
    published_fact_checks: publishedFactChecks,
    fact_check_lookup: {
      status: factCheckLookup.status,
      query: factCheckLookup.query,
      error: factCheckLookup.error,
      // Each query sent, with how many entries it returned
      queries: factCheckLookup.lookups ?? [],
    },
    // What the answering model was actually shown; null when no model answered
    model_evidence:
      extras.answeredBy && extras.evidenceGiven
        ? {
            search_results: extras.evidenceGiven.search_results,
            fact_checks: extras.evidenceGiven.fact_checks,
            snippet_chars: extras.evidenceGiven.snippet_chars,
          }
        : null,
    // What each [n] in the model's text refers to; empty when no model answered
    citations: extras.answeredBy && extras.evidenceGiven ? extras.evidenceGiven.citations : [],
    media_inspection: mediaInspection,
    // What the query writer was told about the post's media; null when no notes were asked for
    visual_notes: extras.visualNotes ?? null,
    reverse_image: extras.reverseImage ?? null,
    // What the video says and what is on screen while it says it; null when not checked
    video_speech: extras.videoSpeech ?? null,
    // Who the post or its video's claims say spoke the video's words, and whether a source ties
    // the words to them; null when no one is named
    speaker_attribution: speakerAttribution,
    // The time-match check of the verdict (see server/timeMatch.ts); null when it did not apply
    time_match: timeMatch,
    // Set when the linked post could not be read: why, as the report shows it
    post_unavailable: unfurled?.unavailable ? { platform: unfurled.platform, url: unfurled.canonicalUrl, reason: unfurled.unavailable } : null,
    // "video_claims" when the post's text is only an opinion and the overall verdict rates the
    // claims made in its video; "post" otherwise
    verdict_basis: verdictFromVideo ? "video_claims" : "post",
    // Why: the post's text is only an opinion, or no text was sent with the video
    verdict_basis_reason: verdictFromVideo ? ((extras.ownText ?? "").trim() ? "opinion" : "no_text") : null,
    data,
    sources: taggedSources,
    backend_vid_data: backendVidData,
    backend_img_data: backendImgData,
    social_context: data.social_context,
  };
}

function envMs(name: string, fallback: number): number {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

// Per-call ceilings, by tier. Answers are about 650 tokens, so a healthy model finishes well
// inside these; a call that takes longer is treated as a timeout and the next model is tried.
// Every call is also capped by the time left in the request budget.
// Gemini's are never under its 10-second minimum deadline (see server/geminiDeadline.ts).
const GEMINI_CALL_TIMEOUT_MS = Math.max(GEMINI_MIN_DEADLINE_MS, envMs("GEMINI_CALL_TIMEOUT_MS", 25_000));
// A call that carries media (an uploaded file, frames from a linked video, or a post's image)
// takes Gemini longer to answer, so it gets more time. Each call is still cut to the time left
// in the tier and the request.
const GEMINI_MEDIA_CALL_TIMEOUT_MS = Math.max(GEMINI_MIN_DEADLINE_MS, envMs("GEMINI_MEDIA_CALL_TIMEOUT_MS", 40_000));
const GROQ_CALL_TIMEOUT_MS = envMs("GROQ_CALL_TIMEOUT_MS", 30_000);
const OPENROUTER_CALL_TIMEOUT_MS = envMs("OPENROUTER_CALL_TIMEOUT_MS", 45_000);
// Most output OpenRouter may generate for one answer. The prompt asks for under 650 tokens,
// but a reasoning model's thinking counts as output too: one real answer used 1,494.
const OPENROUTER_MAX_OUTPUT_TOKENS = envMs("OPENROUTER_MAX_OUTPUT_TOKENS", 4000);
// Total time budget for one verification, measured from the start of the cascade
const VERIFY_BUDGET_MS = envMs("VERIFY_BUDGET_MS", 120_000);
// The overall deadline of one check, past which it answers "took too long" (see server/checkDeadline.ts)
const CHECK_DEADLINE_MS = checkDeadlineMs(process.env.CHECK_DEADLINE_MS);

// Short "HTTP <status>: <message>" summary of a failed LLM response, for logs
async function describeLlmHttpError(resp: globalThis.Response): Promise<string> {
  let detail = "";
  try {
    const text = await resp.text();
    try {
      const body = JSON.parse(text);
      detail = body?.error?.message || body?.message || text;
    } catch {
      detail = text;
    }
  } catch {}
  detail = String(detail).replace(/\s+/g, " ").replace(/\borg_[a-z0-9]+/gi, "org_[redacted]").trim().slice(0, 260);
  return `HTTP ${resp.status}${detail ? `: ${detail}` : ""}`;
}

// A direct model call (the query writer, the verifier, the visual notes, a transcription: any
// call outside the cascade's tiers) under our own per-call timer (see server/callTimeout.ts).
// When its limit passes the call is aborted and logged with the limit and the time it took, and
// the model is cooled down for this purpose only, for DIRECT_CALL_TIMEOUT_COOLDOWN_MS: the answer
// cascade can still use it (see coolAfterDirectTimeout). The CallTimeoutError goes to the caller.
async function timedModelCall<T>(
  purpose: DirectCallPurpose,
  provider: "gemini" | "groq" | "openrouter",
  model: string,
  numKeys: number,
  limitMs: number,
  call: (signal: AbortSignal) => Promise<T>
): Promise<T> {
  try {
    return await withCallTimeout(limitMs, call);
  } catch (err) {
    if (err instanceof CallTimeoutError) {
      coolAfterDirectTimeout(cooldowns, provider, purpose, model, numKeys);
      console.warn(
        `[Model call] ${purpose} | ${model}: ${err.message}; skipping ${model} for the ${purpose} for ${DIRECT_CALL_TIMEOUT_COOLDOWN_MS / 1000}s (the answer tiers can still use it).`
      );
    }
    throw err;
  }
}

// Short summary of a thrown LLM call error (timeout, network failure, SDK ApiError)
function describeLlmError(err: any, timeoutMs: number): string {
  // Our own timer ended it (see server/callTimeout.ts): the limit and the time it took
  if (err instanceof CallTimeoutError) return err.message;
  if (err?.name === "TimeoutError" || err?.name === "AbortError") {
    return `timed out after ${(timeoutMs / 1000).toFixed(1)}s`;
  }
  const status = err?.status ? `HTTP ${err.status}: ` : "";
  const cause = err?.cause?.code ? ` (${err.cause.code})` : "";
  return `${status}${String(err?.message || err).replace(/\s+/g, " ").replace(/\borg_[a-z0-9]+/gi, "org_[redacted]").slice(0, 200)}${cause}`;
}

// ==============================================================================
// 5.5 PROVIDER COOLDOWNS AND PROMPT SIZING
// ==============================================================================

// Provider cooldowns, held in memory per provider, model and key. A model that just failed
// in a way that will repeat (rate limit, overload) is skipped until its cooldown ends, so a
// request does not spend time on calls that are known to fail. Restarting the server clears them.
// A Groq or OpenRouter 429 uses the retry delay the API returns, or RATE_LIMIT_COOLDOWN_MS
// when it returns none. A Gemini 429 is cooled down by the quota it names (see
// server/geminiQuota.ts): a per-minute limit for GEMINI_MINUTE_QUOTA_COOLDOWN_MS, a per-day
// limit until GEMINI_DAY_QUOTA_RETRY_MS has passed (Google's delay for a daily quota can be
// many hours and has proved longer than needed; a 429 comes back fast), and a 429 that names
// neither for Google's delay, at most GEMINI_QUOTA_COOLDOWN_MS.
const GEMINI_QUOTA_COOLDOWN_MS = envMs("GEMINI_QUOTA_COOLDOWN_MS", 60 * 60_000);
const GEMINI_MINUTE_QUOTA_COOLDOWN_MS = envMs("GEMINI_MINUTE_QUOTA_COOLDOWN_MS", 60_000);
const GEMINI_DAY_QUOTA_RETRY_MS = envMs("GEMINI_DAY_QUOTA_RETRY_MS", 60 * 60_000);
const RATE_LIMIT_COOLDOWN_MS = envMs("RATE_LIMIT_COOLDOWN_MS", 60_000);
// After a 5xx or a timeout the model is treated as overloaded on every key. Groq and
// OpenRouter models are cooled down for this long; for Gemini it is the longest cooldown after
// a 5xx, and a timeout cools a Gemini model for GEMINI_TIMEOUT_COOLDOWN_MS.
const MODEL_OVERLOAD_COOLDOWN_MS = envMs("MODEL_OVERLOAD_COOLDOWN_MS", 10 * 60_000);
// Gemini: a 5xx is usually a short spike in demand, so the same model is tried once more
// after this delay before it is cooled down at all.
const GEMINI_OVERLOAD_RETRY_DELAY_MS = envMs("GEMINI_OVERLOAD_RETRY_DELAY_MS", 1_500);
// Gemini: the first cooldown of a model after a 5xx. Each further failure of that model doubles
// it (60s, 120s, 240s, 480s), up to MODEL_OVERLOAD_COOLDOWN_MS; an answer from the model resets it.
const GEMINI_OVERLOAD_FIRST_COOLDOWN_MS = envMs("GEMINI_OVERLOAD_FIRST_COOLDOWN_MS", 60_000);
// Gemini: a model that timed out is skipped for this long, as a per-minute 429 skips it. A slow
// model stays slow for a while: one took 122 s to answer a one-word prompt.
const GEMINI_TIMEOUT_COOLDOWN_MS = envMs("GEMINI_TIMEOUT_COOLDOWN_MS", 10 * 60_000);
// Gemini models that are skipped for longer after a failure, as a comma-separated list
// (GEMINI_LONG_SKIP_MODELS). They keep the tier's per-call limit (25 s, 40 s with media), and
// are skipped on every key after a per-day 429 until the quota resets at midnight Pacific, and after a 503 (not
// retried) or a timeout for GEMINI_LONG_SKIP_MS (30 min). In the saved logs of 7 to 20 December
// 2026, gemini-3.8-flash gave no answer in 27 calls (13 503s, 12 timeouts after 23 to 35 s, 2
// per-day 429s) and none of its 9 retries after a 503 answered; it stays first in the list so
// that it answers when it can.
const GEMINI_LONG_SKIP_MODELS = (process.env.GEMINI_LONG_SKIP_MODELS ?? "gemini-3.8-flash")
  .split(",")
  .map((m) => m.trim())
  .filter(Boolean);
// GEMINI_503_SKIP_MS is the name this setting had before it covered timeouts too
const GEMINI_LONG_SKIP_MS = envMs("GEMINI_LONG_SKIP_MS", envMs("GEMINI_503_SKIP_MS", 30 * 60_000));
const geminiLongSkipMs = (model: string) => (GEMINI_LONG_SKIP_MODELS.includes(model) ? GEMINI_LONG_SKIP_MS : null);
const cooldowns = createCooldowns();
const setCooldown = cooldowns.set;
const activeCooldown = cooldowns.active;
// Runs a tier of the cascade with these cooldowns (see server/tierRunner.ts)
const runTier = createTierRunner({ cooldowns, overloadCooldownMs: MODEL_OVERLOAD_COOLDOWN_MS });

// What the report shows when the Know more call fails
const KNOW_MORE_FAILED = "Background points couldn't be loaded right now.";
// What the report shows when a follow-up question can't be answered, or its check is no longer kept
const KNOW_MORE_ASK_FAILED = "This question couldn't be answered right now. Try again in a moment.";
const KNOW_MORE_ASK_EXPIRED = `This check's sources are no longer kept: they are kept for ${Math.round(KNOW_MORE_TTL_MS / 60_000)} minutes after a check. Run the check again to ask about it.`;
// The Know more call's output cap and its time
const KNOW_MORE_MAX_OUTPUT_TOKENS = 2048;
const KNOW_MORE_CALL_TIMEOUT_MS = Math.max(GEMINI_MIN_DEADLINE_MS, envMs("KNOW_MORE_CALL_TIMEOUT_MS", 30_000));
// The call that puts a question into the sources' language: a short answer, or none
const ASK_TRANSLATE_TIMEOUT_MS = 8_000;
const ASK_TRANSLATE_MAX_OUTPUT_TOKENS = 512;

/**
 * One Know more Gemini call (background points or a follow-up answer): GEMINI_RELIABLE_MODEL,
 * tried on each key that is not cooling down, sharing the verdict tier's cooldowns, never a backup
 * tier. The answer must be a JSON object with a `listKey` list. null when Gemini gave no usable
 * answer.
 */
async function knowMoreGeminiCall(
  label: string,
  systemInstruction: string,
  userMessage: string,
  schema: object,
  listKey: string,
  logAnswers: boolean = true
): Promise<{ parsed: any; model: string } | null> {
  const startedAt = Date.now();
  return runTier<string>({
    label,
    provider: "gemini",
    models: [GEMINI_RELIABLE_MODEL],
    modelId: (model) => model,
    keys: geminiPool.keys,
    callTimeoutMs: KNOW_MORE_CALL_TIMEOUT_MS,
    timeLeft: () => KNOW_MORE_CALL_TIMEOUT_MS - (Date.now() - startedAt),
    callFits: geminiCallFits,
    rateLimitCooldownMs: GEMINI_QUOTA_COOLDOWN_MS,
    overload: { retryDelayMs: GEMINI_OVERLOAD_RETRY_DELAY_MS, firstCooldownMs: GEMINI_OVERLOAD_FIRST_COOLDOWN_MS, timeoutCooldownMs: GEMINI_TIMEOUT_COOLDOWN_MS },
    attempt: async (model, key, timeoutMs, _shorter, signal) => {
      try {
        const ai = new GoogleGenAI({ apiKey: key, httpOptions: { timeout: geminiDeadlineMs(timeoutMs) } });
        const response = await ai.models.generateContent({
          model,
          contents: userMessage,
          config: {
            systemInstruction,
            temperature: 0.1,
            maxOutputTokens: KNOW_MORE_MAX_OUTPUT_TOKENS,
            responseMimeType: "application/json",
            responseJsonSchema: schema,
            abortSignal: signal,
          },
        });
        const text = response.text || "";
        const usage: any = response.usageMetadata ?? {};
        const finishReason = response.candidates?.[0]?.finishReason;
        const usageNote =
          typeof usage.promptTokenCount === "number"
            ? `actual usage: ${usage.promptTokenCount} prompt + ${usage.candidatesTokenCount ?? "?"} output tokens${typeof usage.thoughtsTokenCount === "number" ? ` + ${usage.thoughtsTokenCount} thinking` : ""}`
            : "usage not reported";
        if (finishReason === "MAX_TOKENS") return { kind: "truncated", detail: `cut off at the output cap (${usageNote})` };
        let parsed: any = null;
        try {
          parsed = JSON.parse(text);
        } catch {
          parsed = null;
        }
        if (!parsed || !Array.isArray(parsed[listKey])) {
          // A follow-up answer may repeat the reader's question, which is never logged: only its length is
          if (logAnswers) logRejectedAnswer(label, model, text);
          else console.info(`[Cascade] ${label} | ${model} | rejected answer (${text.length} chars, not logged)`);
          return { kind: "bad_json", detail: `no "${listKey}" list in the answer (${usageNote})` };
        }
        return { kind: "ok", parsed, note: `(${usageNote})` };
      } catch (err: any) {
        const text = String(err?.message || err);
        const status = Number(err?.status) || Number(text.match(/"code"\s*:\s*(\d{3})/)?.[1]) || 0;
        if (status === 504 && /DEADLINE_EXCEEDED|Deadline expired/i.test(text)) {
          return { kind: "timeout", detail: `timed out after ${(timeoutMs / 1000).toFixed(1)}s (Gemini returned 504 DEADLINE_EXCEEDED)` };
        }
        if (status >= 400) {
          return { kind: "http", status, detail: describeLlmError(err, timeoutMs), ...(status === 429 ? { cooldown: geminiRateLimitCooldown(model, err) } : {}) };
        }
        return isTimeoutError(err) ? { kind: "timeout", detail: describeLlmError(err, timeoutMs) } : { kind: "network", detail: describeLlmError(err, timeoutMs) };
      }
    },
  });
}

/**
 * The Know more call (see knowMoreGeminiCall). Returns the points kept by the checks in
 * server/knowMore.ts, or null when Gemini gave no usable answer.
 */
async function loadKnowMore(context: KnowMoreContext): Promise<{ points: Array<{ text: string; source: number; quote: string }>; model: string } | null> {
  if (!geminiPool.hasKeys()) {
    console.warn("[Know more] No Gemini key is set, so no background points can be loaded.");
    return null;
  }
  const answer = await knowMoreGeminiCall("Know more Gemini", KNOW_MORE_PROMPT, knowMoreUserMessage(context), KNOW_MORE_SCHEMA, "points");
  if (!answer) return null;
  const numbers = context.sources.map((s) => s.n);
  const sourceTexts = (n: number) => context.sources.find((s) => s.n === n)?.texts ?? [];
  const offered = answer.parsed.points.length;
  const kept = knowMorePoints(answer.parsed.points, numbers, sourceTexts);
  const dropped = Object.entries(kept.dropped).map(([why, n]) => `${n} ${why.replace(/_/g, " ")}`);
  console.log(`[Know more] ${answer.model}: ${kept.points?.length ?? 0} of ${offered} point(s) kept${dropped.length > 0 ? ` (dropped: ${dropped.join(", ")})` : ""}.`);
  for (const d of kept.drops) {
    console.log(
      `[Know more] Point ${d.index + 1} dropped (${d.why.replace(/_/g, " ")}${d.detail ? `: ${d.detail}` : ""}): "${d.point.replace(/\s+/g, " ")}"` +
        ` | quote: ${d.quote === null ? "none" : `"${d.quote.replace(/\s+/g, " ")}"`}`
    );
  }
  for (const c of kept.corrections) {
    console.log(`[Know more] Point ${c.index + 1}'s quote is not in [${c.from.join("][")}] but is word for word in [${c.to}], so it cites [${c.to}].`);
  }
  return { points: withoutRepeatedQuotes(kept.points ?? []), model: answer.model };
}

/**
 * A follow-up question about a checked claim (see server/knowMoreAsk.ts): one Know more Gemini
 * call with the check's numbered sources, up to three of them with text from their own pages, and
 * the question. A question in another language than the sources is first translated into theirs
 * (see server/askTranslate.ts), when `mayTranslate`, asked right before that call, allows it: the
 * translation is then what is answered, and is returned as `searchedAs`. Returns the answer with
 * the statements kept by the checks, or a refusal (model null when it was refused in code, without
 * an answering call), or null when Gemini gave no usable answer. The question is not logged.
 * Nothing here reads or changes the check's verdict.
 */
async function askKnowMore(
  context: KnowMoreContext,
  asked: string,
  mayTranslate: () => boolean
): Promise<{ answer: KnowMoreAnswer; model: string | null; searchedAs: string | null } | null> {
  // A question that asks to change the verdict or set aside the rules is refused without a call
  const refusal = questionRefusal(asked);
  if (refusal) {
    console.log(`[Know more ask] Refused without a model call: ${refusal.replace(/_/g, " ")}.`);
    return { answer: refusedAnswer(refusal), model: null, searchedAs: null };
  }
  if (!geminiPool.hasKeys()) {
    console.warn("[Know more ask] No Gemini key is set, so no question can be answered.");
    return null;
  }
  const { question, searchedAs } = await questionToAnswer(asked, context, (userMessage, why) => translateQuestion(userMessage, why, mayTranslate));
  // The refusals' patterns are English, so a translation is looked at again
  const refusedNow = searchedAs === null ? null : questionRefusal(question);
  if (refusedNow) {
    console.log(`[Know more ask] Refused after its translation, without an answering call: ${refusedNow.replace(/_/g, " ")}.`);
    return { answer: refusedAnswer(refusedNow), model: null, searchedAs };
  }
  // Up to three of the check's sources are read from their own pages for this question (see
  // server/askPages.ts); quotes are then looked for in exactly the texts the model is given
  const startedAt = Date.now();
  const { context: given, pages } = await askContextFor(context, question, async (url) => {
    const page = await readPageHtml(url, PAGE_READ_TIMEOUT_MS);
    if ("error" in page) console.log(`[Know more ask] ${url} could not be read (${page.error}).`);
    return "error" in page ? null : page.html;
  });
  console.log(
    `[Know more ask] Source pages in ${((Date.now() - startedAt) / 1000).toFixed(1)}s: ` +
      `${pages.map((p) => `[${p.n}] ${p.given === null ? "no article text to use, its excerpt stays" : `${p.given} chars`}${p.kept ? " (kept from an earlier question)" : ""} ${p.url}`).join(" | ") || "none to read"}.`
  );
  const reply = await knowMoreGeminiCall("Know more ask Gemini", KNOW_MORE_ASK_PROMPT, knowMoreAskUserMessage(given, question), KNOW_MORE_ASK_SCHEMA, "statements", false);
  if (!reply) return null;
  const numbers = given.sources.map((s) => s.n);
  const sourceTexts = (n: number) => given.sources.find((s) => s.n === n)?.texts ?? [];
  const kept = askAnswer(reply.parsed, numbers, sourceTexts, question);
  const dropped = Object.entries(kept.dropped).map(([why, n]) => `${n} ${why.replace(/_/g, " ")}`);
  console.log(
    `[Know more ask] ${reply.model}: scope ${kept.scope ?? "not given"}; ` +
      (kept.answer.refused ? `refused as ${kept.answer.refused.replace(/_/g, " ")}.` : `${kept.answer.statements.length} of ${kept.offered} statement(s) kept, ${kept.answer.statements.filter((s) => s.fit === "direct").length} of them direct${dropped.length > 0 ? ` (dropped: ${dropped.join(", ")})` : ""}.`)
  );
  for (const d of kept.drops) {
    console.log(
      `[Know more ask] Statement ${d.index + 1} dropped (${d.why.replace(/_/g, " ")}${d.detail ? `: ${d.detail}` : ""}): "${d.point.replace(/\s+/g, " ")}"` +
        ` | quote: ${d.quote === null ? "none" : `"${d.quote.replace(/\s+/g, " ")}"`}`
    );
  }
  for (const c of kept.corrections) {
    console.log(`[Know more ask] Statement ${c.index + 1}'s quote is not in [${c.from.join("][")}] but is word for word in [${c.to}], so it cites [${c.to}].`);
  }
  return { answer: kept.answer, model: reply.model, searchedAs };
}

/**
 * The call that translates a question (see questionToAnswer): one try at GEMINI_RELIABLE_MODEL,
 * its parsed reply, or null when it is not made or gives nothing. A failure other than a 429 never
 * cools the model down for the answering call that follows, which is then made with the question
 * as asked. Neither the question nor its translation is logged.
 */
async function translateQuestion(userMessage: string, why: "script" | "words", allowed: () => boolean): Promise<unknown> {
  const model = GEMINI_RELIABLE_MODEL;
  const asIs = "the question is answered as asked";
  const keyIdx = geminiPool.keys.findIndex((_key, i) => !directCallCooling(cooldowns, "gemini", "question translator", model, i));
  if (keyIdx === -1) {
    console.log(`[Know more ask] Not translated: ${model} is cooling down; ${asIs}.`);
    return null;
  }
  if (!allowed()) {
    console.log(`[Know more ask] Not translated: the visitor's limit leaves no room for a second call; ${asIs}.`);
    return null;
  }
  const startedAt = Date.now();
  try {
    const response = await timedModelCall("question translator", "gemini", model, geminiPool.keys.length, ASK_TRANSLATE_TIMEOUT_MS, (signal) =>
      new GoogleGenAI({ apiKey: geminiPool.keys[keyIdx], httpOptions: { timeout: geminiDeadlineMs(ASK_TRANSLATE_TIMEOUT_MS) } }).models.generateContent({
        model,
        contents: userMessage,
        config: {
          systemInstruction: ASK_TRANSLATE_PROMPT,
          temperature: 0,
          maxOutputTokens: ASK_TRANSLATE_MAX_OUTPUT_TOKENS,
          responseMimeType: "application/json",
          responseJsonSchema: ASK_TRANSLATE_SCHEMA,
          abortSignal: signal,
        },
      })
    );
    const usage: any = response.usageMetadata ?? {};
    console.log(
      `[Know more ask] Translation call (${why === "script" ? "another script than the sources" : "few words shared with the sources"}) | ${model} | 200 OK in ${secondsSince(startedAt)}s ` +
        `(actual usage: ${usage.promptTokenCount ?? "?"} prompt + ${usage.candidatesTokenCount ?? "?"} output tokens).`
    );
    return JSON.parse(response.text || "null");
  } catch (err: any) {
    coolGeminiAfter429(model, keyIdx, err);
    console.warn(`[Know more ask] The translation call failed after ${secondsSince(startedAt)}s (${err instanceof SyntaxError ? "its answer was not JSON" : describeLlmError(err, ASK_TRANSLATE_TIMEOUT_MS)}); ${asIs}.`);
    return null;
  }
}

function isTimeoutError(err: any): boolean {
  return err?.name === "TimeoutError" || err?.name === "AbortError" || /timed? ?out|aborted/i.test(String(err?.message || ""));
}

// "retry-after" header value (seconds, or an HTTP date) as milliseconds
function retryAfterHeaderMs(resp: globalThis.Response): number | null {
  const raw = resp.headers.get("retry-after");
  if (!raw) return null;
  const seconds = Number(raw);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.round(seconds * 1000);
  const date = Date.parse(raw);
  return Number.isFinite(date) ? Math.max(0, date - Date.now()) : null;
}

// Gemini quotas already logged today, per model and quota type (see firstQuotaLogToday)
const geminiQuotaLogged = new Map<string, string>();

/**
 * After a Gemini 429 on `model`: how long to skip it on this key, by the quota the error names.
 * Logs the quota type, Google's retry delay and the time once per model, type and day.
 */
function geminiRateLimitCooldown(model: string, err: any): { ms: number; why: string } {
  const quota = readGeminiQuota429(String(err?.message || err));
  const cooldown = geminiQuotaCooldown(quota, {
    minuteMs: GEMINI_MINUTE_QUOTA_COOLDOWN_MS,
    dayRetryMs: GEMINI_DAY_QUOTA_RETRY_MS,
    unknownMaxMs: GEMINI_QUOTA_COOLDOWN_MS,
    untilResetFrom: GEMINI_LONG_SKIP_MODELS.includes(model) ? new Date() : undefined,
  });
  const now = new Date();
  if (firstQuotaLogToday(geminiQuotaLogged, model, quota.kind, now)) {
    console.warn(
      `[Gemini quota] ${model}: HTTP 429 at ${now.toISOString()} | quota type: ${quota.kind.replace("_", "-")}` +
        `${quota.quotaIds.length ? ` (${quota.quotaIds.join(", ")})` : ""} | Google's retry delay: ` +
        `${quota.retryDelayMs !== null ? `${Math.round(quota.retryDelayMs / 1000)}s` : "not given"} | ` +
        `skipped for ${Math.round(cooldown.ms / 1000)}s (logged once per model, quota type and UTC day)`
    );
  }
  return cooldown;
}

// For Gemini calls outside the cascade (the quick model, visual notes): a 429 cools that
// model down on that key, as it would in the cascade, so the cascade does not repeat the call
function coolGeminiAfter429(model: string, keyIdx: number, err: any) {
  const status = Number(err?.status) || Number(String(err?.message || "").match(/"code"\s*:\s*(\d{3})/)?.[1]) || 0;
  if (status !== 429) return;
  setCooldown("gemini", model, keyIdx, geminiRateLimitCooldown(model, err).ms, "HTTP 429");
}

// A model answer that was not a usable verdict, logged in full (up to REJECTED_ANSWER_LOG_CHARS)
// so the reason can be checked against what the model wrote
const REJECTED_ANSWER_LOG_CHARS = 4_000;
function logRejectedAnswer(label: string, model: string, text: string) {
  const flat = text.replace(/\s+/g, " ").trim();
  console.info(`[Cascade] ${label} | ${model} | rejected answer (${flat.length} chars): ${flat ? clipText(flat, REJECTED_ANSWER_LOG_CHARS) : "(empty)"}`);
}

// How much retrieved evidence goes into a prompt
interface EvidenceLimits {
  snippetChars: number;
  maxSources: number;
  maxFactChecks: number;
  // The video's claims the model is asked to rate, most important first, and the fact-checks
  // their own lookups found that it is given
  maxVideoClaims: number;
  maxVideoFactChecks: number;
  // For a tier with a small token budget: the claims' lines cut to this many characters around
  // their quoted words (0: the quoted words only), at most this many search results for each
  // claim, no transcript or visual notes beside the claims' own lines, and short rules (see
  // buildUserPrompt)
  compact?: { claimLineChars: number; sourcesPerClaim: number };
}
const SEARCH_SNIPPET_MAX_CHARS = envMs("SEARCH_SNIPPET_MAX_CHARS", 500);
const DEFAULT_EVIDENCE_LIMITS: EvidenceLimits = {
  snippetChars: SEARCH_SNIPPET_MAX_CHARS,
  maxSources: 6,
  maxFactChecks: FACTCHECK_MAX_RESULTS,
  maxVideoClaims: VIDEO_CLAIMS_MAX,
  maxVideoFactChecks: 12,
};
// Groq's answer has room to rate this many of a video's claims; the others are shown as not
// rated when Groq answers
const GROQ_VIDEO_CLAIMS_MAX = 3;

// Groq's per-minute limit for these models is 8,000 tokens (TPM; its docs list no separate
// output limit, and the 429s seen were on TPM, or on qwen's 7,000 input tokens). The prompt must
// leave at least GROQ_MIN_OUTPUT_TOKENS for the answer; each call then gets as much output room
// as the budget leaves after its prompt (see GROQ_PROMPT_BUDGET_TOKENS), at most
// GROQ_OUTPUT_CAP_TOKENS. Reasoning tokens count as output.
const GROQ_TPM_LIMIT = envMs("GROQ_TPM_LIMIT", 8000);
const GROQ_MIN_OUTPUT_TOKENS = envMs("GROQ_MIN_OUTPUT_TOKENS", envMs("GROQ_MAX_OUTPUT_TOKENS", 900));
const GROQ_OUTPUT_CAP_TOKENS = envMs("GROQ_OUTPUT_CAP_TOKENS", 2000);
// Output room for a call whose prompt alone is over the budget: enough for the shorter answer
const GROQ_OUTPUT_FLOOR_TOKENS = 450;
const GROQ_TOKEN_MARGIN = 300;
// What the answering prompt and its output room may come to, estimated (see estimateTokens),
// with GROQ_PROMPT_MARGIN of it kept free: the estimate can be off, and the system prompt alone
// is about 3,900 tokens.
const GROQ_PROMPT_BUDGET_TOKENS = envMs("GROQ_PROMPT_BUDGET_TOKENS", 6500);
const GROQ_PROMPT_MARGIN = 0.1;
// Tried in order until the estimated prompt and output room fit the budget less its margin: the
// 3 most important video claims, each with its own line and its 2 most relevant sources (see
// server/claimEvidence.ts) cut to the text around its words, the transcript left out, then
// progressively less evidence. snippetChars is the length of each source's text.
const GROQ_EVIDENCE_STEPS: EvidenceLimits[] = [
  { snippetChars: 250, maxSources: 3, maxFactChecks: 2, maxVideoClaims: GROQ_VIDEO_CLAIMS_MAX, maxVideoFactChecks: 2, compact: { claimLineChars: 160, sourcesPerClaim: 2 } },
  { snippetChars: 250, maxSources: 2, maxFactChecks: 1, maxVideoClaims: GROQ_VIDEO_CLAIMS_MAX, maxVideoFactChecks: 1, compact: { claimLineChars: 120, sourcesPerClaim: 2 } },
  { snippetChars: 180, maxSources: 2, maxFactChecks: 0, maxVideoClaims: GROQ_VIDEO_CLAIMS_MAX, maxVideoFactChecks: 1, compact: { claimLineChars: 80, sourcesPerClaim: 2 } },
  { snippetChars: 120, maxSources: 1, maxFactChecks: 0, maxVideoClaims: GROQ_VIDEO_CLAIMS_MAX, maxVideoFactChecks: 0, compact: { claimLineChars: 0, sourcesPerClaim: 1 } },
];// Rough token count without a tokenizer, by script, calibrated against the prompt tokens Groq
// reported for 10 logged answering calls (qwen3.8-27b, gpt-oss-120b, gpt-oss-20b; English
// posts and Hindi videos): 4.05 Latin characters a token and 1.05 tokens for each character
// past Latin (Devanagari and other scripts, typographic punctuation, emoji) never counted fewer
// tokens than Groq did, and counted 0 to 12% more. The old 3.6 and 1.0 counted 13 to 23% more.
const LATIN_CHARS_PER_TOKEN = 4.05;
const NON_LATIN_TOKENS_PER_CHAR = 1.05;
function estimateTokens(text: string): number {
  let nonLatin = 0;
  // Everything past Latin Extended-B: Devanagari, other Indic scripts, CJK, Arabic, Cyrillic,
  // typographic punctuation and emoji
  for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) > 0x024f) nonLatin++;
  return Math.ceil((text.length - nonLatin) / LATIN_CHARS_PER_TOKEN + nonLatin * NON_LATIN_TOKENS_PER_CHAR);
}

function clipText(text: unknown, maxChars: number): string {
  const clean = String(text ?? "").replace(/\s+/g, " ").trim();
  return clean.length > maxChars ? `${clean.slice(0, maxChars).trimEnd()}...` : clean;
}

// True when text that should be one JSON object stops before the object is closed: a bracket
// is still open, or the text ends inside a string. That is what a cut-off answer looks like.
function jsonEndsEarly(text: string): boolean {
  const start = text.indexOf("{");
  if (start === -1) return false;
  let depth = 0;
  let inString = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (ch === "\\") i++;
      else if (ch === '"') inString = false;
    } else if (ch === '"') inString = true;
    else if (ch === "{" || ch === "[") depth++;
    else if (ch === "}" || ch === "]") {
      depth--;
      if (depth === 0) return false;
    }
  }
  return true;
}

// Added to the prompt after an answer was cut off. It asks for the same JSON with less in it.
const SHORTER_OUTPUT_SPEC =
  `\n\nSHORTER ANSWER REQUIRED (this replaces OUTPUT LENGTH): your previous answer was cut off before its JSON was complete. Stay under 450 tokens. Use the same JSON schema and keys, but: every text field is one sentence of at most 15 words; "key_points" has exactly 1 entry; "atomic_claims" has at most 1 entry; "incorrect_segments" has at most 1 entry; "sources" has at most 3 entries; in "context_limitations_significance" write only "limitations"; "what_could_change" has exactly 2 entries of at most 12 words. Close every bracket.\n`;

// Reasoning settings per Groq model. Reasoning text is generated output, so it is turned off
// (or to its lowest setting) to leave the completion budget for the JSON verdict. Groq's docs
// give gpt-oss "low", "medium" and "high". On a video answer's prompt (3,020 tokens), "low"
// used 190 reasoning tokens of 1,110 output; "medium" twice gave no JSON at all in JSON mode.
function groqReasoningParams(model: string): Record<string, string> {
  if (model.startsWith("qwen/")) return { reasoning_effort: "none" };
  if (model.startsWith("openai/gpt-oss")) return { reasoning_effort: "low" };
  return {};
}

// ==============================================================================
// 6. MULTI-TIER CASCADE PIPELINE (Node.js)
// ==============================================================================

// Testing switch: FORCE_TIER=2 or 3 skips the tiers before it, so a later tier can be
// exercised on demand; Gemini is then skipped for the visual notes too, so their fallback runs.
// Unset (or 1) runs the normal cascade.
const FORCE_TIER = [1, 2, 3].includes(Number(process.env.FORCE_TIER)) ? Number(process.env.FORCE_TIER) : 0;

// Testing switch: LOG_MODEL_PROMPTS=true logs the user part of each answering prompt (the post,
// the numbered sources with their snippets, the signals), so an evaluation run records exactly
// what a model was shown. Off by default: the prompt carries what the user submitted. It is for
// the local eval server only (whose log goes to the gitignored eval/results/), and is never on
// when the server runs on Render, which sets RENDER in every service's environment.
const LOG_MODEL_PROMPTS_ASKED = /^(1|true|yes|on)$/i.test(String(process.env.LOG_MODEL_PROMPTS ?? "").trim());
const LOG_MODEL_PROMPTS = LOG_MODEL_PROMPTS_ASKED && !process.env.RENDER;
if (LOG_MODEL_PROMPTS_ASKED && !LOG_MODEL_PROMPTS) console.warn("[Server] LOG_MODEL_PROMPTS is ignored on Render: prompts are never logged there.");
else if (LOG_MODEL_PROMPTS) console.warn("[Server] LOG_MODEL_PROMPTS is on: each answering prompt is logged. For local evaluation only.");

// Gemini answers with the full prompt and the verdict schema, with nothing of "Know more" in them,
// whatever KNOW_MORE_ENABLED says (server/verdictSchema.test.ts pins both)
// "Know more": with this "true", a report gets a button that loads background points in a call
// of its own (POST /api/know-more, see server/knowMore.ts). Off by default.
const KNOW_MORE_ENABLED = process.env.KNOW_MORE_ENABLED === "true";
const GEMINI_ANSWER_PROMPT = FACT_CHECK_SYSTEM_PROMPT;
const GEMINI_ANSWER_SCHEMA = VERDICT_JSON_SCHEMA;

// The Gemini models whose answers are constrained to GEMINI_ANSWER_SCHEMA (see server/verdictSchema.ts)
const GEMINI_JSON_SCHEMA_MODELS = geminiSchemaModels(process.env.GEMINI_JSON_SCHEMA_MODELS);

// Models tried by each tier, in order
const GEMINI_MODELS = [
  "gemini-3.8-flash",
  "gemini-3.7-flash",
  "gemini-3.6-flash",
  "gemini-3.5-flash-lite",
];
// The Gemini model that answers most reliably on the free tier, and the time of the tier kept
// for it: the models before it may use only the tier's time less GEMINI_LITE_RESERVE_MS while
// it can still be tried (see geminiModelDeadline). In one run the cascade spent its time on
// two 429s and a 40 s timeout, and left this model 3.4 s.
const GEMINI_RELIABLE_MODEL = "gemini-3.5-flash-lite";
const GEMINI_LITE_RESERVE_MS = envMs("GEMINI_LITE_RESERVE_MS", 25_000);
const GROQ_MODELS = ["qwen/qwen3.8-27b", "openai/gpt-oss-120b", "openai/gpt-oss-20b"];
// Groq models skipped when the answer must rate a video's claims: qwen's answer ran past the
// 900-token output cap every time it had video claims to rate (3 of 3 runs, while it
// answered posts without them in 715 to 863 tokens), and the retry with the shorter output spec
// then went over its own 7,000 input tokens a minute (HTTP 429)
const GROQ_MODELS_SHORT_FOR_VIDEO_CLAIMS = ["qwen/qwen3.8-27b"];
// vision: the model accepts image input. Only those models are sent an uploaded image.
// These are OpenRouter's free (":free") variants, which a key with no credits can call. The
// vision models come first so that an uploaded image reaches one before any text-only model.
const OPENROUTER_MODELS = [
  { id: "google/gemma-4-31b-it:free", vision: true },
  { id: "google/gemma-4-26b-a4b-it:free", vision: true },
];

// True when most of the text's letters are Devanagari (Hindi, and the other languages written
// in that script). Names and abbreviations in Latin letters ("ICC", "T20") do not change it.
function isMostlyDevanagari(text: string): boolean {
  const devanagari = (text.match(/\p{Script=Devanagari}/gu) ?? []).length;
  const latin = (text.match(/\p{Script=Latin}/gu) ?? []).length;
  return devanagari > 0 && devanagari >= latin;
}

// A search for a claim that is not in Devanagari is followed by one more when it returned
// fewer sources than this that are not social media and, when a model wrote the query (see
// writeSearchQuery), pass the relevance check (server/relevance.ts): with fewer, a model has almost nothing on
// the event that it is allowed to rest a verdict on. (A Devanagari claim always gets an
// English search.)
const SEARCH_MIN_NON_SOCIAL = 2;
// Longest a call to the quick model may take (translating a Hindi claim); writing a query,
// which asks for more output, may take QUERY_WRITER_TIMEOUT_MS
const QUICK_MODEL_TIMEOUT_MS = 5_000;
const QUERY_WRITER_TIMEOUT_MS = 8_000;
// Output room for the query writer's JSON (queries, anchors and event words in two scripts).
// The Groq model reasons before it answers, and that counts against the same cap.
const QUERY_WRITER_MAX_TOKENS = 2_500;
// Groq models that write the query, in order: the larger one knows more places and
// organisations, the smaller one is the fallback. Each attempt has QUERY_WRITER_TIMEOUT_MS.
// Without a usable Groq key, Gemini's lite model writes it (see askQuickModel).
const QUERY_WRITER_GROQ_MODELS = ["openai/gpt-oss-120b", "openai/gpt-oss-20b"];
// Output room for the names a claim misspells (see findMisspelledNames), the model's reasoning included
const SPELLING_MAX_TOKENS = 600;
// Longest one attempt at them may take: it answers in under a second, and the searches wait for it
const SPELLING_TIMEOUT_MS = 3_500;
const TRANSLATE_MAX_CHARS = 300;
const TRANSLATE_INSTRUCTION =
  "Translate the user's text into English, to be used as a web search query. Keep names, numbers and dates exactly. Reply with the English text only: one line, no quotes, no notes.";

// `detail`: how the answer ended and its token use, when the provider reports them (for logs)
type QuickModelReply = { who: string; text: string; detail?: string } | { who: string | null; error: string };

/**
 * One call to the quickest model configured here that does not draw on the top Gemini model's
 * quota: Groq's smallest model (or `groqModel` when given), or Gemini's lite model when there
 * is no usable Groq key for it.
 * With `json` the answer is asked for as a JSON object. Never throws: a failed call, one that
 * takes longer than QUICK_MODEL_TIMEOUT_MS, or no usable key comes back as `error` (with
 * `who` null when there was no model to ask).
 */
const sha256 = (...parts: Array<string | Buffer>) => {
  const hash = crypto.createHash("sha256");
  for (const part of parts) hash.update(part).update("\u0000");
  return hash.digest("hex");
};

// A quick-model call through the evaluation tape (see tapedModel in server/evalTape.ts), so a
// replay writes the same queries and picks the same claims as the recorded run
function askQuickModel(
  instruction: string,
  input: string,
  options: { maxTokens: number; json?: boolean; timeoutMs?: number; groqModel?: string; skipGroq?: boolean; seed?: number }
): Promise<QuickModelReply> {
  return tapedModel(`model|quick|${sha256(instruction, input, JSON.stringify({ ...options, timeoutMs: undefined }))}`, () => askQuickModelLive(instruction, input, options));
}

async function askQuickModelLive(
  instruction: string,
  input: string,
  options: { maxTokens: number; json?: boolean; timeoutMs?: number; groqModel?: string; skipGroq?: boolean; seed?: number }
): Promise<QuickModelReply> {
  const timeoutMs = options.timeoutMs ?? QUICK_MODEL_TIMEOUT_MS;
  const groqModel = options.groqModel ?? GROQ_MODELS[GROQ_MODELS.length - 1];
  const geminiModel = GEMINI_MODELS[GEMINI_MODELS.length - 1];
  const usableKey = (pool: AccountKeyPool, provider: string, model: string) =>
    pool.keys.findIndex((_key, i) => !directCallCooling(cooldowns, provider, "query writer", model, i));
  const groqKey = options.skipGroq ? -1 : usableKey(groqPool, "groq", groqModel);
  const geminiKey = usableKey(geminiPool, "gemini", geminiModel);

  let who: string | null = null;
  try {
    if (groqKey !== -1) {
      who = `Groq (${groqModel})`;
      const estimated = estimateTokens(instruction + input);
      console.info(`[Groq] Call to ${groqModel}: ~${estimated} prompt tokens estimated + ${options.maxTokens} output = ~${estimated + options.maxTokens} (limit ${GROQ_TPM_LIMIT} tokens/min).`);
      return await timedModelCall("query writer", "groq", groqModel, groqPool.keys.length, timeoutMs, async (signal) => {
        const resp = await fetch("https://api.groq.com/openai/v1/chat/completions", {
          method: "POST",
          headers: { Authorization: `Bearer ${groqPool.keys[groqKey]}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            model: groqModel,
            messages: [
              { role: "system", content: instruction },
              { role: "user", content: input },
            ],
            temperature: 0,
            // Groq samples "deterministically" on a best-effort basis when a seed is set
            ...(options.seed !== undefined ? { seed: options.seed } : {}),
            max_completion_tokens: options.maxTokens,
            ...(options.json ? { response_format: { type: "json_object" } } : {}),
            ...groqReasoningParams(groqModel),
          }),
          signal,
        });
        if (resp.status !== 200) throw new Error(await describeLlmHttpError(resp));
        const body = await resp.json();
        const usage = body.usage || {};
        return {
          who: who as string,
          text: body.choices?.[0]?.message?.content || "",
          detail: `finish_reason "${body.choices?.[0]?.finish_reason ?? "not given"}", ${usage.prompt_tokens ?? "?"} prompt + ${usage.completion_tokens ?? "?"} output tokens`,
        };
      });
    }
    if (geminiKey !== -1) {
      who = `Gemini (${geminiModel})`;
      // Gemini is given its minimum deadline; a shorter wait of ours is ended here by the abort signal
      return await timedModelCall("query writer", "gemini", geminiModel, geminiPool.keys.length, timeoutMs, async (signal) => {
        const ai = new GoogleGenAI({ apiKey: geminiPool.keys[geminiKey], httpOptions: { timeout: geminiDeadlineMs(timeoutMs) } });
        const response = await ai.models.generateContent({
          model: geminiModel,
          contents: [input],
          config: {
            systemInstruction: instruction,
            temperature: 0,
            ...(options.seed !== undefined ? { seed: options.seed } : {}),
            ...(options.json ? { responseMimeType: "application/json" } : {}),
            abortSignal: signal,
          },
        });
        return { who: who as string, text: response.text || "" };
      });
    }
    return { who: null, error: "no Groq or Gemini lite key is available for it" };
  } catch (err: any) {
    if (who?.startsWith("Gemini")) coolGeminiAfter429(geminiModel, geminiKey, err);
    return { who, error: describeLlmError(err, timeoutMs) };
  }
}

// The verify call of the backup check (see server/backupCheck.ts): its longest wait, and the
// Groq model it goes to first
const BACKUP_VERIFY_TIMEOUT_MS = 15_000;
const BACKUP_VERIFY_PREFERRED_MODEL = "openai/gpt-oss-120b";
// When gpt-oss-120b answered: qwen allows only 1,000 output tokens a minute, which cut a verify
// answer at 700 in one run, so gpt-oss-20b goes first
const BACKUP_VERIFY_AFTER_PREFERRED_MODEL = "openai/gpt-oss-20b";

/**
 * One verify call for a backup tier's checked claims (see VERIFY_INSTRUCTION): the claims and
 * the numbered sources the answer saw go to a Groq model other than the one that answered (see
 * verifyModelOrder), within that model's per-minute token limit. After a 429 it waits once for
 * Groq's reset (as the Groq tier does, see groqRetryWait) and tries again. A second 429, a
 * timeout, an error or an answer that is not the JSON asked for comes back as "failed", and the
 * claims are then not shown.
 */
async function verifyCheckedClaims(
  claims: CheckedClaim[],
  sources: VerifySource[],
  answered: { provider: "groq" | "openrouter"; model: string },
  ratesVideoClaims: boolean,
  deadlineAt: number
): Promise<{ outcome: VerifyOutcome; parts: QuotedPart[] }> {
  const failed = (why: string, who: string | null = null) => ({ outcome: { kind: "failed" as const, why, who }, parts: [] });
  if (!groqPool.hasKeys()) return failed("no Groq key is set for it");
  const usableKey = (model: string) => groqPool.keys.findIndex((_key, i) => !directCallCooling(cooldowns, "groq", "verifier", model, i));
  // A video-claim prompt skips the models its answer skips (see GROQ_MODELS_SHORT_FOR_VIDEO_CLAIMS)
  const order = verifyModelOrder(GROQ_MODELS, answered.provider === "groq" ? answered.model : "", BACKUP_VERIFY_PREFERRED_MODEL, ratesVideoClaims ? GROQ_MODELS_SHORT_FOR_VIDEO_CLAIMS : [], BACKUP_VERIFY_AFTER_PREFERRED_MODEL);
  const model = order.find((m) => usableKey(m) !== -1);
  if (!model) return failed(`no Groq model other than the answering one is usable (${order.join(", ") || "none"}: cooling down)`);
  const who = `Groq (${model})`;
  // Within the input cap, and within the model's own per-minute limit with the output room
  const maxInput = Math.min(VERIFY_INPUT_MAX_TOKENS, GROQ_TPM_LIMIT - GROQ_TOKEN_MARGIN - VERIFY_OUTPUT_MAX_TOKENS);
  const built = verifyInput(claims, sources, estimateTokens, maxInput);
  if (!built) return failed(`the claims and not one source fit ~${maxInput} prompt tokens`, who);
  const estimated = estimateTokens(VERIFY_INSTRUCTION + built.input);
  console.info(
    `[Backup check] Verify call to ${who}: ${claims.length} claim(s), ${built.sources} of ${sources.length} source(s)${built.cutTo !== null ? ` cut to ${built.cutTo} chars` : ""}, ` +
      `~${estimated} prompt tokens estimated + ${VERIFY_OUTPUT_MAX_TOKENS} output (limit ${GROQ_TPM_LIMIT} tokens/min).`
  );
  for (let attempt = 1; attempt <= 2; attempt++) {
    const timeoutMs = Math.min(BACKUP_VERIFY_TIMEOUT_MS, deadlineAt - Date.now());
    if (timeoutMs < 2_000) return failed("the request's time budget is used up", who);
    const keyIdx = Math.max(0, usableKey(model));
    try {
      // One call under our own timer (see timedModelCall): its answer, or a wait before one more try
      const step = await timedModelCall("verifier", "groq", model, groqPool.keys.length, timeoutMs, async (signal) => {
        const resp = await fetch("https://api.groq.com/openai/v1/chat/completions", {
          method: "POST",
          headers: { Authorization: `Bearer ${groqPool.keys[keyIdx]}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            model,
            messages: [
              { role: "system", content: VERIFY_INSTRUCTION },
              { role: "user", content: built.input },
            ],
            temperature: 0,
            max_completion_tokens: VERIFY_OUTPUT_MAX_TOKENS,
            response_format: { type: "json_object" },
            ...groqReasoningParams(model),
          }),
          signal,
        });
        if (resp.status === 429) {
          const detail = await describeLlmHttpError(resp);
          const resetMs = groqResetMs(resp.headers, detail);
          setCooldown("groq", model, keyIdx, Math.max(1000, resetMs ?? RATE_LIMIT_COOLDOWN_MS), "HTTP 429");
          const wait = attempt === 1 ? groqRetryWait([{ model, waitMs: resetMs }], { maxWaitMs: GROQ_RETRY_MAX_WAIT_MS, budgetLeftMs: deadlineAt - Date.now(), minCallMs: 5_000 }) : null;
          if (wait === null) return { done: failed(detail, who) };
          return { retryAfterMs: wait };
        }
        if (resp.status !== 200) return { done: failed(await describeLlmHttpError(resp), who) };
        const body = await resp.json();
        const usage = body.usage || {};
        const content = String(body.choices?.[0]?.message?.content ?? "");
        const usageNote = `${usage.prompt_tokens ?? "?"} prompt + ${usage.completion_tokens ?? "?"} output tokens, finish_reason "${body.choices?.[0]?.finish_reason ?? "not given"}"`;
        if (body.choices?.[0]?.finish_reason === "length" || jsonEndsEarly(content)) return { done: failed(`its answer was cut off at ${VERIFY_OUTPUT_MAX_TOKENS} output tokens (${usageNote})`, who) };
        const parts = readVerifyAnswer(content);
        if (!parts) return { done: failed(`its answer was not the JSON asked for (${usageNote})`, who) };
        console.info(`[Backup check] ${who} answered: ${parts.length} part(s) (${usageNote}).`);
        return { done: { outcome: { kind: "answered" as const, who }, parts } };
      });
      if ("done" in step) return step.done;
      console.warn(`[Backup check] ${who} answered 429; waiting ${(step.retryAfterMs / 1000).toFixed(1)}s for its reset, then trying once more.`);
      await new Promise((resolve) => setTimeout(resolve, step.retryAfterMs + 250));
      continue;
    } catch (err: any) {
      return failed(describeLlmError(err, timeoutMs), who);
    }
  }
  return failed("HTTP 429 twice", who);
}

const secondsSince = (startedAt: number) => ((Date.now() - startedAt) / 1000).toFixed(1);

/**
 * An English rendering of a Hindi claim, for the English search, from the quick model (see
 * askQuickModel). null when no such model is available, the call fails or times out, or the
 * answer is not English. The caller then goes without the English search.
 */
async function translateClaimToEnglish(text: string): Promise<string | null> {
  const startedAt = Date.now();
  const reply = await askQuickModel(TRANSLATE_INSTRUCTION, text, { maxTokens: 400 });
  if ("error" in reply) {
    console.warn(
      reply.who
        ? `[Search] No English rendering: ${reply.who} failed after ${secondsSince(startedAt)}s (${reply.error}).`
        : `[Search] No English rendering: ${reply.error}.`
    );
    return null;
  }

  const english = reply.text.replace(/\s+/g, " ").trim().replace(/^["'“]+|["'”]+$/g, "").slice(0, TRANSLATE_MAX_CHARS).trim();
  if (english.length < 4 || isMostlyDevanagari(english)) {
    console.warn(`[Search] No English rendering: ${reply.who} did not return English text.`);
    return null;
  }
  console.log(`[Search] English rendering by ${reply.who} in ${secondsSince(startedAt)}s: "${english}"`);
  return english;
}

// A typed claim longer than this, in words or characters, is searched with a written query
const LONG_CLAIM_WORDS = 40;
const LONG_CLAIM_CHARS = 250;

// A typed claim that makes a poor search query as it stands: a long one, or one that carries
// the furniture of a post (hashtags, @handles, alert words such as BREAKING, emoji)
function isLongOrNoisyClaim(text: string): boolean {
  if (text.length > LONG_CLAIM_CHARS || text.split(/\s+/).filter(Boolean).length > LONG_CLAIM_WORDS) return true;
  return /(^|\s)[#@]\p{L}/u.test(text) || /\b(?:BREAKING|JUST IN)\b/.test(text) || /\p{Extended_Pictographic}/u.test(text);
}

export interface WrittenQuery {
  // The model that wrote it, such as "Groq (openai/gpt-oss-120b)"
  who: string;
  // English
  query: string;
  // The anchors (names that pin the claim down) and event words that tell whether a search
  // result is about the event (see server/relevance.ts); null when the model gave no anchors
  relevance: RelevanceTerms | null;
  indiaRelated: boolean;
  // Keywords in Hindi (names and topic nouns, no verbs or outcomes), for the Hindi search of an
  // India-related claim or a claim in Devanagari; null when none came back
  hindiKeywords: string | null;
  // A query for the other reading of a name that could mean different well-known places,
  // people or organisations, when the text's clues do not settle which one it means; null
  // when the model gave none
  secondQuery: string | null;
  // The event in neutral words, in English and in Hindi: anchors plus what happened, without
  // the claimed outcome and without month or year words. The news search and the Hindi search
  // use them. null when none came back.
  neutralQuery: string | null;
  neutralQueryHindi: string | null;
  // true when the model says the text only states a view and asserts nothing checkable
  opinionOnly: boolean;
}

const WRITTEN_QUERY_MAX_CHARS = 200;
const QUERY_WRITER_INPUT_MAX_CHARS = 1500;
const QUERY_WRITER_INSTRUCTION = `You write the web search query that will find news reporting on the event a social media post or a claim is about. Reply with one JSON object and nothing else, in this form:
{"query": "<search query>", "anchors": [{"en": "<name>", "hi": "<name in Hindi news>", "ambiguous": <true or false>}], "event_words": ["<word>", "<word>"], "india_related": <true or false>, "hindi_keywords": "<Hindi keywords>", "second_query": "<search query, or empty>", "neutral_query": "<English>", "neutral_query_hi": "<Hindi>", "about_author": <true or false>, "opinion_only": <true or false>}

"query": in English, at most 14 words, made of:
- the people and organisations the text names, spelled correctly. Hashtags show the intended spelling: #NeerajChopra means "Neeraj Chopra", even where the text misspells the name.
- the core event, in plain words: what is said to have happened, and to whom.
- the month and year given under "Posted", when one is given.
Leave out alert words such as BREAKING or JUST IN, emoji, hashtag signs, @handles, and the display name and handle of the account that posted it, in "query" and in every other field: a display name is often a common first name, and a search with it finds other people of that name. One exception: when the claim is about the author themself (what the author did, announced, was given or went through, as in "I was appointed..."), include the author's full name and set "about_author" to true; otherwise "about_author" is false.
When the text states a view or a slogan rather than reporting an event, the query is the gist of what is said and the month and year. "query" is never empty.
"opinion_only": true when the text only states a view, a reaction, praise, a joke or a slogan, and asserts nothing that could be checked: no event, no number or date, nothing anyone did or said. Text that says what its image or video shows ("this video shows...") is not opinion only. When unsure, false.

Ambiguous names: when a name in the text could mean different well-known places, people or organisations (for example "Georgia" can be the US state or the country), use the post's other clues to pick one: the other words in the text, the author's name, bio and location, and the language. Write the chosen meaning in full in "query".
"second_query": when the clues still leave two readings open, a query for the other reading, built the same way. Both searches are run. When the clues settle it, or no name is ambiguous, "second_query" is "".
Most posts checked here come from people in India. When a name could mean something in India and something elsewhere (for example "Hyderabad" can be the city in Telangana or the one in Sindh, Pakistan; "Salem" can be the city in Tamil Nadu or the one in Oregon, USA), and nothing in the post settles it (other place names, the language, the author's display name, bio or location), do not pick one: mark the name ambiguous, write "query" for one reading and "second_query" for the other, and give each reading the anchor that pins it down, such as its city or state, in its query and in "anchors" (marked not ambiguous). A bare name with no place does not settle it.

"What is visible" (given for some posts with an image or a video): notes on the post's media, listing a subject line or headline, the names of people and organisations, dates, the kind of place, other readable text and objects. They are clues for "anchors" and for choosing between readings, not facts about the event:
- The subject line or headline and the names can show which people, organisations and matter the post refers to. When they fit the text, add those names to "anchors" and to "query". Readable text, such as a sign, logo, banner or uniform, can name the organisation or place involved, and so settle which reading of a name the post means (for example, a uniform reading "Georgia Tech" points to the US state, not the country). When it does, follow that reading and add the name it shows to "anchors" and to "query".
- The kind of place and the objects can show which reading fits the scene. When they only fit one reading, prefer it; when they fit both, they settle nothing.
- Never take what happened, its outcome, or who anyone is from the notes. The event words and the claimed event still come from the text.

"Claims the video's speaker makes" (given for some posts with a video): claims picked from a machine transcript of the video's speech. When the text reports an event, they are only clues, like the notes. When the text itself reports no event (a view, a reaction, praise or a joke about the video), write "query", "anchors", "event_words" and the neutral queries about the first of these claims instead.

"anchors": two to five names that pin the claim down: places, organisations and people, each as short as news headlines write it (a town's name alone, an organisation's short name). For each: "en", the name in English letters; "hi", the name as Hindi news writes it in Devanagari, or in English letters when Hindi news keeps it that way; "ambiguous": true when that short name could also mean other well-known places, people or organisations (a common first name or surname, a name shared by a town and a company), else false. Never a general body such as the police, the army, the government or a court, and no words for kinds of people (student, farmer, minister). Fewer than two only when the text names fewer.

"event_words": six to twelve single words for what is said to have happened, as actions or objects, in English and in Hindi (Devanagari) as Hindi news writes them. Give the text's own words and also neutral words a report of the same event would use even if the claim turns out wrong. Example: for a claimed stabbing, "stabbed", "knife", "attack", "fight", "चाकू", "हमला", "झगड़ा". No names, no places, no words for people (student, police, victim) and no dates.

"neutral_query" and "neutral_query_hi": the same event as a reporter would search for it before knowing whether the claim is true, at most 8 words each: the anchors, then neutral words for what happened. Leave out the claimed outcome (shot, killed, dead, arrested, booked, and the like) and any month, year or date. "neutral_query" is in English. "neutral_query_hi" is in Hindi (Devanagari), with place and person names as Hindi news writes them and organisation and brand names kept in English letters. Example: for a post claiming that a bank manager in Indore was murdered by a colleague, write "Indore bank manager colleague attack" and "इंदौर बैंक मैनेजर सहकर्मी हमला".

"india_related": true when the text mentions Indian people, places, organisations, government bodies, political parties or events (a festival in Pune, an Indian YouTuber, a ministry, a party). When unsure, true.

"hindi_keywords": always given, whatever india_related is. Keywords for a Hindi news search, in Devanagari script, except that organisation and brand names stay in English letters: the anchors as Hindi news writes them, then two or three topic nouns from the text, then the month and year given under "Posted", in Hindi. Nouns and names only: no verbs, no particles, and no outcome words such as arrested, booked, charged, convicted or sentenced, even when the text uses them. Example: for a post saying a Mumbai builder, Ramesh Shah, was arrested over a mall fire, posted in March 2026, write "रमेश शाह मुंबई मॉल आग मार्च 2026".`;

// Text from the model with what a search engine should not get: emoji, hashtag and @ signs,
// alert words and quotation marks
function cleanWrittenText(value: unknown): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/\p{Extended_Pictographic}|\uFE0F/gu, " ")
    .replace(/(^|\s)[#@](?=[\p{L}\p{N}_])/gu, "$1")
    .replace(/\b(?:BREAKING|JUST IN)\b[:!]*/g, " ")
    .replace(/["\u201c\u201d]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, WRITTEN_QUERY_MAX_CHARS)
    .trim();
}

// Words a Hindi keyword search must not carry: outcomes (arrested, case registered, convicted,
// sentenced), helper verbs and particles. An outcome word finds reports of an outcome that may
// not have happened. Compared after NFC normalization.
const HINDI_KEYWORD_STOPWORDS = new Set(
  (
    "गिरफ्तार गिरफ़्तार गिरफ्तारी गिरफ़्तारी दर्ज दोषी दोषसिद्ध सज़ा सजा " +
    "किया किए की गया गई गए हुआ हुई हुए है हैं था थी थे होगा होगी होंगे " +
    "को ने के का में से पर और लिए"
  )
    .split(" ")
    .map((word) => word.normalize("NFC"))
);

// The model's Hindi keywords with any outcome word, helper verb or particle taken out
function cleanHindiKeywords(value: unknown): { keywords: string | null; removed: string[] } {
  const removed: string[] = [];
  const kept = cleanWrittenText(value)
    .split(/[\s,;|\u0964]+/)
    .filter((word) => {
      if (!word) return false;
      if (!HINDI_KEYWORD_STOPWORDS.has(word.normalize("NFC"))) return true;
      removed.push(word);
      return false;
    });
  const keywords = kept.join(" ");
  return { keywords: kept.length >= 2 && isMostlyDevanagari(keywords) ? keywords : null, removed };
}

// Words a neutral event query must not carry: claimed outcomes (in English and Hindi)
const NEUTRAL_QUERY_OUTCOME_WORDS = new Set(
  (
    "shot shoots shooting killed kills dead died dies death murdered murder arrested arrest booked convicted sentenced jailed " +
    "गोली गोलीबारी फायरिंग फ़ायरिंग मौत मृत मारा मारी मारे हत्या गिरफ्तार गिरफ़्तार गिरफ्तारी गिरफ़्तारी दोषी सज़ा सजा"
  )
    .split(" ")
    .map((word) => word.normalize("NFC").toLowerCase())
);
const MONTH_WORDS =
  "january|february|march|april|may|june|july|august|september|october|november|december|" +
  "जनवरी|फरवरी|फ़रवरी|मार्च|अप्रैल|मई|जून|जुलाई|अगस्त|सितंबर|सितम्बर|अक्टूबर|नवंबर|नवम्बर|दिसंबर|दिसम्बर";
// Month names that are also everyday words ("march", "may", मार्च) go only when next to a number
const MONTH_ALSO_A_WORD = new Set(["march", "may", "मार्च", "मई"]);

/**
 * A neutral event query from the model with any month, year, date or claimed-outcome word
 * taken out; null when fewer than two words are left. `hindi` asks for at least one word in
 * Devanagari (names may stay in English letters).
 */
function cleanNeutralQuery(value: unknown, hindi: boolean): { query: string | null; removed: string[] } {
  const removed: string[] = [];
  const words = cleanWrittenText(value).replace(/[,;|\u0964]+/g, " ").split(/\s+/).filter(Boolean);
  const isNumber = (word: string | undefined) => Boolean(word && /^\d{1,4}(st|nd|rd|th)?$/i.test(word));
  const month = new RegExp(`^(${MONTH_WORDS})$`, "iu");
  const kept = words.filter((word, i) => {
    const plain = word.normalize("NFC").toLowerCase();
    const drop =
      /^(19|20)\d{2}$/.test(plain) ||
      (isNumber(plain) && (month.test(words[i - 1] ?? "") || month.test(words[i + 1] ?? ""))) ||
      (month.test(plain) && (!MONTH_ALSO_A_WORD.has(plain) || isNumber(words[i - 1]) || isNumber(words[i + 1]))) ||
      NEUTRAL_QUERY_OUTCOME_WORDS.has(plain);
    if (drop) removed.push(word);
    return !drop;
  });
  const query = kept.join(" ");
  const usable = kept.length >= 2 && (hindi ? /\p{Script=Devanagari}/u.test(query) : !isMostlyDevanagari(query));
  return { query: usable ? query : null, removed };
}

// Visual notes: what can be seen in a social post's image or in frames cut from its video,
// listed by a small model before the search, so the query writer can use readable text (a
// sign, a logo, a uniform) and the kind of place as clues to which name or reading is meant.
// They describe the media only: they go to the query writer, never to the answering model,
// and no verdict rests on them.
const VISUAL_NOTES_MODEL = "gemini-3.5-flash-lite";
// Gemini's minimum deadline: it refuses a shorter one. Each claim frame adds
// VISUAL_NOTES_MS_PER_CLAIM_FRAME: with 4 sampled frames and 7 claim frames the call took more
// than the minimum, and every reading of the screen was lost.
const VISUAL_NOTES_TIMEOUT_MS = Math.max(GEMINI_MIN_DEADLINE_MS, envMs("VISUAL_NOTES_TIMEOUT_MS", 15_000));
const VISUAL_NOTES_MS_PER_CLAIM_FRAME = 1_500;
// Longest the search waits for the media the notes are written from (the post's image, or
// frames cut from its video); after that it goes ahead without notes
const VISUAL_NOTES_MEDIA_WAIT_MS = 12_000;
// Most entries in each list field, and the longest a text entry may be
const VISUAL_NOTES_MAX_NAMES = 8;
const VISUAL_NOTES_MAX_DATES = 4;
const VISUAL_NOTES_MAX_OTHER_TEXT = 5;
const VISUAL_NOTES_TEXT_MAX_CHARS = 100;
const VISUAL_NOTES_SUBJECT_MAX_CHARS = 150;
const VISUAL_NOTES_MAX_OBJECTS = 8;
// Visible irregularities in the media (see "oddities" in VISUAL_NOTES_INSTRUCTION): a search clue
// for the fact-checkers' sites search only, never shown as a finding and never given to a verdict
const VISUAL_NOTES_MAX_ODDITIES = 4;
const VISUAL_NOTES_INSTRUCTION = `You list what is visible in still images from a social media post: the post's image, or frames cut from its video. A search step uses your notes as clues. Reply with one JSON object and nothing else, in this form:
{"place": "<kind of place>", "subject": "<subject line or headline>", "names": ["<name>"], "dates": ["<date>"], "other_text": ["<text>"], "objects": ["<object>"], "oddities": ["<oddity>"]}

Describe only what can be seen. Do not say what is happening or what happened, who anyone is, why, or where in the world this is. If you cannot tell something from the images, leave it out.
"place": the kind of place in a few words, for example "bus stop", "hospital ward", "street market", "railway platform", "office corridor". "" when it cannot be told.
"subject": a document's or letter's subject line, or the headline or title of a screenshot of a post, article or broadcast, at most ${VISUAL_NOTES_SUBJECT_MAX_CHARS} characters. "" when there is none.
"names": the people and organisations named in readable text, each exactly as written, such as on a sign, logo, banner, uniform, caption, screen or document. List first those the text says did something or that it is about, then the others. At most ${VISUAL_NOTES_MAX_NAMES}.
"dates": the dates written in the images, each exactly as written. At most ${VISUAL_NOTES_MAX_DATES}.
"other_text": any other readable text that names or describes something, such as a sign, a caption or a letterhead, at most ${VISUAL_NOTES_MAX_OTHER_TEXT} entries. Do not repeat what is in the other fields.
Every text is copied exactly as written, in its own script and spelling: do not translate, correct or complete it, and leave out text you cannot read clearly. Each entry is at most ${VISUAL_NOTES_TEXT_MAX_CHARS} characters: do not copy long passages. In no field copy phone numbers, email addresses, street addresses, ID or account numbers, or vehicle number plates.
"objects": up to ${VISUAL_NOTES_MAX_OBJECTS} notable objects, each in a few words, for example "metal barricade", "fire extinguisher", "stack of chairs". No people's names, and nothing about events.
"oddities": up to ${VISUAL_NOTES_MAX_ODDITIES} visible irregularities only, each in a few words: the same person appearing twice, bodies or objects merged into each other, garbled, misspelt or misplaced text, signage that could not exist. Nothing you only suspect, and no judgement of whether the images are real. [] when you see none.`;

// Added to the instruction when frames cut at the video's claims are among the images
const VISUAL_NOTES_CLAIM_FRAMES_INSTRUCTION = `

Some images are labelled "Claim frame V1", "Claim frame V2" and so on: each was cut at the moment the video's speaker makes a claim, which its label quotes. Add one more field to your JSON object, "claim_frames", with one entry for each of those images, in this form:
"claim_frames": [{"frame": "V1", "headline": "<headline>", "outlet": "<outlet>", "date": "<date>", "slide_text": "<slide text>"}]
"headline": the headline or title of a news article, post or broadcast shown on screen in that image, "" when there is none. A slide's or chart's own title is not a headline: it goes in "slide_text".
"outlet": the name of the news outlet, website or channel shown with it, as its logo, masthead or web address writes it, "" when there is none.
"date": a date shown with it, exactly as written, "" when there is none.
"slide_text": the main readable text of a slide, chart, map label or on-screen caption in that image, at most 200 characters, "" when there is none.
Copy each text exactly as written, under the same rules as above. Read only what is in that image: the quoted claim says what to look for, not what the image shows.`;

// Added to the instruction for an image uploaded with no claim, or a post's image whose news-like
// text is to be checked (see postImageClaimsWanted): every line of its text, for the claim picker
// (see server/imageText.ts)
const VISUAL_NOTES_IMAGE_TEXT_INSTRUCTION = (media: VisualNotes["media"]) => `

${media === "post_image_text" ? "This is a social media post's image. The post's own text is only an opinion, and the claims in the image's text are to be checked." : "This image was uploaded with no claim, and the claims in its text are to be checked."} Add one more field to your JSON object, "text_lines": every line of readable text in the image, in reading order, at most ${IMAGE_TEXT_MAX_LINES}, in this form:
"text_lines": [{"role": "<role>", "text": "<text>"}]
"role" says what the line is: "post_author" (the name or handle of the account that wrote a post shown in the image), "post_text" (the post's own words; one entry per sentence), "post_date", "fact_check_publisher" (the name of the fact-checker on a fact-check card), "fact_check_claim" (the claim the card rates), "fact_check_rating" (its rating, such as "False" or "Misleading"), "headline", "outlet" (a news outlet, website or channel), "date", "caption", or "other".
A fact-check card is an image a fact-checker made to rate a claim, often with a screenshot of the post it rates inside it. On a card: the fact-checker's name or logo text (for example "<Name> FACT CHECK") is "fact_check_publisher"; a stamp or label such as "FAKE", "FALSE", "MISLEADING", "फर्जी" or "भ्रामक" is "fact_check_rating"; the card's own headline, which states the claim it rates (for example "Fake claim about..."), is "fact_check_claim"; and the post shown inside it keeps "post_author" and "post_text". The fact-checker's handles and links at the edge of the card are "other".
"text": the line copied exactly as written, in its own script and spelling, at most ${IMAGE_TEXT_LINE_MAX_CHARS} characters; a longer passage is split into sentences. Do not translate, correct or complete it, and leave out text you cannot read clearly. Leave out buttons, menus and counts of likes, views or shares. Never copy phone numbers, email addresses, street addresses, ID or account numbers, or vehicle number plates.
The text in "text_lines" may repeat what is in the other fields.`;

/** True for notes whose image's text is read line by line: an uploaded image, or a post's image with news-like text */
const readsImageText = (media: VisualNotes["media"]) => media === "uploaded_image" || media === "post_image_text";

/** The notes instruction for the media and the claim frames shown */
function visualNotesInstruction(media: VisualNotes["media"], claimFrameIds: string[]): string {
  return VISUAL_NOTES_INSTRUCTION + (claimFrameIds.length > 0 ? VISUAL_NOTES_CLAIM_FRAMES_INSTRUCTION : "") + (readsImageText(media) ? VISUAL_NOTES_IMAGE_TEXT_INSTRUCTION(media) : "");
}

// Reading every line of an image's text takes longer than the notes alone: this much more time,
// and output room on OpenRouter
const VISUAL_NOTES_IMAGE_TEXT_EXTRA_MS = 8_000;
const VISUAL_NOTES_IMAGE_TEXT_MAX_TOKENS = 4_000;
const visualNotesTimeoutMs = (media: VisualNotes["media"], claimFrameIds: string[]) =>
  VISUAL_NOTES_TIMEOUT_MS + claimFrameIds.length * VISUAL_NOTES_MS_PER_CLAIM_FRAME + (readsImageText(media) ? VISUAL_NOTES_IMAGE_TEXT_EXTRA_MS : 0);

export interface VisualNotes {
  // "made": the model answered; "failed": no notes (see `error`), and the search went ahead without
  status: "made" | "failed";
  model: string;
  // Who ran the model: Gemini, else OpenRouter, else (an uploaded image's text) Groq (see
  // writeVisualNotesLive)
  provider: "Gemini" | "OpenRouter" | "Groq";
  // Why Gemini wrote no notes, when OpenRouter or Groq wrote them; null otherwise
  gemini_error: string | null;
  // What the notes were written from: a post's image, a video's frames, or an image uploaded
  // with no claim (whose text lines are then read too). "post_image_text": a second reading of
  // a post's image, for its text lines only, when the post's text is an opinion and the image
  // shows news-like text (see postImageClaimsWanted); it is never the notes the report shows.
  media: "post_image" | "video_frames" | "uploaded_image" | "video_thumbnail" | "post_image_text";
  // What the image is, when it is not the post's own (the image of the post it quotes); null otherwise
  image_note?: string | null;
  // How many images the model was shown (0 when the call was not made)
  images: number;
  place: string | null;
  // A document's subject line, or a screenshot's headline
  subject: string | null;
  // People and organisations named in the media, as written
  names: string[];
  dates: string[];
  // Other readable text
  other_text: string[];
  objects: string[];
  // Visible irregularities (duplicated people, merged bodies, garbled text, impossible signage):
  // a clue for the fact-checkers' sites search only (see mediaFactCheckQuery), never a finding
  oddities: string[];
  // Token use as the provider reported it; null when it reported none or no call was made
  tokens: { prompt: number | null; output: number | null; thinking: number | null } | null;
  seconds: number | null;
  error: string | null;
  // The model that wrote the search query with the notes; null when no query was written
  query_writer: string | null;
  // What each frame cut at a video claim shows on screen (see VISUAL_NOTES_CLAIM_FRAMES_INSTRUCTION)
  claim_frames: Array<{ id: string } & ClaimScreen>;
  // For an uploaded image: every line of its text, with what each line is (see
  // VISUAL_NOTES_IMAGE_TEXT_INSTRUCTION); empty otherwise
  text_lines: TranscriptSegment[];
}

/**
 * Notes on what `images` show, from VISUAL_NOTES_MODEL. Never throws: a failed or late call,
 * or an answer without usable notes, comes back with status "failed".
 */
// The visual notes through the evaluation tape (see askQuickModel)
function writeVisualNotes(
  images: Array<{ buffer: Buffer; mime: string; label: string }>,
  media: VisualNotes["media"],
  claimFrameIds: string[] = []
): Promise<VisualNotes> {
  const key = `model|notes|${sha256(media, claimFrameIds.join(","), ...images.flatMap((i) => [i.label, i.buffer]))}`;
  return tapedModel(key, () => writeVisualNotesLive(images, media, claimFrameIds));
}

// When Gemini writes no notes, OpenRouter's free vision models are tried in this order. Both
// accept several images in one request, and OpenRouter serves their free variants through
// Google AI Studio. Groq's vision model comes last, for an uploaded image's text only: it is sent
// that one image (2,048 tokens), when the request fits the per-minute token limit (see
// server/groqVision.ts); a video's frames would not fit.
const VISUAL_NOTES_FALLBACK_MODELS = ["google/gemma-4-31b-it:free", "google/gemma-4-26b-a4b-it:free"];
const VISUAL_NOTES_FALLBACK_MAX_TOKENS = 2_000;

function emptyNotes(media: VisualNotes["media"], model: string, provider: VisualNotes["provider"]): VisualNotes {
  return {
    status: "failed",
    model,
    provider,
    gemini_error: null,
    media,
    images: 0,
    place: null,
    subject: null,
    names: [],
    dates: [],
    other_text: [],
    objects: [],
    oddities: [],
    tokens: null,
    seconds: null,
    error: null,
    query_writer: null,
    claim_frames: [],
    text_lines: [],
  };
}

/**
 * Fills `notes` from a model's answer text and marks them made; false (with notes.error set)
 * when the answer holds no JSON object. Every field passes through cleanNoteText, which removes
 * email addresses and long runs of digits (phone numbers, PIN codes, ID numbers) before the
 * notes are used anywhere.
 */
function readNotesAnswer(notes: VisualNotes, text: string, claimFrameIds: string[]): boolean {
  const parsed = cleanLlmJson(text);
  if (!parsed || typeof parsed !== "object") {
    // The answer is a reading of the media too, so it is filtered like the notes
    notes.error = `${notes.model} gave no JSON; answer began: "${redactNoteText(clipText(text, 120))}"`;
    return false;
  }
  const list = (value: unknown, maxChars: number, maxEntries: number) =>
    [...new Set((Array.isArray(value) ? value : []).map((v: unknown) => cleanNoteText(v, maxChars)).filter((v): v is string => Boolean(v)))].slice(0, maxEntries);
  notes.place = cleanNoteText(parsed.place, 80);
  notes.subject = cleanNoteText(parsed.subject, VISUAL_NOTES_SUBJECT_MAX_CHARS);
  notes.names = list(parsed.names, VISUAL_NOTES_TEXT_MAX_CHARS, VISUAL_NOTES_MAX_NAMES);
  notes.dates = list(parsed.dates, 40, VISUAL_NOTES_MAX_DATES);
  notes.other_text = list(parsed.other_text, VISUAL_NOTES_TEXT_MAX_CHARS, VISUAL_NOTES_MAX_OTHER_TEXT);
  notes.objects = list(parsed.objects, 60, VISUAL_NOTES_MAX_OBJECTS);
  notes.oddities = list(parsed.oddities, 80, VISUAL_NOTES_MAX_ODDITIES);
  // The text on each claim frame, through the same filter
  notes.claim_frames = [...readClaimScreens(parsed.claim_frames, claimFrameIds)].map(([id, screen]) => ({ id, ...screen }));
  if (readsImageText(notes.media)) notes.text_lines = readImageTextLines(parsed.text_lines);
  notes.status = "made";
  return true;
}

/**
 * The notes from Gemini, else from OpenRouter's free vision models (see
 * VISUAL_NOTES_FALLBACK_MODELS), which are given the same images, instruction and time. Notes
 * written by the fallback say why Gemini wrote none (gemini_error).
 */
async function writeVisualNotesLive(
  images: Array<{ buffer: Buffer; mime: string; label: string }>,
  media: VisualNotes["media"],
  claimFrameIds: string[] = []
): Promise<VisualNotes> {
  const gemini = await writeVisualNotesWithGemini(images, media, claimFrameIds);
  if (gemini.status === "made") return gemini;
  const tried: VisualNotes[] = [];
  if (openrouterPool.hasKeys()) {
    console.warn(`[Search] Gemini wrote no visual notes (${gemini.error}); trying OpenRouter's free vision models.`);
    const fallback = await writeVisualNotesWithOpenRouter(images, media, claimFrameIds);
    fallback.gemini_error = gemini.error;
    if (fallback.status === "made") return fallback;
    tried.push(fallback);
  }
  // An uploaded image's text, last: Groq's vision model, sent that one image
  if (groqPool.hasKeys() && readsImageText(media)) {
    console.warn(`[Search] ${tried.length > 0 ? "Neither Gemini nor OpenRouter" : "Gemini"} wrote notes on the ${media === "uploaded_image" ? "uploaded" : "post's"} image; trying Groq's vision model for its text.`);
    const fallback = await writeVisualNotesWithGroq(images, media, claimFrameIds);
    fallback.gemini_error = gemini.error;
    if (fallback.status === "made") return fallback;
    tried.push(fallback);
  }
  if (tried.length === 0) return gemini;
  const seconds = [gemini, ...tried].map((n) => n.seconds);
  return {
    ...gemini,
    error: [gemini.error, ...tried.map((n) => `then ${n.provider}: ${n.error}`)].join("; "),
    seconds: seconds.some((n) => n !== null) ? Number(seconds.reduce((sum: number, n) => sum + (n ?? 0), 0).toFixed(2)) : null,
  };
}

/**
 * The notes on an uploaded image from Groq's vision model (see server/groqVision.ts): one image,
 * the same instruction, and as much output room as the per-minute token limit leaves after the
 * image and the prompt. Not asked (status "failed", with the reason) when the request would not fit.
 */
async function writeVisualNotesWithGroq(
  images: Array<{ buffer: Buffer; mime: string; label: string }>,
  media: VisualNotes["media"],
  claimFrameIds: string[]
): Promise<VisualNotes> {
  const notes = emptyNotes(media, GROQ_VISION_MODEL, "Groq");
  const startedAt = Date.now();
  const instruction = visualNotesInstruction(media, claimFrameIds);
  const ask = "List what is visible in the images above, as instructed.";
  const promptTokens = estimateTokens(instruction + images.map((i) => i.label).join(" ") + ask);
  const outputRoom = groqVisionOutputRoom({ promptTokens, images: images.length, tpmLimit: GROQ_TPM_LIMIT, margin: GROQ_TOKEN_MARGIN, maxTokens: VISUAL_NOTES_IMAGE_TEXT_MAX_TOKENS });
  const requestBytes = images.reduce((sum, i) => sum + Math.ceil(i.buffer.length / 3) * 4, 0) + Buffer.byteLength(instruction);
  const skip = groqVisionSkipReason({ media, images: images.length, requestBytes, outputRoom });
  const keyIdx = groqPool.keys.findIndex((_key, i) => !directCallCooling(cooldowns, "groq", "visual notes", GROQ_VISION_MODEL, i));
  if (skip || keyIdx === -1) {
    notes.error = skip ?? `every Groq key is cooling down for ${GROQ_VISION_MODEL}`;
    return notes;
  }
  notes.images = images.length;
  const timeoutMs = visualNotesTimeoutMs(media, claimFrameIds);
  console.info(`[Groq] Call to ${GROQ_VISION_MODEL}: 1 image (${GROQ_VISION_IMAGE_TOKENS} tokens) + ~${promptTokens} prompt tokens estimated + ${outputRoom} output (limit ${GROQ_TPM_LIMIT} tokens/min).`);
  const content: any[] = images.flatMap((image) => [
    { type: "text", text: image.label },
    { type: "image_url", image_url: { url: `data:${image.mime};base64,${image.buffer.toString("base64")}` } },
  ]);
  content.push({ type: "text", text: ask });
  try {
    return await timedModelCall("visual notes", "groq", GROQ_VISION_MODEL, groqPool.keys.length, timeoutMs, async (signal) => {
      const resp = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: `Bearer ${groqPool.keys[keyIdx]}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: GROQ_VISION_MODEL,
          messages: [
            { role: "system", content: instruction },
            { role: "user", content },
          ],
          temperature: 0,
          max_completion_tokens: outputRoom,
          response_format: { type: "json_object" },
          ...groqReasoningParams(GROQ_VISION_MODEL),
        }),
        signal,
      });
      notes.seconds = Number(secondsSince(startedAt));
      if (resp.status !== 200) {
        if (resp.status === 429) setCooldown("groq", GROQ_VISION_MODEL, keyIdx, retryAfterHeaderMs(resp) ?? RATE_LIMIT_COOLDOWN_MS, "HTTP 429 on the visual notes");
        notes.error = await describeLlmHttpError(resp);
        return notes;
      }
      const body = await resp.json();
      const usage = body.usage || {};
      if (typeof usage.prompt_tokens === "number") {
        notes.tokens = { prompt: usage.prompt_tokens, output: typeof usage.completion_tokens === "number" ? usage.completion_tokens : null, thinking: null };
      }
      readNotesAnswer(notes, String(body.choices?.[0]?.message?.content ?? ""), claimFrameIds);
      return notes;
    });
  } catch (err: any) {
    notes.seconds = Number(secondsSince(startedAt));
    notes.error = describeLlmError(err, timeoutMs);
    return notes;
  }
}

async function writeVisualNotesWithGemini(
  images: Array<{ buffer: Buffer; mime: string; label: string }>,
  media: VisualNotes["media"],
  claimFrameIds: string[]
): Promise<VisualNotes> {
  const notes = emptyNotes(media, VISUAL_NOTES_MODEL, "Gemini");
  if (FORCE_TIER > 1) {
    notes.error = `FORCE_TIER=${FORCE_TIER} skips Gemini (testing switch)`;
    return notes;
  }
  const keyIdx = geminiPool.keys.findIndex((_key, i) => !directCallCooling(cooldowns, "gemini", "visual notes", VISUAL_NOTES_MODEL, i));
  if (keyIdx === -1) {
    notes.error = geminiPool.hasKeys() ? `every Gemini key is cooling down for ${VISUAL_NOTES_MODEL}` : "no Gemini key is set";
    return notes;
  }
  notes.images = images.length;
  const startedAt = Date.now();
  const timeoutMs = visualNotesTimeoutMs(media, claimFrameIds);
  try {
    return await timedModelCall("visual notes", "gemini", VISUAL_NOTES_MODEL, geminiPool.keys.length, timeoutMs, async (signal) => {
      const contents: any[] = [];
      for (const image of images) {
        contents.push(image.label);
        contents.push({ inlineData: { mimeType: image.mime, data: image.buffer.toString("base64") } });
      }
      contents.push("List what is visible in the images above, as instructed.");
      const ai = new GoogleGenAI({ apiKey: geminiPool.keys[keyIdx], httpOptions: { timeout: geminiDeadlineMs(timeoutMs) } });
      const response = await ai.models.generateContent({
        model: VISUAL_NOTES_MODEL,
        contents,
        config: {
          systemInstruction: visualNotesInstruction(media, claimFrameIds),
          temperature: 0,
          responseMimeType: "application/json",
          abortSignal: signal,
        },
      });
      notes.seconds = Number(secondsSince(startedAt));
      const usage: any = response.usageMetadata ?? {};
      const count = (n: unknown) => (typeof n === "number" ? n : null);
      if (typeof usage.promptTokenCount === "number") {
        notes.tokens = { prompt: count(usage.promptTokenCount), output: count(usage.candidatesTokenCount), thinking: count(usage.thoughtsTokenCount) };
      }
      readNotesAnswer(notes, response.text || "", claimFrameIds);
      return notes;
    });
  } catch (err: any) {
    notes.seconds = Number(secondsSince(startedAt));
    notes.error = describeLlmError(err, timeoutMs);
    coolGeminiAfter429(VISUAL_NOTES_MODEL, keyIdx, err);
    return notes;
  }
}

// One OpenRouter key, the fallback models in order, all within the time the Gemini call gets
async function writeVisualNotesWithOpenRouter(
  images: Array<{ buffer: Buffer; mime: string; label: string }>,
  media: VisualNotes["media"],
  claimFrameIds: string[]
): Promise<VisualNotes> {
  const startedAt = Date.now();
  const deadlineAt = startedAt + visualNotesTimeoutMs(media, claimFrameIds);
  const failures: string[] = [];
  let last = emptyNotes(media, VISUAL_NOTES_FALLBACK_MODELS[0], "OpenRouter");
  const content: any[] = images.flatMap((image) => [
    { type: "text", text: image.label },
    { type: "image_url", image_url: { url: `data:${image.mime};base64,${image.buffer.toString("base64")}` } },
  ]);
  content.push({ type: "text", text: "List what is visible in the images above, as instructed." });
  for (const model of VISUAL_NOTES_FALLBACK_MODELS) {
    const keyIdx = openrouterPool.keys.findIndex((_key, i) => !directCallCooling(cooldowns, "openrouter", "visual notes", model, i));
    if (keyIdx === -1) {
      failures.push(`${model}: cooling down`);
      continue;
    }
    const timeoutMs = deadlineAt - Date.now();
    if (timeoutMs < 2_000) {
      failures.push(`${model}: no time left`);
      break;
    }
    const notes = emptyNotes(media, model, "OpenRouter");
    notes.images = images.length;
    last = notes;
    const calledAt = Date.now();
    try {
      // One call under our own timer (see timedModelCall): the notes, or null to try the next model
      const answered = await timedModelCall("visual notes", "openrouter", model, openrouterPool.keys.length, timeoutMs, async (signal) => {
        const resp = await fetch("https://openrouter.ai/api/v1/chat/completions", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${openrouterPool.keys[keyIdx]}`,
            "Content-Type": "application/json",
            "HTTP-Referer": "http://localhost:3000",
            "X-Title": "Truth Weaver OSINT",
          },
          body: JSON.stringify({
            model,
            messages: [
              { role: "system", content: visualNotesInstruction(media, claimFrameIds) },
              { role: "user", content },
            ],
            temperature: 0,
            response_format: { type: "json_object" },
            max_tokens: readsImageText(media) ? VISUAL_NOTES_IMAGE_TEXT_MAX_TOKENS : VISUAL_NOTES_FALLBACK_MAX_TOKENS,
          }),
          signal,
        });
        notes.seconds = Number(secondsSince(calledAt));
        if (resp.status !== 200) {
          const detail = await describeLlmHttpError(resp);
          if (resp.status === 429) setCooldown("openrouter", model, keyIdx, retryAfterHeaderMs(resp) ?? RATE_LIMIT_COOLDOWN_MS, "HTTP 429 on the visual notes");
          failures.push(`${model}: ${detail}`);
          return null;
        }
        const body = await resp.json();
        // OpenRouter can report an upstream provider failure inside a 200 response
        if (body?.error) {
          failures.push(`${model}: HTTP ${Number(body.error.code) || 502}: ${clipText(body.error.message ?? "upstream error", 200)}`);
          return null;
        }
        const usage = body.usage || {};
        if (typeof usage.prompt_tokens === "number") {
          notes.tokens = { prompt: usage.prompt_tokens, output: typeof usage.completion_tokens === "number" ? usage.completion_tokens : null, thinking: null };
        }
        if (readNotesAnswer(notes, String(body.choices?.[0]?.message?.content ?? ""), claimFrameIds)) return notes;
        failures.push(notes.error ?? `${model}: no usable answer`);
        return null;
      });
      if (answered) return answered;
    } catch (err: any) {
      notes.seconds = Number(secondsSince(calledAt));
      failures.push(`${model}: ${describeLlmError(err, timeoutMs)}`);
    }
  }
  last.status = "failed";
  last.error = failures.join("; ") || "no OpenRouter model could be tried";
  last.seconds = Number(secondsSince(startedAt));
  return last;
}

/** The notes on a post's media as one line for the logs */
function describeVisualNotes(notes: VisualNotes): string {
  const tokens = notes.tokens
    ? `${notes.tokens.prompt ?? "?"} prompt + ${notes.tokens.output ?? "?"} output${notes.tokens.thinking !== null ? ` + ${notes.tokens.thinking} thinking` : ""} tokens`
    : "no token count reported";
  // The notes' words in local development only; counts in production (see server/logContent.ts)
  return `${describeNotesContent(notes)} (${notes.seconds ?? "?"}s, ${tokens})`;
}

/**
 * Visual notes on a social post's image or video. Waits up to VISUAL_NOTES_MEDIA_WAIT_MS for
 * the frames or the image the media checks are preparing, then asks for the notes. Never throws.
 */
async function visualNotesForPost(
  media: VisualNotes["media"],
  framesReady: Promise<SampledFrame[] | null>,
  imageReady: Promise<ModelImage | { error: string } | null>,
  // For a video whose speech is checked: the frames cut at its claims, ready when the speech
  // and screen stage ends (which has its own hard limit)
  claimFramesReady: Promise<ClaimFrame[]> | null = null,
  // An image that is not the post's own (the image of the post it quotes): its label for the
  // model, and what it is, for the notes
  other: { label: string; note: string } | null = null,
  // The post's other images, after its first (see POST_IMAGES_MAX)
  moreImagesReady: Promise<ModelImage[]> | null = null
): Promise<VisualNotes> {
  const failed = (error: string): VisualNotes => ({ ...emptyNotes(media, VISUAL_NOTES_MODEL, "Gemini"), image_note: other?.note ?? null, error });
  // With the speech check on, the video is downloaded before its frames are cut, and the notes
  // wait for the claim frames as well; both are bounded by the stage's own limit
  const waitMs = claimFramesReady ? Math.max(VISUAL_NOTES_MEDIA_WAIT_MS, SPEECH_STAGE_BUDGET_MS + 2_000) : VISUAL_NOTES_MEDIA_WAIT_MS;
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<"late">((resolve) => (timer = setTimeout(() => resolve("late"), waitMs)));
  let claimFrames: ClaimFrame[] = [];
  const what = media === "video_frames" ? "the video's frames" : media === "uploaded_image" ? "the uploaded image" : media === "video_thumbnail" ? "the video's thumbnail" : media === "post_image_text" ? "the post's image (for its text)" : "the post's image";
  let images: Array<{ buffer: Buffer; mime: string; label: string }>;
  try {
    if (media === "video_frames") {
      const frames = await Promise.race([framesReady, late]);
      if (frames === "late") return logNotes(failed(`${what} were not ready within ${waitMs / 1000}s`));
      const picked = spreadPick(frames ?? [], MODEL_VIDEO_FRAMES);
      if (picked.length === 0) return logNotes(failed("no frame could be cut from the video"));
      images = picked.map((f, i) => ({ buffer: f.buffer, mime: "image/jpeg", label: `Video frame ${i + 1} of ${picked.length}, at ${f.seconds.toFixed(1)}s:` }));
      if (claimFramesReady) {
        const ready = await Promise.race([claimFramesReady, late]);
        claimFrames = ready === "late" ? [] : ready;
        for (const frame of claimFrames) {
          images.push({
            buffer: frame.buffer,
            mime: "image/jpeg",
            label: `Claim frame ${frame.id}, at ${frame.seconds.toFixed(1)}s, cut when the speaker says: "${clipText(frame.line, 200)}"`,
          });
        }
      }
    } else {
      const image = await Promise.race([imageReady, late]);
      if (image === "late") return logNotes(failed(`${what} was not ready within ${VISUAL_NOTES_MEDIA_WAIT_MS / 1000}s`));
      if (!image) return logNotes(failed(`${what} was not downloaded`));
      if ("error" in image) return logNotes(failed(`${what} could not be prepared (${image.error})`));
      const more = moreImagesReady ? await Promise.race([moreImagesReady, late]) : [];
      const extra = more === "late" ? [] : more;
      images = [
        {
          buffer: image.buffer,
          mime: image.mime,
          label:
            other?.label ??
            (media === "uploaded_image"
              ? "The uploaded image:"
              : media === "video_thumbnail"
              ? "The video's thumbnail (the video itself was not downloaded):"
              : extra.length > 0
              ? `The post's image 1 of ${extra.length + 1}:`
              : "The post's image:"),
        },
        ...extra.map((img, i) => ({ buffer: img.buffer, mime: img.mime, label: `The post's image ${i + 2} of ${extra.length + 1}:` })),
      ];
    }
  } finally {
    clearTimeout(timer);
  }
  const notes = await writeVisualNotes(images, media, claimFrames.map((f) => f.id));
  return logNotes(other ? { ...notes, image_note: other.note } : notes);
}

// A frame cut at a video claim (see cutClaimFrames)
interface ClaimFrame {
  id: string;
  seconds: number;
  line: string;
  buffer: Buffer;
}

// Puts a small thumbnail of each claim frame on its claim, for the claim's card. One ffmpeg run
// at a time, so the thumbnails never compete with each other for a small server's CPU.
async function addClaimFrameThumbnails(claims: VideoClaim[], frames: ClaimFrame[]): Promise<void> {
  for (const frame of frames) {
    const claim = claims.find((c) => c.id === frame.id);
    if (!claim) continue;
    const thumbnail = await makeThumbnail(FFMPEG_BIN, frame.buffer, FFMPEG_THREAD_ARGS, CLAIM_FRAME_THUMBNAIL_WIDTH);
    if (thumbnail) claim.frame_thumbnail = jpegDataUrl(thumbnail);
  }
}

function logNotes(notes: VisualNotes): VisualNotes {
  const from = notes.image_note ?? (notes.media === "video_frames" ? `${notes.images} video frame(s)` : notes.media === "uploaded_image" ? "the uploaded image" : notes.media === "video_thumbnail" ? "the video's thumbnail" : notes.media === "post_image_text" ? "the post's image, for its text lines" : notes.images > 1 ? `the post's ${notes.images} images` : "the post's image");
  if (notes.status === "made") console.log(`[Search] Visual notes by ${notes.provider} (${notes.model}) from ${from}: ${describeVisualNotes(notes)}`);
  else
    console.warn(
      `[Search] No visual notes (${notes.error}${notes.seconds !== null ? ` after ${notes.seconds}s` : ""}). ` +
        (readsImageText(notes.media) ? "The image's text is not read, so its claims are not checked." : "The query is written without them.")
    );
  return notes;
}

/**
 * The names a typed claim or a social post misspells, with their correct spelling, asked of the
 * query writer's models before anything is searched (see server/spelling.ts). Used in search queries
 * and to judge what they find, never in the claim shown. Empty when no name is misspelled or no
 * model answered: the text is then searched as it is.
 */
async function findMisspelledNames(text: string): Promise<SpellingFix[]> {
  const startedAt = Date.now();
  const failures: string[] = [];
  for (const groqModel of groqPool.hasKeys() ? QUERY_WRITER_GROQ_MODELS : [undefined]) {
    const answer = await askQuickModel(SPELLING_INSTRUCTION, `Text:\n"""\n${text.slice(0, QUERY_WRITER_INPUT_MAX_CHARS)}\n"""`, { maxTokens: SPELLING_MAX_TOKENS, json: true, timeoutMs: SPELLING_TIMEOUT_MS, groqModel });
    const parsed = "error" in answer ? null : cleanLlmJson(answer.text);
    if ("error" in answer || !Array.isArray(parsed?.names)) {
      failures.push("error" in answer ? `${answer.who ?? "no model"}: ${answer.error}` : `${answer.who} gave no list of names${answer.detail ? ` (${answer.detail})` : ""}`);
      continue;
    }
    const fixes = readSpellingFixes(parsed, text);
    const left = parsed.names.length - fixes.length;
    console.log(
      `[Search] Spelling of names checked by ${answer.who} in ${secondsSince(startedAt)}s: ` +
        `${fixes.map((f) => `"${f.written}" is searched as "${f.correct}"`).join(", ") || "none misspelled"}${left > 0 ? ` (${left} suggestion(s) not used)` : ""}.`
    );
    return fixes;
  }
  console.warn(`[Search] The spelling of names was not checked (${failures.join("; ")}).`);
  return [];
}

/**
 * The search query for a social post, or for a typed claim that is long or noisy, written by
 * the quick model (see askQuickModel): the names in it spelled correctly, the core event and
 * the month and year of the post. The same call gives the anchors and event words that judge
 * whether a search result is about the event, whether the claim is India-related, and Hindi keywords
 * for a Hindi search. null when the call fails, times out or gives no English query; the
 * caller then searches with the query built from the text.
 */
export async function writeSearchQuery(input: {
  text: string;
  platform?: string;
  authorName?: string;
  authorHandle?: string;
  authorBio?: string;
  authorLocation?: string;
  postedMonth?: string | null;
  // What every query for this post names of its date (see dateQueryTerm): added when the model left it out
  dateTerm?: string | null;
  // Notes on what the post's image or video frames show (see writeVisualNotes)
  visualNotes?: VisualNotes | null;
  // The claims the video's speaker makes, picked from a machine transcript (see pickVideoClaims)
  videoClaims?: string[];
  // The names the text misspells (see findMisspelledNames)
  spelling?: SpellingFix[];
}): Promise<WrittenQuery | null> {
  const startedAt = Date.now();
  const notes = input.visualNotes?.status === "made" ? input.visualNotes : null;
  const notesLines =
    notes && (notes.place || notes.subject || notes.names.length > 0 || notes.dates.length > 0 || notes.other_text.length > 0 || notes.objects.length > 0)
      ? [
          notes.image_note && notes.media === "post_image"
            ? `Media: none of the post's own; the notes are from ${notes.image_note}`
            : `Media in the post: ${notes.media === "video_frames" ? `a video (notes from ${notes.images} still frame(s))` : notes.media === "video_thumbnail" ? "a video (notes from its thumbnail only)" : notes.images > 1 ? `${notes.images} images` : "an image"}`,
          "What is visible in it (notes by a model that looked at the media; they list what can be seen, not what happened):",
          `- Subject line or headline: ${notes.subject ? `"${notes.subject}"` : "none"}`,
          `- Names of people and organisations, as written: ${notes.names.map((t) => `"${t}"`).join("; ") || "none"}`,
          `- Dates: ${notes.dates.map((t) => `"${t}"`).join("; ") || "none"}`,
          `- Kind of place: ${notes.place ?? "not told"}`,
          `- Other readable text: ${notes.other_text.map((t) => `"${t}"`).join("; ") || "none"}`,
          `- Objects: ${notes.objects.join(", ") || "none listed"}`,
        ]
      : [];
  const header = input.platform
    ? [
        `Source: a post on ${input.platform}`,
        `Posted by: ${[input.authorName, input.authorHandle ? `(${input.authorHandle})` : ""].filter(Boolean).join(" ") || "not known"}`,
        `Author's bio: ${input.authorBio || "not given"}`,
        `Author's location: ${input.authorLocation || "not given"}`,
        `Posted: ${input.postedMonth ?? "not known"}`,
        ...notesLines,
        ...(input.videoClaims && input.videoClaims.length > 0
          ? [
              "Claims the video's speaker makes (picked from a machine transcript that may have errors; clues to what the post is about, not facts):",
              ...input.videoClaims.map((c) => `- "${clipText(c, 200)}"`),
            ]
          : []),
      ]
    : ["Source: a claim typed by a user", "Posted: not known"];
  const spelling = input.spelling ?? [];
  if (spelling.length > 0) {
    header.push(`Names the text misspells (use the correct spelling in every field): ${spelling.map((f) => `"${f.written}" is "${f.correct}"`).join("; ")}`);
  }
  const prompt = `${header.join("\n")}\nText:\n"""\n${input.text.slice(0, QUERY_WRITER_INPUT_MAX_CHARS)}\n"""`;
  // gpt-oss-120b, then gpt-oss-20b; a failed call or an answer without an English query moves
  // on to the next. Without a Groq key, one attempt that askQuickModel gives to Gemini's lite model.
  const failures: string[] = [];
  let reply: { who: string; text: string; detail?: string } | null = null;
  let parsed: any = null;
  let query = "";
  for (const groqModel of groqPool.hasKeys() ? QUERY_WRITER_GROQ_MODELS : [undefined]) {
    const attemptStartedAt = Date.now();
    const answer = await askQuickModel(QUERY_WRITER_INSTRUCTION, prompt, {
      maxTokens: QUERY_WRITER_MAX_TOKENS,
      json: true,
      timeoutMs: QUERY_WRITER_TIMEOUT_MS,
      groqModel,
    });
    if ("error" in answer) {
      failures.push(answer.who ? `${answer.who} failed after ${secondsSince(attemptStartedAt)}s: ${answer.error}` : answer.error);
      continue;
    }
    const candidate = spellWrittenFields(cleanLlmJson(answer.text), spelling);
    const candidateQuery = cleanWrittenText(candidate?.query);
    if (candidateQuery.length < 4 || isMostlyDevanagari(candidateQuery)) {
      failures.push(`${answer.who} gave no English query${answer.detail ? `; ${answer.detail}` : ""}; answer began: "${clipText(answer.text, 160)}"`);
      continue;
    }
    reply = answer;
    parsed = candidate;
    query = candidateQuery;
    break;
  }
  if (!reply) {
    console.warn(`[Search] No written query (${failures.join("; ") || "no model was asked"}). Searching with the query built from the text.`);
    return null;
  }
  if (failures.length > 0) console.warn(`[Search] Query writer fell back: ${failures.join("; ")}.`);
  // The post's date (its month and year, or its year when it is old), when the model left it out
  query = withDateTerm(query, input.dateTerm ?? null);

  // The author's name and handle stay out of every query and anchor, unless the model says the
  // claim is about the author or the text, the video's claims or the notes' names name them
  // (see server/authorQuery.ts). Anchors for the author go too, with their Hindi spellings.
  const author = { name: input.authorName, handle: input.authorHandle };
  const keepAuthor =
    !input.platform || parsed.about_author === true || mentionsAuthor([input.text, ...(input.videoClaims ?? []), ...(notes?.names ?? []), notes?.subject], author);
  if (!keepAuthor && authorTerms(author).length > 0) {
    const terms = authorTerms(author);
    const isAuthor = (name: unknown) => typeof name === "string" && terms.some((t) => removeTerms(name, [t]) === "");
    const anchors: any[] = Array.isArray(parsed.anchors) ? parsed.anchors : [];
    const hindiSpellings = anchors.filter((a) => isAuthor(a?.en)).map((a) => String(a?.hi ?? "")).filter(Boolean);
    const allTerms = [...terms, ...hindiSpellings];
    const strip = (value: unknown) => (typeof value === "string" ? removeTerms(value, allTerms) : value);
    const before = query;
    query = removeTerms(query, allTerms);
    parsed.anchors = anchors.filter((a) => !isAuthor(a?.en));
    parsed.second_query = strip(parsed.second_query);
    parsed.neutral_query = strip(parsed.neutral_query);
    parsed.neutral_query_hi = strip(parsed.neutral_query_hi);
    parsed.hindi_keywords = strip(parsed.hindi_keywords);
    if (before !== query || parsed.anchors.length !== anchors.length) {
      console.log(`[Search] The author's name was taken out of the written query and anchors: "${before}" -> "${query}".`);
    }
    if (query.replace(/\b(19|20)\d{2}\b/g, "").trim().split(/\s+/).filter((w) => w.length > 1).length < 2) {
      console.warn(`[Search] Without the author's name the written query says too little ("${query}"). Searching with the query built from the text.`);
      return null;
    }
  }

  const indiaRelated = parsed.india_related === true;
  const hindi = cleanHindiKeywords(parsed.hindi_keywords);
  let secondQuery: string | null = cleanWrittenText(parsed.second_query);
  if (secondQuery.length < 4 || isMostlyDevanagari(secondQuery) || secondQuery.toLowerCase() === query.toLowerCase()) secondQuery = null;
  else secondQuery = withDateTerm(secondQuery, input.dateTerm ?? null);
  const neutral = cleanNeutralQuery(parsed.neutral_query, false);
  const neutralHindi = cleanNeutralQuery(parsed.neutral_query_hi, true);
  const written: WrittenQuery = {
    who: reply.who,
    query,
    neutralQuery: neutral.query,
    neutralQueryHindi: neutralHindi.query,
    relevance: readRelevanceTerms(parsed),
    indiaRelated,
    hindiKeywords: hindi.keywords,
    secondQuery,
    opinionOnly: parsed.opinion_only === true,
  };
  console.log(
    `[Search] Query written by ${reply.who} in ${secondsSince(startedAt)}s: "${written.query}"` +
      ` | anchors: ${written.relevance ? describeAnchors(written.relevance.anchors) : "none (no relevance check)"}` +
      ` | event words: ${written.relevance?.eventWords.join(", ") || "none"}` +
      `${written.relevance?.dropped?.length ? ` (dropped: ${written.relevance.dropped.join(", ")})` : ""}` +
      ` | India-related: ${indiaRelated ? "yes" : "no"} | Hindi keywords: ${written.hindiKeywords ? `"${written.hindiKeywords}"` : "none"}` +
      `${hindi.removed.length > 0 ? ` (removed: ${hindi.removed.join(", ")})` : ""}` +
      ` | second reading: ${written.secondQuery ? `"${written.secondQuery}"` : "none"}` +
      ` | opinion only: ${written.opinionOnly ? "yes" : "no"}` +
      ` | neutral: ${written.neutralQuery ? `"${written.neutralQuery}"` : "none"} / ${written.neutralQueryHindi ? `"${written.neutralQueryHindi}"` : "none"}` +
      `${[...neutral.removed, ...neutralHindi.removed].length > 0 ? ` (removed: ${[...neutral.removed, ...neutralHindi.removed].join(", ")})` : ""}`
  );
  return written;
}

async function verifyClaimCascade(
  claimText: string,
  url?: string,
  isMedia: boolean = false,
  mediaBuffer?: Buffer,
  mediaMime?: string,
  fileName?: string
): Promise<any> {
  const startTime = Date.now();
  // Total time budget for this verification. The Fact Check lookup and every LLM call draw on it.
  const deadline = startTime + VERIFY_BUDGET_MS;
  const rawInput = claimText?.trim() || "";

  // 1. Detect any URLs in the URL parameter or embedded inside the claim text
  const detectedUrl = url?.trim() || extractUrlFromString(rawInput);
  let unfurled: UnfurledPost | null = null;

  if (detectedUrl) {
    console.log(`[Cascade] Detected URL to verify: ${detectedUrl}`);
    unfurled = await unfurlUrlContent(detectedUrl);
  }

  // 2. Determine substantive claim and live search query
  let cleanClaim = rawInput;
  // True when the request carried only a file: the "claim" is then just a description of the upload
  let claimIsPlaceholder = false;
  if (unfurled?.verbatimContent) {
    // If user provided no extra text or only pasted the URL, use the extracted post text
    if (!cleanClaim || cleanClaim === detectedUrl) {
      cleanClaim = unfurled.verbatimContent;
    }
  } else if (!cleanClaim && detectedUrl) {
    cleanClaim = `Verification of linked resource: ${detectedUrl}`;
  } else if (!cleanClaim && isMedia) {
    const isVideo = mediaMime?.startsWith("video/");
    cleanClaim = `Uploaded ${isVideo ? "video" : mediaMime?.startsWith("audio/") ? "audio" : "image"} file "${fileName || "media"}" (no text claim provided)`;
    claimIsPlaceholder = true;
  } else if (!cleanClaim) {
    cleanClaim = "Unspecified claim";
  }

  const fingerprint = crypto.createHash("sha256").update(`${cleanClaim}-${Date.now()}`).digest("hex");

  // Evidence lookups (live web search, Fact Check API) need real words to search for: the
  // post's own text, or what the user typed. A file name, a bare URL, or a description
  // written by this server is not a claim, so with none of those the lookups are skipped.
  const userText = rawInput.replace(/https?:\/\/[^\s"'<>]+/gi, " ").replace(/\s+/g, " ").trim();
  const postHasText = Boolean(unfurled && !unfurled.contentIsPlaceholder && unfurled.verbatimContent.trim());
  // The query built from the text: a post's (see buildPostSearchQuery), a page's headline, or
  // what the user typed
  const builtQuery = ((postHasText && unfurled?.extractedSearchQuery) || userText || "").trim();
  const hasEvidenceQuery = builtQuery.length > 3;
  const searchConfigured = tavilyPool.hasKeys() || serpApiPool.hasKeys();
  const runSearch = hasEvidenceQuery && searchConfigured;

  // A social post, or a typed claim that is long or noisy, is searched with a query the quick
  // model writes (see writeSearchQuery). When that call fails, the built query is used.
  const isSocialPost = postHasText && Boolean(unfurled && SOCIAL_POST_PLATFORMS.has(unfurled.platform));
  // A misspelled name in a typed claim or a post is searched in its correct spelling (see
  // findMisspelledNames); a typed claim with one gets a written query too, whatever its length.
  // cleanClaim, the claim the report shows and the model rates, keeps the text as submitted.
  const spelledText = isSocialPost && unfurled ? unfurled.verbatimContent : !postHasText ? userText : "";
  const spelling = runSearch && spelledText && !isMostlyDevanagari(spelledText) ? await findMisspelledNames(spelledText) : [];
  // The claim as the searches' results are judged against
  const searchedClaim = applySpelling(cleanClaim, spelling);
  const willWriteQuery = runSearch && (isSocialPost || (!postHasText && (isLongOrNoisyClaim(userText) || spelling.length > 0)));
  // A post or page with a publication date: every web search built for it names that date (its
  // month and year when recent, else its year; see server/postDate.ts), so a headline is not
  // matched with this year's reports of a different event. The news searches are limited to the
  // days around the post instead, and the Fact Check API is sent the claim's own words.
  const postDateTerm = postHasText ? dateQueryTerm(unfurled?.publishedDate) : null;
  const dated = (query: string) => withDateTerm(query, postDateTerm);
  if (postDateTerm) console.log(`[Search] The ${isSocialPost ? "post" : "page"} was published ${unfurled?.publishedDate}; its searches name "${postDateTerm}".`);

  // 3. Hardware Forensic Sensor Analysis (Sightengine) and upload metadata.
  // The checks start here and run alongside the search: the query writer may first be given
  // notes on what a post's image or video shows (see writeVisualNotes), and those are written
  // from the same downloaded image or the same frames the checks cut.
  // A YouTube link is not downloaded (its address is a web page, not a video file): its public
  // thumbnail stands in for its picture, for the visual notes, Sightengine and Google Lens
  const youTubeThumbnail =
    !mediaBuffer && unfurled?.platform === "YouTube" ? youTubeThumbnailUrl(postMediaId(unfurled.canonicalUrl), unfurled.videoThumbnail) : null;
  const linkedMediaUrl =
    youTubeThumbnail ||
    unfurled?.rawVideoUrl ||
    unfurled?.videoUrl ||
    unfurled?.rawMediaUrl ||
    (detectedUrl && !detectedUrl.includes("twitter.com") && !detectedUrl.includes("x.com") && /\.(mp4|webm|mov|jpg|jpeg|png)(\?.*)?$/i.test(detectedUrl) ? detectedUrl : undefined) ||
    unfurled?.mediaUrls?.find((u) => /^https?:\/\//i.test(u)) ||
    null;
  // When a file was uploaded, that file is the media under review, so readings for some other
  // linked asset are not taken. Uploaded and linked media go through the same Sightengine path.
  const targetForensicMediaUrl = mediaBuffer ? null : linkedMediaUrl;

  const isUploadedVideo = Boolean(
    mediaBuffer && (mediaMime?.startsWith("video/") || fileName?.match(/\.(mp4|mov|webm|avi|mkv)$/i))
  );
  // An uploaded audio file: its speech is checked as an uploaded video's is, with no frames
  const isUploadedAudio = Boolean(mediaBuffer) && !isUploadedVideo && Boolean(mediaMime?.startsWith("audio/"));
  // The first image of a linked post, for the answering models that accept images and for the
  // visual notes. It is downloaded once: when Sightengine checks that same image, it is given
  // this download.
  const postImageUrl = mediaBuffer ? undefined : unfurled?.postImageUrl ?? youTubeThumbnail ?? undefined;
  const postImageDownload = postImageUrl ? downloadLinkedImage(postImageUrl, Date.now() + LINKED_IMAGE_TIMEOUT_MS) : null;
  const linkedIsVideo = isLikelyVideoUrl(targetForensicMediaUrl);
  // The speech and screen check (see runSpeechStage): for a social post's linked video, when
  // its visual notes are to be written, and for an uploaded video. Its outcome arrives through
  // videoSpeechReady.
  const speechApplies =
    (willWriteQuery && isSocialPost && !mediaBuffer && linkedIsVideo && Boolean(targetForensicMediaUrl && /^https?:\/\//i.test(targetForensicMediaUrl))) ||
    isUploadedVideo ||
    isUploadedAudio;
  const speechFrom: ClaimMedia = isUploadedAudio ? "audio" : "video";
  // Without a usable Groq key nothing is downloaded for it, and the report says why
  const speechUnavailable = speechApplies ? transcriptionUnavailableReason(mediaNoun(speechFrom)) : null;
  const checkSpeech = speechApplies && !speechUnavailable;
  let handOverSpeech: (speech: VideoSpeech | null) => void = () => {};
  const videoSpeechReady = new Promise<VideoSpeech | null>((resolve) => (handOverSpeech = resolve));
  if (speechUnavailable) handOverSpeech({ ...emptySpeech("skipped", speechUnavailable, SPEECH_STAGE_BUDGET_MS / 1000), from: speechFrom });
  else if (youTubeThumbnail) handOverSpeech({ ...emptySpeech("skipped", YOUTUBE_SPEECH_NOT_CHECKED, SPEECH_STAGE_BUDGET_MS / 1000), from: "video" });
  else if (!checkSpeech) handOverSpeech(null);
  // The frames cut at the video's claims, for the visual notes; set while the stage runs. Their
  // thumbnails are made while the notes are written, and are on the claims once this settles.
  let claimFrames: ClaimFrame[] = [];
  let claimThumbnailsReady: Promise<void> = Promise.resolve();
  const speechRequest: SpeechRequest | undefined = checkSpeech
    ? {
        run: async (video, audio, stage) => {
          await transcribeAudio(audio, stage);
          if (stage.result.status === "failed") return;
          await pickVideoClaims(stage, { text: unfurled?.verbatimContent ?? userText, postedMonth: postedMonthYear(unfurled?.publishedDate) }, speechFrom);
          // An audio file has no frames to cut
          if (video.audioFile) return;
          const frames = await cutClaimFrames(video, stage);
          if (!stage.signal.aborted) {
            claimFrames = frames;
            claimThumbnailsReady = addClaimFrameThumbnails(stage.result.claims, frames);
          }
        },
        done: (speech) => handOverSpeech(speech),
      }
    : undefined;
  const mediaSource: MediaSource | null = mediaBuffer
    ? { kind: "upload", buffer: mediaBuffer, mime: mediaMime, fileName, isVideo: isUploadedVideo, isAudio: isUploadedAudio, speech: speechRequest }
    : targetForensicMediaUrl && /^https?:\/\//i.test(targetForensicMediaUrl)
    ? {
        kind: "url",
        url: targetForensicMediaUrl,
        isVideo: linkedIsVideo,
        durationSeconds: unfurled?.videoDurationSeconds,
        download: !linkedIsVideo && targetForensicMediaUrl === postImageUrl ? postImageDownload ?? undefined : undefined,
        speech: speechRequest,
      }
    : null;

  console.log(`[Cascade] Hard Forensic Sensors Target: ${targetForensicMediaUrl || (mediaBuffer ? `Uploaded ${isUploadedVideo ? "video" : isUploadedAudio ? "audio" : "image"} file` : "Text Claim (Bypassing)")}`);
  // The frames cut from a video, handed over as soon as they are cut; null when none will be
  let handOverFrames: (frames: SampledFrame[] | null) => void = () => {};
  const videoFramesReady = new Promise<SampledFrame[] | null>((resolve) => (handOverFrames = resolve));
  const mediaWork: Promise<MediaAnalysis | null> = mediaSource ? analyzeMedia(mediaSource, handOverFrames) : Promise.resolve(null);
  mediaWork.then(() => handOverFrames(null), () => handOverFrames(null));
  mediaWork.then(() => handOverSpeech(null), () => handOverSpeech(null));
  const postImageWork: Promise<ModelImage | { error: string } | null> = postImageDownload
    ? postImageDownload.then((download) => ("error" in download ? download : prepareImageForModel(download.buffer)))
    : Promise.resolve(null);
  // The post's other images (up to POST_IMAGES_MAX in all), for the visual notes and the Gemini
  // answer only: Sightengine and Lens check the first image alone, to save their quotas
  const postExtraImageUrls = postImageUrl && postImageUrl === unfurled?.postImageUrl ? (unfurled.postImageUrls ?? []).filter((u) => u !== postImageUrl).slice(0, POST_IMAGES_MAX - 1) : [];
  const postExtraImagesWork: Promise<ModelImage[]> = Promise.all(
    postExtraImageUrls.map((url) =>
      downloadLinkedImage(url, Date.now() + LINKED_IMAGE_TIMEOUT_MS).then((download) => ("error" in download ? download : prepareImageForModel(download.buffer)))
    )
  ).then((all) => {
    const ready = all.filter((image): image is ModelImage => Boolean(image) && !("error" in (image as any)));
    if (postExtraImageUrls.length > 0) console.log(`[Media] The post's other images: ${ready.length} of ${postExtraImageUrls.length} downloaded for the visual notes and Gemini (Sightengine and Lens check the first image only).`);
    return ready;
  });
  // An image for the visual notes only, when the post has none of its own (the image of the post
  // it quotes): never checked by Sightengine or Lens, never sent to the answering model
  const notesOnlyImage = !mediaBuffer && !postImageUrl && !isLikelyVideoUrl(targetForensicMediaUrl) ? unfurled?.notesImage ?? null : null;
  const notesOnlyImageWork: Promise<ModelImage | { error: string } | null> = notesOnlyImage
    ? downloadLinkedImage(notesOnlyImage.url, Date.now() + LINKED_IMAGE_TIMEOUT_MS).then((download) => ("error" in download ? download : prepareImageForModel(download.buffer)))
    : Promise.resolve(null);
  // An image uploaded with no claim and no link: the claims in its own text are checked (see
  // claimsInImageText). Its text is read with the visual notes.
  const imageClaimsApply = Boolean(mediaBuffer) && Boolean(mediaMime?.startsWith("image/")) && !rawInput && !detectedUrl;
  const uploadImageWork: Promise<ModelImage | { error: string } | null> = imageClaimsApply && mediaBuffer ? prepareImageForModel(mediaBuffer) : Promise.resolve(null);

  // Visual notes, for the query writer only: for a social post with an image or a linked
  // video, when a query is to be written
  // For an uploaded video whose speech is checked, the notes read the screen at its claims
  const notesMedia: VisualNotes["media"] | null =
    willWriteQuery && isSocialPost && !mediaBuffer
      ? mediaSource?.kind === "url" && mediaSource.isVideo
        ? "video_frames"
        : youTubeThumbnail && postImageUrl === youTubeThumbnail
        ? "video_thumbnail"
        : postImageUrl
        ? "post_image"
        : notesOnlyImage
        ? notesOnlyImage.media ?? "post_image"
        : null
      : isUploadedVideo && checkSpeech
      ? "video_frames"
      : imageClaimsApply
      ? "uploaded_image"
      : null;
  const visualNotes = notesMedia
    ? await visualNotesForPost(
        notesMedia,
        videoFramesReady,
        notesMedia === "uploaded_image" ? uploadImageWork : postImageUrl ? postImageWork : notesOnlyImage ? notesOnlyImageWork : postImageWork,
        checkSpeech ? videoSpeechReady.then((speech) => (speech && speech.status !== "timed_out" ? claimFrames.filter((f) => speech.claims.some((c) => c.id === f.id)) : [])) : null,
        !postImageUrl && notesOnlyImage ? { label: notesOnlyImage.label, note: notesOnlyImage.note } : null,
        notesMedia === "post_image" && postImageUrl ? postExtraImagesWork : null
      )
    : null;

  // The speech check's outcome is known once the notes are written (they wait for it). The
  // text read on each claim frame goes onto its claim.
  // An uploaded image's claims are in the same form as a video's, its text read line by line
  const imageSpeech = imageClaimsApply ? await claimsInImageText(visualNotes) : null;
  // The media claims checked: the video's or the uploaded image's; for an opinion post, the claims
  // in its image's news-like text may be put here once the query writer has read the post (below)
  let speechForQuery = checkSpeech ? await videoSpeechReady : imageSpeech;
  // Each claim's names are checked against what was said, shown or posted, and the text on screen
  // at it goes onto it
  const prepareMediaClaims = async (speech: VideoSpeech) => {
    await claimThumbnailsReady;
    const segments = speech.transcript?.segments ?? [];
    for (const claim of speech.claims) {
      const screen = visualNotes?.claim_frames.find((f) => f.id === claim.id);
      if (screen) {
        claim.screen = { headline: screen.headline, outlet: screen.outlet, date: screen.date, slide_text: screen.slide_text };
        if (!screen.headline && !screen.outlet && !screen.date && !screen.slide_text) claim.screen_note = "No headline, outlet, date or slide text could be read on this frame.";
      } else if (claim.frame_seconds !== null) {
        claim.screen_note =
          visualNotes?.status === "made"
            ? "The visual notes listed nothing for this frame."
            : `The on-screen text was not read: no visual notes were made (${visualNotes?.error ?? "not asked for"}).`;
      }
      // Every name in the claim must have been said nearby, shown on screen or be in the post
      // (see checkClaimNames). A claim made in code (who posted or who rated an image's text)
      // quotes its lines as they are, so there is nothing to check and nothing is written into it.
      if (claim.made_in_code) continue;
      const named = checkClaimNames({
        claim: claim.claim,
        named: claim.named,
        line: claim.transcript_line,
        before: segments.slice(Math.max(0, claim.segment - 3), claim.segment).map((x) => x.text),
        elsewhere: segments.filter((_x, i) => i < claim.segment - 3 || i > claim.segment).map((x) => x.text),
        // The headline and slide text, not the outlet's name, which names no one in the claim
        screen: claim.screen ? [claim.screen.headline, claim.screen.slide_text].filter(Boolean).join(" ") : "",
        post: unfurled?.verbatimContent ?? userText,
      });
      claim.claim = named.claim;
      claim.names = named.names;
      claim.uncertain.push(...named.uncertain);
      // A figure the screen shows at that moment, which the claim's figure looks like a mishearing
      // of (a unit heard wrong), makes the claim's number unclear (see screenFigureConflict)
      const shownText = claim.screen ? [claim.screen.headline, claim.screen.slide_text].filter(Boolean).join(" ") : "";
      const conflict = shownText ? screenFigureConflict(claim.claim, shownText) : null;
      if (conflict && !claim.uncertain.some((u) => u.startsWith(UNCLEAR_NUMBER))) {
        const note = `${UNCLEAR_NUMBER}: the text on screen at this moment shows ${conflict.screen.text}, which may be what the speaker said; the claim's ${conflict.claim.text} may be misheard.`;
        claim.uncertain.push(note);
        console.warn(`[Speech] ${claim.id}: ${note}`);
      }
      if (named.names.length > 0 || named.uncertain.length > 0) {
        console.log(
          `[Speech] ${claim.id} names: ${named.names.map((n) => `${n.name} (${n.from ?? "said nowhere"})`).join(", ") || "none"}` +
            `${named.uncertain.length > 0 ? `; uncertain: ${named.uncertain.join(" ")}` : ""}.`
        );
      }
    }
  };
  if (speechForQuery) await prepareMediaClaims(speechForQuery);
  const writtenQuery =
    willWriteQuery
      ? await writeSearchQuery(
          isSocialPost && unfurled
            ? {
                text: unfurled.verbatimContent,
                platform: unfurled.platform,
                authorName: unfurled.authorName,
                authorHandle: unfurled.authorHandle,
                authorBio: unfurled.authorBio,
                authorLocation: unfurled.authorLocation,
                postedMonth: postedMonthYear(unfurled.publishedDate),
                dateTerm: postDateTerm,
                visualNotes,
                videoClaims: speechForQuery?.claims.map((c) => c.claim) ?? [],
                spelling,
              }
            : { text: userText, spelling }
        )
      : null;
  if (visualNotes) visualNotes.query_writer = writtenQuery?.who ?? null;
  const hindiClaim = runSearch && isMostlyDevanagari(builtQuery);
  // A claim in Devanagari is searched in Hindi first, any other claim in English
  const evidenceQuery = dated(!writtenQuery ? applySpelling(builtQuery, spelling) : hindiClaim ? writtenQuery.hindiKeywords ?? builtQuery : writtenQuery.query);

  // A social post with an image of its own that shows news-like text (a headline, a quote put to a
  // named person, an outlet's name): the image's text is read line by line and its claims are
  // checked as an uploaded image's are, with the usual searches and rules, whatever the query
  // writer made of the post's text (decided in code, see postImageClaimsWanted). Claims the post's
  // own text already states are left out. The post's own verdict is reached as before, and an
  // opinion keeps its Opinion rating (see opinionPostKeepsOpinion).
  let postImageSpeech: VideoSpeech | null = null;
  const postImageSigns =
    runSearch && unfurled && !checkSpeech
      ? postImageClaimsWanted({
          isSocialPost,
          mediaClaims: speechForQuery?.claims.length ?? 0,
          ownImage: Boolean(postImageUrl) && postImageUrl === unfurled.postImageUrl && !(youTubeThumbnail && postImageUrl === youTubeThumbnail),
          notes: visualNotes,
          newsDomains: NEWS_DOMAINS,
        })
      : null;
  if (postImageSigns) {
    console.log(`[Image] The post's image shows news-like text (${postImageSigns.join("; ")}): its text is read for claims.`);
    const textNotes = await visualNotesForPost("post_image_text", videoFramesReady, postImageWork);
    postImageSpeech = await claimsInImageText(textNotes);
    postImageSpeech.news_post_image = { signs: postImageSigns };
    // Words the image puts to a named person stay that person's words (see attributeQuotedClaims)
    for (const c of attributeQuotedClaims(postImageSpeech.claims, visualNotes?.names ?? [])) {
      console.log(`[Image] ${c.id}: the line puts these words to ${c.person}, so the claim is written as theirs: "${c.after}" (picked as "${clipText(c.before, 120)}").`);
    }
    // A claim the post's own text already states is checked as the post's claim, not twice
    const postText = unfurled.verbatimContent ?? "";
    const stated = postImageSpeech.claims.filter((c) => postTextStatesClaim(postText, c));
    if (stated.length > 0) {
      console.log(`[Image] Left out: ${stated.map((c) => `${c.id} ${describeClaimText(c.claim)}`).join(" | ")}: the post's own text already states it.`);
      postImageSpeech.claims = postImageSpeech.claims.filter((c) => !stated.includes(c));
      postImageSpeech.claims.forEach((c, i) => (c.id = `V${i + 1}`));
    }
    if (postImageSpeech.claims.length > 0) {
      await prepareMediaClaims(postImageSpeech);
      speechForQuery = postImageSpeech;
      console.log(`[Image] ${postImageSpeech.claims.length} claim(s) in the post's image are checked on their own; they do not change the post's own verdict.`);
    } else {
      console.log(`[Image] No claim to check was found in the post's image text${stated.length > 0 ? " that its own text does not already state" : ""}.`);
    }
  }
  // The claims to check: the text's, or (for an upload with no text) the ones its media makes
  const videoClaimCount = speechForQuery?.claims.length ?? 0;
  const hasClaimsToCheck = hasEvidenceQuery || videoClaimCount > 0;

  // A social post whose text is only an opinion, with no claims in its video to check, is not
  // searched: there is nothing to look up. The Fact Check API is still asked (it is free), and
  // the model still rates the post, which is how an opinion gets its "Opinion" label.
  const opinionNotSearched =
    runSearch &&
    skipSearchForOpinion({
      isSocialPost,
      opinionOnly: writtenQuery?.opinionOnly === true,
      saysWhatMediaShows: saysWhatFootageShows(unfurled?.verbatimContent ?? ""),
      videoClaims: speechForQuery?.claims.length ?? 0,
    });
  if (opinionNotSearched) {
    console.log(
      `[Search] No web search: the post's text is only an opinion (the query writer says so) and ${checkSpeech ? "its video has no claims to check" : "it has no video claims to check"}.`
    );
  }
  const searchNow = runSearch && !opinionNotSearched;
  // Reverse image search: only for an X post's own image that the post presents as showing
  // something (the media rule applies to it: a post with media whose text is not only an
  // opinion), never for an uploaded file. It runs next to the searches and only the report shows it.
  // A YouTube video's thumbnail is searched the same way, within the same monthly limit.
  // An X video's public poster image (on pbs.twimg.com) is searched the same way: the video
  // itself is never downloaded for it
  const xVideoPoster = isSocialPost && unfurled?.platform === "X (Twitter)" && unfurled.isVideo && isXVideoPosterUrl(unfurled.videoThumbnail) ? (unfurled.videoThumbnail as string) : null;
  const lensImage: { url: string; searched: NonNullable<ReverseImageResult["searched"]> } | null =
    !isSocialPost || opinionNotSearched || writtenQuery?.opinionOnly === true
      ? null
      : unfurled?.platform === "X (Twitter)" && !unfurled.isVideo && isXPostImageUrl(postImageUrl)
      ? { url: postImageUrl as string, searched: "post_image" }
      : xVideoPoster
      ? { url: xVideoPoster, searched: "video_poster" }
      : unfurled?.platform === "YouTube" && isYouTubeThumbnailUrl(postImageUrl)
      ? { url: postImageUrl as string, searched: "video_thumbnail" }
      : null;
  if (lensImage?.searched === "video_poster") console.log(`[Lens] The X video's poster image is searched: ${lensImage.url}`);
  const reverseImageWork: Promise<ReverseImageResult | null> = lensImage
    ? reverseImageSearch(lensImage.url, deadline, isSocialPost && unfurled ? outletDomainsFor(unfurled.authorHandle, NEWS_DOMAINS) : []).then((result) => ({ ...result, searched: lensImage.searched }))
    : Promise.resolve(null);
  // The media's claims, when they are searched, have searches of their own (see runVideoSearches)
  const mediaClaimsSearched = Boolean(speechForQuery && speechForQuery.claims.length > 0 && searchConfigured && !opinionNotSearched);
  if (hasEvidenceQuery) {
    console.log(`[Cascade] Looking up evidence for: "${evidenceQuery}"`);
  } else if (mediaClaimsSearched) {
    const noun = mediaNoun(speechForQuery?.from);
    console.log(`[Cascade] No claim text or post text; the ${noun}'s ${speechForQuery?.claims.length} claim(s) are searched by their own searches and Fact Check API lookups.`);
  } else {
    console.log("[Cascade] No claim text or post text; skipping web search and fact-check lookup.");
  }

  // Live web search (Tavily / SerpAPI) and published fact-checks (Google), fetched together.
  // A claim written in Devanagari is searched twice, at the same time: in Hindi, and in
  // English (reporting and official pages in English are then within reach). The English
  // query is the written one, or else a translation; the English search waits only for its
  // own translation, never for the Hindi search.
  const searchQueries = searchNow ? [evidenceQuery] : [];
  // The English query a Devanagari claim was searched with, when there was one
  let englishQuery: string | null = null;
  const searchInEnglish = async (): Promise<any[]> => {
    if (!hindiClaim || !searchNow) return [];
    const translated = writtenQuery?.query ?? (await translateClaimToEnglish(evidenceQuery));
    const english = translated ? dated(translated) : null;
    englishQuery = english;
    if (!english) {
      console.log("[Search] No English search: there is no English rendering of the claim to search with.");
      return [];
    }
    searchQueries.push(english);
    const results = await runLiveWebSearch(english, DEFAULT_EVIDENCE_LIMITS.maxSources, deadline - Date.now());
    return results.map((r) => ({ ...r, id: `${r.id}-en` }));
  };
  // A name the query writer could not pin down (see writeSearchQuery) is searched under its
  // other reading too, at the same time, and the two result lists are merged
  const secondReadingQuery = searchNow && writtenQuery?.secondQuery ? dated(writtenQuery.secondQuery) : null;
  if (secondReadingQuery) searchQueries.push(secondReadingQuery);
  // A social post with an image or video is also looked up by its own words (see
  // server/captionQuery.ts): a fact-check of a viral clip quotes its caption, which a query
  // written about the event may not match. Those words go to the Fact Check API next to the
  // query, and, with "fact check" added, to a Tavily search of fact-checkers' sites only.
  // Its first CAPTION_SEARCH_MAX_ADDED results are added on top of the other sources, the way
  // the mainstream fallback's are: they never take a slot from another search.
  const captionText =
    hasEvidenceQuery && isSocialPost && unfurled && (unfurled.isVideo || unfurled.mediaUrls.length > 0) ? captionQueryText(unfurled.verbatimContent) : null;
  const captionQuery = captionText && searchNow && tavilyPool.hasKeys() ? dated(`${captionText} fact check`) : null;
  if (captionQuery) searchQueries.push(`${captionQuery} [fact-checker sites]`);
  // A copied X or Reddit post, or a typed claim, of EXACT_PHRASE_MIN_TEXT_WORDS words or more is
  // also searched by its most distinctive phrase, word for word (see server/exactPhrase.ts): the
  // pages that copy or quote it (a fact-check of a hoax, a report of an older event the post
  // reuses) may share no words with a query written about the event. Its first
  // EXACT_SEARCH_MAX_ADDED results that quote the text, not on social media, are added on top.
  const exactSourceText =
    isSocialPost && unfurled ? (EXACT_SEARCH_PLATFORMS.has(unfurled.platform) ? unfurled.verbatimContent : null) : !detectedUrl && !claimIsPlaceholder ? userText : null;
  const exactSpan = exactSourceText && searchNow && tavilyPool.hasKeys() ? exactPhraseSpan(exactSourceText) : null;
  if (exactSpan) searchQueries.push(`${exactPhraseQuery(exactSpan)} [exact text]`);
  // A claim that rests on media (a social post's video or image, or an upload sent with a claim)
  // is also looked up on the fact-checkers' sites by the event and the words fact-checkers rate
  // media with (see server/mediaFactCheck.ts). The visual notes' oddities are a clue for it only.
  const mediaFactCheckNoun: "video" | "photo" = unfurled?.isVideo || isUploadedVideo ? "video" : "photo";
  const claimRestsOnMedia =
    (isSocialPost && Boolean(unfurled && (unfurled.isVideo || unfurled.mediaUrls.length > 0))) || (Boolean(mediaBuffer) && !isUploadedAudio && Boolean(userText));
  const mediaFactCheckEvent = writtenQuery?.neutralQuery ?? writtenQuery?.query ?? (hindiClaim ? null : evidenceQuery);
  const mediaFactCheckSearch =
    claimRestsOnMedia && searchNow && tavilyPool.hasKeys() && writtenQuery?.opinionOnly !== true && mediaFactCheckEvent && !isMostlyDevanagari(mediaFactCheckEvent)
      ? mediaFactCheckQuery(mediaFactCheckEvent.replace(/\s+fact check$/i, ""), mediaFactCheckNoun, visualNotes?.oddities ?? [], postDateTerm)
      : null;
  if (mediaFactCheckSearch) searchQueries.push(`${mediaFactCheckSearch} [fact-checker sites, media]`);
  // The searches the video's claims add run next to the main ones (see runVideoSearches)
  const postDay = isoDay(unfurled?.publishedDate);
  const noVideoSearch = { sources: [] as any[], factChecks: [] as Array<PublishedFactCheck & { video_claims: string[] }> };
  const videoSearchWork =
    speechForQuery && searchConfigured && !opinionNotSearched ? runVideoSearches(speechForQuery, postDay, deadline, postDateTerm).catch((err) => {
      console.warn(`[Speech] The video's searches failed: ${err?.message || err}`);
      return noVideoSearch;
    }) : Promise.resolve(noVideoSearch);
  const [mainSearchResults, secondReadingResults, englishSearchResults, captionResults, factCheckLookup, mediaFactCheckResults, exactResults] = await Promise.all([
    searchNow
      ? runLiveWebSearch(evidenceQuery, DEFAULT_EVIDENCE_LIMITS.maxSources, deadline - Date.now())
      : Promise.resolve([] as any[]),
    secondReadingQuery
      ? runLiveWebSearch(secondReadingQuery, DEFAULT_EVIDENCE_LIMITS.maxSources, deadline - Date.now()).then((results) =>
          results.map((r) => ({ ...r, id: `${r.id}-r2` }))
        )
      : Promise.resolve([] as any[]),
    searchInEnglish(),
    captionQuery
      ? runTavilyCaptionSearch(captionQuery, deadline - Date.now()).then((results) => results.map((r) => ({ ...r, id: `${r.id}-c` })))
      : Promise.resolve([] as any[]),
    // The Fact Check API is sent the written neutral query (or the search query) and a short
    // keyword query of the anchors' names: at most two calls (see server/factCheckQuery.ts)
    lookupPublishedFactChecksFor(
      hasEvidenceQuery
        ? factCheckQueries({
            neutralQuery: writtenQuery?.neutralQuery ?? null,
            searchQuery: evidenceQuery.replace(/\s+fact check$/i, ""),
            relevance: writtenQuery?.relevance ?? null,
          })
        : [],
      Math.min(FACTCHECK_TIMEOUT_MS, deadline - Date.now())
    ),
    mediaFactCheckSearch
      ? runTavilyMediaFactCheckSearch(mediaFactCheckSearch, mediaFactCheckNoun, deadline - Date.now()).then((results) => results.map((r) => ({ ...r, id: `${r.id}-fm` })))
      : Promise.resolve([] as any[]),
    exactSpan
      ? runTavilyExactSearch(exactSpan, deadline - Date.now()).then((results) => results.map((r) => ({ ...r, id: `${r.id}-x` })))
      : Promise.resolve([] as any[]),
  ]);

  // A post by a news outlet's official account (see outletDomainsFor): up to
  // OUTLET_RESERVED_SLOTS of the outlet's own pages keep a place among the sources the model is
  // given, and when none of them is among those sources, one more search, of the outlet's site
  // only, for the post's headline or caption (see below), so the outlet's own report of its post
  // can be found. Its results are added on top of the other sources.
  const outletDomains = isSocialPost && unfurled ? outletDomainsFor(unfurled.authorHandle, NEWS_DOMAINS) : [];
  const outletSiteQuery =
    outletDomains.length > 0 && searchNow && tavilyPool.hasKeys()
      ? dated((unfurled?.postTitle ?? captionText ?? unfurled?.verbatimContent ?? "").replace(/https?:\/\/\S+/g, " ").replace(/\s+/g, " ").trim().split(" ").slice(0, OUTLET_SITE_QUERY_WORDS).join(" "))
      : "";

  const isNotSocial = (r: any) => classifySourceType(r.url) !== "social media";
  // Two result lists as one: alternated, duplicates dropped by URL, and results on the dropped
  // social domains kept only if neither list has anything else. Nothing is cut here: the
  // results are put in order and cut to the source limit once all searches are done, so an
  // extra search cannot push out an on-topic result of the first.
  const mergeSearches = (first: any[], second: any[]) =>
    selectSearchSources(mergeSearchResults(first, second, first.length + second.length), Number.POSITIVE_INFINITY);
  let firstSearchResults = mainSearchResults;
  if (secondReadingResults.length > 0) {
    firstSearchResults = mergeSearches(mainSearchResults, secondReadingResults);
    console.log(
      `[Search] Both readings' searches merged: ${firstSearchResults.length} source(s) kept, ` +
        `${firstSearchResults.filter((r) => !String(r.id).endsWith("-r2")).length} from "${clipText(evidenceQuery, 60)}" and ` +
        `${firstSearchResults.filter((r) => String(r.id).endsWith("-r2")).length} from "${clipText(secondReadingQuery, 60)}".`
    );
  }
  // A caption-search result that quotes the post (see quotesCaption), whatever language it is
  // in, or an exact-text search result that quotes the post's or claim's phrase
  const quotesPost = (r: any) => {
    const id = String(r.id ?? "");
    const text = `${r.title ?? ""} ${r.snippet ?? ""}`;
    if (id.endsWith("-c")) return Boolean(captionText) && quotesCaption(text, captionText as string);
    if (id.endsWith("-x")) return Boolean(exactSpan) && quotesCaption(text, exactSpan as string);
    return false;
  };
  // An exact-text match may be a numbered source only when it is on a listed news site or
  // fact-checker (see onListedNewsOrFactChecker), and then goes through every evidence rule like
  // any other source; every other match (aggregators, blogs, archives, social copies) is a copy
  // of the text, listed under the content being checked, never evidence (see splitExactMatches)
  const checkedText = (isSocialPost && unfurled ? unfurled.verbatimContent : cleanClaim) ?? "";
  const exactMaySource = (r: any) => onListedNewsOrFactChecker(r.url);
  // A fact-check or a debunk among them: a fact-checker's page, or a page with a rating or debunk
  // word the checked text does not use (the media rule's test, see ratesClaimOrMedia)
  const exactCheckOrDebunk = (r: any) => sourceTypeOf(r) === "fact-checker" || ratesClaimOrMedia(`${r.title ?? ""} ${r.snippet ?? ""}`, checkedText);
  let searchResults = firstSearchResults;
  // The news search runs at most once per request
  let newsSearchRan = false;
  // The anchors and event words that judge whether a result is about the event; null without them
  const relevance = writtenQuery?.relevance ?? null;

  // Whether the extra searches may run (see extraSearchesAllowed): from what the first search
  // (with its second reading or English search), the caption search and the Fact Check API found
  // A fact-checker's page from the caption search is judged by its title and rated claim alone
  // (see isRelevantFactCheckPage): its snippet often lists its other fact-checks' headlines
  const captionFactCheck = (r: any) => String(r.id ?? "").endsWith("-c") && sourceTypeOf(r) === "fact-checker";
  // A news search's results are judged the same way, by title or snippet (see isRelevantNewsResult)
  const newsResult = (r: any) => /-(n|m)$/.test(String(r.id ?? ""));
  // Besides an anchor, the post's places and its month and year pin the event down for these
  // (a fact-check page naming the county rather than the town)
  const postWhereWhen = {
    places: relevance ? postPlaceTerms(writtenQuery?.neutralQuery, applySpelling(unfurled?.verbatimContent || userText, spelling), relevance) : [],
    month: postMonthOf(unfurled?.publishedDate),
  };
  if (relevance) {
    console.log(
      `[Search] Caption-search fact-check pages and news-search results need an event word and an anchor, ` +
        `a place the post names (${postWhereWhen.places.join(", ") || "none"}) or ${postWhereWhen.month ? `${MONTH_NAMES_EN[postWhereWhen.month.month]} ${postWhereWhen.month.year}` : "the post's month (none)"}.`
    );
  }
  const relevantResult = (r: any, terms: RelevanceTerms) =>
    captionFactCheck(r)
      ? isRelevantFactCheckPage({ title: r.title, ratedClaim: r.claim_text }, terms, postWhereWhen)
      : newsResult(r)
      ? isRelevantNewsResult(r, terms, postWhereWhen)
      : isRelevantResult(r, terms);
  const aboutEvent = (r: any) =>
    relevance
      ? relevantResult(r, relevance)
      : aboutClaimWithoutAnchors(captionFactCheck(r) ? `${r.title ?? ""} ${r.claim_text ?? ""}` : `${r.title ?? ""} ${r.snippet ?? ""}`, searchedClaim);
  const foundSoFar = [
    ...mergeSearches(firstSearchResults, englishSearchResults),
    ...captionResults.filter((r: any) => quotesPost(r) || aboutEvent(r)),
    ...exactResults.filter((r: any) => quotesPost(r) && classifySourceType(r.url) !== "social media" && exactMaySource(r)),
  ];
  const relevantFactChecks = factCheckLookup.items.filter((fc) => aboutEvent({ title: fc.title ?? "", snippet: `${fc.claim_text ?? ""}` }));
  const relevantNonSocial = foundSoFar.filter((r) => classifySourceType(r.url) !== "social media" && aboutEvent(r)).length + relevantFactChecks.length;
  const hasFactCheckerSource = relevantFactChecks.length > 0 || foundSoFar.some((r) => sourceTypeOf(r) === "fact-checker" && (quotesPost(r) || aboutEvent(r)));
  const claimWindow = newsWindowForClaimDate(isSocialPost && unfurled ? unfurled.verbatimContent : userText);
  const recentClaim = isRecentClaim({
    postedDay: isSocialPost && unfurled ? isoDay(unfurled.publishedDate) : null,
    claimWindowEnd: claimWindow && "endDate" in claimWindow ? claimWindow.endDate : null,
    now: new Date(),
    recentDays: EXTRA_SEARCH_RECENT_DAYS,
  });
  const extraGate = searchNow
    ? extraSearchesAllowed({ relevantNonSocial, threshold: EXTRA_SEARCH_MIN_RELEVANT, hasFactChecker: hasFactCheckerSource, recent: recentClaim })
    : { run: false, reason: "no search for this request" };
  if (searchNow) {
    console.log(`[Search] Extra searches ${extraGate.run ? "may run" : "are skipped"}: ${extraGate.reason}${extraGate.run ? "" : " (news search, second search and mainstream fallback left out)"}.`);
  }
  // Logs an extra search that its own condition asked for but the gate left out
  const skippedExtra = (which: string) => console.log(`[Search] Skipped the ${which}: ${extraGate.reason}.`);
  if (hindiClaim) {
    if (englishSearchResults.length > 0) {
      searchResults = mergeSearches(firstSearchResults, englishSearchResults);
      console.log(
        `[Search] Hindi and English searches merged: ${searchResults.length} source(s) kept, ` +
          `${searchResults.filter((r) => !String(r.id).endsWith("-en")).length} from the Hindi search and ` +
          `${searchResults.filter((r) => String(r.id).endsWith("-en")).length} from the English one.`
      );
    }
  } else if (searchNow) {
    // Any other claim: one more search when the first found fewer than SEARCH_MIN_NON_SOCIAL
    // sources that are not social media and, when a model wrote the query, pass the relevance
    // check (four sources about something else are not evidence). For a social post that
    // search is first a Tavily news search within about a week of the post's date (posts are
    // usually about the last few days). When there are still too few, or for any other claim,
    // the next search is the Hindi neutral query (or the Hindi keywords) for an India-related
    // claim, else the first query plus "fact check"; after a misspelled name was corrected, it
    // is one retry with the corrected spelling. The news and Hindi searches use the
    // written neutral queries, which leave out the claimed outcome and the date.
    // Without anchors (no written query, or none came back) only the source type is checked
    const onTopic = (r: any) => isNotSocial(r) && (!relevance || relevantResult(r, relevance));
    let usable = firstSearchResults.filter(onTopic).length;
    const counted = relevance
      ? `that are not social media and pass the relevance check, of ${firstSearchResults.filter(isNotSocial).length} that are not social media`
      : "that are not social media";
    const newsWindow = isSocialPost && unfurled ? newsWindowAroundPost(unfurled.publishedDate) : null;
    const newsSearchWanted = usable < SEARCH_MIN_NON_SOCIAL && Boolean(newsWindow) && tavilyPool.hasKeys();
    if (newsSearchWanted && !extraGate.run) skippedExtra("news search");
    const runNewsSearch = newsSearchWanted && extraGate.run;
    if (runNewsSearch && newsWindow) {
      const newsQuery = writtenQuery?.neutralQuery ?? evidenceQuery;
      console.log(
        `[Search] The first search returned ${usable} source(s) ${counted}. ` +
          `Tavily news search (${describeNewsWindow(newsWindow)}) for: "${newsQuery}"`
      );
      searchQueries.push(`${newsQuery} [news, ${describeNewsWindow(newsWindow)}]`);
      newsSearchRan = true;
      const news = (await runTavilyNewsSearch(newsQuery, newsWindow, DEFAULT_EVIDENCE_LIMITS.maxSources, deadline - Date.now())).map((r) => ({
        ...r,
        id: `${r.id}-n`,
      }));
      // News results lead: they are the ones dated near the post
      searchResults = mergeSearches(news, firstSearchResults);
      usable = searchResults.filter(onTopic).length;
      console.log(
        `[Search] After the news search: ${usable} kept source(s) ${relevance ? "are not social media and pass the relevance check" : "are not social media"}, ` +
          `${searchResults.filter((r) => String(r.id).endsWith("-n")).length} of ${searchResults.length} from the news search.`
      );
    }
    if (usable < SEARCH_MIN_NON_SOCIAL && !extraGate.run) skippedExtra('second search (Hindi or "fact check")');
    if (usable < SEARCH_MIN_NON_SOCIAL && extraGate.run) {
      const hindiQuery = writtenQuery?.neutralQueryHindi ?? writtenQuery?.hindiKeywords ?? null;
      // After a corrected spelling, that one search is a retry with it (see spellingRetryQuery)
      const spelledRetry = spellingRetryQuery({ fixes: spelling, searched: evidenceQuery, neutralQuery: writtenQuery?.neutralQuery ?? null, text: spelledText });
      if (spelledRetry) console.log("[Search] The next search is a retry with the corrected spelling.");
      const secondQuery = dated(spelledRetry ?? (writtenQuery?.indiaRelated && hindiQuery ? hindiQuery : `${evidenceQuery.replace(/\s+fact check$/i, "")} fact check`));
      console.log(
        runNewsSearch
          ? `[Search] With the news search there are still ${usable} source(s) that count. Searching once more for: "${secondQuery}"`
          : `[Search] The first search returned ${usable} source(s) ${counted}. Searching once more for: "${secondQuery}"`
      );
      searchQueries.push(secondQuery);
      const more = (await runLiveWebSearch(secondQuery, DEFAULT_EVIDENCE_LIMITS.maxSources, deadline - Date.now())).map((r) => ({ ...r, id: `${r.id}-b` }));
      searchResults = mergeSearches(searchResults, more);
      console.log(
        `[Search] After the second search: ${searchResults.filter(onTopic).length} of ${searchResults.length} kept source(s) ` +
          `${relevance ? "are not social media and pass the relevance check" : "are not social media"}, ` +
          `${searchResults.filter((r) => String(r.id).endsWith("-b")).length} of all kept from the second search.`
      );
    } else if (relevance) {
      console.log(
        `[Search] No ${runNewsSearch ? "further" : "second"} search: ${usable} source(s) ${runNewsSearch ? "after the news search" : "from the first search"} are not social media and pass the relevance check.`
      );
    }
  }

  // Mainstream fallback: when, after the searches above, no result is a fact-checker, an
  // official source or news (only advocacy sites, blogs or videos, say), the news search is
  // run with the neutral query, if it has not run yet. Its window is the days around the post,
  // else the date the claim names, else the last 12 months. It only adds: its results are kept
  // apart, and at most MAINSTREAM_FALLBACK_MAX_ADDED of them go on top of what the other
  // searches kept (see assembleSources). They never take a slot from another search.
  const mainstream = (r: any) => ["fact-checker", "official", "news"].includes(sourceTypeOf(r));
  let mainstreamResults: any[] = [];
  const mainstreamWanted = searchNow && !newsSearchRan && tavilyPool.hasKeys() && !searchResults.some(mainstream);
  if (mainstreamWanted && !extraGate.run) skippedExtra("mainstream fallback news search");
  if (mainstreamWanted && extraGate.run) {
    const newsQuery = writtenQuery?.neutralQuery ?? (hindiClaim ? englishQuery : evidenceQuery);
    const claimText = isSocialPost && unfurled ? unfurled.verbatimContent : userText;
    const window: NewsWindow =
      (postHasText && unfurled ? newsWindowAroundPost(unfurled.publishedDate) : null) ?? newsWindowForClaimDate(claimText) ?? { timeRange: "year" };
    if (newsQuery && deadline - Date.now() > 0) {
      console.log(
        `[Search] No kept source is a fact-checker, official or news (${searchResults.length} kept). ` +
          `Tavily news search (${describeNewsWindow(window)}) for: "${newsQuery}"`
      );
      searchQueries.push(`${newsQuery} [news, ${describeNewsWindow(window)}]`);
      newsSearchRan = true;
      mainstreamResults = (await runTavilyNewsSearch(newsQuery, window, DEFAULT_EVIDENCE_LIMITS.maxSources, deadline - Date.now())).map((r) => ({
        ...r,
        id: `${r.id}-m`,
      }));
      console.log(
        `[Search] The mainstream news search returned ${mainstreamResults.filter(mainstream).length} fact-checker, official or news result(s) ` +
          `of ${mainstreamResults.length}; up to ${MAINSTREAM_FALLBACK_MAX_ADDED} are added on top of the ${searchResults.length} kept.`
      );
    } else {
      console.log("[Search] No kept source is a fact-checker, official or news, but there is no English query or time left for a news search.");
    }
  }

  // A search result that is one of the published fact-checks is listed once, as the fact-check.
  // The rest are put in order (see server/sourceOrder.ts: results that pass the relevance
  // check first, then failing first-search results, then failing extra-search results, each
  // in type order and by score) and cut to the source limit before they are numbered.
  const factCheckKeys = new Set(factCheckLookup.items.map((fc) => urlKey(fc.url)).filter(Boolean));
  const passesRelevance = relevance ? (r: any) => relevantResult(r, relevance) : null;
  // The post or page being checked, and the pages read from it, are content being checked, not
  // sources (see server/checkedContent.ts): a search result at one of their addresses is dropped
  const checkedKeys = checkedContentUrlKeys(unfurled);
  const notAFactCheck = (s: any) => {
    if (isCheckedContentUrl(s.url, checkedKeys)) {
      console.log(`[Search] Dropped search result ${s.url}: it is the content being checked, not a source.`);
      return false;
    }
    const duplicate = factCheckKeys.has(urlKey(s.url));
    if (duplicate) console.log(`[Search] Dropped search result ${s.url}: already listed as a published fact-check.`);
    return !duplicate;
  };
  const assembled = assembleSources(searchResults.filter(notAFactCheck), mainstreamResults.filter(notAFactCheck), {
    typeOf: (r: any) => sourceTypeOf(r),
    isRelevant: passesRelevance,
    isExtra: isExtraSearchResult,
    isSame: isSameSource,
    maxSources: DEFAULT_EVIDENCE_LIMITS.maxSources,
    maxAdded: MAINSTREAM_FALLBACK_MAX_ADDED,
    // The post's own outlet's pages keep their place whatever the order (see keepWithReserved)
    ...(outletDomains.length > 0 ? { reserved: { isReserved: (r: any) => onOutletSite(r.url, outletDomains), max: OUTLET_RESERVED_SLOTS } } : {}),
  });
  // The outlet site search, decided on the sources the model is given: only when none of them is
  // on the outlet's own site
  const outletPageFound = [...assembled.kept, ...assembled.added].some((r: any) => onOutletSite(r.url, outletDomains));
  if (outletSiteQuery && outletPageFound) {
    console.log(`[Search] No outlet site search: the sources given to the model already include a page on ${outletDomains.join(", ")}.`);
  }
  const outletSiteWork: Promise<any[]> =
    outletSiteQuery && !outletPageFound
      ? runTavilySiteSearch(outletSiteQuery, outletDomains, deadline - Date.now()).then((results) => results.map((r) => ({ ...r, id: `${r.id}-os` })))
      : Promise.resolve([]);
  if (outletSiteQuery && !outletPageFound) searchQueries.push(`${outletSiteQuery} [${outletDomains.join(", ")} only]`);
  // Then the exact-text search's first results that quote the text and are not on social media
  // (other copies of the post are not sources), in Tavily's order, on top of everything else
  // and within MAX_SOURCES_IN_ALL in all
  const exactUsable = exactResults.filter(notAFactCheck).filter((r: any) => {
    if (classifySourceType(r.url) === "social media") {
      console.log(`[Search] Dropped exact-text result ${r.url}: a copy on social media, not a source.`);
      return false;
    }
    if (!quotesPost(r)) {
      console.log(`[Search] Dropped exact-text result ${r.url}: its title and snippet do not quote the text.`);
      return false;
    }
    return true;
  });
  // Each stage below adds up to its own maximum; the whole list is then cut to MAX_SOURCES_IN_ALL,
  // dropping sources that fail the relevance check first and fact-check pages about the event
  // last; the post's own outlet's pages, which the media rule's outlet tie needs, are never
  // dropped (see fitSourcesToLimit)
  const exactSplit = splitExactMatches(exactUsable, exactMaySource);
  const exactAdded = addOnTop(
    [...assembled.kept, ...assembled.added],
    exactSplit.evidence,
    EXACT_SEARCH_MAX_ADDED,
    isSameSource
  );
  if (exactSpan) {
    console.log(
      `[Search] Exact-text search: ${exactResults.length} result(s), ${exactUsable.length} quote the text off social media, ` +
        `${exactSplit.evidence.length} of them on a listed news site or fact-checker, ${exactSplit.copies.length} a copy of the text (never a source), ${exactAdded.length} added` +
        `${exactAdded.length > 0 ? ` (${exactAdded.map((r: any) => r.url).join(" | ")})` : ""}.`
    );
  }
  // Then the caption search's first results that quote the post or pass the relevance check
  // (see captionResultsToAdd), in Tavily's order, on top of everything else and within
  // MAX_SOURCES_IN_ALL in all
  const captionUsable = captionResultsToAdd(captionResults.filter(notAFactCheck), quotesPost, aboutEvent);
  for (const r of captionUsable.dropped) {
    console.log(`[Search] Dropped caption-search result ${r.url}: it neither quotes the post nor passes the relevance check.`);
  }
  const captionAdded = addOnTop(
    [...assembled.kept, ...assembled.added, ...exactAdded],
    captionUsable.kept,
    CAPTION_SEARCH_MAX_ADDED,
    isSameSource
  );
  // Then the fact-checkers' pages the media search found that no other search did: those about
  // this post's event (they quote the post or pass the relevance check, and are not dated well
  // before the post) on top, at most MEDIA_FACT_CHECK_MAX_ADDED; the others are about a different
  // or earlier event and are listed only under "Other fact-checks", never as sources
  // The outlet site search's pages about the post (its headline matches the post's, it carries
  // the post's video, or it is about the event), on top as well
  const outletSiteResults = await outletSiteWork;
  const ownId = isSocialPost && unfurled ? postMediaId(unfurled.canonicalUrl) ?? unfurled.tweetId ?? null : null;
  const aboutOutletPost = (r: any) =>
    headlinesMatch(unfurled?.postTitle ?? unfurled?.verbatimContent ?? "", String(r.title ?? "")) || carriesPostMedia(`${r.title ?? ""} ${r.snippet ?? ""}`, r.page_media_ids, ownId) || aboutEvent(r);
  const beforeOutlet = [...assembled.kept, ...assembled.added, ...exactAdded, ...captionAdded];
  const outletSiteUsable = outletSiteResults.filter(notAFactCheck).filter(aboutOutletPost);
  const outletSiteAdded = addOnTop(
    beforeOutlet,
    outletSiteUsable,
    OUTLET_SITE_SEARCH_MAX_ADDED,
    isSameSource
  );
  if (outletSiteQuery && !outletPageFound) {
    console.log(
      `[Search] Outlet site search of ${outletDomains.join(", ")}: ${outletSiteResults.length} result(s), ${outletSiteUsable.length} about the post, ${outletSiteAdded.length} added` +
        `${outletSiteAdded.length > 0 ? ` (${outletSiteAdded.map((r: any) => r.url).join(" | ")})` : ""}.`
    );
  }
  const listedSoFar = [...beforeOutlet, ...outletSiteAdded];
  const mediaFactCheckNew = mediaFactCheckResults.filter(notAFactCheck).filter((r: any) => !listedSoFar.some((s) => isSameSource(s, r)));
  // A page stands as a check of this post's media only when its title names the event (a
  // specific term of it, not "airport" or "video") and a video or image, or quotes the post; its
  // body text does not count (see titleNamesEventMedia). It must not be dated well before the post.
  const eventTerms = specificEventTerms(relevance?.anchors ?? null, claimNameTerms(searchedClaim));
  const eventActionWords = specificEventWords(relevance?.eventWords);
  const aboutHere = (r: any) =>
    aboutThisEvent({
      aboutEvent:
        (Boolean(captionText) && quotesCaption(String(r.title ?? ""), captionText as string)) ||
        (Boolean(exactSpan) && quotesCaption(String(r.title ?? ""), exactSpan as string)) ||
        titleNamesEventMedia({ title: r.title ?? null }, eventTerms, eventActionWords),
      pageDay: isoDay(r.date),
      postDay,
    });
  const mediaFactCheckAdded = addOnTop(
    listedSoFar,
    mediaFactCheckNew.filter(aboutHere),
    MEDIA_FACT_CHECK_MAX_ADDED,
    isSameSource
  ).map((r: any) => ({ ...r, media_fact_check: true }));
  // The rest go to "Other fact-checks" (a Google Lens match never brings one in: Lens's matches are loose)
  const mediaFactCheckHeld = mediaFactCheckNew.filter((r: any) => !mediaFactCheckAdded.some((a: any) => isSameSource(a, r)));
  const otherMediaFactChecks: PublishedFactCheck[] = [];
  if (mediaFactCheckResults.length > 0) {
    console.log(
      `[Search] Fact-checkers' sites search for the ${mediaFactCheckNoun}: ${mediaFactCheckResults.length} result(s), ${mediaFactCheckAdded.length} about this event added as sources` +
        `${mediaFactCheckAdded.length > 0 ? ` (${mediaFactCheckAdded.map((r: any) => r.url).join(" | ")})` : ""}, ` +
        `${mediaFactCheckHeld.length} held for "Other fact-checks" unless Google Lens matched them${mediaFactCheckHeld.length > 0 ? ` (${mediaFactCheckHeld.map((r: any) => r.url).join(" | ")})` : ""}.`
    );
  }
  // What the other searches kept (cut per tier, see numberedEvidence), then the additions of
  // the mainstream fallback, the caption search and the media search
  const onTopAdded = [...exactAdded, ...captionAdded, ...outletSiteAdded, ...mediaFactCheckAdded];
  const isOutletPage = (r: any) => outletDomains.length > 0 && onOutletSite(r.url, outletDomains);
  // A fact-check page about the event: a fact-checker's page, a media fact-check of this event, or
  // an exact-text fact-check or debunk, that quotes the post or passes the relevance check
  const eventFactCheck = (r: any) =>
    r.media_fact_check === true ||
    ((sourceTypeOf(r) === "fact-checker" || (String(r.id ?? "").endsWith("-x") && exactCheckOrDebunk(r))) && (quotesPost(r) || aboutEvent(r)));
  const limitTier = (r: any): 0 | 1 | 2 | 3 => (isOutletPage(r) ? 3 : eventFactCheck(r) ? 2 : passesRelevance && !passesRelevance(r) ? 0 : 1);
  const fitted = fitSourcesToLimit([...assembled.kept, ...assembled.added, ...onTopAdded], MAX_SOURCES_IN_ALL, limitTier);
  if (fitted.dropped.length > 0) {
    console.log(
      `[Search] Over the limit of ${MAX_SOURCES_IN_ALL} sources: dropped ${fitted.dropped.length} (failing the relevance check first, fact-check pages about the event last): ` +
        `${fitted.dropped.map((r: any) => `${r.url} (${["fails relevance", "other", "fact-check about the event", "outlet"][limitTier(r)]})`).join(" | ")}.`
    );
    // A media fact-check dropped here is listed under "Other fact-checks", as one not added is
    for (const r of fitted.dropped) if (r.media_fact_check) mediaFactCheckHeld.push(r);
  }
  const keptSources = assembled.kept.filter((r) => fitted.kept.includes(r));
  const addedSources = [...assembled.added, ...onTopAdded].filter((r) => fitted.kept.includes(r));
  // Then what the video's searches found, on top as well. A result already listed is not added
  // twice: the listed source is tagged with the video claim instead.
  const videoSearch = await videoSearchWork;
  for (const found of videoSearch.sources) {
    if (isCheckedContentUrl(found.url, checkedKeys)) {
      console.log(`[Search] Dropped video-claim search result ${found.url}: it is the content being checked, not a source.`);
      continue;
    }
    const listed = [...keptSources, ...addedSources].find((s) => isSameSource(s, found));
    if (listed) {
      if (found.shown_article_for) listed.shown_article_for = found.shown_article_for;
      if (found.video_claims) listed.video_claims = [...new Set([...(listed.video_claims ?? []), ...found.video_claims])];
      if (found.page_excerpt && !listed.page_excerpt) listed.page_excerpt = found.page_excerpt;
      if (found.page_media_ids && !listed.page_media_ids) listed.page_media_ids = found.page_media_ids;
      if (found.page_image_url && !listed.page_image_url) listed.page_image_url = found.page_image_url;
      if (found.date && !listed.date) listed.date = found.date;
    } else {
      addedSources.push(found);
    }
  }
  // The video claims' own fact-check lookups, after the post's; one the post's lookup already
  // returned is listed once, tagged with those claims
  const videoFactChecks = videoSearch.factChecks.filter((fc) => {
    const listed: any = factCheckLookup.items.find((item) => urlKey(item.url) === urlKey(fc.url));
    if (!listed) return true;
    listed.video_claims = [...new Set([...(listed.video_claims ?? []), ...fc.video_claims])];
    return false;
  });
  // Relevant exact-text and fact-check pages rank above the news search's results (see rankAboveNews)
  const ranksAboveNews = (r: any) => (String(r.id ?? "").endsWith("-x") || sourceTypeOf(r) === "fact-checker") && (quotesPost(r) || aboutEvent(r));
  const liveSources = rankAboveNews([...keptSources, ...addedSources], ranksAboveNews, newsResult);
  // The exact-text copies, one per site, that no other search made a source: shown to the model
  // under the content being checked as earlier copies of the text, with their site and date
  const earlierCopies: EarlierCopy[] = [];
  for (const r of exactSplit.copies) {
    const site = siteOf(r.url);
    if (liveSources.some((s: any) => isSameSource(s, r)) || earlierCopies.some((c) => c.site === site)) continue;
    if (earlierCopies.length < EARLIER_COPIES_MAX) earlierCopies.push({ site, date: isoDay(r.date) ?? null });
  }
  if (earlierCopies.length > 0) {
    console.log(`[Search] Earlier copies of the text, shown as content being checked, not sources: ${earlierCopies.map((c) => `${c.site} (${c.date ?? "no date"})`).join(", ")}.`);
  }
  if (liveSources.length > 0 || assembled.leftOut.length > 0) {
    const via = (r: any) => {
      const id = String(r.id ?? "");
      return id.endsWith("-os") ? "outlet site search" : id.endsWith("-fm") ? "fact-checkers' sites search for the media" : id.endsWith("-m") ? "mainstream fallback" : id.endsWith("-n") ? "news search" : id.endsWith("-b") ? "second search" : id.endsWith("-en") ? "English search" : id.endsWith("-r2") ? "second reading" : id.endsWith("-c") ? "caption search" : id.endsWith("-x") ? "exact-text search" : "first search";
    };
    const describe = (r: any, i: number) =>
      `[${i + 1}] ${sourceTypeOf(r)} ${siteOf(r.url)} (${via(r)}${relevance && passesRelevance?.(r) ? ", relevant" : ""}${quotesPost(r) ? ", quotes the post" : ""})`;
    console.log(
      `[Search] Source order for the model: ${liveSources.map(describe).join(" | ") || "none"}` +
        (assembled.leftOut.length > 0 ? `; left out over the limit of ${keptSources.length}: ${assembled.leftOut.map((r) => siteOf(r.url)).join(", ")}` : "") +
        (mainstreamResults.length > 0 ? `; ${assembled.added.length} of ${mainstreamResults.length} mainstream fallback result(s) added on top` : "") +
        (exactResults.length > 0 ? `; ${exactAdded.length} of ${exactResults.length} exact-text result(s) added on top` : "") +
        (captionResults.length > 0 ? `; ${captionAdded.length} of ${captionResults.length} caption-search result(s) added on top` : "")
    );
  }

  // The pages of up to two sources about the claim, fact-checkers first (see addPageExcerpts).
  // A caption-search result qualifies only when it quotes the post: those sites hold
  // fact-checks of many other posts about the same place. Any other source must pass the
  // relevance check, or, without anchors, the stricter word test in aboutClaimWithoutAnchors.
  // Read while the media checks finish; awaited with them below.
  const isAboutClaim = (r: any) =>
    String(r.id ?? "").endsWith("-c") || String(r.id ?? "").endsWith("-x")
      ? quotesPost(r)
      : relevance
      ? isRelevantResult(r, relevance)
      : aboutClaimWithoutAnchors(`${r.title ?? ""} ${r.snippet ?? ""}`, searchedClaim);
  // A shown article's page was read by its own search, so it does not take one of these reads
  const pageReads = addPageExcerpts(liveSources, searchedClaim, relevance, (r) => !r.shown_article_for && isAboutClaim(r), deadline);

  const searchStatus: WebSearchStatus = !hasClaimsToCheck
    ? "skipped_no_claim_text"
    : opinionNotSearched
    ? "skipped_opinion"
    : !searchConfigured
    ? "not_configured"
    : searchResults.length > 0 || liveSources.length > 0
    ? "ok"
    : searchQuota.allUsedUp([
        { name: "Tavily", configured: tavilyPool.hasKeys() },
        { name: "SerpAPI", configured: serpApiPool.hasKeys() },
      ])
    ? "limit_reached"
    : "no_results";

  // Search results as prompt text. Each snippet is capped: a search API can return pages of
  // text per result, which costs tokens and time without adding much evidence.
  // Every piece of evidence a model is shown carries one number: search results first, then
  // published fact-checks. The model cites those numbers, and the response returns the same
  // list so the report can link each [n] to its source.
  // The post's own video or post ID, and its headline, for the checks in server/outletPost.ts
  const ownPostId = isSocialPost && unfurled ? postMediaId(unfurled.canonicalUrl) ?? unfurled.tweetId ?? null : null;
  const ownPostHeadline = isSocialPost && unfurled ? unfurled.postTitle ?? unfurled.verbatimContent : "";
  // Whether a source is about the post itself: it carries the post's video or post ID, or the
  // post is its outlet's own (handle and site agree) with a closely matching headline
  const aboutPostItself = (text: string, src: { url?: unknown; title?: unknown; page_media_ids?: string[] }) =>
    isSocialPost &&
    classifySourceType(src.url) !== "social media" &&
    (carriesPostMedia(text, src.page_media_ids, ownPostId) || outletOwnPost({ handle: unfurled?.authorHandle, headline: ownPostHeadline }, { url: src.url, title: src.title }));
  // Whether a source is tied to this exact media (see mediaTieRule, which covers Contradicted and
  // Misleading only): it names the post's URL or account, carries its video or post ID, or
  // quotes the post's text (four words in a row of its first words, or of the phrase the
  // exact-text search used) on a fact-checker's page or a page that rates the claim or the media
  // (see ratesClaimOrMedia). A page that only copies the caption is not tied: sites that spread
  // a viral clip copy it word for word.
  const postQuoteText = isSocialPost && unfurled ? captionQueryText(unfurled.verbatimContent) : null;
  const tiedToPost = (text: string, src: { url?: unknown; title?: unknown; page_media_ids?: string[] }, isFactChecker: boolean) =>
    isSocialPost &&
    Boolean(unfurled) &&
    ((Boolean(unfurled?.canonicalUrl) && text.includes(unfurled!.canonicalUrl)) ||
      namesAccount(text, unfurled?.authorHandle) ||
      aboutPostItself(text, src) ||
      (((Boolean(postQuoteText) && quotesCaption(text, postQuoteText as string)) || (Boolean(exactSpan) && quotesCaption(text, exactSpan as string))) &&
        (isFactChecker || ratesClaimOrMedia(text, unfurled?.verbatimContent ?? ""))));
  const isAboutPost = (src: any) => aboutPostItself(`${src.title ?? ""} ${src.snippet ?? ""} ${src.page_excerpt ?? ""}`, src);
  // The other searches' sources with those about the post itself first (see aboutPostFirst), so
  // a tier given only the first few still sees them
  const postSourcesFirst = () => aboutPostFirst(keptSources, isAboutPost);
  const numberedEvidence = (limits: EvidenceLimits) => {
    // The video's claims this tier rates; what only the others' searches found is left out
    const rated = new Set((speechForQuery?.claims ?? []).slice(0, limits.maxVideoClaims).map((c) => c.id));
    const forRated = (src: any) => !src.video_claims || src.video_claims.some((id: string) => rated.has(id));
    // The tier's source limit applies to what the other searches kept; the mainstream
    // fallback's additions come on top
    let search = [...postSourcesFirst().slice(0, limits.maxSources), ...addedSources.filter(forRated)];
    // A compact tier with video claims: the post's own sources up to the limit, then for each
    // claim it rates the sourcesPerClaim sources found for the video that share most of its
    // words, fact-checkers, official sites and news first, and both sides when some headlines
    // deny what others report, each cut to snippetChars around them (see server/claimEvidence.ts)
    const ratedList = (speechForQuery?.claims ?? []).slice(0, limits.maxVideoClaims);
    if (limits.compact && ratedList.length > 0) {
      const post = postSourcesFirst().slice(0, limits.maxSources);
      const candidates = [...keptSources, ...addedSources].filter((src) => sourceTypeOf(src) !== "social media");
      const textOf = (src: any) => `${src.title ?? ""} ${src.snippet ?? ""} ${src.page_excerpt ?? ""}`;
      const picks = pickClaimSources(ratedList, candidates, textOf, limits.compact.sourcesPerClaim, {
        typeOf: sourceTypeOf,
        titleOf: (src: any) => String(src.title ?? ""),
        foundFor: (src: any) => (Array.isArray(src.video_claims) ? src.video_claims : []),
      });
      search = post.map((src) => ({ ...src, video_claims: undefined as string[] | undefined }));
      for (const pick of picks) {
        const listed = search.find((src) => isSameSource(src, pick.source));
        const entry = listed ?? { ...pick.source };
        entry.video_claims = [...new Set([...(listed?.video_claims ?? []), ...pick.claimIds])];
        entry.compact_text = textAround(textOf(pick.source), pick.words, limits.snippetChars);
        if (!listed) search.push(entry);
      }
    }
    const factChecks = [...factCheckLookup.items.slice(0, limits.maxFactChecks), ...videoFactChecks.filter(forRated).slice(0, limits.maxVideoFactChecks)];
    search = rankAboveNews(search, ranksAboveNews, newsResult);
    return { search, factChecks, firstFactCheckNumber: search.length + 1, ratedClaims: rated.size };
  };

  // What the model is shown of a search result: a compact tier's text around the claims' words,
  // or the snippet and the page's matching sentences, each cut to the tier's length. `seen` is
  // how many characters of it the model got, and `trimmed` whether there was more.
  const shownSourceText = (s: any, limits: EvidenceLimits): { text: string; seen: number; trimmed: boolean } => {
    const snippet = String(s.snippet ?? "").replace(/\s+/g, " ").trim();
    const page = String(s.page_excerpt ?? "").replace(/\s+/g, " ").trim();
    if (s.compact_text) {
      const seen = String(s.compact_text).replace(/…/g, "").length;
      return { text: s.compact_text, seen, trimmed: seen < `${s.title ?? ""} ${snippet} ${page}`.trim().length };
    }
    const fromPage = page ? ` From the page itself: "${clipText(page, limits.snippetChars)}"` : "";
    const shownSnippet = clipText(snippet, limits.snippetChars);
    const seen = Math.min(snippet.length, limits.snippetChars) + Math.min(page.length, limits.snippetChars);
    return { text: `${shownSnippet}${fromPage}`, seen, trimmed: snippet.length > limits.snippetChars || page.length > limits.snippetChars };
  };

  // Search results as prompt text. Each snippet is capped: a search API can return pages of
  // text per result, which costs tokens and time without adding much evidence.
  const buildSearchContextBlock = (limits: EvidenceLimits): string => {
    const { search } = numberedEvidence(limits);
    if (search.length === 0) return "";
    let block = "\n\nLIVE SEARCH RETRIEVAL CONTEXT:\n";
    search.forEach((s, i) => {
      block += `- [${i + 1}] (${sourceTypeOf(s)}) ${s.publisher}: ${shownSourceText(s, limits).text} (URL: ${s.url})\n`;
    });
    return block;
  };

  // Published fact-checks are given to the model as retrieved evidence, with a reminder that
  // a keyword match is not proof that the article is about this claim
  const buildFactCheckBlock = (limits: EvidenceLimits): string => {
    const { factChecks, firstFactCheckNumber } = numberedEvidence(limits);
    if (factChecks.length === 0) return "";
    let block = "\n\nPUBLISHED FACT-CHECKS (retrieved from the Google Fact Check Tools API for this request):\n";
    factChecks.forEach((fc, i) => {
      block +=
        `- [${firstFactCheckNumber + i}] (fact-checker) Publisher: ${fc.publisher ?? "not stated"} | Rating: "${clipText(fc.textual_rating ?? "not stated", 160)}"` +
        ` | Claim reviewed: "${clipText(fc.claim_text ?? "not stated", 240)}"` +
        (fc.claimant ? ` | Claimant: ${clipText(fc.claimant, 80)}` : "") +
        ` | Title: ${clipText(fc.title ?? "not stated", 160)} | Review date: ${fc.review_date ?? "not stated"} | URL: ${fc.url}\n`;
    });
    block +=
      "These articles were found by keyword search and may be about a different claim. An entry's rating applies only if the claim it reviewed makes the same assertion as the claim under verification (in any language); list the numbers of those entries in \"relevant_fact_checks\". What an entry reports happened can still support or refute the claim under verification (see A FACT-CHECK OF A DIFFERENT CLAIM).\n";
    return block;
  };

  // What the visual notes read in the media and what the transcript says, as text, for a model
  // that is not sent the media itself (Groq, OpenRouter's text models). They are machine
  // readings, not sources; the transcript is cut at MEDIA_READINGS_TRANSCRIPT_CHARS.
  const mediaReadingsBlock = (limits: EvidenceLimits = DEFAULT_EVIDENCE_LIMITS): string => {
    // A compact prompt for a video with claims gives only the claims' own lines and their
    // sources: no transcript and no visual notes
    if (limits.compact && (speechForQuery?.claims.length ?? 0) > 0) return "";
    const lines: string[] = [];
    const notes = visualNotes?.status === "made" ? visualNotes : null;
    if (notes) {
      const quoted = (items: string[]) => items.map((t) => `"${t}"`).join("; ") || "none";
      lines.push(
        `- Visual notes (a model listed what is visible in ${notes.image_note ?? (notes.media === "video_frames" ? `${notes.images} frame(s) of the video` : notes.media === "uploaded_image" ? "the uploaded image" : notes.media === "video_thumbnail" ? "the video's thumbnail" : notes.images > 1 ? `the post's ${notes.images} images` : "the post's image")}): ` +
          `subject or headline ${notes.subject ? `"${notes.subject}"` : "none"}; names ${quoted(notes.names)}; dates ${quoted(notes.dates)}; ` +
          `kind of place ${notes.place ?? "not told"}; other text ${quoted(notes.other_text)}; objects ${notes.objects.join(", ") || "none"}.`
      );
    }
    const segments = speechForQuery?.transcript?.segments ?? [];
    const readInImage = speechForQuery?.from === "image";
    if (segments.length > 0) {
      let text = "";
      for (const [i, seg] of segments.entries()) {
        const line = readInImage ? `[${i}] ${seg.text} ` : `[${formatClock(seg.start)}] ${seg.text} `;
        if (text.length + line.length > MEDIA_READINGS_TRANSCRIPT_CHARS) {
          text += "(cut)";
          break;
        }
        text += line;
      }
      lines.push(
        readInImage
          ? `- Text read in the image, line by line (by ${speechForQuery?.transcript?.model}; it may have errors): ${text.trim()}`
          : `- Machine transcript of the ${mediaNoun(speechForQuery?.from)}'s speech (Groq ${speechForQuery?.transcript?.model}; it may have errors): ${text.trim()}`
      );
    }
    if (lines.length === 0) return "";
    return (
      `\nMACHINE READINGS OF THE MEDIA (instead of the media itself; they are not numbered sources, and say only what is visible or said, not what happened):\n${lines.join("\n")}\n` +
      `Use them to understand what the post's media shows and says. Say that a detail comes from ${
        speechForQuery?.from === "image" ? "the image's notes or text lines" : speechForQuery?.from === "audio" ? "the audio file's transcript" : "the video's notes or transcript"
      }, never that you saw or heard it. A verdict about a real-world event must still rest on the numbered sources.`
    );
  };

  // The claims the video's speaker makes, for the answering model, with the numbers of the
  // sources found for each (its own search, and the article shown on screen when it was found)
  const buildVideoClaimsBlock = (limits: EvidenceLimits): string => {
    const claims = (speechForQuery?.claims ?? []).slice(0, limits.maxVideoClaims);
    if (claims.length === 0) return "";
    // A video's claims as before; an image's are read in its text, and an audio file has no screen
    const from = speechForQuery?.from ?? "video";
    const noun = mediaNoun(from);
    const lines = speechForQuery?.transcript?.segments ?? [];
    const where = (claim: VideoClaim) => (from === "image" ? `in ${imageLinePlace(lines[claim.segment], claim.segment)}` : null);
    const kindText = (claim: VideoClaim, compactForm: boolean) =>
      claim.kind === "fact_check"
        ? `says ${claim.speaker} rated it; ${compactForm ? `"tied_by": ${claim.speaker}'s own page, or 0` : `give in "tied_by" the number of a source on ${claim.speaker}'s own site or account, its published fact-check entry, or a news report that ${claim.speaker} rated this same claim, that shows it published this rating, or 0. The card in the image is never that source: cards can be forged`}`
        : claim.kind === "attribution" && from === "image"
        ? `says ${claim.speaker} posted these words; ${compactForm ? `"tied_by": a source tying the words to ${claim.speaker}, or 0` : `give in "tied_by" the number of a source that ties the words to ${claim.speaker} (a news report quoting the post, or their own post), or 0`}`
        : null;
    const fromWhat = from === "image" ? "the text a model read in the image" : `a machine transcript${from === "video" ? "" : ` of the ${noun}'s speech`}`;
    const { search, factChecks, firstFactCheckNumber } = numberedEvidence(limits);
    const numbers = (pick: (s: any) => boolean) => search.map((src, i) => (pick(src) ? i + 1 : 0)).filter((n) => n > 0);
    const factCheckNumbers = (id: string) => factChecks.map((fc: any, i) => (fc.video_claims?.includes(id) ? firstFactCheckNumber + i : 0)).filter((n) => n > 0);
    if (limits.compact) {
      const { claimLineChars } = limits.compact;
      let compact =
        from === "video"
          ? "\n\nCLAIMS MADE IN THE VIDEO (from a machine transcript, which may have errors; the most important ones; rate each in \"video_claims\"):\n"
          : `\n\nCLAIMS MADE IN THE ${noun.toUpperCase()} (from ${fromWhat}, which may have errors; the most important ones; rate each in "video_claims"):\n`;
      for (const claim of claims) {
        const own = [...numbers((src) => Boolean(src.video_claims?.includes(claim.id)) || src.shown_article_for === claim.id), ...factCheckNumbers(claim.id)];
        const kind =
          kindText(claim, true) ??
          (claim.kind === "footage"
            ? from === "video"
              ? "says what the footage shows; \"tied_by\": a source tying this video to it, or 0"
              : `says what the ${noun} shows; "tied_by": a source tying this ${noun} to it, or 0`
            : claim.kind === "attribution"
            ? `says ${claim.speaker} said it; "tied_by": a source tying the words to ${claim.speaker}, or 0`
            : "a fact; \"tied_by\" 0");
        compact +=
          `- ${claim.id} ${where(claim) ?? `at ${formatClock(claim.start)}`}: "${lineAroundQuote(claim.transcript_line, claim.quote, claimLineChars)}"\n` +
          `  Claim: "${claim.claim}" (${kind}). Sources found for it: ${own.map((n) => `[${n}]`).join(", ") || "none"}` +
          (claim.uncertain.length > 0 ? `. Uncertain (cannot be Supported, Contradicted or Misleading): ${clipText(claim.uncertain.join(" "), 160)}` : "") +
          (claim.shown_article?.status === "found" ? `. Article shown on screen found; judge "shown_article_says_claim" and "shown_article_older"` : "") +
          "\n";
      }
      compact +=
        "Rules for \"video_claims\": one entry per claim above. Judge each against every numbered source; \"reasoning\" cites the sources it rests on, like [3]; \"relevant_sources\" lists those that speak to the claim, [] if none. " +
        (from === "video" ? "A screenshot in the video is never evidence by itself. " : `The ${noun} itself is never evidence: only a numbered source is. `) +
        "A claim no source speaks to is Unverified. \"shown_article_says_claim\" and \"shown_article_older\" are \"not_found\" unless the line says to judge them. " +
        "With no text of its own, the post's overall verdict follows these claims. Keep each \"reasoning\" to one short sentence.\n";
      return compact;
    }
    const quoted = (label: string, value: string | null) => (value ? `${label} "${value}"` : null);
    let block =
      from === "video"
        ? "\n\nCLAIMS MADE IN THE VIDEO (picked from a machine transcript of the video's speech, which may have errors; rate each in \"video_claims\"):\n"
        : `\n\nCLAIMS MADE IN THE ${noun.toUpperCase()} (picked from ${fromWhat}, which may have errors; rate each in "video_claims"):\n`;
    for (const claim of claims) {
      const screen = claim.screen;
      const onScreen = screen ? [quoted("headline", screen.headline), quoted("outlet", screen.outlet), quoted("date", screen.date), quoted("slide text", screen.slide_text)].filter(Boolean).join(", ") : "";
      const own = numbers((src) => Boolean(src.video_claims?.includes(claim.id)));
      const ownFactChecks = factCheckNumbers(claim.id);
      const shown = claim.shown_article;
      const shownNumber = numbers((src) => src.shown_article_for === claim.id)[0];
      block +=
        `- ${claim.id}, ${where(claim) ?? `said at ${formatClock(claim.start)}`}: "${clipText(claim.transcript_line, 300)}"\n` +
        `  Claim: "${claim.claim}"\n` +
        `  Topic: ${claim.topic || "none given"} (group ${claim.group})\n` +
        `  Kind: ${
          kindText(claim, false) ??
          (claim.kind === "footage"
            ? from === "video"
              ? "says what the footage shows; give in \"tied_by\" the number of a source that ties this video to it, or 0"
              : `says what the ${noun} shows; give in "tied_by" the number of a source that ties this ${noun} to it, or 0`
            : claim.kind === "attribution"
            ? `says ${claim.speaker} said these words; give in "tied_by" the number of a source that ties the words to ${claim.speaker} (a news report quoting them, or the original upload), or 0`
            : "states a fact; \"tied_by\" is 0")
        }\n` +
        (from === "video"
          ? `  On screen at that moment (read from a frame by a model, not evidence): ${onScreen || (claim.frame_seconds !== null ? "no headline, outlet, date or slide text read" : "not read")}\n`
          : "") +
        (claim.names && claim.names.length > 0
          ? `  Names, and where the speaker said them: ${claim.names
              .map((n) => `${n.name} (${n.from === "line" ? "in this line" : n.from === "before" ? "in the 3 lines before; rate what this line itself says" : n.from === "context" ? "elsewhere in the video or the post, not near this line: rate what this line itself says" : "said nowhere"})`)
              .join("; ")}\n`
          : "") +
        (claim.uncertain.length > 0 ? `  Uncertain, found by a check in code (this claim cannot be rated Supported, Contradicted or Misleading): ${claim.uncertain.join(" ")}\n` : "") +
        `  Sources from its topic's search: ${own.map((n) => `[${n}]`).join(", ") || (claim.search?.status === "ran" ? "none kept" : claim.search?.reason?.startsWith(SEARCH_LIMIT_NOT_SEARCHED) ? `none (${SEARCH_LIMIT_NOT_SEARCHED.toLowerCase()})` : "none (its topic had no search of its own)")}` +
        `; from its own fact-check lookup: ${ownFactChecks.map((n) => `[${n}]`).join(", ") || "none"}\n` +
        `  Article shown on screen: ${
          !shown
            ? "none"
            : shown.status === "found" && shownNumber
            ? `found by search as [${shownNumber}], published ${shown.published_date ?? "on a date neither the search nor the page states"}` +
              `${shown.days_before_post !== null ? ` (${shown.days_before_post} day(s) before the post, which was posted ${unfurled?.publishedDate ?? "on a date not known"})` : ""}` +
              `${shown.page_read ? "" : "; only its search snippet could be read"}. For this claim, "shown_article_says_claim" is yes, partly, no or unclear (unclear when [${shownNumber}] does not say enough), never "not_found", and so is "shown_article_older"`
            : shown.status === "not_searched"
            ? `"${shown.headline}" was shown but not searched for`
            : `"${shown.headline}" was shown; ${SHOWN_ARTICLE_NOT_FOUND}`
        }\n`;
    }
    block +=
      "Rules for \"video_claims\": one entry per claim above, with its \"claim_id\". Judge each claim against every numbered source above, not only the ones found for it. \"verdict\" is Supported, Contradicted, Misleading or Unverified, by the same rules as the overall verdict, and \"reasoning\" cites the numbered sources it rests on, like [3]. " +
      "\"relevant_sources\" lists the numbers of the sources that speak to that claim itself (they report on what it states), or [] when none does. " +
      (from === "video"
        ? "What the video shows on screen, a screenshot of an article included, is never evidence by itself: only a numbered source is. "
        : `What the ${noun} shows or says, a screenshot of a post, an article or a fact-check included, is never evidence by itself: only a numbered source is. `) +
      "A claim no numbered source speaks to is Unverified, with \"relevant_sources\" []. " +
      "\"shown_article_says_claim\": for a claim whose shown article was found, whether that article says what the speaker claims (yes, partly, no or unclear); else \"not_found\". " +
      "\"shown_article_older\": for a claim whose shown article was found, \"yes\" when it is older than the video presents it (for example the speaker presents it as recent news, but it was published long before the post), \"no\" or \"unclear\"; else \"not_found\". " +
      "An article that was not found does not by itself make the claim false. " +
      (from === "video"
        ? "When the post's own text is only an opinion or a reaction, the overall verdict follows these claims; otherwise rate the post as usual and treat these as more of what it presents. "
        : `No text was sent with the ${noun}, so the overall verdict follows these claims. `) +
      "Keep each \"reasoning\" to one short sentence.\n";
    return block;
  };

  // The media checks, started before the search, are done by now or finish here
  const [mediaAnalysis, postImagePrepared, , reverseImage] = await Promise.all([mediaWork, postImageWork, pageReads, reverseImageWork]);
  const videoSpeech = (await videoSpeechReady) ?? imageSpeech ?? postImageSpeech;
  const mediaProbe = mediaAnalysis?.probe ?? null;
  // Shown in the report only; the prompt below never reads them
  const fileTags = mediaAnalysis?.fileTags ?? null;
  const imageMetadata = mediaAnalysis?.imageMetadata ?? null;
  // The preview of an uploaded video: a small thumbnail of its first sampled frame
  const firstFrame = isUploadedVideo ? mediaAnalysis?.videoFrames?.[0] : undefined;
  const uploadedVideoThumbnail = firstFrame ? (await frameThumbnailUrl(firstFrame.buffer)) ?? null : null;
  // The frames of a video that the answering model is sent, in time order
  const modelFrames = spreadPick<SampledFrame>(mediaAnalysis?.videoFrames ?? [], MODEL_VIDEO_FRAMES);
  const modelFrameTimes = modelFrames.map((f) => `${f.seconds.toFixed(1)}s`);
  if (modelFrames.length > 0) {
    console.log(`[Media] ${modelFrames.length} frame(s) of the video go to models that accept images: ${modelFrameTimes.join(", ")}.`);
  }

  let postImage: ModelImage | null = null;
  // The post's other images, sent to Gemini after the first (see POST_IMAGES_MAX)
  const postExtraImages: ModelImage[] = postImageUrl ? await postExtraImagesWork : [];
  // How the image was changed before it was sent, for the prompt and the report; null when it was sent as downloaded
  let postImageChange: string | null = null;
  if (postImageUrl) {
    const prepared = postImagePrepared ?? { error: "The post's image was not downloaded" };
    if ("error" in prepared) {
      console.warn(`[Media] The post's image is not sent to any model: ${prepared.error}.`);
    } else {
      postImage = prepared;
      const was = prepared.original;
      postImageChange = !was
        ? null
        : was.width !== prepared.width || was.height !== prepared.height
        ? `scaled down from ${was.width} x ${was.height} to ${prepared.width} x ${prepared.height} px`
        : `converted from ${was.format.toUpperCase()} to JPEG`;
      console.log(
        `[Media] The post's image goes to models that accept images: ${prepared.width}x${prepared.height} ${prepared.mime}, ` +
          `${Math.round(prepared.buffer.length / 1024)} KB${postImageChange ? ` (${postImageChange})` : " (as downloaded)"}.`
      );
    }
  }

  const visualForensicData = mediaAnalysis?.visual ?? visualNotMeasured(SENSOR_NOT_APPLICABLE);

  const forensicsTelemetry = {
    visual: visualForensicData,
  };

  // Detector scores and file metadata, given to the model as evidence and labelled as
  // automated signals. GPS is passed as present / absent only.
  const measured = (score: number | null) => (score !== null ? `${score}%` : "Not measured");
  const hasAnyMedia = Boolean(mediaBuffer || targetForensicMediaUrl);
  const sampledFrames = visualForensicData.temporal_breakdown.length > 0;
  const signalLines: string[] = [];
  if (hasAnyMedia) {
    signalLines.push(
      `- Media checked: ${targetForensicMediaUrl || `Uploaded ${isUploadedVideo ? "video" : isUploadedAudio ? "audio" : "image"} file`}`,
      `- Sightengine AI-generated score${sampledFrames ? " (highest sampled frame)" : ""}: ${measured(visualForensicData.ai_generated_score)}`,
      `- Sightengine deepfake score${sampledFrames ? " (highest sampled frame)" : ""}: ${measured(visualForensicData.deepfake_score)}`,
      `- Sightengine status: "${visualForensicData.manipulation_status}"${!visualForensicData.checked && visualForensicData.detail ? ` (${visualForensicData.detail})` : ""}`
    );
    if (visualForensicData.temporal_breakdown.length > 0) {
      signalLines.push(
        `- Per-frame Sightengine scores: ${visualForensicData.temporal_breakdown
          .map((t) => `${t.timestamp}: AI-generated ${t.ai_generated}%, deepfake ${t.deepfake === null ? "not measured" : `${t.deepfake}%`}`)
          .join("; ")}`
      );
    }
    if (visualForensicData.detected_timestamps.length > 0) {
      signalLines.push(`- Frames scoring ${SIGNAL_HIGH}% or higher: ${visualForensicData.detected_timestamps.join(", ")}`);
    }
    if (imageMetadata) {
      const tag = (value: string | null) => (value ? `"${value}"` : "not in the file");
      signalLines.push(
        `- Image dimensions (read from the file): ${imageMetadata.dimensions ? `${imageMetadata.dimensions.width}x${imageMetadata.dimensions.height} px` : "Not measured"}`
      );
      signalLines.push(
        imageMetadata.exif_status === "error"
          ? "- EXIF metadata: could not be read"
          : `- EXIF metadata (stored in the file): camera make ${tag(imageMetadata.camera_make)}, camera model ${tag(imageMetadata.camera_model)}, date taken ${tag(imageMetadata.date_taken)}, GPS location ${imageMetadata.gps_present ? "present (coordinates withheld)" : "not in the file"}`
      );
    }
    if (mediaProbe) {
      const na = "not measured";
      signalLines.push(
        `- Video file (read with ffprobe): duration ${mediaProbe.duration_seconds !== null ? `${mediaProbe.duration_seconds}s` : na}, resolution ${mediaProbe.resolution ?? na}, frame rate ${mediaProbe.fps !== null ? `${mediaProbe.fps} fps` : na}, codec ${mediaProbe.codec ?? na}, audio track ${mediaProbe.has_audio === null ? na : mediaProbe.has_audio ? "present" : "none"}`
      );
    }
  }
  // The same readings with the rules in brief, for a tier with a small token budget
  const automatedSignalsCompact = hasAnyMedia
    ? `\n\nAUTOMATED SIGNALS (machine readings of the media, evidence to weigh, not proof):\n${signalLines.join("\n")}\n` +
      `A reading "Not measured" or "Not checked" is not evidence of anything. A measured detector score is a signal, not proof: mention it in a "key_points" entry. Do not add sensor or metadata fields to your JSON.\n`
    : "\n\nAUTOMATED SIGNALS: none (no media).\n";
  const automatedSignalsBlock = hasAnyMedia
    ? `\n\nAUTOMATED SIGNALS (machine readings of the media, produced by detectors and file parsers for this request. They are evidence to weigh, not proof):\n${signalLines.join("\n")}\n` +
      `How to use them: detectors make mistakes in both directions. A high score is a signal that the media may be AI-generated or manipulated, not proof of it, and a low score does not show the media is authentic. EXIF metadata is stored in the file and can be edited or removed, so missing tags prove nothing. A reading that is "Not measured" or "Not checked" is not evidence of anything. When a detector score was measured, say what it was in one of your "key_points", calling it an automated signal and not proof. Do not add sensor or metadata fields to your JSON (the server attaches the readings itself).\n`
    : "\n\nAUTOMATED SIGNALS: none. This request has no media, so no detector or file check was run.\n";

  // The reply is written in the claim's language: Hindi for a claim in Devanagari, English for
  // everything else (Hinglish in Latin letters included). Sources in another language do not
  // change it. The line goes last in the prompt, where it is least likely to be overlooked.
  const replyInHindi = !claimIsPlaceholder && isMostlyDevanagari(cleanClaim);
  const hindiKeepInEnglish = `Keep the verdict labels ("Supported", "Contradicted", "Misleading", "Unverified", "Mixed", "Opinion"), the "stance" values and the JSON keys in English. "segment_text" is copied from the claim unchanged.`;
  // takeawayOnly: for a tier with a hard output cap. Hindi takes several times the tokens of
  // English, so there only the takeaway (the line a reader sees first) is written in Hindi.
  const replyLanguageLine = (takeawayOnly: boolean): string =>
    !replyInHindi
      ? `\nREPLY LANGUAGE: English. Write every text field of your JSON in English, whatever language the sources are in.\n`
      : takeawayOnly
      ? `\nREPLY LANGUAGE: The claim is written in Hindi (Devanagari). Write "takeaway" in Hindi, in Devanagari script, as one short sentence. Write every other text field in English: your answer has a hard token limit and Hindi uses several times the tokens of English. ${hindiKeepInEnglish}\n`
      : `\nREPLY LANGUAGE: Hindi. The claim is written in Devanagari, so write every text field of your JSON in Hindi, in Devanagari script, whatever language the sources are in. ${hindiKeepInEnglish} Hindi uses more tokens than English, so keep each text field to one short sentence.\n`;

  // 3.5 Assemble the structured User Prompt. Each model is told what media it actually
  // receives, so a model that was sent no media is never asked to "analyze the attached media".
  const postHasMedia = Boolean(unfurled && (unfurled.isVideo || unfurled.mediaUrls.length > 0));
  const buildUserPrompt = (
    mediaInput: ModelMediaInput,
    limits: EvidenceLimits = DEFAULT_EVIDENCE_LIMITS,
    output: { hindiTakeawayOnly?: boolean; shorter?: boolean; contentLimits?: CheckedContentLimits; postImagesSent?: number } = {}
  ): string => {
    let prompt = "";
    if (unfurled) {
      prompt += `SOCIAL MEDIA / WEB POST UNDER FACT-CHECK:\n` +
        `- Platform: ${unfurled.platform}\n` +
        `- URL: ${unfurled.canonicalUrl}\n` +
        (unfurled.authorName ? `- Author / Publisher: ${unfurled.authorName} (${unfurled.authorHandle || ""})\n` : "") +
        (unfurled.publishedDate ? publishedPromptLines(unfurled.publishedDate) : "") +
        (unfurled.titleOnlyNote ? `- Read: TITLE ONLY. ${unfurled.titleOnlyNote} Do not state or imply what the post's body says.\n` : "") +
        (unfurled.urlOnlyReason
          ? `- Page text: NOT READ. ${unfurled.urlOnlyReason}\n` +
            `- Claim, taken from the words in the URL: "${unfurled.verbatimContent}"\n`
          : checkedContentOf(unfurled).length > 0
          ? `- Its text and what else was read from it: under CONTENT BEING CHECKED below\n`
          : `- Post text: not read ("${unfurled.verbatimContent}" is a description written here, not the post's words)\n`) +
        (unfurled.mediaUrls.length > 0 ? `- Media Assets in Post: ${unfurled.mediaUrls.join(", ")}\n` : "") +
        (rawInput && rawInput !== detectedUrl ? `- User Inquiry / Stance: "${rawInput}"\n` : "") +
        (unfurled.urlOnlyReason
          ? `\nTask: Check the claim taken from the URL against the numbered sources. You have not seen the page: do not state or imply what it says beyond those words, and say in "limitations" that the claim was read from the URL, not from the page.`
          : `\nTask: Rate what this post asserts, following WHAT TO RATE, and explain the factual context. That the post exists, who posted it and when go in "what_is_confirmed" and do not decide the verdict.`) +
        checkedContentBlock(checkedContentOf(unfurled), output.contentLimits ?? CHECKED_CONTENT_LIMITS_FULL, earlierCopies);
    } else if (isMedia) {
      const isVideo = mediaMime?.startsWith("video/");
      prompt += `PRIMARY SOURCE MULTIMODAL MEDIA FORENSIC INVESTIGATION:\n` +
        `- Asset Type: ${mediaMime || "Unknown"} (${isVideo ? "Video" : isUploadedAudio ? "Audio" : "Image / Document"})\n` +
        `- File Name: ${fileName || "Uploaded Evidence"}\n` +
        `- Size: ${mediaBuffer ? Math.round(mediaBuffer.length / 1024) : 0} KB\n` +
        (rawInput ? `- User Inquiry / Claim: "${rawInput}"\n` : "") +
        (!hasEvidenceQuery && videoClaimCount > 0
          ? speechForQuery?.from === "image" || speechForQuery?.from === "audio"
            ? `\nTask: No claim text was submitted with this file. Rate the claims made in the ${mediaNoun(speechForQuery.from)}, listed under CLAIMS MADE IN THE ${mediaNoun(speechForQuery.from).toUpperCase()}, and give the overall verdict from them. ${
                mediaInput === "uploaded_file" ? `Describe the attached ${mediaNoun(speechForQuery.from)} only as far as it shows something itself.` : `The file itself is not attached: do not describe it beyond the ${speechForQuery.from === "image" ? "text lines" : "transcript lines"} given.`
              }`
            : `\nTask: No claim text was submitted with this file. Rate the claims made in the video, listed under CLAIMS MADE IN THE VIDEO, and give the overall verdict from them. ${mediaInput === "uploaded_file" ? "Describe the attached video only as far as it shows something itself." : "The file itself is not attached: do not describe it beyond the transcript lines and the on-screen text given."}`
          : mediaInput !== "uploaded_file"
          ? `\nTask: Assess only the user's text claim (if any) against the search context. If there is no text claim that can be checked without the file, return the verdict "Unverified" and state that the uploaded media was not analyzed.`
          : hasEvidenceQuery
          ? `\nTask: Analyze the attached visual media. 1) Transcribe all visible text/captions/signs. 2) Identify the people, locations, and events shown. 3) Assess signs of AI generation, digital manipulation, or out-of-context repurposing. 4) Evaluate factual accuracy based on live search corroboration.` +
            (isVideo && rawInput ? ` The claim presents this video as showing what it says, as a post presents its media: the rule on tying a post's image or video to the event applies, with "media_tied_by".` : "")
          : `\nTask: No claim was submitted with this file, so there is nothing to verify. Answer in the same JSON schema as always, with "verdict_label" set to "Unverified" and "atomic_claims" empty, and use its text fields to describe the attached media: 1) Transcribe all visible text/captions/signs. 2) Say what it shows, only as far as the media itself makes clear. 3) Note any visible signs of AI generation or digital manipulation.`);
    } else {
      prompt += `TARGET ASSERTION / CLAIM UNDER VERIFICATION:\n"${cleanClaim}"\n`;
      if (detectedUrl) {
        prompt += `Associated URL: ${detectedUrl}\n`;
      }
      prompt += checkedContentBlock([], output.contentLimits ?? CHECKED_CONTENT_LIMITS_FULL, earlierCopies);
    }

    if (isMedia || postHasMedia) {
      if (mediaInput === "uploaded_file") {
        prompt += `\n\nMEDIA ACCESS: The uploaded file is attached to this request.`;
      } else if (mediaInput === "sampled_frame") {
        prompt +=
          modelFrames.length === 1
            ? `\n\nMEDIA ACCESS: One still frame sampled from the video, at ${modelFrameTimes[0]}, is attached. You have not seen the rest of the video or heard its audio. Do not describe anything beyond that single frame.`
            : `\n\nMEDIA ACCESS: ${modelFrames.length} still frames sampled from the video are attached, in time order, at ${modelFrameTimes.join(", ")}. You have not seen the rest of the video or heard its audio. Do not describe anything beyond these frames, and do not describe motion or sound between them.`;
        prompt += ` What the frames show is your own observation, not a numbered source: say that it is what the video's frames show. It can describe the video, but a decisive verdict about the event must rest on the numbered sources that are not social media.`;
      } else if (mediaInput === "post_image" && youTubeThumbnail) {
        prompt +=
          `\n\nMEDIA ACCESS: The attached image is the YouTube video's public thumbnail${postImageChange ? ` (${postImageChange})` : ""}, chosen by its uploader. ` +
          `You have not seen the video or heard its audio. Read any text in the thumbnail, but do not describe anything beyond it. What it shows is your own observation, not a numbered source: say that it is what the video's thumbnail shows, and rest the verdict on the numbered sources.`;
      } else if (mediaInput === "post_image" && (output.postImagesSent ?? 1) > 1) {
        prompt +=
          `\n\nMEDIA ACCESS: The ${output.postImagesSent} attached images are the post's first ${output.postImagesSent} images, in order (the first${postImageChange ? ` ${postImageChange}` : ""}). ` +
          `They are part of what the post presents: read any text in them, since they can show what the post's claim rests on (a document, a screenshot). What they show is your own observation, not a numbered source: say that it is what the post's images show, and rest the verdict on the numbered sources.`;
      } else if (mediaInput === "post_image") {
        prompt +=
          `\n\nMEDIA ACCESS: The attached image is the post's image (the first image in the post${postImageChange ? `, ${postImageChange}` : ""}). ` +
          `It is part of what the post presents: read any text in it, since it can show what the post's claim rests on (a document, a screenshot). What it shows is your own observation, not a numbered source: say that it is what the post's image shows, and rest the verdict on the numbered sources.`;
      } else {
        prompt += `\n\nMEDIA ACCESS: The media is NOT attached to this request. You cannot see or hear it. Do not describe, transcribe, or assess its content, and do not state or imply that it was inspected.`;
        // A model that is not sent the media gets the machine readings of it as text instead
        const readings = mediaReadingsBlock(limits);
        if (readings) prompt += readings;
        if (visualForensicData.checked) {
          // The detector did run on the media, so its reading is still evidence for this model
          prompt += ` The detector scores under AUTOMATED SIGNALS were measured on that media by Sightengine, not by you: report them as instructed there.`;
        }
      }
    }

    // As before for a text the query writer found only an opinion; any other text is rated as usual
    const opinionImageNote =
      speechForQuery?.news_post_image && speechForQuery.claims.length > 0
        ? writtenQuery?.opinionOnly === true
          ? `\n\nThe post's own text is only an opinion: rate the post itself "Opinion" in "verdict_label" and set "post_text_is_opinion" to true. The claims above were read in the post's image, which shows news-like text: rate each of them in "video_claims" with its sources. They do not change the post's own verdict.`
          : `\n\nThe claims above were read in the post's image, which shows news-like text: rate each of them in "video_claims" with its sources. They are rated on their own and do not change the post's own verdict: rate the post's own text as you would without them. If the post's own text is only an opinion, rate the post "Opinion" and set "post_text_is_opinion" to true.`
        : "";
    const evidence = buildSearchContextBlock(limits) + buildFactCheckBlock(limits) + buildVideoClaimsBlock(limits) + opinionImageNote;
    // Said outright, so a model with nothing to cite does not fall back on its memory
    const noSources = evidence
      ? ""
      : opinionNotSearched
      ? "\n\nSOURCES: No web search was run: the post's text was judged to be only an opinion, with no claims in its media to check, so there is nothing to cite. If the text is only a view, rate it \"Opinion\" and say in \"takeaway\" that it is a view, not a factual claim. If it does assert a checkable fact, rate it \"Unverified\" and say that no search was run."
      : "\n\nSOURCES: No sources were retrieved for this request. There is nothing to cite.";
    return (
      prompt + evidence + noSources + (limits.compact ? automatedSignalsCompact : automatedSignalsBlock) + (output.shorter ? SHORTER_OUTPUT_SPEC : "") + replyLanguageLine(Boolean(output.hindiTakeawayOnly))
    );
  };

  // A fact-checker's page among the pages Lens matched (redirect links unwrapped, see
  // unwrapRedirect), whose title names the event and its media (the same title gate as the media
  // search's pages) and that no search returned: one search of that fact-checker's site with the
  // match's title, at most LENS_FACT_CHECK_LOOKUPS_MAX. Lens's matches are loose, so a page that
  // comes back can only show the same-clip warning, with LENS_MATCH_NOTE, and never changes the
  // verdict (see sameClipRule); it is not a source. One that does not come back is listed under
  // "Other fact-checks", not read.
  const isFactCheckerPage = (url: string) => classifySourceType(url) === "fact-checker";
  const lensFactCheckPages = lensFactCheckLookups(
    (reverseImage?.pages ?? []).map((p) => ({ ...p, link: unwrapRedirect(p.link) })),
    [...liveSources, ...mediaFactCheckHeld].map((r: any) => String(r.url ?? "")),
    isFactCheckerPage,
    (title) => titleNamesEventMedia({ title }, eventTerms, eventActionWords)
  );
  const lensWarningChecks: Array<Omit<MediaFactCheck, "number">> = [];
  for (const page of lensFactCheckPages) {
    const site = siteKey(page.link);
    const query = lensTitleQuery(page.title);
    const results = query && deadline - Date.now() > 2_000 ? await runTavilySiteSearch(query, site, deadline - Date.now()) : [];
    const found = lensPageReturned(results, page.link, isFactCheckerPage);
    const rating = found ? mediaFactCheckRating(`${found.title ?? ""} ${found.snippet ?? ""}`) : null;
    if (found && rating) {
      lensWarningChecks.push({ url: found.url, title: found.title ?? page.title ?? null, publisher: found.publisher ?? site, rating, tie: null, warning_only: true, note: LENS_MATCH_NOTE });
      console.log(`[Search] Fact-checker's page ${found.url}, matched by Google Lens and returned by a search of ${site}, rates the media ${rating}: it can show the same-clip warning only.`);
      continue;
    }
    otherMediaFactChecks.push({
      publisher: site,
      publisher_site: site,
      title: found?.title ?? page.title ?? null,
      url: found?.url ?? page.link,
      textual_rating: rating,
      review_date: null,
      claim_text: null,
      claimant: null,
      claim_date: null,
      language: null,
      found_by: "reverse_image_search",
      note: found ? LENS_MATCH_NOTE : LENS_FACT_CHECK_NOT_READ,
    });
    console.log(
      `[Search] Fact-checker's page ${page.link} (matched by Google Lens) listed under "Other fact-checks": ${
        found ? "a search of its site returned it, but it rates no media" : query ? `a search of ${site} did not return it, so it was not read` : "Lens gave it no title to search for"
      }.`
    );
  }

  // The held pages (about another event, or dated well before the post) go to "Other fact-checks"
  for (const r of mediaFactCheckHeld) {
    otherMediaFactChecks.push({
      publisher: r.publisher ?? null,
      publisher_site: r.domain ?? null,
      title: r.title ?? null,
      url: r.url,
      textual_rating: mediaFactCheckRating(`${r.title ?? ""} ${r.snippet ?? ""}`),
      review_date: r.date ?? null,
      claim_text: null,
      claimant: null,
      claim_date: null,
      language: null,
    });
  }
  // The fact-checks the media search added, each with how it is tied to this post, if it is (see sameClipTie)
  const mediaFactChecks: Array<Omit<MediaFactCheck, "number">> = mediaFactCheckAdded.map((r: any) => {
    const text = `${r.title ?? ""} ${r.snippet ?? ""} ${r.page_excerpt ?? ""}`;
    return {
      url: r.url,
      title: r.title ?? null,
      publisher: r.publisher ?? null,
      rating: mediaFactCheckRating(text),
      tie: sameClipTie({ url: r.url, text, page_media_ids: r.page_media_ids }, { url: unfurled?.canonicalUrl ?? null, postId: ownPostId, handle: unfurled?.authorHandle ?? null }),
    };
  });
  mediaFactChecks.push(...lensWarningChecks);
  for (const fc of mediaFactChecks) {
    console.log(`[Evidence] Media fact-check ${fc.url}: rating ${fc.rating ?? "none read"}, ${fc.tie === "names_post" ? "names this post" : "not tied to this post"}${fc.warning_only ? " (matched by Google Lens: the warning only, never the verdict)" : ""}.`);
  }

  // What every response for this request reports, whichever tier answers
  const requestExtras = {
    claimText: cleanClaim,
    hasClaimText: hasClaimsToCheck,
    // The post's own text, or what the user typed; "" for a file sent with no text
    ownText: unfurled?.verbatimContent ?? userText,
    mediaProbe,
    fileTags,
    uploadedVideoThumbnail,
    imageMetadata,
    factCheckLookup,
    searchStatus,
    searchQueries,
    postImageChange,
    // How many images the post has (up to POST_IMAGES_MAX), for the report's note on what each check saw
    postImagesInPost: postImageUrl && postImageUrl === unfurled?.postImageUrl ? Math.max(1, unfurled.postImageUrls?.length ?? 1) : postImageUrl ? 1 : 0,
    postImageIsVideoThumbnail: Boolean(youTubeThumbnail && postImageUrl === youTubeThumbnail),
    modelFrameTimes,
    visualNotes,
    videoSpeech,
    reverseImage,
    mediaFactChecks,
    mediaFactCheckNoun,
    otherMediaFactChecks,
    // An uploaded video sent with a claim presents the video as the post's media does
    postPresentsMedia: (isSocialPost && postHasMedia) || (isUploadedVideo && Boolean(userText)),
    // Who speaks in a video is checked for linked and uploaded videos alike
    mediaIsVideo: Boolean((isSocialPost && unfurled?.isVideo) || isUploadedVideo),
  };
  // Whether a numbered source can tie the post's media to the event (see canTieMedia): judged on
  // its text (title, snippet and any read page), its type and the relevance check
  const tieCheck = (text: string, isFactChecker: boolean, asResult: { id?: unknown; url?: unknown; title?: unknown; snippet?: unknown; page_media_ids?: string[] }) =>
    canTieMedia({
      text,
      isFactChecker,
      passesRelevance: relevance ? relevantResult(asResult, relevance) : aboutClaimWithoutAnchors(text, searchedClaim),
      namesAccount: namesAccount(text, unfurled?.authorHandle),
      isAboutPostItself: aboutPostItself(text, asResult),
    });
  const evidenceGivenWith = (limits: EvidenceLimits) => {
    const { search, factChecks, firstFactCheckNumber, ratedClaims } = numberedEvidence(limits);
    return {
      search_results: search.length,
      fact_checks: factChecks.length,
      snippet_chars: limits.snippetChars,
      // How many of the video's claims, most important first, this tier was asked to rate
      video_claims_rated: ratedClaims,
      // What the model was shown of each numbered source (see shownSourceText)
      given_texts: Object.fromEntries([
        ...search.map((src, i) => [i + 1, shownSourceText(src, limits).text]),
        ...factChecks.map((fc, i) => [firstFactCheckNumber + i, `${fc.title ?? ""} ${fc.claim_text ?? ""} ${fc.textual_rating ?? ""}`]),
      ]) as Record<number, string>,
      // Every usable source found, whether or not this tier was given it
      usable_found:
        liveSources.filter((src) => sourceTypeOf(src) !== "social media").length +
        [...factCheckLookup.items, ...videoFactChecks].filter((fc) => classifySourceType(fc.url, true) !== "social media").length,
      // Each numbered source's text, for the server's own checks; not sent in the response
      source_texts: Object.fromEntries([
        ...search.map((src, i) => [i + 1, `${src.title ?? ""} ${src.snippet ?? ""} ${src.page_excerpt ?? ""}`]),
        ...factChecks.map((fc, i) => [firstFactCheckNumber + i, `${fc.title ?? ""} ${fc.claim_text ?? ""} ${fc.claimant ?? ""}`]),
      ]) as Record<number, string>,
      // What each [n] in the model's answer refers to
      citations: [
        ...search.map((src, i) => ({
          number: i + 1,
          kind: "search",
          url: src.url,
          publisher: src.publisher,
          title: src.title ?? null,
          source_type: sourceTypeOf(src),
          can_tie_media: tieCheck(`${src.title ?? ""} ${src.snippet ?? ""} ${src.page_excerpt ?? ""}`, sourceTypeOf(src) === "fact-checker", src),
          about_post_itself: aboutPostItself(`${src.title ?? ""} ${src.snippet ?? ""} ${src.page_excerpt ?? ""}`, src),
          tied_to_post: tiedToPost(`${src.title ?? ""} ${src.snippet ?? ""} ${src.page_excerpt ?? ""}`, src, sourceTypeOf(src) === "fact-checker"),
          media_rating: mediaRatingOf({ isFactChecker: sourceTypeOf(src) === "fact-checker", text: `${src.title ?? ""} ${src.snippet ?? ""} ${src.page_excerpt ?? ""}` }),
          about_media: aboutMediaPage({
            isFactChecker: sourceTypeOf(src) === "fact-checker",
            onListedFactChecker: onListedFactChecker(src.url),
            text: `${src.title ?? ""} ${src.snippet ?? ""} ${src.page_excerpt ?? ""}`,
            titleOrDescription: `${src.title ?? ""} ${src.snippet ?? ""}`,
          }),
          // How much of it the model saw (see shownSourceText)
          seen_chars: shownSourceText(src, limits).seen,
          trimmed: shownSourceText(src, limits).trimmed,
          date: typeof src.date === "string" && src.date.trim() ? src.date : null,
          // Found by a video topic group's search (tagged with its claims), or the article shown on screen at a claim
          ...(src.video_claims ? { video_claims: src.video_claims } : {}),
          ...(src.shown_article_for ? { shown_article_for: src.shown_article_for } : {}),
        })),
        ...factChecks.map((fc, i) => {
          // A published fact-check is judged on its title and the claim it reviewed
          const asResult = { url: fc.url, title: fc.title ?? "", snippet: `${fc.claim_text ?? ""} ${fc.textual_rating ?? ""}` };
          const text = `${asResult.title} ${asResult.snippet}`;
          return {
            number: firstFactCheckNumber + i,
            kind: "fact_check",
            url: fc.url,
            publisher: fc.publisher,
            title: fc.title,
            source_type: classifySourceType(fc.url, true),
            can_tie_media: tieCheck(text, true, asResult),
            about_post_itself: aboutPostItself(text, asResult),
            tied_to_post: tiedToPost(text, asResult, classifySourceType(fc.url, true) === "fact-checker"),
            media_rating: mediaRatingOf({ isFactChecker: true, text }),
            about_media: aboutMediaPage({ isFactChecker: true, onListedFactChecker: onListedFactChecker(fc.url), text, titleOrDescription: text }),
            date: fc.review_date ?? null,
            // Found by these video claims' own lookups
            ...((fc as any).video_claims ? { video_claims: (fc as any).video_claims } : {}),
          };
        }),
      ],
    };
  };

  // Only attach "+ OSINT Search Grounding" to the engine label when a search actually returned sources
  const groundingLabel = liveSources.length > 0 ? " + OSINT Search Grounding" : "";

  // Every LLM call gets min(its tier's per-call timeout, time left before `until`)
  const callTimeout = (perCallMs: number, until: number = deadline) => Math.min(perCallMs, until - Date.now());
  // Nothing is left once the check's overall deadline has passed (see server/checkDeadline.ts)
  const budgetLeft = () => (checkAborted() ? 0 : deadline - Date.now());

  // A backup tier's Supported, Contradicted and Misleading claims, checked part by part (see
  // server/backupCheck.ts): one verify call to another backup model lists each claim's parts with
  // quotes from the numbered sources the answer saw, and the code checks them. The claims that
  // fail are made Unverified in the answer; the overall verdict follows in
  // formatVerificationResponse. null when nothing in the answer has one of those verdicts.
  const checkBackupAnswer = async (
    tier: string,
    answered: { provider: "groq" | "openrouter"; model: string },
    parsed: any,
    given: { given_texts?: Record<number, string>; source_texts?: Record<number, string>; citations: Citation[]; video_claims_rated?: number }
  ): Promise<BackupCheckResult | null> => {
    const claims = checkedClaims(parsed, cleanClaim, (id) => speechForQuery?.claims.find((c) => c.id === id)?.claim ?? null);
    if (claims.length === 0) return null;
    const sourceTexts = (n: number) => {
      const citation = given.citations.find((c) => c.number === n);
      if (!citation) return [];
      return [given.given_texts?.[n], given.source_texts?.[n], citation.title].filter((t): t is string => typeof t === "string" && t.trim() !== "");
    };
    const sources: VerifySource[] = given.citations.map((c) => ({ n: c.number, label: c.publisher, text: given.given_texts?.[c.number] ?? "" }));
    const verify = await verifyCheckedClaims(claims, sources, answered, (given.video_claims_rated ?? 0) > 0, deadline);
    // The time-match rule, when it applies to the post (see server/timeMatch.ts): a source quoted
    // for a claim must be about the post's time
    const post = timeMatchPostDay(unfurled?.publishedDate ?? null, new Date());
    const time: BackupTimeCheck | null = post
      ? {
          postDay: post.day,
          sameTime: (n) => {
            const c = given.citations.find((x) => x.number === n);
            return c ? sameTimeAs({ date: c.date ?? null, url: c.url, title: c.title, text: sourceTexts(n).join(" ") }, post.day).same : false;
          },
        }
      : null;
    const prepared = prepareCheck(claims, verify.parts, sourceTexts, given.citations.map((c) => c.number));
    const result = finishCheck(tier, answered.model, prepared, verify.outcome, time);
    for (const line of describeParts(result, prepared)) console.log(line);
    for (const row of result.claims) console.log(describeCheck(result, row));
    applyBackupCheck(parsed, result);
    return result;
  };

  const logOutcome = (outcome: string) =>
    console.info(
      `[Cascade] Finished in ${((Date.now() - startTime) / 1000).toFixed(2)}s (budget ${VERIFY_BUDGET_MS / 1000}s): ${outcome}`
    );

  // Evidence rule: a text claim with no retrieved source and no published fact-check is not
  // sent to a model at all, because the only thing a model could answer from is its memory.
  // A request with an uploaded file is exempt: the model may still be shown the file.
  // An opinion post that was not searched on purpose still goes to the model, which rates it, and
  // so does one whose image's claims were searched and found nothing: the post is still rated
  // Opinion, and a claim with no source is shown as Unverified (see applyVideoClaimAnswers)
  const opinionImageClaimsSearched = Boolean(postImageSpeech && postImageSpeech.claims.length > 0);
  if (!mediaBuffer && liveSources.length === 0 && factCheckLookup.items.length === 0 && !opinionNotSearched && !opinionImageClaimsSearched) {
    const describeSearch: Record<WebSearchStatus, string> = {
      ok: "returned results",
      no_results: "ran and returned nothing",
      not_configured: "is not configured (no Tavily or SerpAPI key)",
      skipped_no_claim_text: "was not run because the request had no claim text or post text",
      limit_reached: `was not run: ${SEARCH_LIMIT_USED_UP} (Tavily and SerpAPI)`,
      skipped_opinion: "was not run because the post's text is only an opinion and has no video claims to check",
    };
    const describeFactCheck: Record<FactCheckLookup["status"], string> = {
      found: "found entries",
      none_found: "found no published fact-check",
      not_configured: "is not configured",
      skipped_no_claim_text: "was not run because the request had no claim text or post text",
      error: `failed${factCheckLookup.error ? ` (${factCheckLookup.error})` : ""}`,
      not_run: "did not run",
    };
    const why = `Web search ${describeSearch[searchStatus]}. The Fact Check API ${describeFactCheck[factCheckLookup.status]}.`;
    console.warn(`[Evidence] No evidence retrieved; skipping every model tier. ${why}`);
    logOutcome("no evidence retrieved, no model called");

    // A post that could not be read, sent with nothing else to check: there is no claim, so
    // there is no verdict. The response says the post could not be read, and why.
    if (unfurled?.unavailable && !userText) {
      const reason = `This post could not be read. ${unfurled.unavailable}`;
      const nothing = "Nothing was checked: there is no post text to check, so no search was run and no model was asked.";
      return formatVerificationResponse(
        fingerprint,
        {
          overall_verdict: {
            verdict_label: "Unverified",
            scope: unfurled.canonicalUrl,
            what_is_confirmed: "Nothing. The post could not be read.",
            what_is_disputed_or_needs_context: reason,
            what_remains_unknown: "What the post said, and whether it is true.",
            takeaway: "This post could not be read, so it was not checked.",
          },
          scores: {
            claim_support_percent: null,
            evidence_quality_percent: null,
            source_independence_percent: null,
            overall_confidence_percent: null,
            confidence_rationale: "Not scored: the post could not be read.",
          },
          key_points: [reason, nothing],
          context_limitations_significance: { limitations: nothing },
          atomic_claims: [],
        },
        [],
        "No model called (the post could not be read)",
        Number(((Date.now() - startTime) / 1000).toFixed(2)),
        isMedia,
        unfurled,
        mediaBuffer,
        mediaMime,
        fileName,
        forensicsTelemetry,
        { ...requestExtras, isFallback: true, fallbackReason: "post_unavailable" }
      );
    }

    // The same message in Hindi, for a claim written in Devanagari
    const searchInHindi: Record<WebSearchStatus, string> = {
      ok: "वेब खोज में नतीजे मिले।",
      no_results: "वेब खोज की गई, पर कोई नतीजा नहीं मिला।",
      not_configured: "वेब खोज सेट नहीं है (Tavily या SerpAPI की कोई API key नहीं है)।",
      skipped_no_claim_text: "वेब खोज नहीं की गई, क्योंकि अनुरोध में दावे या पोस्ट का कोई पाठ नहीं था।",
      limit_reached: `वेब खोज नहीं की गई: इस महीने की खोज सीमा पूरी हो चुकी है (${SEARCH_LIMIT_USED_UP})।`,
      skipped_opinion: "वेब खोज नहीं की गई, क्योंकि पोस्ट का पाठ केवल एक राय है और उसके वीडियो में जाँचने लायक कोई दावा नहीं है।",
    };
    const factCheckInHindi: Record<FactCheckLookup["status"], string> = {
      found: "Fact Check API में प्रविष्टियाँ मिलीं।",
      none_found: "Fact Check API में कोई प्रकाशित फ़ैक्ट-चेक नहीं मिला।",
      not_configured: "Fact Check API सेट नहीं है।",
      skipped_no_claim_text: "Fact Check API में खोज नहीं की गई, क्योंकि अनुरोध में दावे या पोस्ट का कोई पाठ नहीं था।",
      error: `Fact Check API में खोज विफल रही${factCheckLookup.error ? ` (${factCheckLookup.error})` : ""}।`,
      not_run: "Fact Check API में खोज नहीं की गई।",
    };
    const text = replyInHindi
      ? {
          confirmed: "कुछ भी पुष्ट नहीं हुआ। कोई साक्ष्य नहीं मिला, इसलिए किसी मॉडल से पूछा नहीं गया।",
          why: `${searchInHindi[searchStatus]} ${factCheckInHindi[factCheckLookup.status]}`,
          unknown: "दावा सच है या नहीं, यह पता नहीं। इसकी जाँच नहीं हुई।",
          takeaway: "इस दावे के लिए कोई साक्ष्य नहीं मिल सका।",
          rationale: "स्कोर नहीं दिया गया: कोई साक्ष्य नहीं मिला, इसलिए किसी मॉडल से पूछा नहीं गया।",
          limitations:
            "यह ऐप केवल वही निष्कर्ष देता है जो खोजकर मिले स्रोतों पर टिका हो। स्रोत न मिलने पर यह किसी मॉडल से उसकी याददाश्त के आधार पर जवाब नहीं माँगता।",
        }
      : {
          confirmed: "Nothing was confirmed. No evidence was retrieved, so no model was asked.",
          why,
          unknown: "Whether the claim is true. It was not assessed.",
          takeaway: "No evidence could be retrieved for this claim.",
          rationale: "Not scored: no evidence was retrieved, so no model was asked.",
          limitations: "This app only gives a verdict that rests on retrieved sources. With none, it does not ask a model to answer from memory.",
        };
    return formatVerificationResponse(
      fingerprint,
      {
        overall_verdict: {
          verdict_label: "Unverified",
          scope: cleanClaim.slice(0, 160),
          what_is_confirmed: text.confirmed,
          what_is_disputed_or_needs_context: text.why,
          what_remains_unknown: text.unknown,
          takeaway: text.takeaway,
        },
        scores: {
          claim_support_percent: null,
          evidence_quality_percent: null,
          source_independence_percent: null,
          overall_confidence_percent: null,
          confidence_rationale: text.rationale,
        },
        key_points: [text.takeaway, text.why],
        context_limitations_significance: {
          limitations: text.limitations,
        },
        atomic_claims: [],
      },
      [],
      "No model called (no evidence retrieved)",
      Number(((Date.now() - startTime) / 1000).toFixed(2)),
      isMedia,
      unfurled,
      mediaBuffer,
      mediaMime,
      fileName,
      forensicsTelemetry,
      { ...requestExtras, isFallback: true, fallbackReason: "no_evidence" }
    );
  }

  // An uploaded file with no claim text: only a model that is sent the file can add anything.
  // Groq never is, and OpenRouter only sends images, to its vision models.
  const mediaOnly = Boolean(mediaBuffer) && !hasClaimsToCheck;
  const openrouterVisionModels =
    mediaOnly && openrouterPool.hasKeys() && mediaMime?.startsWith("image/") ? OPENROUTER_MODELS.filter((m) => m.vision) : [];

  if (FORCE_TIER > 1) {
    console.warn(`[Cascade] FORCE_TIER=${FORCE_TIER}: skipping the tier(s) before Tier ${FORCE_TIER} (testing switch).`);
  }
  // Eval switch: only this Gemini model may answer, and Groq and OpenRouter are not asked (see server/evalGeminiModel.ts)
  const forcedGemini = forcedGeminiModel();
  const tier1Models = answeringGeminiModels(GEMINI_MODELS, forcedGemini);
  if (forcedGemini) console.warn(`[Cascade] Eval switch: only ${forcedGemini} may answer; Groq and OpenRouter are not asked.`);

  // --------------------------------------------------------------------------
  // TIER 1: GOOGLE GEMINI
  // Model first: each model is tried on every key before the next model (see runTier).
  // --------------------------------------------------------------------------
  if (geminiPool.hasKeys() && FORCE_TIER <= 1) {
    // What Gemini is actually sent: the uploaded file, else frames sampled from a linked video
    const geminiMediaInput: ModelMediaInput =
      mediaBuffer && mediaMime ? "uploaded_file" : modelFrames.length > 0 ? "sampled_frame" : postImage ? "post_image" : "none";
    const geminiPrompt = buildUserPrompt(geminiMediaInput, DEFAULT_EVIDENCE_LIMITS, { postImagesSent: 1 + postExtraImages.length });
    if (LOG_MODEL_PROMPTS) console.info(`[Cascade] Prompt for Tier 1 Gemini (user part, ${geminiPrompt.length} chars): ${geminiPrompt.replace(/\s+/g, " ")}`);
    console.info(
      `[Tier 1: Gemini] Prompt size: ${GEMINI_ANSWER_PROMPT.length + geminiPrompt.length} chars (~${estimateTokens(GEMINI_ANSWER_PROMPT + geminiPrompt)} tokens, system + user)`
    );
    // Gemini may use at most half of the total budget, so the later tiers always get a turn.
    // A media-only request has no later text tier to save time for, so Gemini may use all of
    // it. OpenRouter's vision models are tried only with whatever time Gemini leaves.
    const tier1Deadline = mediaOnly ? deadline : Math.min(deadline, Date.now() + Math.floor(VERIFY_BUDGET_MS / 2));

    // Media in the request (the uploaded file, video frames or the post's image): each call is allowed longer
    const geminiSendsMedia = geminiMediaInput !== "none";
    const geminiCallTimeoutMs = geminiSendsMedia ? GEMINI_MEDIA_CALL_TIMEOUT_MS : GEMINI_CALL_TIMEOUT_MS;
    const sentMedia: Record<ModelMediaInput, string> = {
      uploaded_file: "the uploaded file",
      sampled_frame: `${modelFrames.length} video frame(s)`,
      post_image: "the post's image",
      none: "no media",
    };
    console.info(`[Tier 1: Gemini] Per-call timeout: ${geminiCallTimeoutMs / 1000}s (${sentMedia[geminiMediaInput]} attached).`);

    // Contents payload: uploaded media, the frames sampled from a linked video (each after a line
    // saying where it was cut) or the post's image, then the prompt
    const userContents: any[] = [];
    if (mediaBuffer && mediaMime) {
      userContents.push({ inlineData: { mimeType: mediaMime, data: mediaBuffer.toString("base64") } });
    } else if (modelFrames.length > 0) {
      modelFrames.forEach((frame, i) => {
        userContents.push(`Video frame ${i + 1} of ${modelFrames.length}, at ${modelFrameTimes[i]}:`);
        userContents.push({ inlineData: { mimeType: "image/jpeg", data: frame.buffer.toString("base64") } });
      });
    } else if (postImage) {
      const images = [postImage, ...postExtraImages];
      images.forEach((image, i) => {
        if (images.length > 1) userContents.push(`The post's image ${i + 1} of ${images.length}:`);
        userContents.push({ inlineData: { mimeType: image.mime, data: image.buffer.toString("base64") } });
      });
    }
    userContents.push(geminiPrompt);

    const answer = await runTier<string>({
      label: "Tier 1 Gemini",
      provider: "gemini",
      models: tier1Models,
      modelId: (model) => model,
      keys: geminiPool.keys,
      callTimeoutMs: geminiCallTimeoutMs,
      // The models before gemini-3.5-flash-lite leave it GEMINI_LITE_RESERVE_MS of the tier's time
      timeLeft: (model) =>
        callTimeout(
          geminiCallTimeoutMs,
          geminiModelDeadline(
            model,
            tier1Models,
            GEMINI_RELIABLE_MODEL,
            tier1Deadline,
            GEMINI_LITE_RESERVE_MS,
            geminiPool.keys.some((_key, i) => !activeCooldown("gemini", GEMINI_RELIABLE_MODEL, i))
          )
        ),
      callFits: geminiCallFits,
      rateLimitCooldownMs: GEMINI_QUOTA_COOLDOWN_MS,
      overload: { retryDelayMs: GEMINI_OVERLOAD_RETRY_DELAY_MS, firstCooldownMs: GEMINI_OVERLOAD_FIRST_COOLDOWN_MS, timeoutCooldownMs: GEMINI_TIMEOUT_COOLDOWN_MS },
      skipAfterFailureMs: geminiLongSkipMs,
      attempt: async (model, key, timeoutMs, _shorter, signal) => {
        const withSchema = GEMINI_JSON_SCHEMA_MODELS.includes(model);
        try {
          const ai = new GoogleGenAI({ apiKey: key, httpOptions: { timeout: geminiDeadlineMs(timeoutMs) } });
          const response = await ai.models.generateContent({
            model,
            contents: userContents,
            config: {
              systemInstruction: GEMINI_ANSWER_PROMPT,
              temperature: 0.1,
              responseMimeType: "application/json",
              ...(withSchema ? { responseJsonSchema: GEMINI_ANSWER_SCHEMA } : {}),
              // Ends the call when the check's overall deadline passes (see server/checkDeadline.ts)
              // Aborted by the runner's own timer at the call's limit, or at the check's deadline
              abortSignal: signal,
            },
          });
          const text = response.text || "";
          const read = readVerdictJson(text);
          // Token use as Gemini reports it (thinking tokens are counted apart from the answer)
          const usage: any = response.usageMetadata ?? {};
          const finishReason = response.candidates?.[0]?.finishReason;
          const usageNote =
            typeof usage.promptTokenCount === "number"
              ? `(actual usage: ${usage.promptTokenCount} prompt + ${usage.candidatesTokenCount ?? "?"} output tokens` +
                `${typeof usage.thoughtsTokenCount === "number" ? ` + ${usage.thoughtsTokenCount} thinking` : ""}` +
                `${finishReason && finishReason !== "STOP" ? `, finish reason ${finishReason}` : ""}` +
                `${withSchema ? ", response schema" : ""})`
              : undefined;
          if (read.ok) return { kind: "ok", parsed: read.parsed, note: [usageNote, read.repair && `(JSON repaired: ${read.repair})`].filter(Boolean).join(" ") || undefined };
          logRejectedAnswer("Tier 1 Gemini", model, text);
          return { kind: "bad_json", detail: `no usable verdict JSON: ${read.problem}${usageNote ? ` ${usageNote}` : ""}` };
        } catch (err: any) {
          const text = String(err?.message || err);
          const status = Number(err?.status) || Number(text.match(/"code"\s*:\s*(\d{3})/)?.[1]) || 0;
          if (status === 504 && /DEADLINE_EXCEEDED|Deadline expired/i.test(text)) {
            return { kind: "timeout", detail: `timed out after ${(timeoutMs / 1000).toFixed(1)}s (Gemini returned 504 DEADLINE_EXCEEDED)` };
          }
          if (status >= 400) {
            return {
              kind: "http",
              status,
              detail: describeLlmError(err, timeoutMs),
              ...(status === 429 ? { cooldown: geminiRateLimitCooldown(model, err) } : {}),
            };
          }
          return isTimeoutError(err)
            ? { kind: "timeout", detail: describeLlmError(err, timeoutMs) }
            : { kind: "network", detail: describeLlmError(err, timeoutMs) };
        }
      },
    });

    if (answer) {
      const duration = Number(((Date.now() - startTime) / 1000).toFixed(2));
      logOutcome(`answered by Tier 1: Gemini (${answer.model}, key #${answer.keyIdx + 1})`);
      return formatVerificationResponse(
        fingerprint,
        answer.parsed,
        mergeSources(liveSources, sourcesByNumber(answer.parsed.sources, evidenceGivenWith(DEFAULT_EVIDENCE_LIMITS).citations), [...factCheckLookup.items, ...videoFactChecks]),
        `Tier 1: Google Gemini (${answer.model}${groundingLabel})`,
        duration,
        isMedia,
        unfurled,
        mediaBuffer,
        mediaMime,
        fileName,
        forensicsTelemetry,
        { ...requestExtras, evidenceGiven: evidenceGivenWith(DEFAULT_EVIDENCE_LIMITS), modelMediaInput: geminiMediaInput, answeredBy: `Gemini (${answer.model})`, postImagesSent: geminiMediaInput === "post_image" ? 1 + postExtraImages.length : undefined }
      );
    }
    console.warn(`[Tier 1: Gemini] No model answered. Falling through to ${mediaOnly ? "Tier 3 (vision models only)" : "Tier 2"}.`);
  }

  if (mediaOnly && groqPool.hasKeys()) {
    console.info("[Tier 2: Groq] Skipped: the request is an uploaded file with no claim text, and Groq is never sent the file.");
  }

  // --------------------------------------------------------------------------
  // TIER 2: GROQ
  // Model first, same routing as Tier 1.
  // --------------------------------------------------------------------------
  if (groqPool.hasKeys() && FORCE_TIER <= 2 && budgetLeft() > 0 && !mediaOnly && !forcedGemini) {
    // Groq is called with text only, so it never receives uploaded or linked media.
    // Size the prompt to the key's per-minute token limit: use as much evidence as still
    // leaves room for the capped JSON answer.
    // An answer that rates a video's claims gets the compact system prompt (see
    // server/systemPrompt.ts); the room it saves goes to the claims' sources
    const groqRatesVideo = (speechForQuery?.claims.length ?? 0) > 0;
    const groqSystemPrompt = groqRatesVideo ? COMPACT_VIDEO_SYSTEM_PROMPT : FACT_CHECK_SYSTEM_PROMPT;
    let groqPrompt = "";
    let groqPromptTokens = 0;
    let groqEvidence = GROQ_EVIDENCE_STEPS[0];
    let groqStep = 0;
    for (const [i, step] of GROQ_EVIDENCE_STEPS.entries()) {
      groqEvidence = step;
      groqStep = i + 1;
      groqPrompt = buildUserPrompt("none", step, { hindiTakeawayOnly: true, contentLimits: CHECKED_CONTENT_LIMITS_BACKUP });
      groqPromptTokens = estimateTokens(groqSystemPrompt + groqPrompt);
      if (groqPromptTokens + GROQ_MIN_OUTPUT_TOKENS <= GROQ_PROMPT_BUDGET_TOKENS * (1 - GROQ_PROMPT_MARGIN)) break;
    }
    if (LOG_MODEL_PROMPTS) console.info(`[Cascade] Prompt for Tier 2 Groq (user part, ${groqPrompt.length} chars): ${groqPrompt.replace(/\s+/g, " ")}`);
    // Same cap for every Groq model, including gpt-oss, whose reasoning tokens count as output
    const groqLimit = Math.floor(GROQ_PROMPT_BUDGET_TOKENS * (1 - GROQ_PROMPT_MARGIN));
    // A call's output room: what the budget leaves after its prompt, at most GROQ_OUTPUT_CAP_TOKENS
    const outputRoom = (promptTokens: number) => Math.max(GROQ_OUTPUT_FLOOR_TOKENS, Math.min(GROQ_OUTPUT_CAP_TOKENS, groqLimit - promptTokens));
    const groqMaxCompletionTokens = outputRoom(groqPromptTokens);
    const groqFits = groqPromptTokens + GROQ_MIN_OUTPUT_TOKENS <= groqLimit;
    const groqGiven = numberedEvidence(groqEvidence);
    console.info(
      `[Tier 2: Groq] Prompt size: ${groqSystemPrompt.length + groqPrompt.length} chars (~${groqPromptTokens} tokens estimated, of which the ${groqRatesVideo ? "compact " : ""}system prompt ~${estimateTokens(groqSystemPrompt)}), ` +
        `output cap ${groqMaxCompletionTokens}: ~${groqPromptTokens + groqMaxCompletionTokens} of ${groqLimit} (the ${GROQ_PROMPT_BUDGET_TOKENS} budget less ${GROQ_PROMPT_MARGIN * 100}%; limit ${GROQ_TPM_LIMIT} tokens/min). ` +
        `Evidence step ${groqStep} of ${GROQ_EVIDENCE_STEPS.length}: ${groqGiven.search.length} search result(s) at up to ${groqEvidence.snippetChars} chars (${groqEvidence.compact ? `${groqEvidence.compact.sourcesPerClaim} per video claim` : "top results"}), ` +
        `${groqGiven.factChecks.length} fact-check(s), ${Math.min(groqGiven.ratedClaims, speechForQuery?.claims.length ?? 0)} video claim(s) with lines of up to ${groqEvidence.compact?.claimLineChars ?? "all"} chars.` +
        (groqFits ? "" : " WARNING: still over the budget after trimming evidence; the request may be rejected.")
    );

    // A model whose answer does not fit the cap with video claims to rate is not tried for them
    const ratesVideoClaims = Math.min(groqGiven.ratedClaims, speechForQuery?.claims.length ?? 0) > 0;
    const groqModels = ratesVideoClaims ? GROQ_MODELS.filter((m) => !GROQ_MODELS_SHORT_FOR_VIDEO_CLAIMS.includes(m)) : GROQ_MODELS;
    if (groqModels.length < GROQ_MODELS.length) {
      console.info(`[Tier 2: Groq] Skipped for this answer, which rates video claims: ${GROQ_MODELS.filter((m) => !groqModels.includes(m)).join(", ")} (its answers with video claims ran past a 900-token output cap).`);
    }

    // Each Groq model's 429 in this tier, with how long Groq said to wait (see groqRetryWait)
    const groq429 = new Map<string, number | null>();
    const groqTier: TierSpec<string> = {
      label: "Tier 2 Groq",
      provider: "groq",
      models: groqModels,
      modelId: (model) => model,
      keys: groqPool.keys,
      callTimeoutMs: GROQ_CALL_TIMEOUT_MS,
      timeLeft: () => callTimeout(GROQ_CALL_TIMEOUT_MS),
      rateLimitCooldownMs: RATE_LIMIT_COOLDOWN_MS,
      attempt: async (model, key, timeoutMs, shorter, signal) => {
        try {
          // After a cut-off answer: the same evidence, with the shorter output spec added
          const prompt = shorter ? buildUserPrompt("none", groqEvidence, { hindiTakeawayOnly: true, shorter: true, contentLimits: CHECKED_CONTENT_LIMITS_BACKUP }) : groqPrompt;
          const estimated = estimateTokens(groqSystemPrompt + prompt);
          const maxCompletion = outputRoom(estimated);
          console.info(
            `[Tier 2: Groq] Call to ${model}${shorter ? " (shorter output spec)" : ""}: ~${estimated} prompt tokens estimated, output cap ${maxCompletion} ` +
              `(${groqLimit} allowed, the ${GROQ_PROMPT_BUDGET_TOKENS} budget less ${GROQ_PROMPT_MARGIN * 100}%, minus the prompt; at most ${GROQ_OUTPUT_CAP_TOKENS}).`
          );
          const resp = await fetch("https://api.groq.com/openai/v1/chat/completions", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${key}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              model,
              messages: [
                { role: "system", content: groqSystemPrompt },
                { role: "user", content: prompt },
              ],
              temperature: 0.1,
              response_format: { type: "json_object" },
              max_completion_tokens: maxCompletion,
              ...groqReasoningParams(model),
            }),
            signal,
          });

          if (resp.status !== 200) {
            const detail = await describeLlmHttpError(resp);
            if (resp.status === 429) groq429.set(model, groqResetMs(resp.headers, detail));
            // In JSON mode Groq answers 400 when the output is not complete JSON, which is
            // what reaching the output cap in the middle of an answer produces
            if (resp.status === 400 && /failed to generate json|json_validate_failed/i.test(detail)) {
              return { kind: "truncated", detail: `${detail} (max_completion_tokens ${maxCompletion})` };
            }
            return { kind: "http", status: resp.status, detail, retryAfterMs: retryAfterHeaderMs(resp) };
          }
          const body = await resp.json();
          const usage = body.usage || {};
          const usageNote =
            typeof usage.prompt_tokens === "number"
              ? `(actual usage: ${usage.prompt_tokens} prompt + ${usage.completion_tokens ?? "?"} output tokens` +
                `${typeof usage.completion_tokens_details?.reasoning_tokens === "number" ? ` (${usage.completion_tokens_details.reasoning_tokens} of them reasoning)` : ""}` +
                `, finish_reason "${body.choices?.[0]?.finish_reason ?? "not given"}"${shorter ? ", shorter output spec" : ""})`
              : "";
          const content: string = body.choices?.[0]?.message?.content || "";
          // Checked before the answer is parsed: Groq's JSON mode can hand back a cut-off
          // answer as JSON that still parses, with whatever came after the cut missing
          // (seen with finish_reason "length" at a 400-token cap)
          if (body.choices?.[0]?.finish_reason === "length" || jsonEndsEarly(content)) {
            return {
              kind: "truncated",
              detail: `the answer stopped before it was complete (max_completion_tokens ${maxCompletion}) ${usageNote}`.trim(),
            };
          }
          const read = readVerdictJson(content);
          if (read.ok) return { kind: "ok", parsed: read.parsed, note: [usageNote, read.repair && `(JSON repaired: ${read.repair})`].filter(Boolean).join(" ") };
          logRejectedAnswer("Tier 2 Groq", model, content);
          return { kind: "bad_json", detail: `no usable verdict JSON: ${read.problem} ${usageNote}`.trim() };
        } catch (err: any) {
          return isTimeoutError(err)
            ? { kind: "timeout", detail: describeLlmError(err, timeoutMs) }
            : { kind: "network", detail: describeLlmError(err, timeoutMs) };
        }
      },
    };
    let answer = await runTier<string>(groqTier);
    // Every Groq model answered 429, or is cooling down after one: wait once for the soonest reset
    // Groq gave (at most GROQ_RETRY_MAX_WAIT_MS, and only with time left for a call after it), then
    // try the tier once more (see groqRetryWait)
    if (!answer && budgetLeft() > 0) {
      const states = groqModels.map((model) => {
        if (groq429.has(model)) return { model, waitMs: groq429.get(model) ?? null };
        const cooling = groqPool.keys.map((_key, i) => activeCooldown("groq", model, i)).find((c) => c?.reason === "HTTP 429");
        return { model, waitMs: cooling ? cooling.secondsLeft * 1000 : null };
      });
      const wait = groqRetryWait(states, { maxWaitMs: GROQ_RETRY_MAX_WAIT_MS, budgetLeftMs: budgetLeft(), minCallMs: Math.min(GROQ_CALL_TIMEOUT_MS, 15_000) });
      if (wait !== null) {
        console.warn(`[Tier 2: Groq] Every model answered 429 (${states.map((st) => `${st.model} ${((st.waitMs ?? 0) / 1000).toFixed(1)}s`).join(", ")}); waiting ${(wait / 1000).toFixed(1)}s for the soonest reset, then trying once more.`);
        // A little past the reset, so its cooldown has ended
        await new Promise((resolve) => setTimeout(resolve, wait + 250));
        answer = await runTier<string>(groqTier);
      } else if (states.every((st) => st.waitMs !== null)) {
        console.info(`[Tier 2: Groq] Every model answered 429, but the soonest reset (${(Math.min(...states.map((st) => st.waitMs as number)) / 1000).toFixed(1)}s) is past ${GROQ_RETRY_MAX_WAIT_MS / 1000}s or the time budget: no retry.`);
      }
    }

    if (answer) {
      const duration = Number(((Date.now() - startTime) / 1000).toFixed(2));
      const backupCheck = await checkBackupAnswer("Tier 2 Groq", { provider: "groq", model: answer.model }, answer.parsed, evidenceGivenWith(groqEvidence));
      logOutcome(`answered by Tier 2: Groq (${answer.model}, key #${answer.keyIdx + 1})`);
      return formatVerificationResponse(
        fingerprint,
        answer.parsed,
        mergeSources(liveSources, sourcesByNumber(answer.parsed.sources, evidenceGivenWith(groqEvidence).citations), [...factCheckLookup.items, ...videoFactChecks]),
        `Tier 2: Groq (${answer.model}${groundingLabel})`,
        duration,
        isMedia,
        unfurled,
        mediaBuffer,
        mediaMime,
        fileName,
        forensicsTelemetry,
        { ...requestExtras, evidenceGiven: evidenceGivenWith(groqEvidence), modelMediaInput: "none", answeredBy: `Groq (${answer.model})`, backupCheck }
      );
    }
    console.warn(
      budgetLeft() > 0
        ? "[Tier 2: Groq] No model answered. Falling through to Tier 3."
        : "[Tier 2: Groq] Time budget ran out."
    );
  }

  // --------------------------------------------------------------------------
  // TIER 3: OPENROUTER
  // Model first, same routing as Tier 1.
  // --------------------------------------------------------------------------
  if (mediaOnly && openrouterPool.hasKeys() && openrouterVisionModels.length === 0) {
    console.info("[Tier 3: OpenRouter] Skipped: no model here can be sent this upload (videos are never sent to OpenRouter).");
  }
  if (openrouterPool.hasKeys() && budgetLeft() > 0 && (!mediaOnly || openrouterVisionModels.length > 0) && !forcedGemini) {
    // An uploaded image, or else the post's image, goes to vision models only; video uploads are never sent here
    const openrouterInput = (vision: boolean): ModelMediaInput =>
      !vision ? "none" : mediaBuffer && mediaMime?.startsWith("image/") ? "uploaded_file" : postImage ? "post_image" : "none";

    const answer = await runTier<{ id: string; vision: boolean }>({
      label: "Tier 3 OpenRouter",
      provider: "openrouter",
      // With no claim text a text-only model has nothing to assess, so only vision models are tried
      models: mediaOnly ? openrouterVisionModels : OPENROUTER_MODELS,
      modelId: (model) => model.id,
      keys: openrouterPool.keys,
      callTimeoutMs: OPENROUTER_CALL_TIMEOUT_MS,
      timeLeft: () => callTimeout(OPENROUTER_CALL_TIMEOUT_MS),
      rateLimitCooldownMs: RATE_LIMIT_COOLDOWN_MS,
      attempt: async (model, key, timeoutMs, _shorter, signal) => {
        const mediaInput = openrouterInput(model.vision);
        const prompt = buildUserPrompt(mediaInput, DEFAULT_EVIDENCE_LIMITS, { contentLimits: CHECKED_CONTENT_LIMITS_BACKUP });
        // Support multimodal image verification in OpenRouter
        const image =
          mediaInput === "uploaded_file" && mediaBuffer
            ? { mime: mediaMime, buffer: mediaBuffer }
            : mediaInput === "post_image" && postImage
            ? { mime: postImage.mime, buffer: postImage.buffer }
            : null;
        const userMessageContent: any = image
          ? [
              { type: "text", text: prompt },
              { type: "image_url", image_url: { url: `data:${image.mime};base64,${image.buffer.toString("base64")}` } },
            ]
          : prompt;
        try {
          const resp = await fetch("https://openrouter.ai/api/v1/chat/completions", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${key}`,
              "Content-Type": "application/json",
              "HTTP-Referer": "http://localhost:3000",
              "X-Title": "Truth Weaver OSINT",
            },
            body: JSON.stringify({
              model: model.id,
              messages: [
                { role: "system", content: FACT_CHECK_SYSTEM_PROMPT },
                { role: "user", content: userMessageContent },
              ],
              temperature: 0.1,
              // Without a cap OpenRouter prices the request at the model's full output limit
              // and answers 402 when the key's credit does not cover that
              max_tokens: OPENROUTER_MAX_OUTPUT_TOKENS,
            }),
            signal,
          });

          if (resp.status !== 200) {
            return { kind: "http", status: resp.status, detail: await describeLlmHttpError(resp), retryAfterMs: retryAfterHeaderMs(resp) };
          }
          const body = await resp.json();
          // OpenRouter can report an upstream provider failure inside a 200 response
          if (body?.error) {
            const upstream = Number(body.error.code) || 502;
            return { kind: "http", status: upstream, detail: `HTTP ${upstream}: ${clipText(body.error.message ?? "upstream error", 200)}` };
          }
          const usage = body.usage || {};
          const usageNote =
            typeof usage.prompt_tokens === "number"
              ? `(actual usage: ${usage.prompt_tokens} prompt + ${usage.completion_tokens ?? "?"} output tokens)`
              : "";
          const content: string = body.choices?.[0]?.message?.content || "";
          const read = readVerdictJson(content);
          if (read.ok) return { kind: "ok", parsed: read.parsed, meta: mediaInput, note: [usageNote, read.repair && `(JSON repaired: ${read.repair})`].filter(Boolean).join(" ") };
          logRejectedAnswer("Tier 3 OpenRouter", model.id, content);
          return { kind: "bad_json", detail: `no usable verdict JSON: ${read.problem} ${usageNote}`.trim() };
        } catch (err: any) {
          return isTimeoutError(err)
            ? { kind: "timeout", detail: describeLlmError(err, timeoutMs) }
            : { kind: "network", detail: describeLlmError(err, timeoutMs) };
        }
      },
    });

    if (answer) {
      const duration = Number(((Date.now() - startTime) / 1000).toFixed(2));
      const backupCheck = await checkBackupAnswer("Tier 3 OpenRouter", { provider: "openrouter", model: answer.model.id }, answer.parsed, evidenceGivenWith(DEFAULT_EVIDENCE_LIMITS));
      logOutcome(`answered by Tier 3: OpenRouter (${answer.model.id}, key #${answer.keyIdx + 1})`);
      return formatVerificationResponse(
        fingerprint,
        answer.parsed,
        mergeSources(liveSources, sourcesByNumber(answer.parsed.sources, evidenceGivenWith(DEFAULT_EVIDENCE_LIMITS).citations), [...factCheckLookup.items, ...videoFactChecks]),
        `Tier 3: OpenRouter (${answer.model.id}${groundingLabel})`,
        duration,
        isMedia,
        unfurled,
        mediaBuffer,
        mediaMime,
        fileName,
        forensicsTelemetry,
        { ...requestExtras, evidenceGiven: evidenceGivenWith(DEFAULT_EVIDENCE_LIMITS), modelMediaInput: answer.meta as ModelMediaInput, answeredBy: `OpenRouter (${answer.model.id})`, backupCheck }
      );
    }
    console.warn(
      budgetLeft() > 0
        ? "[Tier 3: OpenRouter] No model answered. Falling through to Tier 4."
        : "[Tier 3: OpenRouter] Time budget ran out."
    );
  }

  // --------------------------------------------------------------------------
  // TIER 4: FALLBACK (no model answered)
  // Returns an explicit non-answer. Nothing here is a finding: scores stay null,
  // no source is invented, and the response is flagged with is_fallback.
  // --------------------------------------------------------------------------
  const duration = Number(((Date.now() - startTime) / 1000).toFixed(2));
  const budgetExhausted = Date.now() >= deadline;
  const noProvidersConfigured = !geminiPool.hasKeys() && !groqPool.hasKeys() && !openrouterPool.hasKeys();
  const fallbackReason = mediaOnly
    ? "vision_models_unavailable"
    : noProvidersConfigured
    ? "no_providers_configured"
    : budgetExhausted
    ? "timeout"
    : "all_providers_failed";
  console.warn(
    noProvidersConfigured
      ? "[Tier 4] No LLM API keys are configured. Returning the fallback response."
      : budgetExhausted
      ? `[Tier 4] Time budget of ${VERIFY_BUDGET_MS / 1000}s ran out. Returning the fallback response.`
      : "[Tier 4] All online tiers exhausted. Returning the fallback response."
  );
  logOutcome(`${fallbackReason}, answered by Tier 4 (fallback, no model)`);

  const whyNoAnswer = noProvidersConfigured
    ? "No verification model is configured on this server (no Gemini, Groq, or OpenRouter API key)."
    : budgetExhausted
    ? `No verification model answered within the ${VERIFY_BUDGET_MS / 1000}s time budget.`
    : "Every configured verification model failed or was rate-limited.";

  // Media-only request: the sensor readings and file facts are still the result. Only the
  // model's description of the media is missing, and the response says so.
  if (mediaOnly) {
    const unavailable = "AI description unavailable (vision models did not respond)";
    const visionConfigured = geminiPool.hasKeys() || (openrouterPool.hasKeys() && Boolean(mediaMime?.startsWith("image/")));
    const whyNoDescription = !visionConfigured
      ? "No vision model is configured on this server for this kind of file."
      : budgetExhausted
      ? `No vision model answered within the ${VERIFY_BUDGET_MS / 1000}s time budget.`
      : "Every vision model that was tried failed or was rate-limited.";
    return formatVerificationResponse(
      fingerprint,
      {
        overall_verdict: {
          verdict_label: "Unverified",
          scope: cleanClaim.slice(0, 160),
          what_is_confirmed: unavailable,
          what_is_disputed_or_needs_context: whyNoDescription,
          what_remains_unknown: "What the media shows. No model described it.",
          takeaway: `${unavailable}. ${whyNoDescription}`,
        },
        scores: {
          claim_support_percent: null,
          evidence_quality_percent: null,
          source_independence_percent: null,
          overall_confidence_percent: null,
          confidence_rationale: "Not scored: no model answered, and there was no claim to score.",
        },
        key_points: [unavailable, whyNoDescription],
        atomic_claims: [],
      },
      [],
      "No model answered (vision models did not respond)",
      duration,
      isMedia,
      unfurled,
      mediaBuffer,
      mediaMime,
      fileName,
      forensicsTelemetry,
      { ...requestExtras, isFallback: true, fallbackReason }
    );
  }

  const fallbackData = {
    overall_verdict: {
      verdict_label: "Unverified",
      scope: cleanClaim.slice(0, 160),
      what_is_confirmed: "Nothing was confirmed. No model assessed this claim.",
      what_is_disputed_or_needs_context: whyNoAnswer,
      what_remains_unknown: "Whether the claim is true. It was not assessed.",
      takeaway: `This claim was not checked. ${whyNoAnswer}`,
    },
    scores: {
      claim_support_percent: null,
      evidence_quality_percent: null,
      source_independence_percent: null,
      overall_confidence_percent: null,
      confidence_rationale: "Not scored: no model assessed this claim.",
    },
    key_points: [
      whyNoAnswer,
      liveSources.length > 0
        ? `${liveSources.length} search result(s) were retrieved but no model analyzed them.`
        : "No search results were retrieved.",
      ...(factCheckLookup.items.length > 0
        ? [`${factCheckLookup.items.length} published fact-check(s) were found but no model analyzed them.`]
        : []),
    ],
    context_limitations_significance: {
      limitations: "This is a fallback response, not a fact-check. No model output is shown here.",
    },
    atomic_claims: [],
  };

  return formatVerificationResponse(
    fingerprint,
    fallbackData,
    liveSources,
    "Tier 4: Fallback (no model answered)",
    duration,
    isMedia,
    unfurled,
    mediaBuffer,
    mediaMime,
    fileName,
    forensicsTelemetry,
    { ...requestExtras, isFallback: true, fallbackReason }
  );
}

// ==============================================================================
// 7. EXPRESS APP SETUP & VITE MIDDLEWARE
// ==============================================================================

// The media proxy fetches from X's media CDN only: video.twimg.com, pbs.twimg.com and the like
function isStreamProxyHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return host === "twimg.com" || host.endsWith(".twimg.com");
}
// The media proxy serves only links this server signed (see server/mediaLinks.ts)
const MEDIA_PROXY_SECRET = mediaProxySecret();
const mediaLinks = createMediaLinkSigner(MEDIA_PROXY_SECRET.secret);
// Longest one proxied response may stream for; a player that needs more asks again with a Range
const STREAM_PROXY_TIMEOUT_MS = envMs("STREAM_PROXY_TIMEOUT_MS", 120_000);
// Largest one proxied response may be
const STREAM_PROXY_MAX_BYTES = envMs("STREAM_PROXY_MAX_BYTES", 200 * 1024 * 1024);
// STREAM_PROXY_DISABLED turns the media proxy off, to save the host's outbound bandwidth: one
// proxied X video can be tens of MB. Results then carry no proxy link, and the page shows the
// video's thumbnail and a link to the post; for an X video also a "Play from X" button, which
// plays the MP4 from video.twimg.com in the viewer's browser (see ExpiredVideoPreview).
const STREAM_PROXY_DISABLED = /^(1|true|yes|on)$/i.test(String(process.env.STREAM_PROXY_DISABLED ?? "").trim());

// The production build loads its own script and stylesheet, Google Fonts, remote images named
// by posts and pages, YouTube and X embeds, and calls this server's API only. Video plays from
// this server (uploads, the media proxy) or, with "Play from X", from X's video host only.
// Inline styles are allowed because React and the motion library set style attributes.
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: blob: https:",
  "media-src 'self' data: blob: https://video.twimg.com",
  "frame-src https://platform.twitter.com https://www.youtube.com https://www.youtube-nocookie.com",
  "connect-src 'self'",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

async function startServer() {
  const app = express();
  const isProduction = process.env.NODE_ENV === "production";
  void removeStaleTempFiles();
  void readTavilyUsage();
  setInterval(() => void readTavilyUsage(), TAVILY_USAGE_REFRESH_MS).unref();
  app.disable("x-powered-by");

  // Behind a hosting proxy, req.ip is the proxy's address unless Express is told to trust it.
  // Off by default: a client could otherwise set X-Forwarded-For and pick its own IP. On
  // Render it is 3 (see server/trustProxy.ts).
  const trustProxy = parseTrustProxy(process.env.TRUST_PROXY);
  app.set("trust proxy", trustProxy);
  console.log(`[Server] trust proxy: ${JSON.stringify(trustProxy)}`);
  for (const warning of [FFMPEG_THREADS_SETTING.warning, HEIC_MAX_DECODE_SETTING.warning, CLAIM_FRAME_LIMIT_SETTING.warning]) {
    if (warning) console.warn(`[Media] ${warning}`);
  }
  console.log(
    `[Media] Upload limit ${UPLOAD_MAX_BYTES / (1024 * 1024)} MB; ffmpeg threads: ${FFMPEG_THREADS || "ffmpeg's choice"}; ` +
      `video frames cut at once: ${VIDEO_FRAME_CONCURRENCY || "all"}; claim frames: ${CLAIM_FRAME_LIMIT}; HEIC decoding: ${
        HEIC_MAX_DECODE_MEGAPIXELS === null ? "any size" : HEIC_MAX_DECODE_MEGAPIXELS === 0 ? "off" : `up to ${HEIC_MAX_DECODE_MEGAPIXELS} MP`
      }.`
  );
  if (STREAM_PROXY_DISABLED) {
    console.log("[StreamProxy] The media proxy is off (STREAM_PROXY_DISABLED): X videos show their thumbnail, a link to the post and a \"Play from X\" button that loads the video from X itself.");
  } else if (MEDIA_PROXY_SECRET.generated) {
    console.warn(
      `[StreamProxy] MEDIA_PROXY_SECRET is not set, so a random secret was made for this run: video links in results stop working when the server restarts (they also expire after ${MEDIA_LINK_TTL_MS / 3600_000} hours).`
    );
  }

  app.use((_req: Request, res: Response, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    // Names this server, so the eval runner can tell its answers from another program's on the same port
    res.setHeader("X-Served-By", "truth-weaver");
    // No referrer leaves the page: a video played from X, images and links carry none. The
    // YouTube and X embeds keep sending the origin, set on each iframe, as their players need it.
    res.setHeader("Referrer-Policy", "no-referrer");
    // Older browsers read X-Frame-Options; newer ones the CSP's frame-ancestors
    res.setHeader("X-Frame-Options", "DENY");
    // Vite's dev server injects inline scripts, so the full policy applies to the production build only
    res.setHeader("Content-Security-Policy", isProduction ? CONTENT_SECURITY_POLICY : "frame-ancestors 'none'");
    next();
  });

  // No JSON response carries a key, whatever an upstream error message contained
  app.use((_req: Request, res: Response, next) => {
    const json = res.json.bind(res);
    res.json = (body?: any) => json(redactJson(body, SECRET_VALUES));
    next();
  });

  // How many addresses X-Forwarded-For holds, logged the first time each count is seen (at most
  // FORWARDED_COUNTS_LOGGED counts), so the TRUST_PROXY value can be checked in the service log
  // after a deploy. No addresses are logged.
  const forwardedCountsSeen = new Set<number>();
  const FORWARDED_COUNTS_LOGGED = 10;
  app.use((req: Request, _res: Response, next) => {
    const count = forwardedForEntries(req.headers["x-forwarded-for"]);
    if (count > 0 && !forwardedCountsSeen.has(count) && forwardedCountsSeen.size < FORWARDED_COUNTS_LOGGED) {
      forwardedCountsSeen.add(count);
      console.log(`[Server] X-Forwarded-For held ${count} address(es) on a request to ${req.path} (trust proxy: ${JSON.stringify(trustProxy)}).`);
    }
    next();
  });

  // Optional access password for a test deployment (ACCESS_USER and ACCESS_PASSWORD, see
  // server/accessAuth.ts). It covers every page, file and API route except the health check.
  let accessConfig: AccessConfig | null;
  try {
    accessConfig = accessConfigFromEnv();
  } catch (e: any) {
    console.error(`[Access] ${e.message}`);
    process.exit(1);
  }
  if (accessConfig) app.use(createAccessGuard(accessConfig));
  console.log(
    accessConfig
      ? `[Access] Access password is on: every page and API route except ${ACCESS_EXEMPT_PATH} asks for it.`
      : "[Access] Access password is off (ACCESS_USER and ACCESS_PASSWORD are not set)."
  );

  // Requests carry a claim and a URL at most (a file comes as multipart, read by multer)
  app.use(express.json({ limit: "64kb" }));
  app.use(express.urlencoded({ extended: false, limit: "64kb" }));

  // Health endpoint for the host's health check and uptime monitors: the status only. It is the
  // one route served without the access password, so it says nothing about the configuration.
  app.get(["/health", "/api/health"], (_req: Request, res: Response) => {
    res.json({ status: "online" });
  });

  // What the page's server status and Engine tab show: whether each service can be used, and
  // the FORCE_TIER testing switch. Behind the access password when it is on. No model lists,
  // key counts or usage figures.
  app.get("/api/engine", (_req: Request, res: Response) => {
    res.json({
      status: "online",
      providers: {
        gemini: geminiPool.hasKeys(),
        groq: groqPool.hasKeys(),
        openrouter: openrouterPool.hasKeys(),
        tavily: tavilyPool.hasKeys(),
        serpapi: serpApiPool.hasKeys(),
      },
      factcheck_configured: Boolean(GOOGLE_FACTCHECK_API_KEY),
      // 0 when the cascade runs normally; 2 or 3 when FORCE_TIER is skipping earlier tiers
      force_tier: FORCE_TIER > 1 ? FORCE_TIER : 0,
      // false when the keys are missing or SIGHTENGINE_DISABLED turns it off
      sightengine_configured: Boolean(SIGHTENGINE_API_USER && SIGHTENGINE_API_SECRET) && !SIGHTENGINE_DISABLED,
      sightengine_turned_off: SIGHTENGINE_DISABLED,
      ffmpeg_available: Boolean(FFMPEG_BIN),
      ffprobe_available: Boolean(FFPROBE_BIN),
      // The largest upload this server accepts (UPLOAD_MAX_MB), so the page checks a file
      // against the same limit before sending it
      upload_max_mb: UPLOAD_MAX_BYTES / (1024 * 1024),
      // This server's Tavily searches this month, the limit for video searches, and what
      // Tavily's own usage endpoint reported at start (null when it was not read)
      tavily_month: { ...tavilyMonth.get(), video_search_limit: TAVILY_VIDEO_SEARCH_MONTHLY_LIMIT, tavily_reported: tavilyReportedUsage },
      // true when the eval runner may record and replay searches (EVAL_TAPES_ENABLED)
      eval_tapes: EVAL_TAPES_ENABLED,
      // Search answers kept for 24 hours (see server/searchCache.ts)
      search_cache: { entries: searchCache.size(), bytes: searchCache.bytes(), ...searchCache.stats() },
    });
  });

  // Media proxy for X (Twitter) videos, which play in the page only when requested with an X
  // Referer. It serves only links this server put in a verification result, signed with an
  // expiry (see server/mediaLinks.ts). It fetches from X's media CDN (*.twimg.com) only, checks
  // every redirect against that list, streams only video, audio and image responses, and caps
  // each response's size and time. It sends no CORS headers and refuses requests from other
  // sites, so only this app's own pages can use it.
  app.get(["/stream-proxy", "/api/stream-proxy"], async (req: Request, res: Response) => {
    if (STREAM_PROXY_DISABLED) {
      return res.status(404).json({ error: "The media proxy is turned off on this server." });
    }
    const rawUrl = req.query.url;
    const site = req.get("sec-fetch-site");
    if (site && site !== "same-origin" && site !== "none") {
      return res.status(403).json({ error: "The media proxy only serves this app's own pages." });
    }
    const link = mediaLinks.verify(rawUrl, req.query.exp, req.query.sig);
    if (link !== "ok") {
      return res.status(403).json({
        error:
          link === "expired"
            ? "This media link has expired. Verify the post again for a fresh link."
            : "The media proxy only serves links issued by this server.",
      });
    }
    let parsed: URL | null = null;
    try {
      parsed = typeof rawUrl === "string" ? new URL(rawUrl) : null;
    } catch {}
    if (!parsed || !/^https?:$/.test(parsed.protocol) || !isStreamProxyHost(parsed.hostname)) {
      return res.status(400).json({ error: "The media proxy only fetches X (twimg.com) media URLs." });
    }
    // Other sites may not embed what this route returns either
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");

    const timeout = AbortSignal.timeout(STREAM_PROXY_TIMEOUT_MS);
    const range = typeof req.headers.range === "string" ? { Range: req.headers.range } : {};
    const get = (url: string, headers: Record<string, string>) =>
      safeFetch(url, {
        method: req.method === "HEAD" ? "HEAD" : "GET",
        headers: { ...headers, ...range, "Accept-Encoding": "identity" },
        signal: timeout,
        maxBytes: STREAM_PROXY_MAX_BYTES,
        allowHost: isStreamProxyHost,
      });

    try {
      // X video URLs often answer 403 when ?tag=<n> is attached, so it is removed first
      const sourceUrl = parsed.toString();
      const targetUrl = /\?tag=\d+/i.test(sourceUrl) ? sourceUrl.replace(/\?tag=\d+/gi, "") : sourceUrl;
      const plainHeaders = { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)", Accept: "*/*" };

      let upstream = await get(targetUrl, {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36",
        Accept: "*/*",
        Referer: "https://x.com/",
        Origin: "https://x.com",
      });
      // A 403 with the X Referer is retried without it
      if (upstream.status === 403) {
        await upstream.body?.cancel().catch(() => {});
        upstream = await get(targetUrl, plainHeaders);
      }
      // If removing ?tag= did not help, the original URL is tried
      if (upstream.status >= 400 && targetUrl !== sourceUrl) {
        await upstream.body?.cancel().catch(() => {});
        upstream = await get(sourceUrl, plainHeaders);
      }

      if (!upstream.ok) {
        await upstream.body?.cancel().catch(() => {});
        return res.status(upstream.status >= 400 ? upstream.status : 502).json({ error: `The media host answered HTTP ${upstream.status}.` });
      }

      // Only media is streamed. A CDN that labels an MP4 as octet-stream gets the type from the URL.
      const declared = (upstream.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
      let contentType = declared;
      if (!/^(video|audio|image)\//.test(declared)) {
        const generic = !declared || declared === "application/octet-stream" || declared === "binary/octet-stream";
        const guessed = /\.webm(\?.*)?$/i.test(sourceUrl) ? "video/webm" : /\.mov(\?.*)?$/i.test(sourceUrl) ? "video/quicktime" : "video/mp4";
        if (!generic || !(/\.(mp4|webm|mov)(\?.*)?$/i.test(sourceUrl) || parsed.hostname === "video.twimg.com")) {
          await upstream.body?.cancel().catch(() => {});
          return res.status(415).json({ error: "The media proxy only streams video, audio and images." });
        }
        contentType = guessed;
      }

      const contentLength = upstream.headers.get("content-length");
      if (Number(contentLength) > STREAM_PROXY_MAX_BYTES) {
        await upstream.body?.cancel().catch(() => {});
        return res.status(413).json({ error: `The media file is larger than ${STREAM_PROXY_MAX_BYTES / (1024 * 1024)} MB.` });
      }

      res.status(upstream.status);
      res.setHeader("Content-Type", contentType);
      res.setHeader("Accept-Ranges", upstream.headers.get("accept-ranges") || "bytes");
      if (contentLength) res.setHeader("Content-Length", contentLength);
      const contentRange = upstream.headers.get("content-range");
      if (contentRange) res.setHeader("Content-Range", contentRange);

      if (req.method === "HEAD" || !upstream.body) return res.end();

      const nodeStream = Readable.fromWeb(upstream.body as any);
      nodeStream.on("error", (streamErr) => {
        console.warn(`[StreamProxy] Stream ended early: ${streamErr.message}`);
        res.destroy();
      });
      // A viewer who stops watching closes the upstream request too
      res.on("close", () => nodeStream.destroy());
      nodeStream.pipe(res);
    } catch (err: any) {
      console.error(`[StreamProxy] Error streaming remote media: ${err?.message || err}`);
      if (!res.headersSent) {
        const blocked = err instanceof BlockedUrlError;
        res.status(blocked ? 400 : 502).json({ error: blocked ? "The media URL is not allowed." : "Failed to stream media asset" });
      } else {
        res.destroy();
      }
    }
  });

  // Verification endpoint (accepts multipart/form-data or json). The rate limiter runs first,
  // before the body is read, so every request counts, including empty and invalid ones.
  const rateLimitConfig = rateLimitConfigFromEnv();
  const verifyRateLimiter = createRateLimiter(rateLimitConfig);
  console.log(
    rateLimitConfig.disabled
      ? "[RateLimit] /api/verify limits are OFF (VERIFY_RATE_LIMITS_DISABLED). Use this for local development only."
      : `[RateLimit] /api/verify limits: ${rateLimitConfig.perMinute} a minute and ${rateLimitConfig.perDay} a day per IP, ${rateLimitConfig.globalPerDay} a day in total.`
  );
  app.post(
    ["/verify", "/api/verify"],
    verifyRateLimiter.middleware,
    (req: Request, res: Response, next) =>
      upload.single("media_file")(req, res, (err: any) => {
        if (!err) return next();
        const tooLarge = err?.code === "LIMIT_FILE_SIZE";
        return res.status(tooLarge ? 413 : 400).json({
          detail: tooLarge
            ? `The file is larger than the ${UPLOAD_MAX_BYTES / (1024 * 1024)} MB limit.`
            : "The upload could not be read. Send one file in the media_file field.",
        });
      }),
    async (req: Request, res: Response) => {
      const requestStart = Date.now();
      try {
        let claimText = req.body?.claim_text || req.body?.claimText || "";
        let targetUrl = req.body?.url || req.body?.targetUrl || "";
        if (typeof claimText !== "string" || typeof targetUrl !== "string") {
          return res.status(400).json({ detail: "claim_text and url must be text." });
        }
        const isMedia = !!req.file;

        // The file's type is read from its first bytes, not its name or the type the browser sent
        if (req.file) {
          const sniffed = sniffMediaType(req.file.buffer);
          if (!sniffed) {
            return res.status(415).json({
              detail: "This file type is not supported. Upload an image (JPEG, PNG, GIF, WebP, HEIC, AVIF, BMP, TIFF), a video (MP4, MOV, WebM, MKV, AVI) or an audio file (MP3, WAV, M4A, AAC, OGG, FLAC, AIFF).",
            });
          }
          // A browser-sent type of the same kind is kept; a missing or mismatched one is replaced
          if (req.file.mimetype?.split("/")[0] !== sniffed.kind) req.file.mimetype = sniffed.mime;
        }

        if (!claimText && !targetUrl && !req.file) {
          return res.status(400).json({
            detail: "Please provide a claim_text, url, or media_file to verify.",
          });
        }

        // An Instagram link is never fetched (see src/lib/instagram.ts). Sent alone, it is
        // refused with the steps to upload the reel instead; sent with a file, the link is
        // taken out and the file is checked.
        const instagramUrl = isInstagramUrl(targetUrl) ? targetUrl : firstInstagramUrl(claimText);
        if (instagramUrl) {
          if (!req.file) {
            console.log("[Unfurl] Instagram link refused without a request to Instagram: the user is asked to upload the reel.");
            return res.status(422).json({ detail: INSTAGRAM_NOTICE, instagram: true, steps: INSTAGRAM_PHONE_STEPS });
          }
          console.log("[Unfurl] Instagram link sent with a file: the link is not fetched, the file is checked.");
          if (isInstagramUrl(targetUrl)) targetUrl = "";
          claimText = withoutInstagramUrls(claimText);
        }

        // An uploaded image whose browser keeps its own copy (it says so) gets back a small
        // thumbnail as its preview, as a video does, not the whole image (see withThumbnailPreview)
        const ownCopy = req.body?.client_has_file === "1" && Boolean(req.file?.mimetype?.startsWith("image/"));
        const send = async <T extends Record<string, any>>(response: T): Promise<T> => {
          if (!ownCopy || !req.file) return response;
          const thumbnail = await frameThumbnailUrl(req.file.buffer);
          const swapped = withThumbnailPreview(response, thumbnail);
          console.log(
            swapped.response === response
              ? `[Response] The uploaded image's preview is sent as it is: ${thumbnail ? "the response has no image preview" : "no thumbnail could be made"}.`
              : `[Response] The browser keeps its own copy of the uploaded image, so its preview is a thumbnail: ${swapped.before} bytes before, ${swapped.after} after.`
          );
          return swapped.response;
        };
        // Sources' preview images are fetched while the request runs and put on its sources at the end
        // The whole check runs under its overall deadline (see server/checkDeadline.ts)
        const verify = () =>
          runWithCheckDeadline(CHECK_DEADLINE_MS, () =>
            withSourceImages(sourceImageDeps, () => verifyClaimCascade(claimText, targetUrl, isMedia, req.file?.buffer, req.file?.mimetype, req.file?.originalname), (line) => console.log(line))
          );
        // The eval runner may ask for this request's searches to be recorded to a tape, or played
        // back from one (see server/evalTape.ts); only with EVAL_TAPES_ENABLED
        const recordTo = EVAL_TAPES_ENABLED ? req.get("x-eval-record") : undefined;
        const replayFrom = EVAL_TAPES_ENABLED ? req.get("x-eval-replay") : undefined;
        // A replay that searches live on a miss, within this many Tavily searches, and saves the
        // tape with the live answers added to x-eval-record (see TapeFill)
        const fillHeader = EVAL_TAPES_ENABLED ? req.get("x-eval-fill-tavily") : undefined;
        const fillTavily = replayFrom && recordTo && fillHeader !== undefined && /^\d+$/.test(fillHeader.trim()) ? Number(fillHeader.trim()) : null;
        // The eval runner may hold the request to one Gemini model (see server/evalGeminiModel.ts)
        const forced = parseForcedGeminiModel(req.get(EVAL_GEMINI_MODEL_HEADER), { enabled: EVAL_TAPES_ENABLED, withTape: Boolean(recordTo || replayFrom), models: GEMINI_MODELS });
        if (forced && "error" in forced) return res.status(400).json({ detail: forced.error });
        const forcedModel = forced && "model" in forced ? forced.model : null;
        if (recordTo || replayFrom) {
          const filling = fillTavily !== null;
          const file = tapePath(process.cwd(), filling ? replayFrom : recordTo ?? replayFrom);
          const saveTo = filling ? tapePath(process.cwd(), recordTo) : file;
          if (!file || !saveTo) return res.status(400).json({ detail: "The tape must be a .json file under eval/results/tapes." });
          const tape: Tape | null = recordTo && !filling ? emptyTape() : readTape(file);
          if (!tape) return res.status(400).json({ detail: `The tape ${replayFrom} could not be read.` });
          const mode = recordTo && !filling ? "record" : "replay";
          // Saved also when the check fails, so a live search is never lost (see runWithTape)
          const run = await runWithTape(mode, tape, () => runWithForcedGeminiModel(forcedModel, verify), fillTavily, (filled) => writeTape(saveTo, filled));
          console.log(
            `[Tape] ${mode === "record" ? `Recorded ${run.calls} call(s) to` : `Replayed ${run.calls} call(s) from`} ${path.relative(process.cwd(), file)}` +
              `${run.approximate.length > 0 ? `; ${run.approximate.length} matched approximately: ${run.approximate.join(" | ")}` : ""}` +
              `${run.misses.length > 0 ? `; ${run.misses.length} not on the tape: ${run.misses.join(" | ")}` : ""}` +
              `${run.fill ? `; ${run.fill.filled.length} answered live and saved to ${path.relative(process.cwd(), saveTo)}${run.fill.refused.length > 0 ? `, ${run.fill.refused.length} refused (Tavily allowance used up): ${run.fill.refused.join(" | ")}` : ""}` : ""}.`
          );
          return res.json({
            ...guardResponseSize(await send(run.value)),
            eval_tape: {
              mode,
              file: path.relative(process.cwd(), saveTo),
              calls: run.calls,
              misses: run.misses,
              approximate: run.approximate,
              ...(run.fill ? { filled: run.fill.filled, refused: run.fill.refused } : {}),
            },
          });
        }
        // The same file sent again with the same text and link within 24 hours gets the result
        // kept for it (see server/resultCache.ts); the file's own preview comes from this upload
        const upload = req.file;
        const uploadDataUrl = upload
          ? uploadedMediaPreview({ isVideo: upload.mimetype.startsWith("video/") || /\.(mp4|mov|webm|avi|mkv)$/i.test(upload.originalname ?? ""), buffer: upload.buffer, mime: upload.mimetype })
          : null;
        const cacheKey = upload
          ? uploadCacheKey({ fileSha256: crypto.createHash("sha256").update(upload.buffer).digest("hex"), mime: upload.mimetype, claimText, url: targetUrl })
          : null;
        if (cacheKey) {
          const kept = resultCache.get(cacheKey, uploadDataUrl);
          if (kept) {
            const checkedAt = new Date(kept.storedAt).toISOString();
            console.log(`[Cache] The same upload and text were checked at ${checkedAt}; the kept result is sent, and nothing is searched or asked again.`);
            // A kept result's Know more id works only while its claim and sources are still kept
            const knowMoreId = kept.result?.data?.know_more_id;
            if (isKnowMoreId(knowMoreId) && !knowMoreStore.get(knowMoreId)) kept.result.data.know_more_id = null;
            return res.json(
              guardResponseSize(
                await send({
                  ...kept.result,
                  result_cache: { hit: true, checked_at: checkedAt, expires_at: new Date(kept.storedAt + RESULT_CACHE_TTL_MS).toISOString() },
                })
              )
            );
          }
        }
        const result = await verify();
        if (cacheKey) {
          const notKept = notCacheableReason(result);
          const stored = !notKept && resultCache.set(cacheKey, result, uploadDataUrl);
          const stats = resultCache.stats();
          console.log(
            `[Cache] Result ${stored ? "kept for 24 hours" : `not kept (${notKept ?? "larger than the cache"})`}; ` +
              `the cache holds ${stats.entries} result(s), ${Math.round(stats.bytes / 1024)} KB.`
          );
        }
        return res.json(guardResponseSize(await send(result)));
      } catch (err: any) {
        // The check's overall deadline passed: a message to try again, never a verdict
        if (err instanceof CheckTooLongError) {
          console.warn(`[Cascade] Stopped: the check's overall deadline of ${err.deadlineMs / 1000}s passed; what was still running was cancelled, and no verdict is returned.`);
          return res.status(504).json({ detail: CHECK_TOO_LONG_MESSAGE, check_too_long: true });
        }
        console.error("[Server Error]", err);
        const safeFallback = formatVerificationResponse(
          crypto.createHash("sha256").update(`err-${Date.now()}`).digest("hex"),
          {
            overall_verdict: {
              verdict_label: "Unverified",
              scope: "System Error Safeguard",
              what_is_confirmed: "Nothing was confirmed. The verification pipeline hit an internal error.",
              what_is_disputed_or_needs_context: "Internal error. The details are in the server log.",
              what_remains_unknown: "Whether the claim is true. It was not assessed.",
              takeaway: "This claim was not checked because of a server error. Please try again.",
            },
            scores: {
              claim_support_percent: null,
              evidence_quality_percent: null,
              source_independence_percent: null,
              overall_confidence_percent: null,
              confidence_rationale: "Not scored: the request failed before any model answered.",
            },
            key_points: ["The verification pipeline hit an internal error before any model answered."],
            atomic_claims: [],
          },
          [],
          "Server error (no model answered)",
          Number(((Date.now() - requestStart) / 1000).toFixed(2)),
          false,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          { isFallback: true, fallbackReason: "server_error" }
        );
        return res.json(safeFallback);
      }
    }
  );

  // "Know more": background points for a checked result, loaded when the reader asks (see
  // loadKnowMore). The body names the result's know_more_id. Its own small per-IP limit; it is
  // never counted against /api/verify's.
  const knowMoreRateLimiter = createRateLimiter(knowMoreRateLimitConfigFromEnv());
  app.post(["/know-more", "/api/know-more"], knowMoreRateLimiter.middleware, async (req: Request, res: Response) => {
    if (!KNOW_MORE_ENABLED) return res.status(404).json({ detail: "Background points are not turned on on this server." });
    const id = req.body?.result_id;
    if (!isKnowMoreId(id)) return res.status(400).json({ detail: "result_id must be the know_more_id of a result." });
    const context = knowMoreStore.get(id);
    if (!context) {
      console.log("[Know more] Asked for a result whose claim and sources are no longer kept.");
      return res.status(410).json({
        detail: `This check's sources are no longer kept: they are kept for ${Math.round(KNOW_MORE_TTL_MS / 60_000)} minutes after a check. Run the check again to load background points.`,
        expired: true,
      });
    }
    try {
      const loaded = await loadKnowMore(context);
      if (!loaded) return res.status(503).json({ detail: KNOW_MORE_FAILED });
      return res.json({ points: loaded.points, model: loaded.model });
    } catch (err: any) {
      console.error("[Know more] Error:", err);
      return res.status(503).json({ detail: KNOW_MORE_FAILED });
    }
  });

  // A follow-up question about a checked result (see askKnowMore). The body names the result's
  // know_more_id and the question. The question is not stored or logged. At most
  // KNOW_MORE_ASK_PER_CHECK questions per check, counting only those the model replied to (see
  // questionCounts), and a per-IP limit of its own, apart from /api/verify's and the background
  // points', which counts every try since each may cost a model call, and a question that is
  // translated first twice, for its two calls (with no room left for the second, it is answered as
  // asked). A question refused for the per-check limit is not counted against the IP's.
  const knowMoreAskRateLimiter = createRateLimiter(knowMoreAskRateLimitConfigFromEnv());
  app.post(["/know-more/ask", "/api/know-more/ask"], async (req: Request, res: Response) => {
    if (!KNOW_MORE_ENABLED) return res.status(404).json({ detail: "Questions about a check are not turned on on this server." });
    const id = req.body?.result_id;
    if (!isKnowMoreId(id)) return res.status(400).json({ detail: "result_id must be the know_more_id of a result." });
    const question = cleanQuestion(req.body?.question);
    if (question === null) return res.status(400).json({ detail: `Ask a question of 1 to ${KNOW_MORE_ASK_MAX_CHARS} characters.` });
    const context = knowMoreStore.get(id);
    if (!context) {
      console.log("[Know more ask] Asked about a result whose claim and sources are no longer kept.");
      return res.status(410).json({ detail: KNOW_MORE_ASK_EXPIRED, expired: true });
    }
    const place = knowMoreStore.startQuestion(id, KNOW_MORE_ASK_PER_CHECK);
    if (place === "busy") return res.status(429).json({ detail: "Another question about this check is still being answered. Try again in a moment." });
    if (place === "limit") {
      return res.status(429).json({ detail: `You have asked all ${KNOW_MORE_ASK_PER_CHECK} questions this check allows.`, limit: "per_check" });
    }
    const ip = req.ip || req.socket.remoteAddress || "unknown";
    const verdict = knowMoreAskRateLimiter.check(ip);
    if (!verdict.allowed) {
      knowMoreStore.endQuestion(id, false);
      res.setHeader("Retry-After", String(verdict.retryAfterSeconds));
      return res.status(429).json({ detail: verdict.message, limit: verdict.limit, retry_after_seconds: verdict.retryAfterSeconds });
    }
    const asked = await askKnowMore(context, question, () => knowMoreAskRateLimiter.check(ip).allowed).catch((err: any) => {
      console.error("[Know more ask] Error:", err);
      return null;
    });
    const counts = questionCounts(asked);
    knowMoreStore.endQuestion(id, counts);
    const used = knowMoreStore.questionsAsked(id) ?? KNOW_MORE_ASK_PER_CHECK;
    console.log(`[Know more ask] ${counts ? "Counted" : `Not counted (${asked ? "refused in code" : "no model answered"})`}: ${used} of this check's ${KNOW_MORE_ASK_PER_CHECK} questions are used.`);
    if (!asked) return res.status(503).json({ detail: KNOW_MORE_ASK_FAILED });
    return res.json({ answer: asked.answer.text, statements: asked.answer.statements, refused: asked.answer.refused, searched_as: asked.searchedAs, model: asked.model, questions_left: KNOW_MORE_ASK_PER_CHECK - used });
  });

  // Vite middleware setup. Vite is loaded in development only: the production server serves
  // the built files and does not need Vite installed.
  if (!isProduction) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req: Request, res: Response) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  // Errors no route handled (a malformed or oversized JSON body, for instance) answer with a
  // short message; the stack trace goes to the log only
  app.use((err: any, _req: Request, res: Response, _next: express.NextFunction) => {
    const status = Number(err?.status || err?.statusCode) || 500;
    if (status >= 500) console.error("[Server Error]", err);
    if (res.headersSent) return res.end();
    res.status(status).json({
      detail:
        status === 413 ? "The request is too large." : status === 400 ? "The request could not be read." : status < 500 ? "The request was refused." : "Internal server error.",
    });
  });

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Truth Weaver full-stack server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
