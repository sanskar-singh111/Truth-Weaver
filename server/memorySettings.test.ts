// Tests for the memory settings. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFfmpegThreads, readHeicMaxDecodeMegapixels } from "./memorySettings";

test("unset, ffmpeg gets one thread and HEIC images are not decoded", () => {
  assert.deepEqual(readFfmpegThreads(undefined), { value: 1, warning: null });
  assert.deepEqual(readFfmpegThreads("  "), { value: 1, warning: null });
  assert.deepEqual(readHeicMaxDecodeMegapixels(undefined), { value: 0, warning: null });
  assert.deepEqual(readHeicMaxDecodeMegapixels(""), { value: 0, warning: null });
});

test("set values are used", () => {
  assert.equal(readFfmpegThreads("2").value, 2);
  assert.equal(readFfmpegThreads(" 1 ").value, 1);
  assert.equal(readHeicMaxDecodeMegapixels("0").value, 0);
  assert.equal(readHeicMaxDecodeMegapixels("4.5").value, 4.5);
});

test("0 leaves the threads to ffmpeg, and any lifts the HEIC limit", () => {
  assert.deepEqual(readFfmpegThreads("0"), { value: 0, warning: null });
  assert.deepEqual(readHeicMaxDecodeMegapixels("any"), { value: null, warning: null });
  assert.deepEqual(readHeicMaxDecodeMegapixels("ANY"), { value: null, warning: null });
});

test("a value that cannot be read keeps the safe default and says so", () => {
  for (const raw of ['"1"', "one", "1.5", "-1"]) {
    const setting = readFfmpegThreads(raw);
    assert.equal(setting.value, 1, raw);
    assert.ok(setting.warning, raw);
  }
  for (const raw of ['"0"', "0 MP", "-2", "none"]) {
    const setting = readHeicMaxDecodeMegapixels(raw);
    assert.equal(setting.value, 0, raw);
    assert.ok(setting.warning, raw);
  }
});
