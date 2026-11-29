// Tests for saving the browser's history when local storage is full or unusable. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { VerificationResult } from "../types/verification";
import { HistoryStorage, isQuotaError, loadHistory, saveHistory, withoutPictures, clearHistory } from "./historyStore";

const KEY = "history";

// A store that throws the browser's quota error once its contents would pass `limit` characters
function limitedStore(limit: number): HistoryStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => {
      const others = [...data].filter(([key]) => key !== k).reduce((n, [key, val]) => n + key.length + val.length, 0);
      if (others + k.length + v.length > limit) {
        const err = new Error("The quota has been exceeded.");
        err.name = "QuotaExceededError";
        throw err;
      }
      data.set(k, v);
    },
    removeItem: (k) => void data.delete(k),
  };
}

// A store that refuses every call, as a browser does when storage is turned off
const refusingStore: HistoryStorage = {
  getItem: () => {
    throw new Error("SecurityError");
  },
  setItem: () => {
    throw new Error("SecurityError");
  },
  removeItem: () => {
    throw new Error("SecurityError");
  },
};

// A saved result with a picture of `pictureChars` characters, like an uploaded image's thumbnail
function entry(n: number, pictureChars = 20_000): VerificationResult {
  return {
    fingerprint: `fp-${n}`,
    status: "completed",
    is_video: false,
    engine_used: "test",
    duration_seconds: 1,
    submitted_claim: `claim number ${n}`,
    sources: [{ publisher: "p", url: "https://example.com", preview_image: `data:image/jpeg;base64,${"b".repeat(500)}` }],
    media_preview: `data:image/jpeg;base64,${"a".repeat(pictureChars)}`,
    data: { overall_verdict: { verdict_label: "Supported" } as any, scores: {} as any },
  } as VerificationResult;
}

test("everything is saved while it fits, and links to the page's own file copies are left out", () => {
  const store = limitedStore(1_000_000);
  const history = [{ ...entry(2), video_url: "blob:http://x/1", media_full_url: "blob:http://x/2" }, entry(1)];
  const outcome = saveHistory(store, KEY, history);
  assert.deepEqual(outcome, { saved: 2, pictures_dropped: 0, results_dropped: 0, failed: false });
  const loaded = loadHistory(store, KEY);
  assert.equal(loaded.length, 2);
  assert.equal(loaded[0].video_url, undefined);
  assert.equal(loaded[0].media_full_url, undefined);
  assert.ok(loaded[0].media_preview?.startsWith("data:"));
});

test("a store filled past its limit drops the oldest pictures first, then the oldest results, and the newest always saves", () => {
  const store = limitedStore(200_000);
  // 30 results with 20,000-character pictures: about 630,000 characters, three times the limit
  const history = Array.from({ length: 30 }, (_, i) => entry(30 - i));
  const outcome = saveHistory(store, KEY, history);
  assert.equal(outcome.failed, false);
  const loaded = loadHistory(store, KEY);
  assert.equal(loaded.length, outcome.saved);
  assert.ok(store.data.get(KEY)!.length <= 200_000);
  // The newest results are the ones kept, in order, and the newest keeps its picture
  assert.deepEqual(
    loaded.map((r) => r.fingerprint),
    history.slice(0, loaded.length).map((r) => r.fingerprint)
  );
  assert.ok(loaded[0].media_preview?.startsWith("data:"));
  // Older ones kept their text but lost their pictures
  const last = loaded[loaded.length - 1];
  assert.equal(last.media_preview, undefined);
  assert.equal(last.sources[0].preview_image, undefined);
  assert.equal(last.submitted_claim, `claim number ${last.fingerprint.slice(3)}`);
  assert.ok(outcome.pictures_dropped > 0);

  // Each new check still saves: the store stays full and the oldest keep making way
  let current = history;
  for (let n = 31; n <= 60; n++) {
    current = [entry(n), ...current];
    const next = saveHistory(store, KEY, current);
    assert.equal(next.failed, false);
    assert.equal(loadHistory(store, KEY)[0].fingerprint, `fp-${n}`);
  }
  // Once even text-only results no longer all fit, the oldest are left out
  const many = Array.from({ length: 1000 }, (_, i) => entry(1000 - i, 2_000));
  const crowded = saveHistory(store, KEY, many);
  assert.equal(crowded.failed, false);
  assert.ok(crowded.results_dropped > 0);
  assert.equal(loadHistory(store, KEY)[0].fingerprint, "fp-1000");
});

test("a result too large to fit at all, or a store that refuses every call, never throws", () => {
  const tiny = limitedStore(100);
  tiny.data.set(KEY, "[]");
  const outcome = saveHistory(tiny, KEY, [entry(1)]);
  assert.equal(outcome.failed, true);
  assert.equal(outcome.saved, 0);
  assert.equal(tiny.data.has(KEY), false);

  assert.doesNotThrow(() => saveHistory(refusingStore, KEY, [entry(1)]));
  assert.equal(saveHistory(refusingStore, KEY, [entry(1)]).failed, true);
  assert.deepEqual(loadHistory(refusingStore, KEY), []);
  assert.doesNotThrow(() => clearHistory(refusingStore, KEY));
  assert.equal(saveHistory(null, KEY, [entry(1)]).failed, true);
  assert.deepEqual(loadHistory(null, KEY), []);
});

test("a saved list that is not a list, or not JSON, loads as empty", () => {
  const store = limitedStore(1000);
  store.data.set(KEY, "{oops");
  assert.deepEqual(loadHistory(store, KEY), []);
  store.data.set(KEY, '{"a":1}');
  assert.deepEqual(loadHistory(store, KEY), []);
});

test("pictures are taken out wherever they are, and nothing else is", () => {
  const value = { a: "data:image/png;base64,xx", b: "keep", c: [{ d: "data:x" }, "data:y", "z"], e: 3, f: null };
  assert.deepEqual(withoutPictures(value), { b: "keep", c: [{}, "z"], e: 3, f: null });
});

test("only the browser's quota errors count as the store being full", () => {
  assert.equal(isQuotaError(Object.assign(new Error("x"), { name: "QuotaExceededError" })), true);
  assert.equal(isQuotaError({ name: "NS_ERROR_DOM_QUOTA_REACHED" }), true);
  assert.equal(isQuotaError({ code: 22 }), true);
  assert.equal(isQuotaError(new Error("SecurityError")), false);
  assert.equal(isQuotaError(null), false);
});
