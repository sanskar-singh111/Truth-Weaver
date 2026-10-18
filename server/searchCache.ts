// Search results kept in memory for a while, by provider and normalized query, so the same
// search within a day does not spend another credit. Only answered calls are kept, never
// errors. The cache holds at most a number of entries and of bytes (results are stored as
// JSON text, which is also how their size is measured); the least recently used go first.
// A hit returns a fresh copy, so a caller that changes its results changes nothing here.

export const SEARCH_CACHE_TTL_MS = 24 * 60 * 60_000;
// About 15 KB a search with ten results: 1,000 entries come to about 15 MB, and the byte cap
// stops a few long answers from taking more. A small share of Render's 512 MB.
export const SEARCH_CACHE_MAX_ENTRIES = 1_000;
export const SEARCH_CACHE_MAX_BYTES = 24 * 1024 * 1024;

/** A query as the cache compares it: same letters, case, spacing and outer punctuation ignored */
export function normalizeQuery(query: string): string {
  return query
    .normalize("NFKC")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/^[\s"'“”‘’.,;:!?-]+|[\s"'“”‘’.,;:!?-]+$/g, "")
    .trim();
}

/** The cache key: provider, normalized query, and any option that changes the answer */
export function searchCacheKey(provider: string, query: string, options: Record<string, unknown> = {}): string {
  const opts = Object.keys(options)
    .sort()
    .filter((k) => options[k] !== undefined)
    .map((k) => `${k}=${JSON.stringify(options[k])}`)
    .join("&");
  return `${provider}|${normalizeQuery(query)}|${opts}`;
}

interface Entry {
  json: string;
  bytes: number;
  storedAt: number;
}

export function createSearchCache(
  limits: { ttlMs?: number; maxEntries?: number; maxBytes?: number } = {},
  now: () => number = Date.now
) {
  const ttlMs = limits.ttlMs ?? SEARCH_CACHE_TTL_MS;
  const maxEntries = limits.maxEntries ?? SEARCH_CACHE_MAX_ENTRIES;
  const maxBytes = limits.maxBytes ?? SEARCH_CACHE_MAX_BYTES;
  // A Map keeps insertion order: a hit is moved to the end, so the first entry is the least recently used
  const entries = new Map<string, Entry>();
  let bytes = 0;
  const stats = { hits: 0, misses: 0, stored: 0, evicted: 0 };

  const remove = (key: string) => {
    const entry = entries.get(key);
    if (!entry) return;
    bytes -= entry.bytes;
    entries.delete(key);
  };

  return {
    /** A copy of what was stored under `key` within the TTL, or undefined */
    get<T>(key: string): T | undefined {
      const entry = entries.get(key);
      if (!entry || now() - entry.storedAt >= ttlMs) {
        if (entry) remove(key);
        stats.misses++;
        return undefined;
      }
      entries.delete(key);
      entries.set(key, entry);
      stats.hits++;
      return JSON.parse(entry.json) as T;
    },
    /** Stores a copy of `value`; one larger than the whole byte cap is not stored */
    set(key: string, value: unknown): void {
      const json = JSON.stringify(value);
      const size = json.length * 2;
      if (size > maxBytes) return;
      remove(key);
      entries.set(key, { json, bytes: size, storedAt: now() });
      bytes += size;
      stats.stored++;
      while (entries.size > maxEntries || bytes > maxBytes) {
        const oldest = entries.keys().next().value as string;
        remove(oldest);
        stats.evicted++;
      }
    },
    size: () => entries.size,
    bytes: () => bytes,
    stats: () => ({ ...stats }),
  };
}
