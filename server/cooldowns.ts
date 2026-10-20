// Provider cooldowns, held in memory per provider, model and key: a model that just failed in a
// way that will repeat (a rate limit, an overload, a timeout) is skipped until its cooldown ends,
// so a request does not spend time on calls that are known to fail. server.ts decides how long
// each failure cools a model for; cooldownAfterFailure says how long an overload or a timeout does.

export interface OverloadPolicy {
  // The longest overload cooldown, and the only one for a tier without `overload`
  maxMs: number;
  // A tier whose overload cooldown grows: the first is firstCooldownMs and each further one in a
  // row doubles it, up to maxMs. A timeout cools the model for timeoutCooldownMs when that is set.
  overload?: { firstCooldownMs: number; timeoutCooldownMs?: number };
}

/**
 * How long a model is skipped after it was overloaded (a 5xx) or timed out, given how many
 * overload cooldowns it was given in a row before this one.
 */
export function cooldownAfterFailure(kind: "overload" | "timeout", earlierInARow: number, policy: OverloadPolicy): number {
  if (!policy.overload) return policy.maxMs;
  if (kind === "timeout" && policy.overload.timeoutCooldownMs !== undefined) return policy.overload.timeoutCooldownMs;
  return Math.min(policy.maxMs, policy.overload.firstCooldownMs * 2 ** Math.max(0, earlierInARow));
}

/** A cooldown store; `now` is the clock (tests pass their own) */
export function createCooldowns(now: () => number = Date.now) {
  const entries = new Map<string, { until: number; reason: string }>();
  // Overload cooldowns a model has been given in a row, per provider and model; cleared when it answers
  const inARow = new Map<string, number>();
  const id = (provider: string, model: string, keyIdx: number) => `${provider}|${model}|${keyIdx}`;

  function set(provider: string, model: string, keyIdx: number, ms: number, reason: string): void {
    entries.set(id(provider, model, keyIdx), { until: now() + ms, reason });
  }

  /** The active cooldown for this model on this key, or null once it has expired */
  function active(provider: string, model: string, keyIdx: number): { secondsLeft: number; reason: string } | null {
    const key = id(provider, model, keyIdx);
    const entry = entries.get(key);
    if (!entry) return null;
    const left = entry.until - now();
    if (left <= 0) {
      entries.delete(key);
      return null;
    }
    return { secondsLeft: Math.ceil(left / 1000), reason: entry.reason };
  }

  /**
   * Cools a model down on every key after an overload or a timeout (see cooldownAfterFailure)
   * and counts it. A key that is already cooling down for longer (a 429 with a long retry delay)
   * keeps that cooldown. Returns the cooldown and how many there have been in a row.
   */
  function coolAfterFailure(provider: string, model: string, numKeys: number, kind: "overload" | "timeout", reason: string, policy: OverloadPolicy): { ms: number; inARow: number } {
    const earlier = inARow.get(`${provider}|${model}`) ?? 0;
    const ms = cooldownAfterFailure(kind, earlier, policy);
    inARow.set(`${provider}|${model}`, earlier + 1);
    for (let i = 0; i < numKeys; i++) {
      const current = entries.get(id(provider, model, i));
      if (!current || current.until < now() + ms) set(provider, model, i, ms, reason);
    }
    return { ms, inARow: earlier + 1 };
  }

  /** The model answered: its overload cooldowns start again from the first */
  function answered(provider: string, model: string): void {
    inARow.delete(`${provider}|${model}`);
  }

  return { set, active, coolAfterFailure, answered };
}
