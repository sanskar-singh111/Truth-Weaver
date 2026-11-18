// A count per UTC calendar month, saved to a file so a restart does not reset it, like the
// server-wide daily count in rateLimit.ts. It counts this server's Tavily searches: when this
// month's count reaches a limit, a video's extra searches are skipped. When the provider reports
// its own figure for its billing cycle, the count is set to that (see setTo): the UTC month is
// only what the count follows while no such figure has been read.

import fs from "fs";
import path from "path";

export interface MonthlyCount {
  month: string;
  count: number;
}

const utcMonth = (ms: number) => new Date(ms).toISOString().slice(0, 7);

export function createMonthlyCounter(file: string | null, now: () => number = Date.now) {
  let state = load(file);

  function current(): MonthlyCount {
    const month = utcMonth(now());
    if (state.month !== month) state = { month, count: 0 };
    return state;
  }

  return {
    /** This month's count */
    get(): MonthlyCount {
      return { ...current() };
    },
    /** Adds `n` to this month's count and saves it */
    add(n: number = 1): MonthlyCount {
      current().count += n;
      save(file, state);
      return { ...state };
    },
    /**
     * Sets the count to `n`, the provider's own figure for its current billing cycle, higher or
     * lower than the count, and saves it. A cycle that started again shows here as a lower figure.
     */
    setTo(n: number): MonthlyCount {
      const s = current();
      if (Number.isFinite(n) && n >= 0 && Math.floor(n) !== s.count) {
        s.count = Math.floor(n);
        save(file, state);
      }
      return { ...state };
    },
  };
}

function load(file: string | null): MonthlyCount {
  if (!file) return { month: "", count: 0 };
  try {
    const saved = JSON.parse(fs.readFileSync(file, "utf8"));
    if (/^\d{4}-\d{2}$/.test(saved?.month) && Number.isFinite(saved?.count) && saved.count >= 0) {
      return { month: saved.month, count: Math.floor(saved.count) };
    }
  } catch (e: any) {
    if (e?.code !== "ENOENT") console.warn(`[Usage] Could not read ${file} (${e.message}); starting this month's count at 0.`);
  }
  return { month: "", count: 0 };
}

// Written to a temp file and renamed, so a crash mid-write cannot leave a broken record
function save(file: string | null, state: MonthlyCount) {
  if (!file) return;
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(state) + "\n");
    fs.renameSync(`${file}.tmp`, file);
  } catch (e: any) {
    console.warn(`[Usage] Could not save the monthly count (${e.message}); it is kept in memory only.`);
  }
}
