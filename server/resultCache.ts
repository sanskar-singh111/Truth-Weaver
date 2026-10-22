// Results of uploads, kept in memory for RESULT_CACHE_TTL_MS so the same file (a viral image,
// video or audio clip) sent again with the same text is not checked twice. The key is the
// SHA-256 of the file's bytes with its type and the text and link sent with it. The cache holds
// results, never the file: the copy of an uploaded image a result carries as its preview is
// taken out before it is kept, and put back from the new upload of the same bytes on a hit. A
// restart empties it. The oldest result is dropped first once there are RESULT_CACHE_MAX_ENTRIES
// or they take more than RESULT_CACHE_MAX_BYTES.

import crypto from "crypto";

export const RESULT_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
export const RESULT_CACHE_MAX_ENTRIES = 200;
export const RESULT_CACHE_MAX_BYTES = 50 * 1024 * 1024;

// Stands where the upload's own data URL was in a kept result
export const UPLOAD_PLACEHOLDER = "[upload]";

/** The cache key of an upload: the SHA-256 of its bytes, its type, and the text and link sent with it */
export function uploadCacheKey(input: { fileSha256: string; mime: string | null | undefined; claimText: string; url: string }): string {
  return crypto
    .createHash("sha256")
    .update([input.fileSha256, input.mime ?? "", input.claimText.trim(), input.url.trim()].join("\u0000"))
    .digest("hex");
}

/** `value` with every string equal to `from` replaced by `to` (`to` null removes the field) */
function replaceString(value: unknown, from: string, to: string | null): unknown {
  if (Array.isArray(value)) return value.map((v) => replaceString(v, from, to));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (v === from && to === null) continue;
      out[k] = replaceString(v, from, to);
    }
    return out;
  }
  return value === from ? to : value;
}

/**
 * Why a result is not kept, or null when it is: a result no model answered, one with no search
 * because the month's searches were used up, or one whose speech or text reading did not finish
 * (a rate limit or a time limit) is not one to hand out again for a day.
 */
export function notCacheableReason(result: any): string | null {
  if (!result || typeof result !== "object") return "no result";
  if (result.is_fallback) return "no model answered";
  if (result.search_grounding?.status === "limit_reached") return "the search limit was used up";
  const speech = result.video_speech;
  if (speech && (speech.status === "failed" || speech.status === "timed_out")) return `the speech or text check ${speech.status === "failed" ? "failed" : "timed out"}`;
  if (result.visual_notes?.status === "failed" && result.visual_notes?.media === "uploaded_image") return "the image's text was not read";
  return null;
}

interface Entry {
  json: string;
  bytes: number;
  storedAt: number;
}

export function createResultCache(options: { ttlMs?: number; maxEntries?: number; maxBytes?: number; now?: () => number } = {}) {
  const ttlMs = options.ttlMs ?? RESULT_CACHE_TTL_MS;
  const maxEntries = options.maxEntries ?? RESULT_CACHE_MAX_ENTRIES;
  const maxBytes = options.maxBytes ?? RESULT_CACHE_MAX_BYTES;
  const now = options.now ?? Date.now;
  // In insertion order, so the first entry is the oldest
  const entries = new Map<string, Entry>();
  let totalBytes = 0;

  const drop = (key: string) => {
    const entry = entries.get(key);
    if (!entry) return;
    totalBytes -= entry.bytes;
    entries.delete(key);
  };
  const dropExpired = () => {
    for (const [key, entry] of entries) if (now() - entry.storedAt >= ttlMs) drop(key);
  };

  return {
    /**
     * Keeps `result` under `key`, with the upload's data URL (`uploadDataUrl`) taken out.
     * Returns false when it is larger than the whole cache may be.
     */
    set(key: string, result: unknown, uploadDataUrl: string | null | undefined): boolean {
      dropExpired();
      const kept = uploadDataUrl ? replaceString(result, uploadDataUrl, UPLOAD_PLACEHOLDER) : result;
      const json = JSON.stringify(kept);
      const bytes = Buffer.byteLength(json, "utf8");
      if (bytes > maxBytes) return false;
      drop(key);
      while (entries.size > 0 && (entries.size >= maxEntries || totalBytes + bytes > maxBytes)) drop(entries.keys().next().value as string);
      entries.set(key, { json, bytes, storedAt: now() });
      totalBytes += bytes;
      return true;
    },
    /**
     * The result kept under `key` with the new upload's data URL put back where the old one
     * was (removed when there is none), and when it was stored; null when none is kept or it
     * is older than the TTL.
     */
    get(key: string, uploadDataUrl: string | null | undefined): { result: any; storedAt: number } | null {
      const entry = entries.get(key);
      if (!entry) return null;
      if (now() - entry.storedAt >= ttlMs) {
        drop(key);
        return null;
      }
      return { result: replaceString(JSON.parse(entry.json), UPLOAD_PLACEHOLDER, uploadDataUrl ?? null), storedAt: entry.storedAt };
    },
    stats(): { entries: number; bytes: number } {
      return { entries: entries.size, bytes: totalBytes };
    },
  };
}
