// What media a verification response may carry. A response is downloaded by the browser, kept
// in its history and printed, so it never holds an uploaded video or a full-size frame: a video
// is played from the browser's own copy of the file, and frames go out as small JPEG thumbnails
// (see makeThumbnail). capResponseMedia is the last guard before the response is sent.

import { spawn } from "child_process";

// Largest response for one verification, in bytes, for any kind of request (see capResponseMedia)
export const RESPONSE_MAX_BYTES = 2 * 1024 * 1024;
// Width of a frame thumbnail, in pixels, and its JPEG quality (ffmpeg's -q:v: 2 is best, 31 worst)
export const THUMBNAIL_WIDTH = 320;
// Width of the thumbnail of a frame cut at a video claim, shown small on the claim's card. Measured
// on two 720x1280 phone videos: 6 to 9 KB each, so the most claim frames (CLAIM_FRAME_LIMIT, at
// most 15) add 12 KB or less each to a response as data URLs.
export const CLAIM_FRAME_THUMBNAIL_WIDTH = 160;
const THUMBNAIL_QUALITY = 6;
const THUMBNAIL_TIMEOUT_MS = 5_000;
// A thumbnail larger than this is not sent
const THUMBNAIL_MAX_BYTES = 60 * 1024;

/**
 * A JPEG of `image` (any format ffmpeg reads) scaled down to `width` pixels wide, or
 * null when ffmpeg is missing, fails, takes longer than THUMBNAIL_TIMEOUT_MS or gives a file
 * over THUMBNAIL_MAX_BYTES. The image goes in and the thumbnail comes out through pipes, so
 * nothing is written to disk.
 */
export function makeThumbnail(ffmpegBin: string | null | undefined, image: Buffer, extraArgs: string[] = [], width: number = THUMBNAIL_WIDTH): Promise<Buffer | null> {
  if (!ffmpegBin || image.length === 0) return Promise.resolve(null);
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let done = false;
    const finish = (value: Buffer | null) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(value);
    };
    const child = spawn(
      ffmpegBin,
      ["-hide_banner", "-loglevel", "error", ...extraArgs, "-i", "pipe:0", "-frames:v", "1", "-vf", `scale='min(${width},iw)':-2`, "-q:v", String(THUMBNAIL_QUALITY), "-f", "image2", "-c:v", "mjpeg", "pipe:1"],
      { stdio: ["pipe", "pipe", "ignore"] }
    );
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      finish(null);
    }, THUMBNAIL_TIMEOUT_MS);
    child.stdout.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > THUMBNAIL_MAX_BYTES) {
        child.kill("SIGKILL");
        finish(null);
        return;
      }
      chunks.push(chunk);
    });
    child.on("error", () => finish(null));
    child.on("close", (code) => finish(code === 0 && size > 0 ? Buffer.concat(chunks) : null));
    child.stdin.on("error", () => {});
    child.stdin.end(image);
  });
}

// An uploaded image larger than this is not sent back as its preview
const IMAGE_PREVIEW_MAX_BYTES = 15 * 1024 * 1024;

/**
 * The preview an upload gets in the response: for a video, only the small thumbnail of one of
 * its frames (never the video), for an image the image itself as a data URL (up to
 * IMAGE_PREVIEW_MAX_BYTES), for an audio file none. undefined when there is none.
 */
export function uploadedMediaPreview(input: { isVideo: boolean; buffer?: Buffer | null; mime?: string | null; videoThumbnail?: string | null }): string | undefined {
  if (input.isVideo) return input.videoThumbnail ?? undefined;
  // An audio file (or anything else) is never sent back
  if (!input.buffer || !input.mime?.startsWith("image/") || input.buffer.length > IMAGE_PREVIEW_MAX_BYTES) return undefined;
  return `data:${input.mime};base64,${input.buffer.toString("base64")}`;
}

/** A JPEG as a data URL */
export function jpegDataUrl(jpeg: Buffer): string {
  return `data:image/jpeg;base64,${jpeg.toString("base64")}`;
}

/** The size of a response as sent, in bytes */
export function responseBytes(response: unknown): number {
  return Buffer.byteLength(JSON.stringify(response) ?? "", "utf8");
}

// Fields that may hold an image or a video as a data URL, wherever they are in a response
const MEDIA_FIELDS = new Set(["video_url", "media_preview", "media_preview_url", "video_thumbnail", "frame_url", "image_url", "frame_thumbnail", "preview_image"]);

/**
 * The last guard for any response: when it is over RESPONSE_MAX_BYTES, every
 * data URL in a media field is taken out, largest first, until it fits. Returns what was taken
 * out (as "path (bytes)"), empty when nothing was. Links (http, https, blob, a proxy path) stay.
 */
export function capResponseMedia(response: Record<string, any>, maxBytes: number = RESPONSE_MAX_BYTES): string[] {
  const removed: string[] = [];
  if (responseBytes(response) <= maxBytes) return removed;
  const found: Array<{ holder: any; key: string; path: string; bytes: number }> = [];
  const walk = (node: any, path: string) => {
    if (!node || typeof node !== "object") return;
    for (const [key, value] of Object.entries(node)) {
      const at = Array.isArray(node) ? `${path}[${key}]` : path ? `${path}.${key}` : key;
      if (MEDIA_FIELDS.has(key) && typeof value === "string" && value.startsWith("data:")) found.push({ holder: node, key, path: at, bytes: value.length });
      else walk(value, at);
    }
  };
  walk(response, "");
  for (const field of found.sort((a, b) => b.bytes - a.bytes)) {
    if (responseBytes(response) <= maxBytes) break;
    field.holder[field.key] = null;
    removed.push(`${field.path} (${field.bytes} bytes)`);
  }
  return removed;
}

/**
 * For an uploaded image whose browser keeps its own copy (it says so with the request): the
 * response's preview becomes `thumbnail` (a small JPEG data URL, as a video gets) in place of the
 * whole image, and `media_preview_is_thumbnail` says so. A copy of the response is returned with
 * its size before and after; the response is left as it was when it has no image preview or
 * there is no thumbnail.
 */
export function withThumbnailPreview<T extends Record<string, any>>(response: T, thumbnail: string | null | undefined): { response: T; before: number; after: number } {
  const before = responseBytes(response);
  const preview = response.media_preview;
  if (!thumbnail || typeof preview !== "string" || !preview.startsWith("data:image/") || response.is_video) return { response, before, after: before };
  const swapped = { ...response, media_preview: thumbnail, media_preview_is_thumbnail: true };
  return { response: swapped, before, after: responseBytes(swapped) };
}
