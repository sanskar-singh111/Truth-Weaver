// Tests for the speech and screen check's rules. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  UNCLEAR_NUMBER,
  VIDEO_CLAIMS_MAX,
  allocateVideoSearches,
  anchorClaimLine,
  applyVideoClaimAnswers,
  checkClaimNames,
  audioOutputFor,
  describeGroqLimits,
  exactQuote,
  factCheckQueryFor,
  formatClock,
  groupVideoClaims,
  lineAroundQuote,
  noRelevantSourceReason,
  THIN_SOURCES_REASON,
  BACKUP_CONTRADICTION_REASON,
  namesInClaim,
  namesOnScreen,
  readClaimScreens,
  readGroqLimits,
  readPickedClaims,
  readWhisperSegments,
  scriptOf,
  shouldRetranscribeAsHindi,
  speechSkipReason,
  audioFileSkipReason,
  transcriptForModel,
  unclearNumbers,
  type VideoClaim,
} from "./videoSpeech";

test("audio Groq accepts is copied in a fitting container; anything else becomes 16 kHz FLAC", () => {
  assert.deepEqual(audioOutputFor("aac"), { extension: "m4a", copy: true });
  assert.deepEqual(audioOutputFor("MP3"), { extension: "mp3", copy: true });
  assert.deepEqual(audioOutputFor("opus"), { extension: "ogg", copy: true });
  assert.deepEqual(audioOutputFor("pcm_s16le"), { extension: "flac", copy: false });
  assert.deepEqual(audioOutputFor(null), { extension: "flac", copy: false });
});

test("a video over five minutes, of unknown length or without audio is not checked, and the reason says why", () => {
  assert.match(speechSkipReason({ durationSeconds: 301, hasAudio: true }) ?? "", /5:01 long, over the 5:00 limit/);
  assert.match(speechSkipReason({ durationSeconds: null, hasAudio: true }) ?? "", /length could not be read/);
  assert.match(speechSkipReason({ durationSeconds: 60, hasAudio: false }) ?? "", /no audio track/);
});

test("a video of five minutes or less with audio, or whose audio is not known yet, is checked", () => {
  assert.equal(speechSkipReason({ durationSeconds: 300, hasAudio: true }), null);
  assert.equal(speechSkipReason({ durationSeconds: 134, hasAudio: null }), null);
});

test("formatClock writes minutes and seconds", () => {
  assert.equal(formatClock(0), "0:00");
  assert.equal(formatClock(134.3), "2:14");
  assert.equal(formatClock(600), "10:00");
});

test("readWhisperSegments keeps spoken segments and drops ones Whisper marks as unlikely speech or repeating", () => {
  const read = readWhisperSegments({
    language: "English",
    segments: [
      { start: 0, end: 4.2, text: "  The bridge opened   last year. ", no_speech_prob: 0.01, avg_logprob: -0.2, compression_ratio: 1.3 },
      { start: 4.2, end: 9, text: "Thank you for watching.", no_speech_prob: 0.9, avg_logprob: -1.4, compression_ratio: 1.1 },
      { start: 9, end: 12, text: "la la la la la la la la la la la la", no_speech_prob: 0.1, avg_logprob: -0.5, compression_ratio: 3.1 },
      { start: 12, end: 11, text: "times out of order", no_speech_prob: 0, avg_logprob: 0, compression_ratio: 1 },
      { start: 13, end: 15, text: "", no_speech_prob: 0, avg_logprob: 0, compression_ratio: 1 },
      // A high no-speech score alone, with a confident decoding, is still speech
      { start: 15, end: 18, text: "It cost two crore.", no_speech_prob: 0.7, avg_logprob: -0.3, compression_ratio: 1.2 },
    ],
  });
  assert.equal(read.language, "English");
  assert.deepEqual(read.segments, [
    { start: 0, end: 4.2, text: "The bridge opened last year." },
    { start: 15, end: 18, text: "It cost two crore." },
  ]);
  assert.equal(read.dropped, 4);
  // The left-out lines with text and times in order are kept aside, for comparing numbers only
  assert.deepEqual(
    read.left_out.map((seg) => seg.start),
    [4.2, 9]
  );
});

test("readWhisperSegments drops a line with no letter or digit", () => {
  const read = readWhisperSegments({ segments: [{ start: 0, end: 2, text: " . ", no_speech_prob: 0.1, avg_logprob: -0.3, compression_ratio: 1 }] });
  assert.deepEqual(read, { language: null, segments: [], dropped: 1, left_out: [] });
});

test("readWhisperSegments copes with an answer without segments", () => {
  assert.deepEqual(readWhisperSegments({ text: "hello" }), { language: null, segments: [], dropped: 0, left_out: [] });
  assert.deepEqual(readWhisperSegments(null), { language: null, segments: [], dropped: 0, left_out: [] });
});

test("readGroqLimits keeps every x-ratelimit header and Retry-After, as sent", () => {
  const headers = new Headers({
    "x-ratelimit-limit-requests": "2000",
    "x-ratelimit-remaining-requests": "1999",
    "x-ratelimit-reset-requests": "43.2s",
    "content-type": "application/json",
  });
  const limits = readGroqLimits(headers, new Date("2026-10-18T10:00:00Z"));
  assert.deepEqual(limits, {
    headers: { "limit-requests": "2000", "remaining-requests": "1999", "reset-requests": "43.2s" },
    retry_after: null,
    read_at: "2026-10-18T10:00:00.000Z",
  });
  assert.equal(describeGroqLimits(limits), "limit-requests 2000, remaining-requests 1999, reset-requests 43.2s");
  assert.equal(readGroqLimits(new Headers({ "content-type": "text/plain" })), null);
  assert.equal(describeGroqLimits(null), "none reported");
});

// A made-up transcript: the names and figures are invented for these tests
const SEGMENTS = [
  { start: 0, end: 5, text: "Welcome back to the channel." },
  { start: 5, end: 11.5, text: "The Rivermouth dam was finished in 1998 and holds 40 million litres." },
  { start: 12, end: 18, text: "I think it is the ugliest dam ever built." },
  { start: 70, end: 76, text: "Call 98765 43210 for the full story, says Mayor Quill." },
];

test("transcriptForModel numbers and times each line, and stops before the character limit", () => {
  assert.equal(transcriptForModel(SEGMENTS.slice(0, 2)), "[0] 0:00 Welcome back to the channel.\n[1] 0:05 The Rivermouth dam was finished in 1998 and holds 40 million litres.");
  assert.equal(transcriptForModel(SEGMENTS, 40), "[0] 0:00 Welcome back to the channel.");
});

test("readPickedClaims keeps claims on real lines, numbers them V1.., and takes the times from the transcript", () => {
  const claims = readPickedClaims(
    {
      claims: [
        { segment: 1, claim: "The Rivermouth dam was finished in 1998.", query: "Rivermouth dam completed 1998" },
        { segment: 1, claim: "Same line again, so it is dropped.", query: "Rivermouth dam again" },
        { segment: 9, claim: "A line that does not exist.", query: "no such line" },
        { segment: "3", claim: "Mayor Quill gave a phone number.", query: "Mayor Quill 98765 43210" },
      ],
    },
    SEGMENTS
  );
  assert.deepEqual(
    claims.map((c) => [c.id, c.segment, c.start, c.end, c.query]),
    [
      ["V1", 1, 5, 11.5, "Rivermouth dam completed 1998"],
      ["V2", 3, 70, 76, "Mayor Quill [removed]"],
    ]
  );
  assert.equal(claims[0].transcript_line, SEGMENTS[1].text);
});

test("readPickedClaims takes at most fifteen, and none from an answer without a usable list", () => {
  const lines = Array.from({ length: 17 }, (_, i) => ({ start: i * 5, end: i * 5 + 4, text: `Line ${i} about the dam.` }));
  const many = { claims: lines.map((_, i) => ({ segment: i, claim: `Claim number ${i} about the dam.`, query: `dam claim ${i}` })) };
  assert.equal(VIDEO_CLAIMS_MAX, 15);
  assert.equal(readPickedClaims(many, lines).length, 15);
  assert.deepEqual(readPickedClaims({ claims: [] }, SEGMENTS), []);
  assert.deepEqual(readPickedClaims({ answer: "none" }, SEGMENTS), []);
  // A query left with only one word after redaction is not searched
  assert.deepEqual(readPickedClaims({ claims: [{ segment: 3, claim: "A phone number was read out.", query: "98765 43210" }] }, SEGMENTS), []);
});

test("readClaimScreens keeps entries for the claim frames shown, with personal details removed", () => {
  const screens = readClaimScreens(
    [
      { frame: "v1", headline: "  Dam   opens to traffic ", outlet: "The Valley Times", date: "12/03/2019", slide_text: "Helpline 98765 43210 or write to desk@example.org" },
      { frame: "V1", headline: "a second entry for the same frame is ignored" },
      { frame: "V7", headline: "a frame that was not shown" },
      { frame: "V2", headline: "", outlet: "", date: "", slide_text: "" },
    ],
    ["V1", "V2"]
  );
  assert.deepEqual(screens.get("V1"), { headline: "Dam opens to traffic", outlet: "The Valley Times", date: "12/03/2019", slide_text: "Helpline [removed] or write to [removed]" });
  assert.deepEqual(screens.get("V2"), { headline: null, outlet: null, date: null, slide_text: null });
  assert.equal(screens.has("V7"), false);
  assert.equal(readClaimScreens("not a list", ["V1"]).size, 0);
});

// A picked claim with nothing checked yet, as readPickedClaims returns it
const NOT_SEARCHED = "Not searched. No source found for the video speaks to it.";

function claim(id: string, extra: Partial<VideoClaim> = {}): VideoClaim {
  return {
    id, segment: 1, start: 5, end: 11.5, transcript_line: SEGMENTS[1].text, quote: SEGMENTS[1].text, topic: "dam", group: 1,
    claim: `Claim ${id} about the dam.`, query: `dam claim ${id}`, number_check: { status: "ok", said: [], picked: [] }, uncertain: [], named: [], names: null,
    kind: "fact", speaker: null, tied_by: null,
    frame_seconds: null, frame_thumbnail: null, screen: null, screen_note: null, shown_article: null, search: null, fact_check: null, source_numbers: [], relevant_sources: [], verdict: null, reasoning: null, verdict_note: null,
    ...extra,
  };
}

test("applyVideoClaimAnswers keeps a decisive rating only with a cited source that is not social media", () => {
  const claims = [claim("V1"), claim("V2"), claim("V3")];
  const citations = [
    { number: 1, source_type: "news" },
    { number: 2, source_type: "social media" },
  ];
  const verdicts = applyVideoClaimAnswers(
    [
      { claim_id: "V1", verdict: "Contradicted", reasoning: "The dam opened in 2004 [1]." },
      { claim_id: "v2", verdict: "Supported", reasoning: "A post says so [2]." },
      { claim_id: "V3", verdict: "Supported", reasoning: "The frame shows the headline." },
    ],
    claims,
    citations
  );
  assert.deepEqual(verdicts, ["Contradicted", "Unverified", "Unverified"]);
  assert.equal(claims[0].verdict_note, null);
  assert.deepEqual(claims[0].relevant_sources, [1]);
  // Only social media, or nothing, speaks to them; no search ran for them
  assert.match(claims[1].verdict_note ?? "", /without a numbered source that is not social media/);
  assert.ok(claims[1].verdict_note?.endsWith(NOT_SEARCHED));
  assert.deepEqual(claims[1].relevant_sources, []);
  assert.ok(claims[2].verdict_note?.endsWith(NOT_SEARCHED));
});

test("a claim's relevant sources are those the model listed or cited, given and not social media", () => {
  const claims = [claim("V1"), claim("V2"), claim("V3")];
  const citations = [
    { number: 1, source_type: "news" },
    { number: 2, source_type: "social media" },
    { number: 3, source_type: "fact-checker" },
  ];
  applyVideoClaimAnswers(
    [
      { claim_id: "V1", verdict: "Unverified", reasoning: "Reports [1] do not settle the figure.", relevant_sources: [3, 2, 9] },
      // Listed as relevant but not cited: a decisive rating needs a citation
      { claim_id: "V2", verdict: "Supported", reasoning: "It was so.", relevant_sources: [1] },
      { claim_id: "V3", verdict: "Unverified", reasoning: "Nothing found on it.", relevant_sources: [] },
    ],
    claims,
    citations
  );
  assert.deepEqual(claims[0].relevant_sources, [1, 3]);
  assert.equal(claims[0].verdict_note, null);
  assert.equal(claims[1].verdict, "Unverified");
  assert.deepEqual(claims[1].relevant_sources, [1]);
  assert.match(claims[1].verdict_note ?? "", /without citing/);
  assert.equal(claims[2].verdict, "Unverified");
  assert.equal(claims[2].verdict_note, NOT_SEARCHED);
});

test("exactQuote returns the words of the line the quote copies, as the line writes them", () => {
  const line = "The Rivermouth dam was finished in 1998 and holds 40 million litres.";
  assert.equal(exactQuote(line, "rivermouth dam was finished in 1998"), "Rivermouth dam was finished in 1998");
  // Punctuation or a misheard word aside, the stretch holding most of its words
  assert.equal(exactQuote(line, "holds 40 million liters"), "holds 40 million");
  assert.equal(exactQuote("बांध 1998 में बना और उसमें 40 करोड़ लीटर पानी है", "बांध 1998 में बना"), "बांध 1998 में बना");
  // Nothing like it in the line, or no quote: the whole line
  assert.equal(exactQuote(line, "a bridge over the bay"), line);
  assert.equal(exactQuote(line, ""), line);
});

test("groupVideoClaims groups claims by topic and numbers the groups by their most important claim", () => {
  const claims = [
    { id: "V1", topic: "Dam opening", group: 0 },
    { id: "V2", topic: "Water supply", group: 0 },
    { id: "V3", topic: "dam  opening.", group: 0 },
    { id: "V4", topic: "", group: 0 },
  ];
  assert.deepEqual(groupVideoClaims(claims), [
    { number: 1, topic: "Dam opening", ids: ["V1", "V3"] },
    { number: 2, topic: "Water supply", ids: ["V2"] },
    { number: 3, topic: "", ids: ["V4"] },
  ]);
  assert.deepEqual(claims.map((c) => c.group), [1, 2, 1, 3]);
});

test("applyVideoClaimAnswers keeps shown-article readings only for an article that was found", () => {
  const shown = (status: "found" | "not_found") => ({
    status, headline: "Dam opens to traffic", outlet: null, query: "q", reason: null, url: null, title: null, publisher: null,
    published_date: null, date_from: null, days_before_post: null, page_read: false, source_number: null, says_claim: null, older_than_presented: null,
    judgment_note: null,
  });
  const found = claim("V1", { shown_article: shown("found") as any });
  const missing = claim("V2", { shown_article: shown("not_found") as any });
  applyVideoClaimAnswers(
    [
      { claim_id: "V1", verdict: "Unverified", reasoning: "Not settled [1].", shown_article_says_claim: "partly", shown_article_older: "yes" },
      { claim_id: "V2", verdict: "Unverified", reasoning: "Not settled.", shown_article_says_claim: "yes", shown_article_older: "no" },
    ],
    [found, missing],
    [{ number: 1, source_type: "news" }]
  );
  assert.equal(found.shown_article?.says_claim, "partly");
  assert.equal(found.shown_article?.older_than_presented, "yes");
  assert.equal(missing.shown_article?.says_claim, null);
  assert.equal(missing.shown_article?.older_than_presented, null);
});

test("applyVideoClaimAnswers keeps a supported fact, and shows a footage or attribution claim without its tie as Unverified", () => {
  const fact = claim("V1");
  const footage = claim("V2", { kind: "footage" });
  const said = claim("V3", { kind: "attribution", speaker: "Meera Rao" });
  const sources: Record<number, { source_type: string; can_tie_media: boolean; text: string; url: string }> = {
    1: { source_type: "news", can_tie_media: false, text: "The dam opened in 1998", url: "https://valleytimes.example/a" },
    2: { source_type: "news", can_tie_media: false, text: "Officials said the dam is safe", url: "https://valleytimes.example/b" },
  };
  applyVideoClaimAnswers(
    [
      { claim_id: "V1", verdict: "Supported", reasoning: "Records show it [1].", tied_by: 0 },
      { claim_id: "V2", verdict: "Supported", reasoning: "Reports describe it [1].", tied_by: 1 },
      { claim_id: "V3", verdict: "Supported", reasoning: "Officials said so [2].", tied_by: 2 },
    ],
    [fact, footage, said],
    [
      { number: 1, source_type: "news" },
      { number: 2, source_type: "news" },
    ],
    (n) => sources[n] ?? null
  );
  assert.equal(fact.verdict, "Supported");
  assert.equal(footage.verdict, "Unverified");
  assert.match(footage.verdict_note ?? "", /says what the video shows/);
  assert.equal(said.verdict, "Unverified");
  assert.match(said.verdict_note ?? "", /ties the words to Meera Rao/);
});

test("readPickedClaims reads each claim's kind and speaker, and the wording overrides a fact label", () => {
  const claims = readPickedClaims(
    {
      claims: [
        { segment: 1, claim: "The dam was finished in 1998.", kind: "fact", speaker: "", query: "dam finished 1998" },
        { segment: 2, claim: "This video shows the dam on its opening day.", kind: "fact", query: "dam opening day" },
        { segment: 3, claim: "Mayor Quill said the dam is safe.", kind: "attribution", speaker: " Mayor  Quill ", query: "Quill dam safe" },
      ],
    },
    SEGMENTS
  );
  assert.deepEqual(claims.map((c) => [c.kind, c.speaker]), [["fact", null], ["footage", null], ["attribution", "Mayor Quill"]]);
});

test("applyVideoClaimAnswers notes why a found article was not judged", () => {
  const found = claim("V1", {
    shown_article: {
      status: "found", headline: "Dam opens", outlet: "Valley Times", query: "q", reason: null, url: "https://valleytimes.example/a", title: null, publisher: null,
      published_date: null, date_from: null, days_before_post: null, page_read: false, source_number: 1, says_claim: null, older_than_presented: null, judgment_note: null,
    },
  });
  applyVideoClaimAnswers([{ claim_id: "V1", verdict: "Unverified", reasoning: "Not settled [1].", shown_article_says_claim: "not_found" }], [found], [{ number: 1, source_type: "news" }]);
  assert.equal(found.shown_article?.says_claim, null);
  assert.match(found.shown_article?.judgment_note ?? "", /gave "not_found".*gave nothing/);
  const unrated = claim("V2", { shown_article: { ...found.shown_article!, judgment_note: null } });
  applyVideoClaimAnswers([], [unrated], []);
  assert.match(unrated.shown_article?.judgment_note ?? "", /no entry for this claim/);
});

test("a picked claim with a number the speaker did not say takes the spoken one, and its query both forms", () => {
  const segments = [
    { start: 0, end: 4, text: "2019 se ab tak is rajya mein sattrah hazaar crore aaya" },
    { start: 4, end: 9, text: "isi samay padosi rajya ne nau lakh crore attract kiya" },
  ];
  const claims = readPickedClaims(
    {
      claims: [
        { segment: 0, claim: "The state attracted 17,000 crore rupees since 2019.", query: "state investment 17,000 crore 2019" },
        { segment: 1, claim: "The neighbouring state attracted 90,000 crore rupees in the same period.", query: "neighbouring state investment 90,000 crore 2019" },
      ],
    },
    segments
  );
  assert.equal(claims[0].number_check.status, "ok");
  assert.equal(claims[0].claim, "The state attracted 17,000 crore rupees since 2019.");
  assert.equal(claims[1].number_check.status, "fixed");
  assert.equal(claims[1].claim, 'The neighbouring state attracted "nau lakh crore" (9 lakh crore = 9,00,000 crore) rupees in the same period.');
  assert.equal(claims[1].query, "neighbouring state investment 2019 9 lakh crore 9,00,000 crore");
});

test("a claim whose numbers cannot be paired with its line becomes the line itself", () => {
  const segments = [{ start: 0, end: 4, text: "teen lakh log aur das hazaar ghar" }];
  const claims = readPickedClaims({ claims: [{ segment: 0, claim: "About 5,00,000 people were affected.", query: "people affected flood" }] }, segments);
  assert.equal(claims[0].number_check.status, "line");
  assert.equal(claims[0].claim, segments[0].text);
});

test("Whisper's Urdu, in full or as a code, is transcribed again as Hindi; other languages are not", () => {
  assert.equal(shouldRetranscribeAsHindi("Urdu"), true);
  assert.equal(shouldRetranscribeAsHindi("ur"), true);
  assert.equal(shouldRetranscribeAsHindi("Hindi"), false);
  assert.equal(shouldRetranscribeAsHindi("English"), false);
  assert.equal(shouldRetranscribeAsHindi(null), false);
});

test("scriptOf names the script most letters are in", () => {
  const seg = (text: string) => [{ start: 0, end: 1, text }];
  assert.equal(scriptOf(seg("बांध खुल गया")), "Devanagari");
  assert.equal(scriptOf(seg("ڈیم کھل گیا")), "Arabic");
  assert.equal(scriptOf(seg("the dam opened")), "Latin");
  assert.equal(scriptOf(seg("बांध dam")), "Devanagari");
  assert.equal(scriptOf(seg("123 ...")), null);
});

test("one search budget: one per topic group, most important first, then other shown articles", () => {
  const c = (id: string, group: number, hasArticle = false) => ({ id, group, hasArticle });
  // Five groups, four searches: the least important group gets none
  assert.deepEqual(allocateVideoSearches([c("V1", 1), c("V2", 2), c("V3", 1), c("V4", 3), c("V5", 4), c("V6", 5)], 4), {
    groupSearches: [
      { group: 1, lead: "V1", for: "claim" },
      { group: 2, lead: "V2", for: "claim" },
      { group: 3, lead: "V4", for: "claim" },
      { group: 4, lead: "V5", for: "claim" },
    ],
    articleSearches: [],
  });
  // A group whose top claim shows an article searches for the article, with no extra search
  assert.deepEqual(allocateVideoSearches([c("V1", 1, true), c("V2", 2)], 4), {
    groupSearches: [
      { group: 1, lead: "V1", for: "article" },
      { group: 2, lead: "V2", for: "claim" },
    ],
    articleSearches: [],
  });
  // The slots no group needs go to the other shown articles, in claim order
  assert.deepEqual(allocateVideoSearches([c("V1", 1), c("V2", 1, true), c("V3", 2, true), c("V4", 1, true)], 4), {
    groupSearches: [
      { group: 1, lead: "V1", for: "claim" },
      { group: 2, lead: "V3", for: "article" },
    ],
    articleSearches: ["V2", "V4"],
  });
  // No budget (the monthly limit is reached): nothing is searched
  assert.deepEqual(allocateVideoSearches([c("V1", 1, true)], 0), { groupSearches: [], articleSearches: [] });
  // Never more searches than the budget, whatever is asked
  const many = allocateVideoSearches([c("V1", 1, true), c("V2", 1, true), c("V3", 1, true), c("V4", 1, true), c("V5", 1, true), c("V6", 1, true)], 4);
  assert.equal(many.groupSearches.length + many.articleSearches.length, 4);
});

test("readPickedClaims keeps no more claims than it is allowed", () => {
  const segs = [0, 1, 2, 3].map((i) => ({ start: i * 5, end: i * 5 + 4, text: `Line ${i} about the dam.` }));
  const many = { claims: segs.map((_, i) => ({ segment: i, claim: `Claim ${i} about the dam opening.`, query: `dam claim ${i}` })) };
  assert.equal(readPickedClaims(many, segs, 3).length, 3);
  assert.equal(readPickedClaims(many, segs, 1).length, 1);
  assert.equal(readPickedClaims(many, segs, 0).length, 0);
});

test("a claim given the wrong line is anchored to the line its quote, or its numbers, are in", () => {
  const segments = [
    { start: 0, end: 5, text: "the chief minister asked a big company for help" },
    { start: 5, end: 10, text: "since 2019 the state got only sattrah hazaar crore" },
    { start: 10, end: 15, text: "in the same period its neighbour got nau lakh crore" },
  ];
  // Off by one, with a quote: the quote decides
  assert.equal(anchorClaimLine(1, "the chief minister asked a big company for help", "The chief minister asked a company for help.", segments), 0);
  // Off by one, no quote, numbers in the next line
  assert.equal(anchorClaimLine(1, "", "The neighbour got 9 lakh crore.", segments), 2);
  // The right line stays
  assert.equal(anchorClaimLine(2, "its neighbour got nau lakh crore", "The neighbour got 9 lakh crore.", segments), 2);
  // A quote found nowhere keeps the given line
  assert.equal(anchorClaimLine(0, "words that are not there", "A claim.", segments), 0);
  const claims = readPickedClaims(
    {
      claims: [
        { segment: 1, quote: "the chief minister asked a big company for help", claim: "The chief minister asked a company for help.", query: "chief minister company help" },
        { segment: 2, quote: "since 2019 the state got only sattrah hazaar crore", claim: "The state got 17,000 crore since 2019.", query: "state investment 17,000 crore" },
      ],
    },
    segments
  );
  assert.deepEqual(claims.map((c) => [c.segment, c.number_check.status]), [[0, "ok"], [1, "ok"]]);
});

test("a number the two transcripts heard differently is unclear, and the claim is not decisive", () => {
  // The first transcript, in Urdu script, heard "4 lakh crore"; the Hindi one "40 lakh crore"
  const firstPass = [
    { start: 30, end: 34, text: "ریاست کا بجٹ 4 لاکھ کروڑ ہے" },
    { start: 34, end: 38, text: "لیکن خرچ کم ہے" },
  ];
  const said = { claim: "The state's budget is 40 lakh crore.", start: 33.5, end: 39 };
  assert.deepEqual(unclearNumbers(said, firstPass), ['"40 lakh crore" (the other transcript has "4 لاکھ کروڑ")']);
  // Both heard the same figure, in different scripts
  assert.deepEqual(unclearNumbers({ ...said, claim: "The state's budget is 4 lakh crore." }, firstPass), []);
  // The first transcript has no number there: nothing to compare, nothing reported
  assert.deepEqual(unclearNumbers(said, [{ start: 30, end: 38, text: "بجٹ بہت بڑا ہے" }]), []);
  // Lines outside the claim's time are not compared
  assert.deepEqual(unclearNumbers(said, [{ start: 80, end: 84, text: "9 لاکھ کروڑ" }]), []);

  const rated = claim("V1", { uncertain: [`${UNCLEAR_NUMBER}: the two machine transcripts differ.`] });
  applyVideoClaimAnswers([{ claim_id: "V1", verdict: "Misleading", reasoning: "The budget is 4.38 lakh crore [1]." }], [rated], [{ number: 1, source_type: "news" }]);
  assert.equal(rated.verdict, "Unverified");
  assert.match(rated.verdict_note ?? "", /The spoken number is unclear in the audio/);
});

test("namesInClaim finds places, people and organisations, not sentence words, months, groups or general terms", () => {
  assert.deepEqual(namesInClaim("The Rivermouth Dam in Valley State cost 9 lakh crore."), ["Rivermouth Dam", "Valley State"]);
  assert.deepEqual(namesInClaim("Mayor Quill said in March that GDP grew."), ["Mayor Quill"]);
  assert.deepEqual(namesInClaim("About 14 crore Indians had their voting rights taken."), []);
  assert.deepEqual(namesInClaim("The Hilltop Council of Valley State met.", ["Hilltop Council"]), ["Hilltop Council of Valley State"]);
});

const NAMES_BASE = {
  named: [] as Array<{ name: string; written: string }>,
  line: "",
  before: [] as string[],
  elsewhere: [] as string[],
  screen: "",
  post: "",
};

test("level 1: a name in the claim's line, spelled differently or in another script, is fine", () => {
  const out = checkClaimNames({ ...NAMES_BASE, claim: "West Bengal got 17,000 crore.", line: "यार वेस्ट बंगॉल को 17,000 करोड मिले" });
  assert.deepEqual(out.names, [{ name: "West Bengal", from: "line" }]);
  assert.deepEqual(out.uncertain, []);
  assert.equal(out.claim, "West Bengal got 17,000 crore.");
});

test("level 1: a name in the 3 lines before is fine and not marked", () => {
  const out = checkClaimNames({ ...NAMES_BASE, claim: "Valley State spends 40,000 crore.", line: "lekin kharch sirf 40,000 crore hai", before: ["Valley State ka budget bada hai"] });
  assert.deepEqual(out.names, [{ name: "Valley State", from: "before" }]);
  assert.deepEqual(out.uncertain, []);
  assert.equal(out.claim, "Valley State spends 40,000 crore.");
});

test("level 2: a name found elsewhere, on screen or in the post is marked from context and does not block", () => {
  const elsewhere = checkClaimNames({ ...NAMES_BASE, claim: "Valley State got 9 lakh crore.", line: "us rajya ko nau lakh crore mile", elsewhere: ["Valley State ki kahani"] });
  assert.deepEqual(elsewhere.names, [{ name: "Valley State", from: "context" }]);
  assert.equal(elsewhere.claim, "Valley State (from context) got 9 lakh crore.");
  assert.deepEqual(elsewhere.uncertain, []);
  const post = checkClaimNames({ ...NAMES_BASE, claim: "Mayor Quill opened the dam.", line: "the mayor opened the dam", post: "Watch Mayor Quill at the dam" });
  assert.deepEqual(post.names, [{ name: "Mayor Quill", from: "context" }]);
  const screen = checkClaimNames({ ...NAMES_BASE, claim: "Hilltop Council approved the dam.", line: "the council approved the dam", screen: "Hilltop Council meets on Monday" });
  assert.deepEqual(screen.names, [{ name: "Hilltop Council", from: "context" }]);
  assert.deepEqual(screen.uncertain, []);
});

test("level 3: a name said nowhere means the claim cannot be decisive", () => {
  const out = checkClaimNames({ ...NAMES_BASE, claim: "Coastline Province gives land for 99 paise.", line: "states give land for 99 paise", before: ["the budget is small"] });
  assert.deepEqual(out.names, [{ name: "Coastline Province", from: null }]);
  assert.match(out.uncertain[0], /names "Coastline Province", which neither the transcript/);
});

test("a name taken from the lines before is uncertain when the screen names someone else and the line no one", () => {
  // The lines before speak of one state; the claim's line of states in general; the screen of another
  const out = checkClaimNames({
    ...NAMES_BASE,
    claim: "Valley State gives land for 99 paise.",
    line: "ab states itni competitive hain ki 99 paise mein zameen de rahi hain",
    before: ["Valley State ka budget 4 lakh crore hai", "Valley State mein kharch kam hai"],
    screen: "What is driving Coastline Province's rise as an investment hub",
  });
  assert.deepEqual(out.names, [{ name: "Valley State", from: "before" }]);
  assert.match(out.uncertain[0], /takes "Valley State" from the lines before, but its own line names no one, and the screen at that moment names "Coastline Province/);
  // The same screen with the name said in the claim's own line raises nothing
  const said = checkClaimNames({ ...NAMES_BASE, claim: "Valley State gives land for 99 paise.", line: "Valley State 99 paise mein zameen de rahi hai", screen: "Coastline Province rises" });
  assert.deepEqual(said.uncertain, []);
});

test("a claim that opens with \"it\" or \"its\" is uncertain; a pronoun later in the claim is not; a line-itself claim is not checked", () => {
  const open = checkClaimNames({ ...NAMES_BASE, claim: "Its budget is 4 lakh crore.", line: "iska budget 4 lakh crore hai" });
  assert.match(open.uncertain[0], /not clear who or what "Its" refers to/);
  const later = checkClaimNames({ ...NAMES_BASE, claim: "About 14 crore Indians had their voting rights taken.", line: "14 crore bharatiyon ke voting rights chhine gaye" });
  assert.deepEqual(later.uncertain, []);
  const line = "वैली स्टेट को नौ लाख करोड़ मिले";
  assert.deepEqual(checkClaimNames({ ...NAMES_BASE, claim: line, line }), { claim: line, names: [], uncertain: [] });
});

test("namesOnScreen skips sentence-start words, and gives none for Title Case text", () => {
  assert.deepEqual(namesOnScreen("What is driving Coastline Province's rise as an investment hub"), ["Coastline Province"]);
  assert.deepEqual(namesOnScreen("Half Of The Money Went To Two States This Year"), []);
  assert.deepEqual(namesOnScreen("Ministers in Valley State and Hilltop Province came under fire."), ["Valley State", "Hilltop Province"]);
});

test("a claim's fact-check query is its search query without numbers or amount words", () => {
  assert.equal(factCheckQueryFor("Rivermouth dam budget 17,000 crore 2019 17 hazaar crore"), "Rivermouth dam budget");
  assert.equal(factCheckQueryFor("Valley state growth 4.7% 15 years"), "Valley state growth years");
  // Too little left: the query as it is
  assert.equal(factCheckQueryFor("dam 40 lakh"), "dam 40 lakh");
});

test("a claim's line is cut around its quoted words for a small prompt", () => {
  const line = "Before that the river was low, but the Rivermouth dam holds 90 million litres today, the engineers said at the opening.";
  const quote = "the Rivermouth dam holds 90 million litres";
  assert.equal(lineAroundQuote(line, quote, 500), line);
  const cut = lineAroundQuote(line, quote, 60);
  assert.ok(cut.includes(quote) && cut.startsWith("…") && cut.endsWith("…"), cut);
  assert.ok(cut.replace(/…/g, "").length <= 60);
  // No room beyond the quote: the quote alone
  assert.equal(lineAroundQuote(line, quote, 0), quote);
  // A quote the line does not hold: the start of the line
  assert.equal(lineAroundQuote(line, "a bridge", 20), "Before that the rive…");
});

test("a short form in a claim is found where the line says the longer name, so it does not block the verdict", () => {
  const result = checkClaimNames({
    claim: "The Valley PWD closed the coast road.",
    named: [{ name: "Valley PWD", written: "वैली के पब्लिक वर्क्स डिपार्टमेंट" }],
    line: "वैली के पब्लिक वर्क्स डिपार्टमेंट ने कोस्ट रोड बंद कर दी",
    before: [],
    elsewhere: [],
    screen: "",
    post: "",
  });
  assert.deepEqual(result.names, [{ name: "Valley PWD", from: "line" }]);
  assert.deepEqual(result.uncertain, []);
  // A short form whose longer name is said nowhere is still uncertain
  const nowhere = checkClaimNames({ claim: "The Valley PWD closed the coast road.", named: [], line: "सड़क बंद कर दी गई", before: [], elsewhere: [], screen: "", post: "" });
  assert.equal(nowhere.uncertain.length, 1);
});

test("a claim no given source speaks to says whether sources were found but not given", () => {
  const citations = [
    { number: 1, source_type: "news" },
    { number: 2, source_type: "official" },
  ];
  const answer = [
    { claim_id: "V1", verdict: "Unverified", reasoning: "Nothing given speaks to it.", relevant_sources: [] },
    { claim_id: "V2", verdict: "Supported", reasoning: "It was so [1].", relevant_sources: [1] },
  ];
  // The backup model was given 2 of the 9 sources found: the reason says so, and V1 is not checked
  const cut = [claim("V1"), claim("V2")];
  applyVideoClaimAnswers(answer, cut, citations, () => null, { found: 9, given: 2, reader: "the backup model" });
  assert.equal(cut[0].verdict, "Unverified");
  assert.equal(cut[0].verdict_note, "Sources were found, but the backup model could read only 2 of the 9.");
  assert.notEqual(cut[0].verdict_note, NOT_SEARCHED);
  assert.deepEqual(cut[0].relevant_sources, []);
  assert.deepEqual(cut[1].relevant_sources, [1]);
  // Every source found was given, and none speaks to V1: its own search is the reason
  const all = [claim("V1"), claim("V2")];
  applyVideoClaimAnswers(answer, all, citations, () => null, { found: 2, given: 2, reader: "the answering model" });
  assert.equal(all[0].verdict_note, NOT_SEARCHED);
  // A decisive rating with nothing given that speaks to it carries the same reason
  const decisive = [claim("V1")];
  applyVideoClaimAnswers([{ claim_id: "V1", verdict: "Contradicted", reasoning: "Wrong.", relevant_sources: [] }], decisive, citations, () => null, { found: 5, given: 2, reader: "the backup model" });
  assert.equal(decisive[0].verdict, "Unverified");
  assert.ok(decisive[0].verdict_note?.endsWith("Sources were found, but the backup model could read only 2 of the 5."));
  assert.equal(noRelevantSourceReason(null), NOT_SEARCHED);
  assert.equal(noRelevantSourceReason({ found: 0, given: 0, reader: "the backup model" }), NOT_SEARCHED);
});

test("a backup model that saw a cited source trimmed below 200 characters cannot decide a claim", () => {
  const citations = [
    { number: 1, source_type: "news" },
    { number: 2, source_type: "news" },
  ];
  // [1] was trimmed to 120 characters; [2] was shown in full
  const isThin = (n: number) => n === 1;
  const answer = [
    { claim_id: "V1", verdict: "Contradicted", reasoning: "The figure was lower [1].", relevant_sources: [1] },
    { claim_id: "V2", verdict: "Supported", reasoning: "It was so [2].", relevant_sources: [2] },
    { claim_id: "V3", verdict: "Supported", reasoning: "It was so [2].", relevant_sources: [1, 2] },
    { claim_id: "V4", verdict: "Unverified", reasoning: "Not settled [1].", relevant_sources: [1] },
  ];
  const backup = [claim("V1"), claim("V2"), claim("V3"), claim("V4")];
  applyVideoClaimAnswers(answer, backup, citations, () => null, null, { backup: true, isThin });
  assert.equal(backup[0].verdict, "Unverified");
  assert.equal(backup[1].verdict, "Supported");
  // A thin source among those it lists as relevant counts too
  assert.equal(backup[2].verdict, "Unverified");
  assert.ok(backup[2].verdict_note?.includes("saw too little of the sources to decide"), backup[2].verdict_note ?? "");
  // An Unverified rating stays as it is, with no note
  assert.equal(backup[3].verdict, "Unverified");
  assert.equal(backup[3].verdict_note, null);
  // Thin sources still count as relevant: the claim was looked at, only not decided
  assert.deepEqual(backup[0].relevant_sources, [1]);
  // The answering model (Gemini) is not held to it
  const gemini = [claim("V1")];
  applyVideoClaimAnswers([answer[0]], gemini, citations, () => null, null, { backup: false, isThin });
  assert.equal(gemini[0].verdict, "Contradicted");
  assert.equal(THIN_SOURCES_REASON, "The backup model saw too little of the sources to decide.");
});

test("a backup model's Contradicted or Misleading is shown as Unverified; its Supported and Gemini's ratings stay", () => {
  const citations = [{ number: 1, source_type: "news" }];
  const full = { backup: true, isThin: () => false };
  const answer = [
    { claim_id: "V1", verdict: "Contradicted", reasoning: "The figure was lower [1].", relevant_sources: [1] },
    { claim_id: "V2", verdict: "Misleading", reasoning: "It leaves out the year [1].", relevant_sources: [1] },
    { claim_id: "V3", verdict: "Supported", reasoning: "It was so [1].", relevant_sources: [1] },
  ];
  const backup = [claim("V1"), claim("V2"), claim("V3")];
  applyVideoClaimAnswers(answer, backup, citations, () => null, null, full);
  assert.deepEqual(backup.map((c) => c.verdict), ["Unverified", "Unverified", "Supported"]);
  assert.equal(backup[0].verdict_note, `The model rated this claim "Contradicted". ${BACKUP_CONTRADICTION_REASON}`);
  assert.equal(backup[1].verdict_note, `The model rated this claim "Misleading". ${BACKUP_CONTRADICTION_REASON}`);
  // Still rated with a relevant source: it counts as checked
  assert.deepEqual(backup[0].relevant_sources, [1]);
  const gemini = [claim("V1"), claim("V2")];
  applyVideoClaimAnswers(answer.slice(0, 2), gemini, citations, () => null, null, { backup: false, isThin: () => false });
  assert.deepEqual(gemini.map((c) => c.verdict), ["Contradicted", "Misleading"]);
});

test("on every tier, a Contradicted claim whose figure a given source also gives is shown as Unverified", () => {
  const citations = [
    { number: 1, source_type: "news" },
    { number: 2, source_type: "official" },
  ];
  const texts: Record<number, string> = {
    1: "An older table put inflows at ₹13,945.50 crore up to 2024.",
    2: "Between 2019 and 2026 inflows stood at Rs. 16,949.75 crore.",
  };
  const source = (n: number) => ({ source_type: "news", can_tie_media: false, text: texts[n], url: `https://example.org/${n}` });
  const figure = (id: string) => claim(id, { claim: "The valley drew 17,000 crore in investment since 2019." });
  const answer = [{ claim_id: "V1", verdict: "Contradicted", reasoning: "Inflows were 13,945.50 crore [1].", relevant_sources: [1, 2] }];
  // Gemini: source [2] gives a figure within 5% of the claim's, so it is not shown as false
  const gemini = [figure("V1")];
  applyVideoClaimAnswers(answer, gemini, citations, source, null, { backup: false, isThin: () => false });
  assert.equal(gemini[0].verdict, "Unverified");
  assert.match(gemini[0].verdict_note ?? "", /source \[2\] gives 16,949.75 crore, within 5% of the claim's 17,000 crore/);
  // A figure no given source comes near stays Contradicted
  const far = [claim("V1", { claim: "The valley drew 40,000 crore in investment." })];
  applyVideoClaimAnswers(answer, far, citations, source, null, { backup: false, isThin: () => false });
  assert.equal(far[0].verdict, "Contradicted");
  // A Supported claim is not touched
  const supported = [figure("V1")];
  applyVideoClaimAnswers([{ ...answer[0], verdict: "Supported", reasoning: "It was so [2]." }], supported, citations, source, null, null);
  assert.equal(supported[0].verdict, "Supported");
});

test("a number the first transcript heard in a line it left out still makes the claim's number unclear", () => {
  const claimAt = { claim: "The Rivermouth budget is 4,000,000 crore.", start: 33.5, end: 39.9 };
  // The first transcript kept no line at that time, but left out one that heard "chaar lakh crore"
  const kept = [{ start: 0, end: 5, text: "The dam opened in 1998." }];
  const leftOut = [{ start: 33.5, end: 36.6, text: "Rivermouth ka budget chaar lakh crore hai" }];
  assert.deepEqual(unclearNumbers(claimAt, kept), []);
  const unclear = unclearNumbers(claimAt, [...kept, ...leftOut].sort((a, b) => a.start - b.start));
  assert.equal(unclear.length, 1);
  assert.match(unclear[0], /4,000,000 crore.*chaar lakh crore/);
});

test("on every tier, a Supported claim whose key figure no given source text holds is shown as Unverified", () => {
  const citations = [{ number: 1, source_type: "news" }, { number: 2, source_type: "news" }];
  const given: Record<number, string> = {
    1: "Officials say the state has large tracts of cheaper land for industry near its hubs.",
    2: "Plots in the valley park are leased at 99 paise per acre to new factories.",
  };
  const answer = [{ claim_id: "V1", verdict: "Supported", reasoning: "Reports confirm cheap land [1].", relevant_sources: [1] }];
  const landClaim = (id: string) => claim(id, { claim: "Some states offer land at 99 paise to attract companies." });
  // Only [1] was given: it never says 99 paise
  const thin = [landClaim("V1")];
  applyVideoClaimAnswers(answer, thin, [citations[0]], () => null, null, { backup: false, isThin: () => false }, (n) => given[n] ?? null);
  assert.equal(thin[0].verdict, "Unverified");
  assert.match(thin[0].verdict_note ?? "", /99 paise is in no source text given to the model/);
  // [2] was given and holds 99 paise: Supported stays
  const held = [landClaim("V1")];
  applyVideoClaimAnswers(answer, held, citations, () => null, null, { backup: false, isThin: () => false }, (n) => given[n] ?? null);
  assert.equal(held[0].verdict, "Supported");
  // A claim with no key figure is not touched
  const plain = [claim("V1", { claim: "The dam opened to traffic." })];
  applyVideoClaimAnswers([{ ...answer[0] }], plain, [citations[0]], () => null, null, null, (n) => given[n] ?? null);
  assert.equal(plain[0].verdict, "Supported");
});

test("on every tier, a Supported claim with a loaded word no source given for it uses is shown as Unverified", () => {
  const citations = [{ number: 1, source_type: "news" }, { number: 2, source_type: "news" }, { number: 3, source_type: "news" }];
  const given: Record<number, string> = {
    1: "The council's software generated 400 deletion forms without a reason.",
    2: "Officials called the forms fake and withdrew them.",
    3: "A rival paper called the whole story fake news.",
  };
  const loaded = (id: string) => claim(id, { claim: "The council's software generated fake deletion forms.", quote: "software ne farzi forms banaye" });
  const answer = (sources: number[]) => [{ claim_id: "V1", verdict: "Supported", reasoning: `Reports confirm it [${sources[0]}].`, relevant_sources: sources }];
  // Its own source [1] confirms the forms but never calls them fake; [3] says fake, but was given for no reason of this claim
  const unsaid = [loaded("V1")];
  applyVideoClaimAnswers(answer([1]), unsaid, citations, () => null, null, { backup: false, isThin: () => false }, (n) => given[n] ?? null);
  assert.equal(unsaid[0].verdict, "Unverified");
  assert.equal(unsaid[0].verdict_note, 'The model rated this claim "Supported". Sources confirm part of this, but not that it was fake.');
  // A source given for it says fake: Supported stays
  const said = [loaded("V1")];
  applyVideoClaimAnswers(answer([1, 2]), said, citations, () => null, null, { backup: false, isThin: () => false }, (n) => given[n] ?? null);
  assert.equal(said[0].verdict, "Supported");
  // The Hindi word in the quoted line counts as the claim's too
  const lineOnly = [claim("V1", { claim: "The council's software generated deletion forms.", quote: "सॉफ्टवेयर ने फर्जी फॉर्म बनाए" })];
  applyVideoClaimAnswers(answer([1]), lineOnly, citations, () => null, null, { backup: true, isThin: () => false }, (n) => given[n] ?? null);
  assert.match(lineOnly[0].verdict_note ?? "", /not that it was fake\.$/);
  // A denial given for it ("Fake news: ... rejects") does not count, though its text says fake
  const denied = [loaded("V1")];
  const withTitles = citations.map((c) => ({ ...c, title: c.number === 3 ? "'Fake news': council rejects the forms story" : "Council forms report" }));
  applyVideoClaimAnswers(answer([1, 3]), denied, withTitles, () => null, null, { backup: false, isThin: () => false }, (n) => given[n] ?? null);
  assert.equal(denied[0].verdict, "Unverified");
  // A claim without a loaded word is not touched
  const plain = [claim("V1", { claim: "The council's software generated deletion forms." })];
  applyVideoClaimAnswers(answer([1]), plain, citations, () => null, null, { backup: false, isThin: () => false }, (n) => given[n] ?? null);
  assert.equal(plain[0].verdict, "Supported");
});

test("readPickedClaims numbers a claim that charges someone ahead of plain facts", () => {
  const lines = [
    { start: 0, end: 6, text: "The Rivermouth dam holds 40 million litres." },
    { start: 6, end: 12, text: "Mayor Quill hid the dam's real costs from the council." },
    { start: 12, end: 18, text: "The dam was finished in 1998." },
  ];
  const claims = readPickedClaims(
    {
      claims: [
        { segment: 0, claim: "The Rivermouth dam holds 40 million litres.", quote: "holds 40 million litres", query: "Rivermouth dam 40 million litres", topic: "dam capacity" },
        { segment: 2, claim: "The dam was finished in 1998.", quote: "finished in 1998", query: "Rivermouth dam finished 1998", topic: "dam age" },
        { segment: 1, claim: "Mayor Quill hid the dam's real costs.", quote: "hid the dam's real costs", query: "Mayor Quill dam costs", topic: "dam costs" },
      ],
    },
    lines
  );
  assert.deepEqual(claims.map((c) => [c.id, c.segment]), [["V1", 1], ["V2", 0], ["V3", 2]]);
  // Topic groups follow the new order
  assert.deepEqual(claims.map((c) => c.group), [1, 2, 3]);
});

test("an audio file's speech: lossless files up to 2 minutes, others up to 5", () => {
  // A WAV, AIFF or FLAC file over 2 minutes is not re-encoded, and the reason says so
  assert.match(audioFileSkipReason({ durationSeconds: 121, codec: "pcm_s16le", hasAudio: true }) ?? "", /WAV or AIFF file is 2:01 long.*not re-encoded.*MP3 and M4A files are checked up to 5:00/);
  assert.match(audioFileSkipReason({ durationSeconds: 150, codec: "flac", hasAudio: true }) ?? "", /The FLAC file is 2:30 long/);
  assert.equal(audioFileSkipReason({ durationSeconds: 120, codec: "pcm_s16be", hasAudio: true }), null);
  // MP3 and M4A keep the 5-minute limit
  assert.equal(audioFileSkipReason({ durationSeconds: 299, codec: "mp3", hasAudio: true }), null);
  assert.equal(audioFileSkipReason({ durationSeconds: 240, codec: "aac", hasAudio: true }), null);
  assert.match(audioFileSkipReason({ durationSeconds: 301, codec: "mp3", hasAudio: true }) ?? "", /5:01 long, over the 5:00 limit/);
  assert.match(audioFileSkipReason({ durationSeconds: null, codec: "mp3", hasAudio: true }) ?? "", /length could not be read/);
  assert.match(audioFileSkipReason({ durationSeconds: 60, codec: null, hasAudio: false }) ?? "", /No audio stream/);
});

test("a claim no source speaks to names the media it was found in", () => {
  assert.equal(noRelevantSourceReason(null), NOT_SEARCHED);
  assert.equal(noRelevantSourceReason(null, "audio file"), "Not searched. No source found for the audio file speaks to it.");
  assert.equal(noRelevantSourceReason(null, "image"), "Not searched. No source found for the image speaks to it.");
});

test("applyVideoClaimAnswers shows a claim a fact-check card rates as Unverified when its source states only one part", () => {
  const headline = "Fake claim that Mayor Quill opened the Riverton Dam during the Harbor Union strike";
  const card = claim("V1", { kind: "fact_check", speaker: "Example Fact Check", rated_claim: headline, claim: `Example Fact Check rated the claim "${headline}" as Fake` });
  const rated = claim("V2", { claim: "Mayor Quill opened the Riverton Dam during the Harbor Union strike." });
  const other = claim("V3", { claim: "The Riverton Dam holds 40 million litres of water." });
  const sources: Record<number, { source_type: string; can_tie_media: boolean; text: string; url: string }> = {
    1: { source_type: "news", can_tie_media: false, text: "Harbor Union strike protests took place around political events.", url: "https://valleytimes.example/a" },
    2: { source_type: "news", can_tie_media: false, text: "The Riverton Dam holds 40 million litres of water, engineers said.", url: "https://valleytimes.example/b" },
  };
  applyVideoClaimAnswers(
    [
      { claim_id: "V2", verdict: "Supported", reasoning: "Protests took place around political events [1]." },
      { claim_id: "V3", verdict: "Supported", reasoning: "Engineers said so [2]." },
    ],
    [card, rated, other],
    [
      { number: 1, source_type: "news" },
      { number: 2, source_type: "news" },
    ],
    (n) => sources[n] ?? null,
    null,
    null,
    (n) => sources[n]?.text ?? null,
    "image"
  );
  assert.equal(rated.verdict, "Unverified");
  assert.equal(rated.verdict_note, "The image marks this claim as false, and no source confirms it.");
  assert.equal(other.verdict, "Supported");
});

test("a claim no source speaks to says what its search did: where it found no results, nothing relevant, or the search limit", () => {
  const ran = { status: "ran" as const, query: "dam opened 1998", reason: null, results: 0, added: 0, lead: "V1", for: "claim" as const };
  assert.equal(noRelevantSourceReason(null, "image", ran), "Searched the web, no results.");
  assert.equal(noRelevantSourceReason(null, "image", { ...ran, site: "factcheck.example.org" }), "Searched factcheck.example.org, no results.");
  assert.equal(noRelevantSourceReason(null, "video", { ...ran, results: 6, added: 3 }), "Searched the web, nothing relevant.");
  assert.equal(noRelevantSourceReason(null, "video", { ...ran, for: "article" }), "Searched for the article shown, no results.");
  const skipped = { status: "skipped" as const, query: "dam opened 1998", reason: "No search of its own", results: 0, added: 0 };
  assert.equal(noRelevantSourceReason(null, "image", skipped), "Not searched: the image's search limit. No source found for the image speaks to it.");
  assert.equal(noRelevantSourceReason(null, "audio file", null), "Not searched. No source found for the audio file speaks to it.");
  // Only a claim the limit left out is given the limit as its reason
  for (const reason of [noRelevantSourceReason(null, "image", ran), noRelevantSourceReason(null, "image", { ...ran, results: 4 }), noRelevantSourceReason(null, "image", null)]) {
    assert.ok(!reason.includes("search limit"), reason);
  }
  // A claim is given its own search's reason through the answers
  const searched = claim("V1", { search: { ...ran, site: "factcheck.example.org" } });
  applyVideoClaimAnswers([{ claim_id: "V1", verdict: "Unverified", reasoning: "Nothing found.", relevant_sources: [] }], [searched], [{ number: 1, source_type: "news" }], () => null, null, null, null, "image");
  assert.equal(searched.verdict_note, "Searched factcheck.example.org, no results.");
});

test("the number rule keeps Contradicted when a fact-check says the quote was never made, and still applies to a real number dispute", () => {
  const quoteClaim = claim("V1", { claim: "Mara Velloso said the Harbour Board paid 4,000 crore for the ferries." });
  const citations = [
    { number: 1, source_type: "news", title: "Harbour Board ferry deal" },
    { number: 2, source_type: "fact-checker", title: "Fake headline falsely attributes quote to Mara Velloso" },
  ];
  const texts: Record<number, string> = { 1: "The Harbour Board paid 4,000 crore for the ferries.", 2: "The quote was never made by Velloso." };
  const source = (n: number) => (texts[n] ? { source_type: citations[n - 1].source_type, can_tie_media: false, text: texts[n], url: `https://example.test/${n}` } : null);
  applyVideoClaimAnswers([{ claim_id: "V1", verdict: "Contradicted", reasoning: "The fact-check [2] shows the quote is fake." }], [quoteClaim], citations, source, null, null, (n) => texts[n] ?? null);
  assert.equal(quoteClaim.verdict, "Contradicted");
  assert.equal(quoteClaim.verdict_note, null);

  // A number dispute: the model's reason names a figure, and a given source has the claim's own figure
  const numberClaim = claim("V1", { claim: "The Harbour Board paid 4,000 crore for the ferries." });
  applyVideoClaimAnswers([{ claim_id: "V1", verdict: "Contradicted", reasoning: "The board says it paid 3,200 crore [1]." }], [numberClaim], citations, source, null, null, (n) => texts[n] ?? null);
  assert.equal(numberClaim.verdict, "Unverified");
  assert.match(numberClaim.verdict_note ?? "", /source \[1\] gives 4,000 crore, within 5% of the claim's 4,000 crore/);
});
