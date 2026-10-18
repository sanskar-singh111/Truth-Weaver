// The files a request writes while it checks a video: a private temp directory that is always
// removed when the work ends, and a linked video downloaded once into it, so its frames and its
// audio are read from disk instead of through one ranged download per frame.

import fs from "fs";
import os from "os";
import path from "path";
import { pipeline } from "stream/promises";
import { Readable, Transform } from "stream";
import { safeFetch, ResponseTooLargeError } from "./safeFetch";

// Every temp directory and frame file this server writes starts with one of these
export const TEMP_PREFIXES = ["truth_upload_", "truth_frame_"];

/**
 * Runs `fn` with a private temp directory and removes the directory and everything in it
 * afterwards, whether `fn` returns or throws. `parent` is the system temp folder unless given.
 */
export async function withTempDir<T>(fn: (dir: string) => Promise<T>, parent: string = os.tmpdir()): Promise<T> {
  const dir = await fs.promises.mkdtemp(path.join(parent, TEMP_PREFIXES[0]));
  try {
    return await fn(dir);
  } finally {
    await fs.promises
      .rm(dir, { recursive: true, force: true })
      .catch((e: any) => console.warn(`[Media] Could not delete temp directory ${dir}: ${e.message}`));
  }
}

/** Removes temp directories and frames older than an hour that a crashed process left behind */
export async function removeStaleTempFiles(parent: string = os.tmpdir(), maxAgeMs: number = 60 * 60_000): Promise<void> {
  const cutoff = Date.now() - maxAgeMs;
  const names = await fs.promises.readdir(parent).catch(() => [] as string[]);
  for (const name of names) {
    if (!TEMP_PREFIXES.some((prefix) => name.startsWith(prefix))) continue;
    const full = path.join(parent, name);
    const stat = await fs.promises.stat(full).catch(() => null);
    if (stat && stat.mtimeMs < cutoff) await fs.promises.rm(full, { recursive: true, force: true }).catch(() => {});
  }
}

export type VideoDownload = { ok: true; bytes: number; seconds: number } | { ok: false; error: string };

const DOWNLOAD_HEADERS: Record<string, string> = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36",
  Accept: "*/*",
  "Accept-Encoding": "identity",
};

/**
 * Streams a linked video to `filePath` through safeFetch (the same private-address and redirect
 * checks as every user-supplied URL), at most `maxBytes`. It never holds the file in memory. On
 * any failure the partly written file is removed and the reason comes back; it never throws.
 * `fetcher` is safeFetch unless a test gives another.
 */
export async function downloadVideoToFile(
  url: string,
  filePath: string,
  options: { maxBytes: number; timeoutMs: number; signal?: AbortSignal },
  fetcher: typeof safeFetch = safeFetch
): Promise<VideoDownload> {
  const startedAt = Date.now();
  const signals = [AbortSignal.timeout(Math.max(1, options.timeoutMs)), ...(options.signal ? [options.signal] : [])];
  try {
    const resp = await fetcher(url, { headers: DOWNLOAD_HEADERS, signal: AbortSignal.any(signals), maxBytes: options.maxBytes });
    if (!resp.ok || !resp.body) {
      await resp.body?.cancel().catch(() => {});
      return { ok: false, error: `HTTP ${resp.status}` };
    }
    const declared = Number(resp.headers.get("content-length"));
    if (Number.isFinite(declared) && declared > options.maxBytes) {
      await resp.body.cancel().catch(() => {});
      return { ok: false, error: `the file is ${(declared / 1024 / 1024).toFixed(1)} MB, over the ${(options.maxBytes / 1024 / 1024).toFixed(0)} MB limit` };
    }
    let bytes = 0;
    const counter = new Transform({
      transform(chunk, _enc, done) {
        bytes += chunk.length;
        if (bytes > options.maxBytes) done(new ResponseTooLargeError(options.maxBytes));
        else done(null, chunk);
      },
    });
    await pipeline(Readable.fromWeb(resp.body as any), counter, fs.createWriteStream(filePath));
    return { ok: true, bytes, seconds: Number(((Date.now() - startedAt) / 1000).toFixed(1)) };
  } catch (err: any) {
    await fs.promises.rm(filePath, { force: true }).catch(() => {});
    const error =
      err instanceof ResponseTooLargeError || err?.name === "ResponseTooLargeError"
        ? `the file is over the ${(options.maxBytes / 1024 / 1024).toFixed(0)} MB limit`
        : err?.name === "TimeoutError"
        ? `not downloaded within ${(options.timeoutMs / 1000).toFixed(0)}s`
        : err?.name === "AbortError"
        ? "stopped: the time for the speech and screen check ran out"
        : err?.message || String(err);
    return { ok: false, error };
  }
}
