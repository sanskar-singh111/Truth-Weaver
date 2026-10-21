// Gemini refuses a request whose deadline is under 10 seconds (HTTP 400, "Manually set deadline
// 8s is too short. Minimum allowed deadline is 10s."). The SDK sends `httpOptions.timeout` to
// Gemini as that deadline (the X-Server-Timeout header, in seconds rounded up), so no call may
// set less. A call we want to wait for less than this is ended on our side with an abort signal
// instead, and a call with less than this left of its time budget is not made.

export const GEMINI_MIN_DEADLINE_MS = 10_000;

/** The timeout to give the SDK for a call we wait up to `waitMs` for: never under the minimum */
export function geminiDeadlineMs(waitMs: number): number {
  return Math.max(GEMINI_MIN_DEADLINE_MS, Math.ceil(Number.isFinite(waitMs) ? waitMs : 0));
}

/** True when `timeLeftMs` of a budget is enough for a Gemini call to be made at all */
export function geminiCallFits(timeLeftMs: number): boolean {
  return timeLeftMs >= GEMINI_MIN_DEADLINE_MS;
}

/**
 * The deadline a Gemini model in the cascade may run to: the tier's own, less `reserveMs` for
 * a model listed before `reliable` while `reliable` can still be tried, so a slow model cannot
 * use up the time the reliable one needs. `reliable` itself, any model after it, and every
 * model once `reliable` cannot be tried (cooling down on every key), get the whole deadline.
 */
export function geminiModelDeadline(
  model: string,
  models: string[],
  reliable: string,
  tierDeadline: number,
  reserveMs: number,
  reliableUsable: boolean
): number {
  const at = models.indexOf(model);
  const reliableAt = models.indexOf(reliable);
  const before = at !== -1 && reliableAt !== -1 && at < reliableAt;
  return before && reliableUsable ? tierDeadline - Math.max(0, reserveMs) : tierDeadline;
}
