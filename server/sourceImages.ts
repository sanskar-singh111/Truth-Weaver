// The preview image of a source, for its card in the report: the og:image of a page the server
// already read for its text (a top source, or an article shown in a video). No page is fetched
// for its image alone. The server fetches the image itself (safeFetch), checks it, and sends a
// small JPEG of it inside the response, so the viewer's browser never loads a third-party image.
//
// An image is fetched as soon as its page is read, while the model writes its answer, and the
// response waits for it only up to SOURCE_IMAGES_WAIT_MS. The fetches of one request are found
// through AsyncLocalStorage, as the evaluation tapes are (see evalTape.ts).

import { AsyncLocalStorage } from "async_hooks";
import { imageSize } from "image-size";

// Largest image fetched, in bytes; a larger one is not downloaded past this
export const SOURCE_IMAGE_MAX_BYTES = 2 * 1024 * 1024;
export const SOURCE_IMAGE_TIMEOUT_MS = 3_000;
// Most pixels an image may have before ffmpeg decodes it: a 2 MB PNG can hold a page of pixels
// that decodes to gigabytes. 16 megapixels decode to 64 MB.
export const SOURCE_IMAGE_MAX_PIXELS = 16_000_000;
// Width of the JPEG sent, and the size it is made to fit: at SOURCE_IMAGE_WIDTH first, then at
// SOURCE_IMAGE_SMALL_WIDTH when that is over SOURCE_IMAGE_TARGET_BYTES
export const SOURCE_IMAGE_WIDTH = 240;
export const SOURCE_IMAGE_SMALL_WIDTH = 160;
export const SOURCE_IMAGE_TARGET_BYTES = 20 * 1024;
// Most sources given an image in one response
export const SOURCE_IMAGES_MAX = 6;
// How long the response waits for images still being fetched when the answer is ready
export const SOURCE_IMAGES_WAIT_MS = 2_000;

export type ImageKind = "jpeg" | "png" | "webp";

// The page's preview image, from its <meta> tags: og:image (or its secure_url), then twitter:image.
// A relative address is read against the page's own. null when there is none or it is not http(s).
export function pageImageUrl(html: string, pageUrl: string): string | null {
  const wanted = ["og:image:secure_url", "og:image", "og:image:url", "twitter:image", "twitter:image:src"];
  const found = new Map<string, string>();
  for (const tag of html.matchAll(/<meta\b[^>]*>/gi)) {
    const attrs: Record<string, string> = {};
    for (const attr of tag[0].matchAll(/([a-zA-Z_:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) {
      attrs[attr[1].toLowerCase()] = attr[2] ?? attr[3] ?? attr[4] ?? "";
    }
    const key = (attrs.property || attrs.name || "").toLowerCase();
    const content = (attrs.content ?? "").replace(/&amp;/g, "&").trim();
    if (wanted.includes(key) && content && !found.has(key)) found.set(key, content);
  }
  for (const key of wanted) {
    const raw = found.get(key);
    if (!raw) continue;
    try {
      const url = new URL(raw, pageUrl);
      if (url.protocol === "https:" || url.protocol === "http:") return url.toString();
    } catch {}
  }
  return null;
}

/** The image kind a Content-Type names, or null for any other type */
export function imageKindOfType(contentType: string | null): ImageKind | null {
  const type = (contentType ?? "").split(";")[0].trim().toLowerCase();
  if (type === "image/jpeg" || type === "image/jpg" || type === "image/pjpeg") return "jpeg";
  if (type === "image/png") return "png";
  if (type === "image/webp") return "webp";
  return null;
}

/** The image kind the file's first bytes (its signature) show, or null for anything else */
export function imageKindOfBytes(bytes: Buffer): ImageKind | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpeg";
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (bytes.length >= 12 && bytes.toString("latin1", 0, 4) === "RIFF" && bytes.toString("latin1", 8, 12) === "WEBP") return "webp";
  return null;
}

export interface SourceImageDeps {
  // safeFetch, or a stand-in in tests
  fetch: (url: string, options: { signal: AbortSignal; maxBytes: number; headers: Record<string, string> }) => Promise<Response>;
  // A JPEG of the image `width` pixels wide (ffmpeg, told the image's kind), or null
  thumbnail: (image: Buffer, kind: ImageKind, width: number) => Promise<Buffer | null>;
  timeoutMs?: number;
}

/**
 * Fetches one preview image and makes the small JPEG sent for it. It must be JPEG, PNG or WebP by
 * both its Content-Type and its own signature, at most SOURCE_IMAGE_MAX_BYTES and
 * SOURCE_IMAGE_MAX_PIXELS, before ffmpeg reads it. Returns the JPEG, or why there is none.
 */
export async function fetchSourceImage(url: string, deps: SourceImageDeps): Promise<{ jpeg: Buffer } | { error: string }> {
  const timeoutMs = deps.timeoutMs ?? SOURCE_IMAGE_TIMEOUT_MS;
  let resp: Response;
  try {
    resp = await deps.fetch(url, {
      signal: AbortSignal.timeout(timeoutMs),
      maxBytes: SOURCE_IMAGE_MAX_BYTES,
      headers: { accept: "image/jpeg,image/png,image/webp" },
    });
  } catch (err: any) {
    return { error: err?.name === "TimeoutError" ? `timed out after ${timeoutMs / 1000}s` : err?.message || "fetch error" };
  }
  const drop = async (error: string) => {
    await resp.body?.cancel().catch(() => {});
    return { error };
  };
  if (!resp.ok) return drop(`HTTP ${resp.status}`);
  const declared = Number(resp.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > SOURCE_IMAGE_MAX_BYTES) return drop(`${declared} bytes, over the ${SOURCE_IMAGE_MAX_BYTES} limit`);
  const contentType = resp.headers.get("content-type");
  const kind = imageKindOfType(contentType);
  if (!kind) return drop(`not JPEG, PNG or WebP (Content-Type ${contentType || "missing"})`);
  let bytes: Buffer;
  try {
    bytes = Buffer.from(await resp.arrayBuffer());
  } catch (err: any) {
    return { error: err?.code === "RESPONSE_TOO_LARGE" ? `over the ${SOURCE_IMAGE_MAX_BYTES} byte limit` : err?.name === "TimeoutError" ? `timed out after ${timeoutMs / 1000}s` : err?.message || "read error" };
  }
  const signature = imageKindOfBytes(bytes);
  if (signature !== kind) return { error: `the file's signature (${signature ?? "not an image"}) does not match its Content-Type (${kind})` };
  let pixels: number;
  try {
    const size = imageSize(bytes);
    pixels = (size.width ?? 0) * (size.height ?? 0);
  } catch {
    return { error: "its size could not be read" };
  }
  if (!pixels) return { error: "its size could not be read" };
  if (pixels > SOURCE_IMAGE_MAX_PIXELS) return { error: `${pixels} pixels, over the ${SOURCE_IMAGE_MAX_PIXELS} limit` };
  const jpeg = await deps.thumbnail(bytes, kind, SOURCE_IMAGE_WIDTH);
  if (jpeg && jpeg.length <= SOURCE_IMAGE_TARGET_BYTES) return { jpeg };
  const small = await deps.thumbnail(bytes, kind, SOURCE_IMAGE_SMALL_WIDTH);
  if (small && small.length <= SOURCE_IMAGE_TARGET_BYTES * 1.5) return { jpeg: small };
  return { error: jpeg || small ? "the resized image is still too large" : "ffmpeg could not resize it" };
}

// The image work of one request: each image's fetch, by its address
interface ImageContext {
  started: Map<string, Promise<{ jpeg: Buffer } | { error: string }>>;
  deps: SourceImageDeps;
}

const storage = new AsyncLocalStorage<ImageContext>();

/** Runs `fn` with its sources' preview images fetched through `deps`, then puts them on its sources */
export async function withSourceImages<T extends { sources?: any[] }>(
  deps: SourceImageDeps,
  fn: () => Promise<T>,
  log: (line: string) => void = () => {}
): Promise<T> {
  const context: ImageContext = { started: new Map(), deps };
  const result = await storage.run(context, fn);
  await attachSourceImages(result?.sources ?? [], context, log);
  return result;
}

/**
 * Notes the preview image of a page the server read for `source`, and starts fetching it. Does
 * nothing outside withSourceImages.
 */
export function notePageImage(source: Record<string, any>, html: string): void {
  const context = storage.getStore();
  if (!context || source.page_image_url) return;
  const url = pageImageUrl(html, String(source.url ?? ""));
  if (!url) return;
  source.page_image_url = url;
  if (!context.started.has(url)) context.started.set(url, fetchSourceImage(url, context.deps));
}

// Puts each fetched image on its source as preview_image (a JPEG data URL), for the first
// SOURCE_IMAGES_MAX sources that have one, waiting at most SOURCE_IMAGES_WAIT_MS for fetches
// still running. The image's address is not sent.
async function attachSourceImages(sources: any[], context: ImageContext, log: (line: string) => void): Promise<void> {
  const withImage = sources.filter((s) => typeof s?.page_image_url === "string");
  const waitUntil = Date.now() + SOURCE_IMAGES_WAIT_MS;
  for (const [i, source] of withImage.entries()) {
    const url: string = source.page_image_url;
    delete source.page_image_url;
    if (i >= SOURCE_IMAGES_MAX) continue;
    const work = context.started.get(url) ?? fetchSourceImage(url, context.deps);
    const late = new Promise<{ error: string }>((resolve) => setTimeout(() => resolve({ error: "not fetched in time" }), Math.max(0, waitUntil - Date.now())).unref?.());
    const got = await Promise.race([work, late]);
    if ("jpeg" in got) {
      source.preview_image = `data:image/jpeg;base64,${got.jpeg.toString("base64")}`;
      log(`[Sources] Preview image for ${source.url}: ${got.jpeg.length} bytes, from ${new URL(url).hostname}.`);
    } else {
      log(`[Sources] No preview image for ${source.url}: ${got.error} (${new URL(url).hostname}).`);
    }
  }
}
