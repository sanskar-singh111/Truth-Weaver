// Tests for the two search providers, their monthly quotas and the fallback between them, with
// fake providers: no real call is made. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createSearchQuota,
  extraSearchesAllowed,
  hedgedSearch,
  isQuotaError,
  isRecentClaim,
  SEARCH_LIMIT_USED_UP,
  skipSearchForOpinion,
  verdictUnderSearchLimit,
  type SearchOutcome,
  type SearchProviderName,
} from "./webSearch";

// A fake provider that answers `answers` in turn (the last one again once they run out) and counts its calls
function fake(name: SearchProviderName, answers: Array<SearchOutcome<string>>, configured = true) {
  const provider = {
    name,
    configured,
    calls: 0,
    call: async () => {
      const answer = answers[Math.min(provider.calls, answers.length - 1)];
      provider.calls++;
      return answer;
    },
  };
  return provider;
}

const ok = (...results: string[]): SearchOutcome<string> => ({ results, error: null });
const quotaError = (detail: string): SearchOutcome<string> => ({ results: [], error: detail, quotaUsedUp: true });

function setup(tavilyCount = 0, planSize = 1000) {
  const lines: string[] = [];
  const quota = createSearchQuota({ tavilyCount: () => tavilyCount, tavilyPlanSize: () => planSize });
  const options = { timeoutMs: 2000, hedgeDelayMs: 200, graceMs: 50, minResults: 3, quota, log: (l: string) => lines.push(l) };
  return { quota, options, lines };
}

test("isQuotaError tells a used-up quota from a passing rate limit", () => {
  assert.equal(isQuotaError("Tavily", 432, ""), true);
  assert.equal(isQuotaError("Tavily", 433, ""), true);
  assert.equal(isQuotaError("Tavily", 429, "Too many requests"), false);
  assert.equal(isQuotaError("SerpAPI", 429, '{"error":"Your account has run out of searches."}'), true);
  assert.equal(isQuotaError("SerpAPI", 429, '{"error":"Hourly throughput limit exceeded."}'), false);
});

test("Tavily answers normally: SerpAPI is not called", async () => {
  const { options } = setup();
  const tavily = fake("Tavily", [ok("a", "b", "c")]);
  const serp = fake("SerpAPI", [ok("x")]);
  const out = await hedgedSearch(tavily, serp, options);
  assert.deepEqual(out, { first: ["a", "b", "c"], second: [], limitReached: false });
  assert.equal(serp.calls, 0);
});

test("Tavily's quota error sends the search to SerpAPI, and Tavily is not asked again this month", async () => {
  const { options, quota } = setup();
  const tavily = fake("Tavily", [quotaError("HTTP 432")]);
  const serp = fake("SerpAPI", [ok("x", "y")]);
  const first = await hedgedSearch(tavily, serp, options);
  assert.deepEqual(first.second, ["x", "y"]);
  assert.equal(first.limitReached, false);
  assert.match(quota.usedUp("Tavily") ?? "", /quota is used up/);
  const second = await hedgedSearch(tavily, serp, options);
  assert.deepEqual(second.first, ["x", "y"]);
  assert.equal(tavily.calls, 1);
  assert.equal(serp.calls, 2);
});

test("this server's count at the plan size: Tavily is not called at all, SerpAPI is", async () => {
  const { options, lines } = setup(1000, 1000);
  const tavily = fake("Tavily", [ok("a", "b", "c")]);
  const serp = fake("SerpAPI", [ok("x")]);
  const out = await hedgedSearch(tavily, serp, options);
  assert.equal(tavily.calls, 0);
  assert.deepEqual(out.first, ["x"]);
  assert.ok(lines.some((l) => /Tavily's quota is used up/.test(l)));
});

test("both quotas used up: nothing is called, the search is empty and the limit is reported", async () => {
  const { options, lines } = setup(1000, 1000);
  const tavily = fake("Tavily", [ok("a")]);
  const serp = fake("SerpAPI", [quotaError("HTTP 429: the account has run out of searches")]);
  // The first search finds SerpAPI empty
  const first = await hedgedSearch(tavily, serp, options);
  assert.deepEqual(first, { first: [], second: [], limitReached: true });
  // The next makes no call at all
  const second = await hedgedSearch(tavily, serp, options);
  assert.deepEqual(second, { first: [], second: [], limitReached: true });
  assert.equal(tavily.calls, 0);
  assert.equal(serp.calls, 1);
  assert.ok(lines.some((l) => l.includes(SEARCH_LIMIT_USED_UP)));
});

test("a quota is used up for the rest of the month only", async () => {
  let now = Date.parse("2026-10-30T10:00:00Z");
  const quota = createSearchQuota({ tavilyCount: () => 0, tavilyPlanSize: () => 1000, now: () => now });
  quota.markUsedUp("SerpAPI", "out of searches");
  assert.equal(quota.usedUp("SerpAPI"), "out of searches");
  now = Date.parse("2026-11-01T00:00:01Z");
  assert.equal(quota.usedUp("SerpAPI"), null);
});

test("a provider without a key does not count as used up, and none configured is not a used-up limit", () => {
  const quota = createSearchQuota({ tavilyCount: () => 1000, tavilyPlanSize: () => 1000 });
  assert.equal(quota.allUsedUp([{ name: "Tavily", configured: true }, { name: "SerpAPI", configured: false }]), true);
  assert.equal(quota.allUsedUp([{ name: "Tavily", configured: false }, { name: "SerpAPI", configured: false }]), false);
});

test("with the search limit used up the verdict cannot be decisive", () => {
  for (const label of ["Supported", "Contradicted", "Misleading", "Mixed"]) {
    const changed = verdictUnderSearchLimit(label, "limit_reached");
    assert.equal(changed?.label, "Unverified");
    assert.match(changed?.reason ?? "", /^Search limit is used up this month/);
  }
  assert.equal(verdictUnderSearchLimit("Unverified", "limit_reached"), null);
  assert.equal(verdictUnderSearchLimit("Opinion", "limit_reached"), null);
  assert.equal(verdictUnderSearchLimit("Supported", "ok"), null);
});

test("an opinion post with no video claims is not searched; anything else is", () => {
  const opinion = { isSocialPost: true, opinionOnly: true, saysWhatMediaShows: false, videoClaims: 0 };
  assert.equal(skipSearchForOpinion(opinion), true);
  assert.equal(skipSearchForOpinion({ ...opinion, videoClaims: 2 }), false);
  assert.equal(skipSearchForOpinion({ ...opinion, saysWhatMediaShows: true }), false);
  assert.equal(skipSearchForOpinion({ ...opinion, opinionOnly: false }), false);
  // A typed claim is always searched
  assert.equal(skipSearchForOpinion({ ...opinion, isSocialPost: false }), false);
});

test("a claim is recent when its post or its named date is within the window, or it has no date at all", () => {
  const now = new Date("2026-10-19T12:00:00Z");
  assert.equal(isRecentClaim({ postedDay: "2026-10-10", claimWindowEnd: null, now, recentDays: 30 }), true);
  assert.equal(isRecentClaim({ postedDay: "2026-08-01", claimWindowEnd: null, now, recentDays: 30 }), false);
  // The post's date decides over a date the text names
  assert.equal(isRecentClaim({ postedDay: "2026-08-01", claimWindowEnd: "2026-10-18", now, recentDays: 30 }), false);
  assert.equal(isRecentClaim({ postedDay: null, claimWindowEnd: "2019-03-19", now, recentDays: 30 }), false);
  assert.equal(isRecentClaim({ postedDay: null, claimWindowEnd: null, now, recentDays: 30 }), true);
});

test("the extra searches run when sources are thin, or a recent claim has no fact-checker source", () => {
  const base = { threshold: 3, hasFactChecker: false, recent: false };
  assert.equal(extraSearchesAllowed({ ...base, relevantNonSocial: 2 }).run, true);
  assert.equal(extraSearchesAllowed({ ...base, relevantNonSocial: 3, recent: true }).run, true);
  const skipped = extraSearchesAllowed({ ...base, relevantNonSocial: 3, recent: true, hasFactChecker: true });
  assert.equal(skipped.run, false);
  assert.match(skipped.reason, /at least 3\) and a fact-checker source/);
  assert.equal(extraSearchesAllowed({ ...base, relevantNonSocial: 5 }).run, false);
  // The threshold is a setting
  assert.equal(extraSearchesAllowed({ ...base, relevantNonSocial: 3, threshold: 4 }).run, true);
});
