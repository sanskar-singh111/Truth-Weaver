// Limits on POST /api/verify, which spends the server's API quotas (search, fact-check, models,
// sensors). Each client IP gets a per-minute and a per-day allowance, and the whole server a
// per-day cap. A request is counted when it arrives, before its body is read or any API is
// called, so the limits can be tested with empty requests that cost nothing. A refused
// request is not counted.
//
// Days are UTC days. The server-wide count is saved to a file so a restart does not reset it;
// the per-IP counts are kept in memory only.

import fs from "fs";
import path from "path";
import type { Request, Response, NextFunction } from "express";

export interface RateLimitConfig {
  perMinute: number;
  perDay: number;
  globalPerDay: number;
  // Turns every limit off (local development and the evaluation runner)
  disabled: boolean;
  // Where the server-wide daily count is saved; null keeps it in memory
  stateFile: string | null;
  // What the limit counts, as its messages name it ("verifications" unless given)
  what?: string;
}

// When allowed is false, the other fields say which limit refused the request and for how long
export interface RateLimitVerdict {
  allowed: boolean;
  retryAfterSeconds?: number;
  message?: string;
  limit?: "per_minute" | "per_day" | "global_per_day";
}

const MINUTE_MS = 60_000;

function positiveInt(raw: string | undefined, fallback: number): number {
  const n = Number(raw);
  return raw !== undefined && raw.trim() !== "" && Number.isFinite(n) && n >= 0 ? Math.floor(n) : fallback;
}

export function rateLimitConfigFromEnv(env: NodeJS.ProcessEnv = process.env): RateLimitConfig {
  return {
    perMinute: positiveInt(env.VERIFY_RATE_LIMIT_PER_MINUTE, 3),
    perDay: positiveInt(env.VERIFY_RATE_LIMIT_PER_DAY, 10),
    globalPerDay: positiveInt(env.VERIFY_GLOBAL_LIMIT_PER_DAY, 25),
    disabled: /^(1|true|yes|on)$/i.test(String(env.VERIFY_RATE_LIMITS_DISABLED ?? "").trim()),
    stateFile: path.join(process.cwd(), ".data", "verify-usage.json"),
  };
}

/**
 * The limits on POST /api/know-more, which makes one Gemini call: a few a minute and a day per
 * IP, and no server-wide cap of its own. Off with the /api/verify limits.
 */
export function knowMoreRateLimitConfigFromEnv(env: NodeJS.ProcessEnv = process.env): RateLimitConfig {
  return {
    perMinute: positiveInt(env.KNOW_MORE_RATE_LIMIT_PER_MINUTE, 3),
    perDay: positiveInt(env.KNOW_MORE_RATE_LIMIT_PER_DAY, 20),
    globalPerDay: Number.MAX_SAFE_INTEGER,
    disabled: rateLimitConfigFromEnv(env).disabled,
    stateFile: null,
    what: "background point requests",
  };
}

/**
 * The per-IP limits on POST /api/know-more/ask (follow-up questions about a check, one Gemini call
 * each, or two when the question is translated first, which then counts twice): a few a minute and 15 a day per IP, apart from the /api/verify and background point
 * limits, and no server-wide cap of its own. Off with the /api/verify limits. The limit of
 * questions per check is kept with the check (see server/knowMore.ts).
 */
export function knowMoreAskRateLimitConfigFromEnv(env: NodeJS.ProcessEnv = process.env): RateLimitConfig {
  return {
    perMinute: positiveInt(env.KNOW_MORE_ASK_RATE_LIMIT_PER_MINUTE, 5),
    perDay: positiveInt(env.KNOW_MORE_ASK_RATE_LIMIT_PER_DAY, 15),
    globalPerDay: Number.MAX_SAFE_INTEGER,
    disabled: rateLimitConfigFromEnv(env).disabled,
    stateFile: null,
    what: "questions about checks (a translated one counts as two)",
  };
}

const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const secondsToNextUtcDay = (ms: number) => Math.max(1, Math.ceil((Date.UTC(...ymd(ms), 24) - ms) / 1000));
function ymd(ms: number): [number, number, number] {
  const d = new Date(ms);
  return [d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()];
}
function aboutHours(seconds: number): string {
  if (seconds < 3600) return `about ${Math.max(1, Math.round(seconds / 60))} minute(s)`;
  return `about ${Math.round(seconds / 3600)} hour(s)`;
}

export function createRateLimiter(config: RateLimitConfig, now: () => number = Date.now) {
  // Request times in the last minute, by IP
  const recent = new Map<string, number[]>();
  // Requests today, by IP
  let ipDay = { date: utcDay(now()), counts: new Map<string, number>() };
  let globalDay = loadGlobalDay(config.stateFile);

  function rollDay(t: number) {
    const today = utcDay(t);
    if (ipDay.date !== today) ipDay = { date: today, counts: new Map() };
    if (globalDay.date !== today) globalDay = { date: today, count: 0 };
  }

  const what = config.what ?? "verifications";
  function check(ip: string): RateLimitVerdict {
    if (config.disabled) return { allowed: true };
    const t = now();
    rollDay(t);
    const untilTomorrow = secondsToNextUtcDay(t);

    if (globalDay.count >= config.globalPerDay) {
      return {
        allowed: false,
        limit: "global_per_day",
        retryAfterSeconds: untilTomorrow,
        message:
          `This server has reached its limit of ${config.globalPerDay} ${what} a day, shared by everyone, which keeps it ` +
          `within its search and model quotas. It resets at 00:00 UTC, in ${aboutHours(untilTomorrow)}.`,
      };
    }
    const usedToday = ipDay.counts.get(ip) ?? 0;
    if (usedToday >= config.perDay) {
      return {
        allowed: false,
        limit: "per_day",
        retryAfterSeconds: untilTomorrow,
        message: `You have used all ${config.perDay} of today's ${what}. They reset at 00:00 UTC, in ${aboutHours(untilTomorrow)}.`,
      };
    }
    const times = (recent.get(ip) ?? []).filter((at) => t - at < MINUTE_MS);
    if (times.length >= config.perMinute) {
      const wait = Math.max(1, Math.ceil((times[0] + MINUTE_MS - t) / 1000));
      recent.set(ip, times);
      return {
        allowed: false,
        limit: "per_minute",
        retryAfterSeconds: wait,
        message: `Too many ${what} in a row: the limit is ${config.perMinute} a minute. Please wait ${wait} second(s) and try again.`,
      };
    }

    times.push(t);
    recent.set(ip, times);
    ipDay.counts.set(ip, usedToday + 1);
    globalDay.count++;
    saveGlobalDay(config.stateFile, globalDay);
    // Drop IPs whose last request is more than a minute old, so the map stays small
    if (recent.size > 1000) for (const [key, list] of recent) if (t - list[list.length - 1] >= MINUTE_MS) recent.delete(key);
    return { allowed: true };
  }

  // Express middleware: answers 429 with Retry-After and a { detail } message the app shows
  function middleware(req: Request, res: Response, next: NextFunction) {
    const verdict = check(req.ip || req.socket.remoteAddress || "unknown");
    if (verdict.allowed) return next();
    res.setHeader("Retry-After", String(verdict.retryAfterSeconds));
    res.status(429).json({ detail: verdict.message, limit: verdict.limit, retry_after_seconds: verdict.retryAfterSeconds });
  }

  return { check, middleware };
}

function loadGlobalDay(file: string | null): { date: string; count: number } {
  if (!file) return { date: "", count: 0 };
  try {
    const saved = JSON.parse(fs.readFileSync(file, "utf8"));
    if (/^\d{4}-\d{2}-\d{2}$/.test(saved?.date) && Number.isFinite(saved?.count) && saved.count >= 0) {
      return { date: saved.date, count: Math.floor(saved.count) };
    }
  } catch (e: any) {
    if (e?.code !== "ENOENT") console.warn(`[RateLimit] Could not read ${file} (${e.message}); starting today's count at 0.`);
  }
  return { date: "", count: 0 };
}

// Written to a temp file and renamed, so a crash mid-write cannot leave a broken record
function saveGlobalDay(file: string | null, day: { date: string; count: number }) {
  if (!file) return;
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(day) + "\n");
    fs.renameSync(`${file}.tmp`, file);
  } catch (e: any) {
    console.warn(`[RateLimit] Could not save the daily count (${e.message}); it is kept in memory only.`);
  }
}
