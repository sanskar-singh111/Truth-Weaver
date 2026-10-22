// ffmpeg and ffprobe open a linked video by URL and would connect wherever that URL, or a
// redirect from it, points. Instead they are given the address of a short-lived relay on
// 127.0.0.1 that fetches the one linked URL through safeFetch (so private addresses and every
// redirect are checked) and passes Range requests through, so ffmpeg can seek as before.

import http from "http";
import crypto from "crypto";
import { AddressInfo } from "net";
import { Readable } from "stream";
import { safeFetch } from "./safeFetch";

// ffmpeg input options for the relay: plain HTTP to the relay only, and only video containers
// (no HLS or concat playlists, which would make ffmpeg fetch other URLs itself)
export const FFMPEG_RELAY_INPUT_ARGS = ["-protocol_whitelist", "http,tcp", "-format_whitelist", "mov,matroska,avi"];
// ffmpeg input options for a file on disk: no network, video containers only
export const FFMPEG_FILE_INPUT_ARGS = ["-protocol_whitelist", "file", "-format_whitelist", "mov,matroska,avi"];
// ffmpeg input options for an uploaded audio file on disk: no network, the audio formats the
// upload accepts only (M4A is read by the mov demuxer)
export const FFMPEG_AUDIO_FILE_INPUT_ARGS = ["-protocol_whitelist", "file", "-format_whitelist", "mov,mp3,wav,aiff,flac,ogg,aac"];

const RELAY_REQUEST_TIMEOUT_MS = 30_000;
// The most one relayed response may carry; ffmpeg reads a few ranges, not whole long videos
const RELAY_MAX_BYTES = 512 * 1024 * 1024;

const RELAY_HEADERS: Record<string, string> = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36",
  Accept: "*/*",
  "Accept-Encoding": "identity",
};

/** Runs `fn` with a relay URL for `targetUrl`, and closes the relay when `fn` settles. */
export async function withMediaRelay<T>(targetUrl: string, fn: (relayUrl: string) => Promise<T>): Promise<T> {
  const token = crypto.randomBytes(16).toString("hex");
  const server = http.createServer(async (req, res) => {
    if (req.url !== `/${token}` || (req.method !== "GET" && req.method !== "HEAD")) {
      res.writeHead(404).end();
      return;
    }
    try {
      const headers = { ...RELAY_HEADERS, ...(typeof req.headers.range === "string" ? { Range: req.headers.range } : {}) };
      const upstream = await safeFetch(targetUrl, {
        method: req.method,
        headers,
        signal: AbortSignal.timeout(RELAY_REQUEST_TIMEOUT_MS),
        maxBytes: RELAY_MAX_BYTES,
      });
      const pass: Record<string, string> = {};
      for (const name of ["content-type", "content-length", "content-range", "accept-ranges"]) {
        const value = upstream.headers.get(name);
        if (value) pass[name] = value;
      }
      res.writeHead(upstream.status, pass);
      if (!upstream.body || req.method === "HEAD") {
        res.end();
        return;
      }
      const body = Readable.fromWeb(upstream.body as any);
      body.on("error", () => res.destroy());
      res.on("close", () => body.destroy());
      body.pipe(res);
    } catch (err: any) {
      console.warn(`[MediaRelay] Linked video not fetched: ${err?.message || err}`);
      if (!res.headersSent) res.writeHead(502).end();
      else res.destroy();
    }
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  try {
    return await fn(`http://127.0.0.1:${(server.address() as AddressInfo).port}/${token}`);
  } finally {
    server.closeAllConnections();
    server.close();
  }
}
