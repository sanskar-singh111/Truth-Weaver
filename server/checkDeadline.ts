// The overall deadline of one check. The cascade has its own time budget, but a call that does
// not end when its own limit passes (a model SDK whose timeout did not fire held one check for
// 595 s) can hold the check past it. When the deadline passes, the check stops waiting: the
// request's abort signal is fired, so the model calls and searches that take it end, no later
// tier starts (see checkAborted), and the response is a "took too long" message, never a verdict.

import { AsyncLocalStorage } from "async_hooks";

// About 150 s, a little under the eval runner's 150 s wait, so the runner hears the answer
export const CHECK_DEADLINE_DEFAULT_MS = 145_000;
export const CHECK_TOO_LONG_MESSAGE = "This check took too long; please try again.";

/** The deadline from CHECK_DEADLINE_MS, in milliseconds; the default when it is unset or not a positive number */
export function checkDeadlineMs(value: string | undefined): number {
  const n = Number(String(value ?? "").trim());
  return String(value ?? "").trim() !== "" && Number.isFinite(n) && n > 0 ? Math.floor(n) : CHECK_DEADLINE_DEFAULT_MS;
}

/** Thrown by runWithCheckDeadline when the deadline passes before the check ends */
export class CheckTooLongError extends Error {
  constructor(public readonly deadlineMs: number) {
    super(CHECK_TOO_LONG_MESSAGE);
    this.name = "CheckTooLongError";
  }
}

const storage = new AsyncLocalStorage<AbortSignal>();

/**
 * Runs one check with an overall deadline. Resolves with its value when it ends in time; when
 * the deadline passes first, fires the check's abort signal and rejects with CheckTooLongError
 * at once, without waiting for the check (whatever is still running ends on the signal, or is
 * left to finish unheard).
 */
export function runWithCheckDeadline<T>(deadlineMs: number, run: () => Promise<T>): Promise<T> {
  const controller = new AbortController();
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      controller.abort(new CheckTooLongError(deadlineMs));
      reject(new CheckTooLongError(deadlineMs));
    }, deadlineMs);
    storage.run(controller.signal, () => run()).then(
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

/** The running check's abort signal; undefined outside a check */
export function checkSignal(): AbortSignal | undefined {
  return storage.getStore();
}

/** Whether the running check's deadline has passed */
export function checkAborted(): boolean {
  return storage.getStore()?.aborted === true;
}

/** A call's own signal, also fired when the running check's deadline passes */
export function withCheckSignal(signal: AbortSignal): AbortSignal {
  const check = storage.getStore();
  return check ? AbortSignal.any([signal, check]) : signal;
}
