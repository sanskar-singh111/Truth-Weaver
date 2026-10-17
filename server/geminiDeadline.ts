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
