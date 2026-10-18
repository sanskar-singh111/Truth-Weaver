// Tests for the speech and screen check's rules. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  audioOutputFor,
  claimFrameSeconds,
  describeGroqLimits,
  formatClock,
  readClaimScreens,
  readGroqLimits,
  readPickedClaims,
  readWhisperSegments,
  speechSkipReason,
  transcriptForModel,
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
});

test("readWhisperSegments copes with an answer without segments", () => {
  assert.deepEqual(readWhisperSegments({ text: "hello" }), { language: null, segments: [], dropped: 0 });
  assert.deepEqual(readWhisperSegments(null), { language: null, segments: [], dropped: 0 });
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

test("readPickedClaims takes at most three, and none from an answer without a usable list", () => {
  const many = { claims: [0, 1, 2, 3].map((i) => ({ segment: i, claim: `Claim number ${i} about the dam.`, query: `dam claim ${i}` })) };
  assert.equal(readPickedClaims(many, SEGMENTS).length, 3);
  assert.deepEqual(readPickedClaims({ claims: [] }, SEGMENTS), []);
  assert.deepEqual(readPickedClaims({ answer: "none" }, SEGMENTS), []);
  // A query left with only one word after redaction is not searched
  assert.deepEqual(readPickedClaims({ claims: [{ segment: 3, claim: "A phone number was read out.", query: "98765 43210" }] }, SEGMENTS), []);
});

test("a claim's frame is cut in the middle of its line, and never at or past the video's end", () => {
  assert.equal(claimFrameSeconds({ start: 5, end: 11.5 }, 134), 8.3);
  assert.equal(claimFrameSeconds({ start: 130, end: 140 }, 134), 133.5);
  assert.equal(claimFrameSeconds({ start: 0, end: 0 }, null), 0);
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
