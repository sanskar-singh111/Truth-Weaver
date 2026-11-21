// A count per UTC calendar month, saved to a file so a restart does not reset it, like the
// server-wide daily count in rateLimit.ts. It counts this server's Tavily searches: when this
// month's count reaches a limit, a video's extra searches are skipped. When the provider reports
// its own figure for its billing cycle, the count follows it up but never down within a cycle
// (see syncReported): a provider's figure can lag its own searches. The UTC month is only what
// the count follows while no such figure has been read.

import fs from "fs";
import path from "path";

export interface MonthlyCount {
  month: string;
  count: number;
}

// What is saved: the count, and the provider's own figure when it was last read (null: never)
interface SavedCount extends MonthlyCount {
  reported: number | null;
}

/**
 * The count after the provider reports `reported` for its billing cycle: a figure lower than the
 * one it reported last means its cycle started again, and the count is that figure; otherwise the
 * higher of the count and the figure, so a stale figure that lags this server's own searches
 * never lowers it.
 */
export function reconcileCount(count: number, lastReported: number | null, reported: number): number {
  if (lastReported !== null && reported < lastReported) return reported;
  return Math.max(count, reported);
}

const utcMonth = (ms: number) => new Date(ms).toISOString().slice(0, 7);

export function createMonthlyCounter(file: string | null, now: () => number = Date.now) {
  let state = load(file);

  // A new UTC month starts the count again; the provider's last figure is kept, since its cycle
  // need not follow the calendar
  function current(): SavedCount {
    const month = utcMonth(now());
    if (state.month !== month) state = { month, count: 0, reported: state.reported };
    return state;
  }
  const view = (s: SavedCount): MonthlyCount => ({ month: s.month, count: s.count });

  return {
    /** This month's count */
    get(): MonthlyCount {
      return view(current());
    },
    /** Adds `n` to this month's count and saves it */
    add(n: number = 1): MonthlyCount {
      current().count += n;
      save(file, state);
      return view(state);
    },
    /**
     * Takes `n`, the provider's own figure for its current billing cycle (see reconcileCount):
     * the count rises to it, never falls to a lagging figure, and starts again from it only when
     * the figure is lower than the last one the provider reported (a new cycle). Saved with it.
     */
    syncReported(n: number): MonthlyCount {
      const s = current();
      if (!Number.isFinite(n) || n < 0) return view(s);
      const reported = Math.floor(n);
      s.count = reconcileCount(s.count, s.reported, reported);
      s.reported = reported;
      save(file, state);
      return view(s);
    },
  };
}

function load(file: string | null): SavedCount {
  if (!file) return { month: "", count: 0, reported: null };
  try {
    const saved = JSON.parse(fs.readFileSync(file, "utf8"));
    if (/^\d{4}-\d{2}$/.test(saved?.month) && Number.isFinite(saved?.count) && saved.count >= 0) {
      const reported = Number.isFinite(saved?.reported) && saved.reported >= 0 ? Math.floor(saved.reported) : null;
      return { month: saved.month, count: Math.floor(saved.count), reported };
    }
  } catch (e: any) {
    if (e?.code !== "ENOENT") console.warn(`[Usage] Could not read ${file} (${e.message}); starting this month's count at 0.`);
  }
  return { month: "", count: 0, reported: null };
}

// Written to a temp file and renamed, so a crash mid-write cannot leave a broken record
function save(file: string | null, state: SavedCount) {
  if (!file) return;
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(state) + "\n");
    fs.renameSync(`${file}.tmp`, file);
  } catch (e: any) {
    console.warn(`[Usage] Could not save the monthly count (${e.message}); it is kept in memory only.`);
  }
}
