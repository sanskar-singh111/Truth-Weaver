// Tests for the request's temp directory and the one download of a linked video. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import os from "os";
import path from "path";
import { downloadVideoToFile, removeStaleTempFiles, withTempDir } from "./videoFile";

const scratch = () => fs.mkdtempSync(path.join(os.tmpdir(), "videofile_test_"));

// A stand-in for safeFetch: answers with `chunks` as the body, failing after them when `failAfter` is set
function fakeFetch(chunks: Buffer[], options: { status?: number; length?: number; failAfter?: Error } = {}) {
  return (async () => {
    const body = new ReadableStream({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(new Uint8Array(chunk));
        if (options.failAfter) controller.error(options.failAfter);
        else controller.close();
      },
    });
    const headers = new Headers(options.length !== undefined ? { "content-length": String(options.length) } : {});
    return new Response(body, { status: options.status ?? 200, headers });
  }) as any;
}

test("withTempDir removes its directory after the work returns", async () => {
  const parent = scratch();
  let seen = "";
  const value = await withTempDir(async (dir) => {
    seen = dir;
    fs.writeFileSync(path.join(dir, "linked-video.mp4"), "x");
    return 7;
  }, parent);
  assert.equal(value, 7);
  assert.equal(fs.existsSync(seen), false);
});

test("withTempDir removes its directory, and the downloaded video in it, when the work throws", async () => {
  const parent = scratch();
  let seen = "";
  await assert.rejects(
    withTempDir(async (dir) => {
      seen = dir;
      const file = path.join(dir, "linked-video.mp4");
      const download = await downloadVideoToFile("https://example.test/v.mp4", file, { maxBytes: 1024, timeoutMs: 5000 }, fakeFetch([Buffer.alloc(500, 1)]));
      assert.equal(download.ok, true);
      assert.equal(fs.statSync(file).size, 500);
      throw new Error("a later step failed");
    }, parent),
    /a later step failed/
  );
  assert.equal(fs.existsSync(seen), false);
  assert.deepEqual(fs.readdirSync(parent), []);
});

test("downloadVideoToFile writes the whole body to the file and reports its size", async () => {
  const dir = scratch();
  const file = path.join(dir, "v.mp4");
  const result = await downloadVideoToFile("https://example.test/v.mp4", file, { maxBytes: 10_000, timeoutMs: 5000 }, fakeFetch([Buffer.alloc(3000, 2), Buffer.alloc(2000, 3)]));
  assert.equal(result.ok, true);
  assert.equal(result.ok && result.bytes, 5000);
  assert.equal(fs.statSync(file).size, 5000);
});

test("downloadVideoToFile refuses a file over the limit and leaves no partial file", async () => {
  const dir = scratch();
  const file = path.join(dir, "v.mp4");
  const result = await downloadVideoToFile("https://example.test/v.mp4", file, { maxBytes: 1000, timeoutMs: 5000 }, fakeFetch([Buffer.alloc(800), Buffer.alloc(800)]));
  assert.equal(result.ok, false);
  assert.match(!result.ok ? result.error : "", /over the/);
  assert.equal(fs.existsSync(file), false);
});

test("downloadVideoToFile refuses a declared length over the limit before reading the body", async () => {
  const dir = scratch();
  const file = path.join(dir, "v.mp4");
  const result = await downloadVideoToFile("https://example.test/v.mp4", file, { maxBytes: 1000, timeoutMs: 5000 }, fakeFetch([Buffer.alloc(10)], { length: 5_000_000 }));
  assert.equal(result.ok, false);
  assert.equal(fs.existsSync(file), false);
});

test("downloadVideoToFile removes the partial file when the body fails part way", async () => {
  const dir = scratch();
  const file = path.join(dir, "v.mp4");
  const result = await downloadVideoToFile("https://example.test/v.mp4", file, { maxBytes: 10_000, timeoutMs: 5000 }, fakeFetch([Buffer.alloc(400)], { failAfter: new Error("connection reset") }));
  assert.equal(result.ok, false);
  assert.equal(fs.existsSync(file), false);
});

test("downloadVideoToFile reports an HTTP error without writing a file", async () => {
  const dir = scratch();
  const file = path.join(dir, "v.mp4");
  const result = await downloadVideoToFile("https://example.test/v.mp4", file, { maxBytes: 1000, timeoutMs: 5000 }, fakeFetch([], { status: 404 }));
  assert.deepEqual(result, { ok: false, error: "HTTP 404" });
  assert.equal(fs.existsSync(file), false);
});

test("removeStaleTempFiles removes old temp directories of this server only", async () => {
  const parent = scratch();
  const old = path.join(parent, "truth_upload_old");
  const fresh = path.join(parent, "truth_upload_new");
  const other = path.join(parent, "someone_else");
  for (const dir of [old, fresh, other]) fs.mkdirSync(dir);
  const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60_000);
  fs.utimesSync(old, twoHoursAgo, twoHoursAgo);
  fs.utimesSync(other, twoHoursAgo, twoHoursAgo);
  await removeStaleTempFiles(parent);
  assert.equal(fs.existsSync(old), false);
  assert.equal(fs.existsSync(fresh), true);
  assert.equal(fs.existsSync(other), true);
});
