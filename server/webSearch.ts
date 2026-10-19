// Web search across two providers, Tavily first with SerpAPI as its backup, and what to do when
// a provider's monthly quota is used up. The providers are passed in, so this can be tested
// with fakes; server.ts passes the real Tavily and SerpAPI calls.

export type SearchProviderName = "Tavily" | "SerpAPI";

export interface SearchOutcome<T = any> {
  results: T[];
  // Why there are no results, when a call failed; null when the provider answered
  error: string | null;
  // true when the provider said its quota for the month is used up
  quotaUsedUp?: boolean;
}

export interface WebSearchProvider<T = any> {
  name: SearchProviderName;
  // false without a key
  configured: boolean;
  call: (deadlineAt: number, cancel: AbortSignal) => Promise<SearchOutcome<T>>;
}

/**
 * Whether a provider's error answer means its quota for the month is used up, not a passing
 * rate limit: Tavily answers HTTP 432 (key or plan limit) or 433 (pay-as-you-go limit);
 * SerpAPI answers HTTP 429 for both its hourly limit and an empty account, and only the
 * message "Your account has run out of searches" means the second.
 */
export function isQuotaError(provider: SearchProviderName, status: number, body: string): boolean {
  if (provider === "Tavily") return status === 432 || status === 433;
  return /run out of searches/i.test(body);
}

export const SEARCH_LIMIT_USED_UP = "Search limit is used up this month";

const utcMonth = (ms: number) => new Date(ms).toISOString().slice(0, 7);

/**
 * Which providers have used up their quota this UTC month: those that said so, and Tavily once
 * this server's count of its searches reaches the plan's size. Starts again each month.
 */
export function createSearchQuota(options: { tavilyCount: () => number; tavilyPlanSize: () => number; now?: () => number }) {
  const now = options.now ?? Date.now;
  let month = utcMonth(now());
  const marked = new Map<SearchProviderName, string>();
  const roll = () => {
    const current = utcMonth(now());
    if (current !== month) {
      month = current;
      marked.clear();
    }
  };
  const usedUp = (name: SearchProviderName): string | null => {
    roll();
    const said = marked.get(name);
    if (said) return said;
    if (name === "Tavily") {
      const count = options.tavilyCount();
      const plan = options.tavilyPlanSize();
      if (plan > 0 && count >= plan) return `this server's count of Tavily searches this month (${count}) has reached the plan's ${plan}`;
    }
    return null;
  };
  return {
    usedUp,
    markUsedUp(name: SearchProviderName, reason: string) {
      roll();
      if (!marked.has(name)) marked.set(name, reason);
    },
    /** True when every configured provider has used up its quota (false with none configured) */
    allUsedUp(providers: Array<{ name: SearchProviderName; configured: boolean }>): boolean {
      const configured = providers.filter((p) => p.configured);
      return configured.length > 0 && configured.every((p) => usedUp(p.name) !== null);
    },
  };
}

export type SearchQuota = ReturnType<typeof createSearchQuota>;

export interface HedgedSearchOptions {
  // Time the whole step may use
  timeoutMs: number;
  // How long the first provider may stay silent before the backup is started alongside it
  hedgeDelayMs: number;
  // Once one provider has results, how long to wait for the other if it is already running
  graceMs: number;
  // The backup is started when the first provider returns fewer results than this
  minResults: number;
  quota: SearchQuota;
  log: (line: string) => void;
}

/**
 * One search: `primary` first, `backup` only when the primary is not usable (no key, or its
 * quota used up), fails, returns fewer than minResults, or is still silent after hedgeDelayMs.
 * A provider whose answer says its quota is used up is marked so for the rest of the month,
 * and the backup takes over at once. Returns the results of the provider that answered first,
 * those of the other when it also answered in time, and `limitReached` when nothing came back
 * because every configured provider has used up its quota.
 */
export async function hedgedSearch<T>(
  primary: WebSearchProvider<T>,
  backup: WebSearchProvider<T>,
  options: HedgedSearchOptions
): Promise<{ first: T[]; second: T[]; limitReached: boolean }> {
  const { quota, log } = options;
  const startedAt = Date.now();
  const deadlineAt = startedAt + options.timeoutMs;
  const elapsed = () => `${((Date.now() - startedAt) / 1000).toFixed(1)}s`;
  const sleep = (ms: number) => new Promise<null>((resolve) => setTimeout(() => resolve(null), ms));
  const usable = (p: WebSearchProvider<T>) => p.configured && quota.usedUp(p.name) === null;
  type Settled = SearchOutcome<T> & { provider: SearchProviderName; took: string };
  const cancels = new Map<SearchProviderName, AbortController>([
    [primary.name, new AbortController()],
    [backup.name, new AbortController()],
  ]);
  const start = (p: WebSearchProvider<T>): Promise<Settled> =>
    p.call(deadlineAt, cancels.get(p.name)!.signal).then((o) => {
      if (o.quotaUsedUp) {
        quota.markUsedUp(p.name, `${p.name} said its quota is used up (${o.error ?? "no detail"})`);
        log(`[Search] ${p.name} says its quota for the month is used up (${o.error ?? "no detail"}); it is not asked again this month.`);
      }
      return { ...o, provider: p.name, took: elapsed() };
    });
  const describe = (r: Settled) =>
    r.error && r.results.length === 0 ? `${r.provider} failed (${r.error}) at ${r.took}` : `${r.provider} returned ${r.results.length} result(s) in ${r.took}`;
  const done = (first: T[], second: T[] = []) => ({
    first,
    second,
    limitReached: first.length === 0 && second.length === 0 && quota.allUsedUp([primary, backup]),
  });

  const primaryUsable = usable(primary);
  const backupUsable = usable(backup);
  if (!primaryUsable && !backupUsable) {
    if (quota.allUsedUp([primary, backup])) {
      log(`[Search] ${SEARCH_LIMIT_USED_UP}: ${[primary, backup].filter((p) => p.configured).map((p) => `${p.name}: ${quota.usedUp(p.name)}`).join("; ")}. Nothing was searched.`);
    }
    return done([]);
  }
  if (!primaryUsable) {
    const reason = primary.configured ? `${primary.name}'s quota is used up (${quota.usedUp(primary.name)})` : `no ${primary.name} key is configured`;
    const answer = await start(backup);
    log(`[Search] Used ${backup.name} because ${reason}. ${describe(answer)}.`);
    return done(answer.results);
  }

  const primaryCall = start(primary);
  const early = await Promise.race([primaryCall, sleep(options.hedgeDelayMs)]);

  if (early) {
    // The primary settled within the hedge delay
    if (early.results.length >= options.minResults || !usable(backup)) {
      log(`[Search] Used ${primary.name} only. ${describe(early)}; ${backup.name} ${backup.configured ? (usable(backup) ? "was not called" : "has used up its quota") : "has no key"}.`);
      return done(early.results);
    }
    const why = early.error && early.results.length === 0 ? `${primary.name} failed (${early.error})` : `${primary.name} returned only ${early.results.length} result(s)`;
    log(`[Search] Starting ${backup.name} at ${elapsed()} because ${why}.`);
    const answer = await start(backup);
    log(`[Search] Used ${early.results.length > 0 ? `${primary.name} + ${backup.name}` : backup.name}. ${describe(answer)}.`);
    return done(early.results, answer.results);
  }

  // The primary is still silent after the hedge delay
  if (!usable(backup)) {
    const answer = await primaryCall;
    log(`[Search] Used ${primary.name} only (no ${backup.name} to hedge with). ${describe(answer)}.`);
    return done(answer.results);
  }
  log(`[Search] Starting ${backup.name} at ${elapsed()} because ${primary.name} has not answered yet.`);
  const backupCall = start(backup);
  const first = await Promise.race([primaryCall, backupCall]);
  const otherCall = first.provider === primary.name ? backupCall : primaryCall;
  const otherName = first.provider === primary.name ? backup.name : primary.name;

  if (first.results.length === 0) {
    // The first to settle had nothing, so the other one is the only hope
    const second = await otherCall;
    log(`[Search] ${describe(first)}. Used ${second.provider}. ${describe(second)}.`);
    return done(second.results);
  }

  const second = await Promise.race([otherCall, sleep(options.graceMs)]);
  if (!second) {
    cancels.get(otherName)!.abort();
    log(`[Search] Used ${first.provider} only. ${describe(first)}; ${otherName} did not finish within the ${options.graceMs / 1000}s grace period and was dropped.`);
    return done(first.results);
  }
  log(`[Search] Used ${first.provider}${second.results.length > 0 ? ` + ${second.provider}` : " only"}. ${describe(first)}; ${describe(second)} (within the grace period).`);
  return done(first.results, second.results);
}

// Verdicts that say a claim is true or false (see DECISIVE_VERDICTS in server/evidenceRule.ts)
const DECISIVE = ["Supported", "Contradicted", "Misleading", "Mixed"];

/**
 * With every search provider's quota used up nothing was searched, so no verdict is decisive:
 * the label to show instead, with why, or null when the label stands.
 */
export function verdictUnderSearchLimit(label: string, searchStatus: string | undefined): { label: "Unverified"; reason: string } | null {
  if (searchStatus !== "limit_reached" || !DECISIVE.includes(label)) return null;
  return {
    label: "Unverified",
    reason: `${SEARCH_LIMIT_USED_UP}, so the claim was not checked against web search results; this result is shown as Unverified.`,
  };
}

/**
 * Whether a request skips its web searches because there is nothing to look up: a social post
 * whose text the query writer judged to be only an opinion, which does not say what its media
 * shows (`saysWhatMediaShows`), and whose video has no claims to check.
 */
export function skipSearchForOpinion(input: { isSocialPost: boolean; opinionOnly: boolean; saysWhatMediaShows: boolean; videoClaims: number }): boolean {
  return input.isSocialPost && input.opinionOnly && !input.saysWhatMediaShows && input.videoClaims === 0;
}

// ------------------------------------------------------------------------------
// When the extra searches run
// ------------------------------------------------------------------------------
//
// The first search, the caption search and the Fact Check API always run. The extra searches
// (the news search, the Hindi or "fact check" second search and the mainstream fallback) run
// only when what those found is thin: fewer than a threshold of relevant sources that are not
// social media, or no fact-checker source for a claim about a recent event. Each extra search
// also keeps its own condition, so this can only leave out searches, never add them.

const DAY_MS = 86_400_000;

/**
 * Whether a claim is about a recent event: its post was published within `recentDays` of
 * `now`, or (with no post date) the date its text names ends within that time. With no date at
 * all it counts as recent, so a missing date never costs a search that may be needed.
 */
export function isRecentClaim(input: { postedDay: string | null; claimWindowEnd: string | null; now: Date; recentDays: number }): boolean {
  const day = input.postedDay ?? input.claimWindowEnd;
  if (!day) return true;
  const ms = Date.parse(`${day.slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(ms)) return true;
  return input.now.getTime() - ms <= input.recentDays * DAY_MS;
}

/** Whether the extra searches may run, and why, after the first search, caption search and Fact Check API */
export function extraSearchesAllowed(input: { relevantNonSocial: number; threshold: number; hasFactChecker: boolean; recent: boolean }): { run: boolean; reason: string } {
  if (input.relevantNonSocial < input.threshold) {
    return { run: true, reason: `${input.relevantNonSocial} relevant source(s) that are not social media, fewer than ${input.threshold}` };
  }
  if (!input.hasFactChecker && input.recent) {
    return { run: true, reason: `${input.relevantNonSocial} relevant source(s), but no fact-checker source for a claim about a recent event` };
  }
  return {
    run: false,
    reason: `${input.relevantNonSocial} relevant source(s) that are not social media (at least ${input.threshold})${input.hasFactChecker ? " and a fact-checker source" : ", and the claim is not about a recent event"}`,
  };
}
