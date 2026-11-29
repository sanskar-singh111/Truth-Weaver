// Saving and loading the results kept in this browser's local storage. Every call is wrapped so
// a missing, refused or full store never breaks the page. When the store is full, pictures kept
// inside results (data: URLs) are dropped from the oldest results first, then the oldest results
// themselves, until the newest results fit.

import { VerificationResult } from "../types/verification";

// The part of Storage this needs, so tests can give a store with a size limit
export type HistoryStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export interface SaveOutcome {
  // How many results were saved, newest first
  saved: number;
  // How many of the saved results had their pictures taken out to fit
  pictures_dropped: number;
  // How many of the oldest results were left out to fit
  results_dropped: number;
  // true when nothing could be saved at all (store missing, refused, or too small even for one)
  failed: boolean;
}

/** Whether a storage error means the store is full (as opposed to missing or refused) */
export function isQuotaError(err: unknown): boolean {
  const e = err as { name?: string; code?: number } | null;
  return Boolean(
    e && (e.name === "QuotaExceededError" || e.name === "NS_ERROR_DOM_QUOTA_REACHED" || e.code === 22 || e.code === 1014)
  );
}

/** The saved results, or an empty list when there are none or they cannot be read */
export function loadHistory(storage: HistoryStorage | null | undefined, key: string): VerificationResult[] {
  try {
    const saved = storage?.getItem(key);
    if (!saved) return [];
    const parsed = JSON.parse(saved);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * A copy of a result for saving: links to this browser's own copy of a file (blob:) never outlive
 * the page, so they are left out
 */
export function forSaving(result: VerificationResult): VerificationResult {
  return {
    ...result,
    video_url: result.video_url?.startsWith("blob:") ? undefined : result.video_url,
    media_full_url: result.media_full_url?.startsWith("blob:") ? undefined : result.media_full_url,
    audio_url: result.audio_url?.startsWith("blob:") ? undefined : result.audio_url,
  };
}

/** A copy of a value with every data: URL (a picture or file kept inside it) taken out */
export function withoutPictures<T>(value: T): T {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) {
    return value.filter((v) => !(typeof v === "string" && v.startsWith("data:"))).map((v) => withoutPictures(v)) as T;
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (typeof v === "string" && v.startsWith("data:")) continue;
      out[k] = withoutPictures(v);
    }
    return out as T;
  }
  return value;
}

/**
 * Saves `history` (newest first) under `key`. If the store is full, the oldest results lose their
 * pictures one by one, then the oldest results are left out one by one, until it fits. Never throws.
 */
export function saveHistory(storage: HistoryStorage | null | undefined, key: string, history: VerificationResult[]): SaveOutcome {
  const entries = history.map(forSaving);
  const outcome: SaveOutcome = { saved: 0, pictures_dropped: 0, results_dropped: 0, failed: false };
  if (!storage) return { ...outcome, failed: true };
  const tryWrite = (list: VerificationResult[]): "ok" | "full" | "refused" => {
    try {
      if (list.length === 0) storage.removeItem(key);
      else storage.setItem(key, JSON.stringify(list));
      return "ok";
    } catch (err) {
      return isQuotaError(err) ? "full" : "refused";
    }
  };

  let result = tryWrite(entries);
  // Pictures out, oldest result first
  for (let i = entries.length - 1; result === "full" && i >= 0; i--) {
    const stripped = withoutPictures(entries[i]);
    if (JSON.stringify(stripped).length === JSON.stringify(entries[i]).length) continue;
    entries[i] = stripped;
    outcome.pictures_dropped++;
    result = tryWrite(entries);
  }
  // Then the oldest results, while at least one is left
  while (result === "full" && entries.length > 1) {
    entries.pop();
    outcome.results_dropped++;
    result = tryWrite(entries);
  }
  if (result !== "ok") {
    // Not even the newest result fits, or the store refuses writes: an older, larger copy is
    // removed so the store is not left holding a stale list the page no longer matches
    if (result === "full") {
      try {
        storage.removeItem(key);
      } catch {
        // nothing more can be done
      }
    }
    return { ...outcome, saved: 0, results_dropped: history.length, failed: true };
  }
  return { ...outcome, saved: entries.length };
}

/** Removes the saved results; never throws */
export function clearHistory(storage: HistoryStorage | null | undefined, key: string): void {
  try {
    storage?.removeItem(key);
  } catch {
    // storage unavailable
  }
}

/** This browser's local storage, or null when the page may not use it */
export function browserStorage(): HistoryStorage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}
