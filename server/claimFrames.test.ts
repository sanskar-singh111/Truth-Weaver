// Tests for where and how the claim frames are cut. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { claimFrameRunArgs, claimFramesPerRun, claimFrameTime, inRuns, isWholeJpeg, readClaimFrameLimit, readVideoLayout } from "./claimFrames";

test("CLAIM_FRAME_LIMIT is 5 unset, takes 0 to 15, and keeps 5 for anything else", () => {
  assert.deepEqual(readClaimFrameLimit(undefined), { value: 5, warning: null });
  assert.deepEqual(readClaimFrameLimit(" "), { value: 5, warning: null });
  assert.equal(readClaimFrameLimit("0").value, 0);
  assert.equal(readClaimFrameLimit(" 8 ").value, 8);
  assert.equal(readClaimFrameLimit("15").value, 15);
  for (const raw of ["16", "-1", "2.5", "five", '"5"']) {
    const setting = readClaimFrameLimit(raw);
    assert.equal(setting.value, 5, raw);
    assert.ok(setting.warning, raw);
  }
});

test("the keyframes and frame size are read from ffprobe's compact listing", () => {
  const listing = [
    "stream|width=720|height=1280",
    "packet|pts_time=0.000000|flags=K__",
    "packet|pts_time=0.083417|flags=___",
    "packet|pts_time=10.218552|flags=K__",
    "packet|pts_time=6.756757|flags=K_D",
    "packet|pts_time=N/A|flags=K__",
    "",
  ].join("\n");
  assert.deepEqual(readVideoLayout(listing), { keyframes: [0, 6.756757, 10.218552], width: 720, height: 1280 });
  assert.deepEqual(readVideoLayout(""), { keyframes: [], width: null, height: null });
});

test("a claim's frame is cut at the keyframe in its line nearest the middle, else in the middle", () => {
  const keyframes = [0, 6.756757, 10.218552, 17.684351];
  // Middle 8.25: 6.76 is nearer than 10.22
  assert.deepEqual(claimFrameTime({ start: 5, end: 11.5 }, 84, keyframes), { seconds: 6.8, keyframe: 6.756757 });
  assert.deepEqual(claimFrameTime({ start: 9, end: 12 }, 84, keyframes), { seconds: 10.2, keyframe: 10.218552 });
  // No keyframe inside the line
  assert.deepEqual(claimFrameTime({ start: 11, end: 15 }, 84, keyframes), { seconds: 13, keyframe: null });
  assert.deepEqual(claimFrameTime({ start: 5, end: 11.5 }, 134), { seconds: 8.3, keyframe: null });
});

test("a claim's frame is never cut at or past the video's end", () => {
  assert.deepEqual(claimFrameTime({ start: 130, end: 140 }, 134), { seconds: 133.5, keyframe: null });
  assert.deepEqual(claimFrameTime({ start: 130, end: 140 }, 134, [133.8]), { seconds: 133.5, keyframe: null });
  assert.deepEqual(claimFrameTime({ start: 0, end: 0 }, null), { seconds: 0, keyframe: null });
});

test("one run cuts as many frames as fit about 10 megapixels, one when the size is unknown", () => {
  assert.equal(claimFramesPerRun(720, 1280), 10);
  assert.equal(claimFramesPerRun(1920, 1080), 4);
  assert.equal(claimFramesPerRun(3840, 2160), 1);
  assert.equal(claimFramesPerRun(null, null), 1);
  assert.deepEqual(inRuns([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  assert.deepEqual(inRuns([1, 2], 10), [[1, 2]]);
  assert.deepEqual(inRuns([], 3), []);
});

test("one ffmpeg run has an input per frame, seeking to its keyframe or its time", () => {
  const args = claimFrameRunArgs(
    "/tmp/v.mp4",
    [
      { seconds: 10.2, keyframe: 10.218552, out: "/tmp/a.jpg" },
      { seconds: 13, keyframe: null, out: "/tmp/b.jpg" },
    ],
    ["-protocol_whitelist", "file"],
    ["-threads", "1"]
  );
  assert.deepEqual(args, [
    "-v", "error",
    "-protocol_whitelist", "file", "-noaccurate_seek", "-ss", "10.220", "-threads", "1", "-i", "/tmp/v.mp4",
    "-protocol_whitelist", "file", "-ss", "13", "-threads", "1", "-i", "/tmp/v.mp4",
    "-map", "0:v:0", "-frames:v", "1", "-q:v", "2", "-y", "/tmp/a.jpg",
    "-map", "1:v:0", "-frames:v", "1", "-q:v", "2", "-y", "/tmp/b.jpg",
  ]);
});

test("a half-written JPEG is not kept", () => {
  const whole = Buffer.concat([Buffer.from([0xff, 0xd8]), Buffer.alloc(2000), Buffer.from([0xff, 0xd9])]);
  assert.equal(isWholeJpeg(whole), true);
  assert.equal(isWholeJpeg(whole.subarray(0, 1500)), false);
  assert.equal(isWholeJpeg(Buffer.from([0xff, 0xd9])), false);
  assert.equal(isWholeJpeg(null), false);
});
