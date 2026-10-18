// Tests for the speech and screen check's rules. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { audioOutputFor, formatClock, speechSkipReason } from "./videoSpeech";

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
