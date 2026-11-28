// Tests for reading a video or audio file's metadata tags from ffprobe's JSON. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { fileTagsFromProbe } from "./mediaTags";

test("container tags come first, then each stream's, and the codecs and duration are read", () => {
  const tags = fileTagsFromProbe({
    format: {
      duration: "12.3456",
      tags: { creation_time: "2026-05-01T10:00:00.000000Z", "com.apple.quicktime.make": "PhoneCo", "com.apple.quicktime.model": "Phone 9", encoder: "Lavf60.1.100" },
    },
    streams: [
      { codec_type: "video", codec_name: "hevc", tags: { handler_name: "Core Media Video", encoder: "stream encoder" } },
      { codec_type: "audio", codec_name: "aac", tags: { handler_name: "Core Media Audio" } },
    ],
  });
  assert.deepEqual(tags, {
    creation_time: "2026-05-01T10:00:00.000000Z",
    encoder: "Lavf60.1.100",
    handler_name: "Core Media Video",
    make: "PhoneCo",
    model: "Phone 9",
    location_present: false,
    duration_seconds: 12.35,
    video_codec: "hevc",
    audio_codec: "aac",
  });
});

test("a location is reported only as present, and tag keys are read in any case", () => {
  const tags = fileTagsFromProbe({
    format: { tags: { "com.apple.quicktime.location.ISO6709": "+12.3456+076.5432/", "COM.ANDROID.MANUFACTURER": "Maker" } },
    streams: [],
  });
  assert.equal(tags.location_present, true);
  assert.equal(tags.make, "Maker");
  assert.ok(!JSON.stringify(tags).includes("12.3456"));
});

test("a file without tags gives nulls, and odd values are cleaned or left out", () => {
  const tags = fileTagsFromProbe({
    format: { duration: "N/A", tags: { encoder: "  ", creation_time: "x\u0000y" } },
    streams: [{ codec_type: "video", codec_name: "mjpeg", disposition: { attached_pic: 1 } }, { codec_type: "audio", codec_name: "mp3" }],
  });
  assert.equal(tags.encoder, null);
  assert.equal(tags.creation_time, "x y");
  assert.equal(tags.duration_seconds, null);
  // Cover art is not the video stream
  assert.equal(tags.video_codec, null);
  assert.equal(tags.audio_codec, "mp3");
  assert.deepEqual(fileTagsFromProbe(null), {
    creation_time: null,
    encoder: null,
    handler_name: null,
    make: null,
    model: null,
    location_present: false,
    duration_seconds: null,
    video_codec: null,
    audio_codec: null,
  });
  assert.equal(fileTagsFromProbe({ format: { tags: { encoder: "e".repeat(500) } } }).encoder?.length, 120);
});
