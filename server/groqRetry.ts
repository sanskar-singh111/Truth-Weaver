// One wait and one more try for Groq when every one of its models answered 429 (or is cooling
// down after a 429): Groq's per-minute limits reset within seconds, and the next tier may have
// nothing to offer (OpenRouter's free models are often rate-limited too). server.ts runs the tier
// again after the wait; this file decides whether, and how long, to wait.

// The longest wait for Groq's limits to reset
export const GROQ_RETRY_MAX_WAIT_MS = 20_000;

/**
 * How long Groq says to wait before trying again, in ms, from a 429's headers or text: the
 * "retry-after" header (seconds), else the sooner of its "x-ratelimit-reset-tokens" and
 * "x-ratelimit-reset-requests" headers ("7.66s", "1m2.5s", "450ms"), else "try again in 20.2s" in
 * its message. null when none says.
 */
export function groqResetMs(headers: { get(name: string): string | null }, message: string = ""): number | null {
  const retryAfter = Number(headers.get("retry-after"));
  if (headers.get("retry-after") !== null && Number.isFinite(retryAfter) && retryAfter >= 0) return Math.round(retryAfter * 1000);
  const resets = ["x-ratelimit-reset-tokens", "x-ratelimit-reset-requests"]
    .map((name) => durationMs(headers.get(name)))
    .filter((ms): ms is number => ms !== null);
  if (resets.length > 0) return Math.min(...resets);
  const said = message.match(/try again in\s+([\d.]+(?:ms|s|m)(?:[\d.]+(?:ms|s))?)/i);
  return said ? durationMs(said[1]) : null;
}

/** A Groq duration ("7.66s", "1m2.5s", "450ms") in ms, or null */
export function durationMs(text: string | null | undefined): number | null {
  const value = (text ?? "").trim();
  const match = value.match(/^(?:([\d.]+)m(?!s))?(?:([\d.]+)s)?(?:([\d.]+)ms)?$/);
  if (!value || !match || (!match[1] && !match[2] && !match[3])) return null;
  const ms = Number(match[1] ?? 0) * 60_000 + Number(match[2] ?? 0) * 1000 + Number(match[3] ?? 0);
  return Number.isFinite(ms) ? Math.round(ms) : null;
}

/**
 * The wait before Groq's one more try, or null for none: every model must have answered 429 or
 * be cooling down after one (`waitMs` its reset time; null for any other outcome), the shortest
 * reset must be at most `maxWaitMs`, and the request's budget must leave `minCallMs` for a call
 * after the wait.
 */
export function groqRetryWait(states: Array<{ model: string; waitMs: number | null }>, limits: { maxWaitMs: number; budgetLeftMs: number; minCallMs: number }): number | null {
  if (states.length === 0 || states.some((s) => s.waitMs === null)) return null;
  const wait = Math.max(0, Math.min(...states.map((s) => s.waitMs as number)));
  if (wait > limits.maxWaitMs) return null;
  if (limits.budgetLeftMs - wait < limits.minCallMs) return null;
  return wait;
}
