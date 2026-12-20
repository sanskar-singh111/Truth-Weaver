// Reading a Gemini HTTP 429: which quota ran out, and how long the model is skipped for.
//
// Gemini's 429 body lists each quota that was exceeded under details[] (a QuotaFailure with
// violations[].quotaId, such as "GenerateRequestsPerDayPerProjectPerModel-FreeTier") and its
// retry delay (a RetryInfo with retryDelay "53162s"). The SDK puts that body in the error's
// message, so it is read from the text.

export type GeminiQuotaKind = "per_minute" | "per_day" | "unknown";

export interface GeminiQuota429 {
  // "per_day" when any exceeded quota is a daily one, "per_minute" when every one named is
  // per minute, "unknown" when the error names none
  kind: GeminiQuotaKind;
  quotaIds: string[];
  // Google's retry delay, or null when the error gives none
  retryDelayMs: number | null;
}

export function readGeminiQuota429(errorText: string): GeminiQuota429 {
  // Quotes may be escaped when the body was embedded in another string
  const quotaIds = [...new Set([...errorText.matchAll(/\\?"quotaId\\?"\s*:\s*\\?"([A-Za-z0-9_.-]+)/g)].map((m) => m[1]))];
  const delay = errorText.match(/\\?"retryDelay\\?"\s*:\s*\\?"([\d.]+)s/) || errorText.match(/retry in ([\d.]+)\s*s\b/i);
  const seconds = delay ? parseFloat(delay[1]) : NaN;
  let kind: GeminiQuotaKind = "unknown";
  if (quotaIds.some((id) => /PerDay/i.test(id))) kind = "per_day";
  else if (quotaIds.length > 0 && quotaIds.every((id) => /PerMinute/i.test(id))) kind = "per_minute";
  return { kind, quotaIds, retryDelayMs: Number.isFinite(seconds) ? Math.round(seconds * 1000) : null };
}

/**
 * Milliseconds from `now` to the next midnight in Pacific time (America/Los_Angeles), when
 * Gemini's daily quotas reset; daylight saving time is followed.
 */
export function msUntilPacificMidnight(now: Date): number {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles",
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  // The Pacific wall-clock time at `t`, read as if it were UTC, less `t`: the zone's offset
  const offset = (t: number) => {
    const p = Object.fromEntries(fmt.formatToParts(new Date(t)).map((x) => [x.type, x.value]));
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - Math.floor(t / 1000) * 1000;
  };
  const t = now.getTime();
  const wall = new Date(t + offset(t));
  const nextMidnightWall = Date.UTC(wall.getUTCFullYear(), wall.getUTCMonth(), wall.getUTCDate() + 1);
  // The offset at midnight can differ from now's when the clocks change in between
  let at = nextMidnightWall - offset(t);
  at = nextMidnightWall - offset(at);
  return Math.max(1000, at - t);
}

export interface GeminiQuotaCooldownSettings {
  // How long a model is skipped after a per-minute limit
  minuteMs: number;
  // When a model is tried again after a per-day limit. Google's retry delay for a daily quota
  // can be many hours and has proved longer than the wait that was needed, and a 429 comes
  // back fast, so the model is simply tried again after this.
  dayRetryMs: number;
  // Longest cooldown for a 429 whose quota type the error does not name; also the cooldown
  // when it gives no retry delay either
  unknownMaxMs: number;
  // Set for a model that is skipped until its quota resets: the time of the 429. A per-day limit
  // then skips the model until the next midnight Pacific, when Gemini's daily quotas reset, and
  // a 429 that names no quota type until Google's retry delay, at most that long. A per-minute
  // limit still skips it for minuteMs, the reset of that quota.
  untilResetFrom?: Date;
}

/** How long to skip the model after this 429, with a few words on why for the logs */
export function geminiQuotaCooldown(quota: GeminiQuota429, settings: GeminiQuotaCooldownSettings): { ms: number; why: string } {
  const google = quota.retryDelayMs !== null ? `Google's retry delay ${Math.round(quota.retryDelayMs / 1000)}s` : "no retry delay from Google";
  if (quota.kind === "per_minute") return { ms: settings.minuteMs, why: `per-minute limit; ${google}` };
  if (settings.untilResetFrom) {
    const toReset = msUntilPacificMidnight(settings.untilResetFrom);
    const resetAt = new Date(settings.untilResetFrom.getTime() + toReset).toISOString().slice(11, 16);
    const until = `until the quota resets at midnight Pacific (${resetAt} UTC)`;
    if (quota.kind === "per_day") return { ms: toReset, why: `per-day limit, skipped ${until}; ${google}` };
    if (quota.retryDelayMs !== null && quota.retryDelayMs < toReset) {
      return { ms: Math.max(1000, quota.retryDelayMs), why: `quota type not given; skipped for ${google}, which ends before the quota reset` };
    }
    return { ms: toReset, why: `quota type not given, skipped ${until}; ${google}` };
  }
  if (quota.kind === "per_day") return { ms: settings.dayRetryMs, why: `per-day limit, tried again after ${Math.round(settings.dayRetryMs / 60_000)} min; ${google}` };
  const ms = quota.retryDelayMs !== null ? Math.min(Math.max(1000, quota.retryDelayMs), settings.unknownMaxMs) : settings.unknownMaxMs;
  return { ms, why: `quota type not given; ${google}${quota.retryDelayMs !== null && quota.retryDelayMs > settings.unknownMaxMs ? `, capped at ${Math.round(settings.unknownMaxMs / 60_000)} min` : ""}` };
}

/**
 * Tells whether a 429 should be logged: once per model, quota type and UTC day, so a quota
 * that stays exhausted does not fill the log. `seen` holds what was logged already.
 */
export function firstQuotaLogToday(seen: Map<string, string>, model: string, kind: GeminiQuotaKind, now: Date): boolean {
  const day = now.toISOString().slice(0, 10);
  const id = `${model}|${kind}`;
  if (seen.get(id) === day) return false;
  seen.set(id, day);
  return true;
}
