// Per-call limits that hold whatever the SDK does. A Gemini SDK call given a 20 s timeout once
// ran for about 570 s, so no model call relies on an SDK's or fetch's own timeout option: each
// gets its own AbortController and timer. When the limit passes the call's signal is aborted
// (the check's deadline signal too, see server/checkDeadline.ts) and the wait ends at once,
// whether or not the call notices, with a CallTimeoutError that gives the limit and the time it
// actually took.

import { withCheckSignal } from "./checkDeadline";

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)}s`;

/** A model call that passed its own limit. Its name is "TimeoutError", as an aborted fetch's is. */
export class CallTimeoutError extends Error {
  constructor(public readonly limitMs: number, public readonly elapsedMs: number) {
    super(`timed out: limit ${seconds(limitMs)}, ${seconds(elapsedMs)} elapsed`);
    this.name = "TimeoutError";
  }
}

/**
 * Runs `call` with a signal that is aborted after `limitMs` (or when the check's deadline
 * passes). Resolves or rejects as the call does; when the limit passes first, rejects with
 * CallTimeoutError at once, without waiting for the call to end.
 */
export function withCallTimeout<T>(limitMs: number, call: (signal: AbortSignal) => Promise<T>, now: () => number = Date.now): Promise<T> {
  const controller = new AbortController();
  const started = now();
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      const err = new CallTimeoutError(limitMs, now() - started);
      controller.abort(err);
      reject(err);
    }, Math.max(0, limitMs));
    let running: Promise<T>;
    try {
      running = call(withCheckSignal(controller.signal));
    } catch (err) {
      running = Promise.reject(err);
    }
    running.then(
      (value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

/** The line for a timeout: the configured limit and the time the call actually took */
export function timeoutDetail(limitMs: number, elapsedMs: number): string {
  return `timed out: limit ${seconds(limitMs)}, ${seconds(elapsedMs)} elapsed`;
}

// ------------------------------------------------------------------------------
// Cooldowns by purpose. A timeout in a direct call (the query writer, the verifier, the visual
// notes, a transcription) says the model was slow for that job, not that the answer cascade
// should skip it: the same model (gemini-3.5-flash-lite writes the visual notes and is the
// cascade's reliable model) stays available to the answer tiers. The timeout cools the model for
// that purpose only, for DIRECT_CALL_TIMEOUT_COOLDOWN_MS. A 429 is a quota and stays shared.
// ------------------------------------------------------------------------------

export type DirectCallPurpose = "query writer" | "verifier" | "visual notes" | "transcription" | "question translator";
export const DIRECT_CALL_TIMEOUT_COOLDOWN_MS = 60_000;

interface CooldownStore {
  set(provider: string, model: string, keyIdx: number, ms: number, reason: string): void;
  active(provider: string, model: string, keyIdx: number): { secondsLeft: number; reason: string } | null;
}

/** The cooldown store's provider name for one purpose's own cooldowns */
export function purposeProvider(provider: string, purpose: DirectCallPurpose): string {
  return `${provider}#${purpose}`;
}

/** Cools `model` on every key for `purpose` only, after a timeout in that purpose's call */
export function coolAfterDirectTimeout(
  cooldowns: CooldownStore,
  provider: string,
  purpose: DirectCallPurpose,
  model: string,
  numKeys: number,
  ms: number = DIRECT_CALL_TIMEOUT_COOLDOWN_MS
): void {
  for (let k = 0; k < numKeys; k++) cooldowns.set(purposeProvider(provider, purpose), model, k, ms, `a timeout in the ${purpose}`);
}

/** The cooldown that keeps a direct call off this model and key: a shared one (a 429), or its purpose's own */
export function directCallCooling(
  cooldowns: CooldownStore,
  provider: string,
  purpose: DirectCallPurpose,
  model: string,
  keyIdx: number
): { secondsLeft: number; reason: string } | null {
  return cooldowns.active(provider, model, keyIdx) ?? cooldowns.active(purposeProvider(provider, purpose), model, keyIdx);
}
