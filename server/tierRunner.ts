// The cascade's tier runner: tries a tier's models on its keys in order, and routes each failure
// by what it says about the key or the model (see runTier). Each call is ended at its own limit
// by the runner's timer (see server/callTimeout.ts), never by an SDK's timeout option alone: a
// call that does not answer in time is aborted, its model cooled down, and the next one tried.

import { CallTimeoutError, timeoutDetail, withCallTimeout } from "./callTimeout";
import type { createCooldowns } from "./cooldowns";

// Result of one model call, reduced to what the cascade needs to decide its next step
export type AttemptOutcome =
  | { kind: "ok"; parsed: any; note?: string; meta?: any }
  // `cooldown`, when set, is how long to skip the model after a 429, decided by the tier
  | { kind: "http"; status: number; detail: string; retryAfterMs?: number | null; cooldown?: { ms: number; why: string } }
  | { kind: "bad_json"; detail: string }
  // The answer stopped before its JSON was complete (the output token cap was reached)
  | { kind: "truncated"; detail: string }
  | { kind: "timeout"; detail: string }
  | { kind: "network"; detail: string };

export interface TierSpec<M> {
  label: string;
  provider: string;
  // Tried in this order; each model is tried on every key before the next model
  models: M[];
  modelId: (model: M) => string;
  keys: string[];
  // The tier's per-call timeout, before the request budget caps it
  callTimeoutMs: number;
  // Time available for one call; zero or less means the tier is out of time
  // Time the next call of this model may take; a tier can give its models different shares
  timeLeft: (model: M) => number;
  // When set, a call is made only with at least this much time available (Gemini refuses a
  // deadline under 10 s); with less, the tier stops as out of time
  callFits?: (timeLeftMs: number) => boolean;
  // Cooldown after a 429 that carries no retry delay
  rateLimitCooldownMs: number;
  // How this tier treats an overloaded model. When set, a 5xx is retried once after
  // retryDelayMs, and the cooldown that follows a failed retry starts at firstCooldownMs and
  // doubles each time; a timeout cools the model for timeoutCooldownMs when that is set, else
  // as a 5xx does. When not set, nothing is retried and every overload cooldown is
  // MODEL_OVERLOAD_COOLDOWN_MS.
  overload?: { retryDelayMs: number; firstCooldownMs: number; timeoutCooldownMs?: number };
  // When this gives a time for a model, each of its calls is ended after that long, if that is
  // shorter than callTimeoutMs (a model that answers at all answers well inside it)
  callLimitMs?: (modelId: string) => number | null;
  // When this gives a time for a model, a 503 from it is not retried, and it and a timeout (of
  // a call given its full limit, or at least 15 s) skip the model on every key for that long:
  // a model that failed once has kept failing for a while
  skipAfterFailureMs?: (modelId: string) => number | null;
  // `shorter` is true once an answer in this tier was cut off: the tier then asks for a
  // shorter answer. Only a tier that can return "truncated" needs to read it.
  // `signal` is aborted when the call's limit (`timeoutMs`) passes, by the runner's own timer
  // (see server/callTimeout.ts); the call must pass it on to the SDK or fetch it makes
  attempt: (model: M, key: string, timeoutMs: number, shorter: boolean, signal: AbortSignal) => Promise<AttemptOutcome>;
}


export interface TierRunnerDeps {
  cooldowns: ReturnType<typeof createCooldowns>;
  // How long a Groq or OpenRouter model is cooled down after a 5xx or a timeout, and the longest
  // overload cooldown of a Gemini model
  overloadCooldownMs: number;
}

/** The tier runner with its cooldowns (see runTier) */
export function createTierRunner(deps: TierRunnerDeps) {
/**
 * Runs one provider tier, model first: each model is tried on every key before the next
 * model. Each provider has one key (see AccountKeyPool), so in practice each model is tried
 * on that key, and wherever the list below says "the next key", the tier moves to the next
 * model. Every failure is routed by what it says about the key or the model:
 *   429            this key is out of quota for this model: cool that pair down, try the next key
 *   401 / 402 / 403  the key is bad: skip it for every model in this request
 *   5xx / timeout  the model is overloaded: cool it down on all keys, go to the next model.
 *                  A tier with `overload` set first retries a 5xx other than 504 once, on the
 *                  next usable key (the same key when there is no other), and cools the model
 *                  down only if that fails too. A 504 or a timeout is never retried: the call
 *                  already used its whole time, so the model goes on the cooldown ladder and
 *                  the next model is tried.
 *   404, or a 400 about the model: the model is unavailable: go to the next model
 *   200 with an answer that was cut off: retry the same model once, asking for a shorter
 *                  answer, on the next usable key (a provider can limit output tokens per
 *                  minute and key). Every later attempt in the tier asks for the shorter
 *                  answer too; a second cut-off answer goes to the next model.
 *   200 without usable JSON, or any other rejection of the request: go to the next model
 * One line is logged per attempt with the status and what happens next.
 */
  async function runTier<M>(spec: TierSpec<M>): Promise<{ model: M; keyIdx: number; parsed: any; meta?: any } | null> {
  const rejectedKeys = new Set<number>();
  const numKeys = spec.keys.length;
  // Set by the first cut-off answer, for the rest of the tier
  let shorter = false;

  for (let m = 0; m < spec.models.length; m++) {
    const model = spec.models[m];
    const id = spec.modelId(model);
    const nextModel = m < spec.models.length - 1 ? `next model (${spec.modelId(spec.models[m + 1])})` : "no models left in this tier";
    // A 5xx is retried at most once per model in a request
    let retriedAfter5xx = false;

    keys: for (let k = 0; k < numKeys; k++) {
      const nextKey = k < numKeys - 1 ? `same model on key #${k + 2}` : `no keys left for this model; ${nextModel}`;
      const log = (status: string, next: string) =>
        console.info(`[Cascade] ${spec.label} | ${id} | key #${k + 1} | ${status} | ${next}`);

      if (rejectedKeys.has(k)) {
        log("skipped: key was rejected earlier in this request", nextKey);
        continue;
      }
      const cooldown = deps.cooldowns.active(spec.provider, id, k);
      if (cooldown) {
        log(`skipped: cooling down for another ${cooldown.secondsLeft}s after ${cooldown.reason}`, nextKey);
        continue;
      }
      // The model's own per-call limit, when the tier gives it one shorter than the tier's
      const modelLimitMs = Math.min(spec.callTimeoutMs, spec.callLimitMs?.(id) ?? Infinity);
      const timeoutMs = Math.min(spec.timeLeft(model), modelLimitMs);
      // A later model may have a larger share of the time (see geminiModelDeadline)
      const laterMayFit = spec.models.slice(m + 1).some((later) => {
        const left = spec.timeLeft(later);
        return left > 0 && (!spec.callFits || spec.callFits(left));
      });
      if (timeoutMs <= 0) {
        log("not tried: out of time", laterMayFit ? nextModel : "leaving this tier");
        if (laterMayFit) break keys;
        return null;
      }
      if (spec.callFits && !spec.callFits(timeoutMs)) {
        log(`not tried: only ${(timeoutMs / 1000).toFixed(1)}s of the budget left, less than a call to this provider needs`, laterMayFit ? nextModel : "leaving this tier");
        if (laterMayFit) break keys;
        return null;
      }

      // Our own timer ends the call at its limit, whatever the SDK's own timeout does (see
      // server/callTimeout.ts); the log gives the limit and the time the call actually took
      const started = Date.now();
      const outcome: AttemptOutcome = await withCallTimeout(timeoutMs, (signal) => spec.attempt(model, spec.keys[k], timeoutMs, shorter, signal)).catch(
        (err: unknown): AttemptOutcome => {
          if (err instanceof CallTimeoutError) return { kind: "timeout", detail: err.message };
          throw err;
        }
      );
      const elapsedMs = Date.now() - started;
      // A key that is already cooling down for longer (a 429 with a long retry delay) keeps that
      // cooldown, so it is not tried again as soon as this one ends (see server/cooldowns.ts)
      const coolAllKeys = (reason: string, kind: "overload" | "timeout" = "overload") => {
        const { ms, inARow } = deps.cooldowns.coolAfterFailure(spec.provider, id, numKeys, kind, reason, { maxMs: deps.overloadCooldownMs, overload: spec.overload });
        const step = spec.overload ? ` (cooldown ${inARow} in a row for this model)` : "";
        return `cooling ${id} down on all ${numKeys} key(s) for ${Math.round(ms / 1000)}s after ${reason}${step}`;
      };
      // Skips a model with a long skip on every key (a key already skipped for longer keeps
      // that), with the reason that each later skip logs; null when the model has none
      const skipFor = spec.skipAfterFailureMs?.(id) ?? null;
      const skipSpan = skipFor === null ? "" : skipFor >= 60_000 ? `${Math.round(skipFor / 60_000)} min` : `${Math.round(skipFor / 1000)}s`;
      const longSkip = (failure: string, note = "") => {
        if (skipFor === null || skipFor <= 0) return null;
        const reason = `${failure} (skipped for ${skipSpan} after ${failure === "a timeout" ? "a timeout" : "a 503"}${note})`;
        for (let i = 0; i < numKeys; i++) {
          const current = deps.cooldowns.active(spec.provider, id, i);
          if (!current || current.secondsLeft * 1000 < skipFor) deps.cooldowns.set(spec.provider, id, i, skipFor, reason);
        }
        return `skipping ${id} on all ${numKeys} key(s) for ${skipSpan}`;
      };

      switch (outcome.kind) {
        case "ok":
          deps.cooldowns.answered(spec.provider, id);
          log(`200 OK${outcome.note ? ` ${outcome.note}` : ""}`, "answered");
          return { model, keyIdx: k, parsed: outcome.parsed, meta: outcome.meta };

        case "bad_json":
          log(`200 but ${outcome.detail}`, nextModel);
          break keys;

        case "truncated": {
          if (shorter) {
            log(`cut off again, with the shorter output spec: ${outcome.detail}`, nextModel);
            break keys;
          }
          shorter = true;
          // The next key that can be used, wrapping round; this key again when there is no other
          let retryKey = k;
          for (let step = 1; step < numKeys; step++) {
            const i = (k + step) % numKeys;
            if (!rejectedKeys.has(i) && !deps.cooldowns.active(spec.provider, id, i)) {
              retryKey = i;
              break;
            }
          }
          log(`cut off: ${outcome.detail}`, `retrying ${id} once with the shorter output spec on ${retryKey === k ? "the same key (no other key is usable)" : `key #${retryKey + 1}`}`);
          k = retryKey - 1;
          continue;
        }

        case "timeout": {
          // A call that only timed out because the request's budget was nearly spent says
          // nothing about the model, so only a call given a real chance counts as overload
          const hitTierLimit = timeoutMs >= modelLimitMs;
          const hadRealChance = timeoutMs >= Math.min(modelLimitMs, 15_000);
          const action = hadRealChance ? `${longSkip("a timeout") ?? coolAllKeys("a timeout", "timeout")}; ` : "";
          log(
            `TIMEOUT: ${outcome.detail.includes(" elapsed") ? outcome.detail : `${outcome.detail}; ${timeoutDetail(timeoutMs, elapsedMs).replace(/^timed out: /, "")}`} (${
              hitTierLimit
                ? modelLimitMs < spec.callTimeoutMs
                  ? `the ${modelLimitMs / 1000}s per-call limit for this model`
                  : `the ${spec.callTimeoutMs / 1000}s per-call limit for this tier`
                : `cut short: only ${(timeoutMs / 1000).toFixed(1)}s of the request budget was left`
            })`,
            `${action}${nextModel}`
          );
          break keys;
        }

        case "network":
          log(`network error: ${outcome.detail}`, nextModel);
          break keys;

        case "http": {
          const { status, detail } = outcome;
          if (status === 429) {
            const fromApi = typeof outcome.retryAfterMs === "number" && outcome.retryAfterMs > 0;
            const ms = outcome.cooldown
              ? outcome.cooldown.ms
              : Math.min(24 * 60 * 60_000, Math.max(1000, fromApi ? outcome.retryAfterMs! : spec.rateLimitCooldownMs));
            const why = outcome.cooldown ? outcome.cooldown.why : fromApi ? "retry delay from the API" : "default";
            // The reason is logged again with every request that skips the model
            deps.cooldowns.set(spec.provider, id, k, ms, outcome.cooldown ? `HTTP 429 (${outcome.cooldown.why})` : "HTTP 429");
            log(detail, `cooling this model on this key for ${Math.round(ms / 1000)}s (${why}); ${nextKey}`);
            continue;
          }
          if (status === 401 || status === 402 || status === 403) {
            rejectedKeys.add(k);
            log(detail, `key rejected: skipping key #${k + 1} for every model in this request; ${nextKey}`);
            continue;
          }
          if (status >= 500 || status === 408) {
            const skipped = status === 503 ? longSkip("HTTP 503", ", not retried") : null;
            if (skipped) {
              log(detail, `${skipped}; ${nextModel}`);
              break keys;
            }
            // One more try on the next key that is usable, or on this key when no other is.
            // Skipped for a 504 (a gateway timeout: the call already used its time), and when
            // the tier has no time left for the wait and a call after it.
            if (spec.overload && status >= 500 && status !== 504 && !retriedAfter5xx && spec.timeLeft(model) > spec.overload.retryDelayMs) {
              retriedAfter5xx = true;
              let retryKey = k;
              for (let i = k + 1; i < numKeys; i++) {
                if (!rejectedKeys.has(i) && !deps.cooldowns.active(spec.provider, id, i)) {
                  retryKey = i;
                  break;
                }
              }
              log(detail, `retrying ${id} once in ${spec.overload.retryDelayMs / 1000}s on ${retryKey === k ? "the same key" : `key #${retryKey + 1}`}`);
              await new Promise((resolve) => setTimeout(resolve, spec.overload!.retryDelayMs));
              k = retryKey - 1;
              continue;
            }
            log(detail, `${coolAllKeys(`HTTP ${status}`)}; ${nextModel}`);
            break keys;
          }
          if (status === 404 || (status === 400 && /model/i.test(detail))) {
            log(detail, `model unavailable: skipping it on all keys; ${nextModel}`);
            break keys;
          }
          log(detail, `request rejected; ${nextModel}`);
          break keys;
        }
      }
    }
  }
  return null;
}
  return runTier;
}
