// Evaluation runner for Truth Weaver. Sends every item in eval/claims.json to a running
// server's /api/verify, one at a time, scores each answer against the known verdicts and
// saves the full results to eval/results/. It only calls the server: nothing here checks a
// claim itself, and nothing is retried.
//
//   npm run eval
//   npm run eval -- --only=t01,o01 --delay=5
//   npm run eval -- --limit=3

import fs from "fs";
import path from "path";

const BASE_URL = "http://localhost:3000";
const CLAIMS_FILE = path.join("eval", "claims.json");
const RESULTS_DIR = path.join("eval", "results");
// Where `npm run dev` output goes when the server is started for an evaluation run. When the
// file exists, the lines the server wrote during each request are saved with that item.
const SERVER_LOG_FILE = path.join(RESULTS_DIR, "server.log");

const HEALTH_TIMEOUT_MS = 5_000;
// The server's own budget for one verification is 120s, so a slower answer is a hung request
const REQUEST_TIMEOUT_MS = 150_000;
const DEFAULT_DELAY_SECONDS = 10;
// Items that end in a quota or server failure before the run stops itself
const MAX_PROVIDER_FAILURES = 3;

// Fallback responses that are the server giving up, not an answer. "no_evidence" is left out
// on purpose: declining to rate a claim with no retrieved evidence is how the app answers.
const FAILED_FALLBACKS = ["all_providers_failed", "no_providers_configured", "server_error", "vision_models_unavailable"];
// Server log lines worth keeping with an item (search query, providers used, model attempts)
const LOG_LINE = /^\[(Cascade|Search|FactCheck|Evidence|Unfurl|Tier [^\]]*)\]/;

interface ClaimItem {
  id: string;
  category: string;
  lang: string;
  input_type: "text" | "url";
  recent: boolean;
  input: string;
  expected: string[];
  must_not: string[];
  relevant_terms: string[];
  ground_truth: string;
}

type Outcome = "pass" | "harmful" | "miss" | "error" | "timeout";

interface ScoredSource {
  title: string | null;
  publisher: string | null;
  url: string | null;
  // "retrieved" (returned by a search in this request) or "model-cited" (written by the model)
  origin: string | null;
  retrieved_via: string | null;
  relevant: boolean;
  matched_terms: string[];
}

interface ItemResult {
  id: string;
  category: string;
  lang: string;
  recent: boolean;
  input_type: string;
  expected: string[];
  must_not: string[];
  http_status: number | null;
  error: string | null;
  verdict_label: string | null;
  confidence: number | null;
  engine: string | null;
  // The server's own duration_seconds; null when it sent none
  duration: number | null;
  // Wall time of the request as measured here
  client_seconds: number;
  is_fallback: boolean | null;
  fallback_reason: string | null;
  // Set by the server when it changed the model's verdict (original verdict and why)
  verdict_adjustment: unknown;
  grounding: unknown;
  fact_check_lookup_status: string | null;
  takeaway: string | null;
  result: Outcome;
  retrieval_hit: boolean;
  relevant_sources: number;
  // null when no source was returned: there is nothing to take a share of
  relevant_share: number | null;
  sources: ScoredSource[];
  // The Fact Check API's own list. Recorded, but not part of the retrieval scores above.
  published_fact_checks: (ScoredSource & { textual_rating: string | null; addresses_claim: boolean | null })[];
  // From the server log; null when the log was not available or held no such line
  search_query: string | null;
  server_log: string[] | null;
}

function fail(message: string): never {
  console.error(`\n${message}\n`);
  process.exit(1);
}

function readArgs(argv: string[]) {
  const args = { only: null as string[] | null, limit: null as number | null, delaySeconds: DEFAULT_DELAY_SECONDS };
  for (const arg of argv) {
    const match = arg.match(/^--(only|limit|delay)=(.+)$/);
    if (!match) fail(`Unknown argument "${arg}". Use --only=t01,o01, --limit=<n> or --delay=<seconds>.`);
    const [, name, value] = match;
    if (name === "only") {
      args.only = value.split(",").map((id) => id.trim()).filter(Boolean);
    } else if (name === "limit") {
      const n = Number(value);
      if (!Number.isInteger(n) || n < 1) fail(`--limit needs a whole number of 1 or more, got "${value}".`);
      args.limit = n;
    } else {
      const n = Number(value);
      if (!Number.isFinite(n) || n < 0) fail(`--delay needs a number of seconds, got "${value}".`);
      args.delaySeconds = n;
    }
  }
  return args;
}

function loadItems(only: string[] | null, limit: number | null): ClaimItem[] {
  let all: ClaimItem[];
  try {
    all = JSON.parse(fs.readFileSync(CLAIMS_FILE, "utf8")).items;
  } catch (e: any) {
    fail(`Could not read ${CLAIMS_FILE}: ${e.message}`);
  }
  if (!Array.isArray(all) || all.length === 0) fail(`${CLAIMS_FILE} has no items.`);

  let items = all;
  if (only) {
    const unknown = only.filter((id) => !all.some((item) => item.id === id));
    if (unknown.length > 0) fail(`--only names ids that are not in ${CLAIMS_FILE}: ${unknown.join(", ")}`);
    items = all.filter((item) => only.includes(item.id));
  }
  return limit ? items.slice(0, limit) : items;
}

async function checkHealth(): Promise<Record<string, unknown>> {
  const notUp = `The server is not answering at ${BASE_URL}/api/health. Start it with "npm run dev" and run this again.`;
  let resp: Response;
  try {
    resp = await fetch(`${BASE_URL}/api/health`, { signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS) });
  } catch {
    fail(notUp);
  }
  const health = await resp.json().catch(() => null);
  if (!resp.ok || health?.status !== "online") fail(`${notUp} (It answered HTTP ${resp.status}.)`);
  return health;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const textOrNull = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const numberOrNull = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

// Case-insensitive match of the item's relevant_terms against the given fields. Text is
// NFC-normalized so a Hindi term matches however its letters were composed, and a URL is
// also tried decoded, since non-Latin words in a path arrive percent-encoded.
function matchTerms(terms: string[], fields: unknown[]): string[] {
  const haystack = fields
    .flatMap((field) => {
      const text = textOrNull(field);
      if (!text) return [];
      let decoded = text;
      try {
        decoded = decodeURIComponent(text);
      } catch {}
      return decoded === text ? [text] : [text, decoded];
    })
    .join("\n")
    .normalize("NFC")
    .toLowerCase();
  return terms.filter((term) => haystack.includes(term.normalize("NFC").toLowerCase()));
}

function scoreSource(terms: string[], s: any, extraFields: unknown[] = []): ScoredSource {
  const matched = matchTerms(terms, [s?.title, s?.snippet, s?.url, s?.publisher, ...extraFields]);
  return {
    title: textOrNull(s?.title),
    publisher: textOrNull(s?.publisher),
    url: textOrNull(s?.url),
    origin: textOrNull(s?.origin),
    retrieved_via: textOrNull(s?.retrieved_via),
    relevant: matched.length > 0,
    matched_terms: matched,
  };
}

function logSize(): number | null {
  try {
    return fs.statSync(SERVER_LOG_FILE).size;
  } catch {
    return null;
  }
}

// What the server logged since `offset`. Items are sent one at a time, so everything written
// during a request belongs to that item.
function logTextSince(offset: number | null): string | null {
  if (offset === null) return null;
  try {
    return fs.readFileSync(SERVER_LOG_FILE).subarray(offset).toString("utf8");
  } catch {
    return null;
  }
}

async function runItem(item: ClaimItem): Promise<ItemResult> {
  const result: ItemResult = {
    id: item.id,
    category: item.category,
    lang: item.lang,
    recent: item.recent,
    input_type: item.input_type,
    expected: item.expected,
    must_not: item.must_not,
    http_status: null,
    error: null,
    verdict_label: null,
    confidence: null,
    engine: null,
    duration: null,
    client_seconds: 0,
    is_fallback: null,
    fallback_reason: null,
    verdict_adjustment: null,
    grounding: null,
    fact_check_lookup_status: null,
    takeaway: null,
    result: "error",
    retrieval_hit: false,
    relevant_sources: 0,
    relevant_share: null,
    sources: [],
    published_fact_checks: [],
    search_query: null,
    server_log: null,
  };

  // /api/verify reads claim_text for a typed claim and url for a link
  const body = item.input_type === "url" ? { url: item.input } : { claim_text: item.input };
  const logOffset = logSize();
  const startedAt = Date.now();
  let json: any = null;

  try {
    const resp = await fetch(`${BASE_URL}/api/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    result.http_status = resp.status;
    const raw = await resp.text();
    try {
      json = JSON.parse(raw);
    } catch {
      result.error = `HTTP ${resp.status} with a body that is not JSON`;
    }
    if (!resp.ok) {
      result.error = `HTTP ${resp.status}${textOrNull(json?.detail) ? `: ${json.detail}` : ""}`;
      json = null;
    }
  } catch (e: any) {
    if (e?.name === "TimeoutError") {
      result.result = "timeout";
      result.error = `No response within ${REQUEST_TIMEOUT_MS / 1000}s`;
    } else {
      result.error = e?.cause?.code || e?.cause?.message || e?.message || "fetch failed";
    }
  }
  result.client_seconds = Number(((Date.now() - startedAt) / 1000).toFixed(2));

  const logText = logTextSince(logOffset);
  result.server_log = logText === null ? null : logText.split("\n").map((line) => line.trim()).filter((line) => LOG_LINE.test(line));
  // A post's text can span several lines, so the query is read up to the quote that ends its log line
  result.search_query = logText?.match(/\[Cascade\] Looking up evidence for: "([\s\S]*?)"\r?\n(?=\[|$)/)?.[1] ?? null;

  if (!json) return result;

  const verdict = json.data?.overall_verdict;
  result.verdict_label = textOrNull(verdict?.verdict_label);
  result.confidence = numberOrNull(verdict?.confidence_score);
  result.engine = textOrNull(json.engine_used);
  result.duration = numberOrNull(json.duration_seconds);
  result.is_fallback = typeof json.is_fallback === "boolean" ? json.is_fallback : null;
  result.fallback_reason = textOrNull(json.fallback_reason);
  result.verdict_adjustment = json.verdict_adjustment ?? null;
  result.grounding = json.grounding ?? null;
  result.fact_check_lookup_status = textOrNull(json.fact_check_lookup?.status);
  result.takeaway = textOrNull(verdict?.takeaway);

  result.sources = (Array.isArray(json.sources) ? json.sources : []).map((s: any) => scoreSource(item.relevant_terms, s));
  result.relevant_sources = result.sources.filter((s) => s.relevant).length;
  result.retrieval_hit = result.relevant_sources > 0;
  result.relevant_share = result.sources.length > 0 ? Number((result.relevant_sources / result.sources.length).toFixed(2)) : null;
  result.published_fact_checks = (Array.isArray(json.published_fact_checks) ? json.published_fact_checks : []).map((fc: any) => ({
    ...scoreSource(item.relevant_terms, fc, [fc?.claim_text]),
    textual_rating: textOrNull(fc?.textual_rating),
    addresses_claim: typeof fc?.addresses_claim === "boolean" ? fc.addresses_claim : null,
  }));

  // A fallback that means "no model answered" carries the label Unverified, but nothing was
  // checked, so it is scored as a failed request and never as a verdict.
  if (result.fallback_reason === "timeout") {
    result.result = "timeout";
    result.error = "The server ran out of its time budget before any model answered";
  } else if (result.fallback_reason && FAILED_FALLBACKS.includes(result.fallback_reason)) {
    result.result = "error";
    result.error = `No model answered (${result.fallback_reason})`;
  } else if (!result.verdict_label) {
    result.result = "error";
    result.error = "The response had no verdict_label";
  } else if (item.expected.includes(result.verdict_label)) {
    result.result = "pass";
  } else if (item.must_not.includes(result.verdict_label)) {
    result.result = "harmful";
  } else {
    result.result = "miss";
  }
  return result;
}

// A quota (429) or server (5xx) failure, or the server not answering at all
function isProviderFailure(r: ItemResult): boolean {
  if (r.result !== "error") return false;
  if (r.http_status === null) return true;
  if (r.http_status === 429 || r.http_status >= 500) return true;
  return r.fallback_reason === "all_providers_failed" || r.fallback_reason === "server_error";
}

const shareText = (r: ItemResult) => (r.sources.length > 0 ? `${r.relevant_sources}/${r.sources.length}` : "no sources");

function printTable(results: ItemResult[]) {
  const header = ["id", "category", "lang", "expected", "got", "result", "retrieval hit", "relevant share", "seconds", "engine"];
  const rows = results.map((r) => [
    r.id,
    r.category,
    r.lang,
    r.expected.join("/"),
    r.verdict_label ?? "-",
    r.result,
    r.retrieval_hit ? "yes" : "no",
    shareText(r),
    r.client_seconds.toFixed(1),
    r.engine ?? "-",
  ]);
  const widths = header.map((h, col) => Math.max(h.length, ...rows.map((row) => row[col].length)));
  const line = (cells: string[]) => cells.map((cell, col) => cell.padEnd(widths[col])).join("  ").trimEnd();
  console.log(line(header));
  console.log(widths.map((w) => "-".repeat(w)).join("  "));
  for (const row of rows) console.log(line(row));
}

function summarize(results: ItemResult[]) {
  const rate = (rows: ItemResult[]) => {
    const passed = rows.filter((r) => r.result === "pass").length;
    return { passed, total: rows.length, percent: rows.length > 0 ? Math.round((passed / rows.length) * 100) : null };
  };
  const groupBy = (key: "category" | "lang") => {
    const groups: Record<string, ReturnType<typeof rate>> = {};
    for (const value of new Set(results.map((r) => r[key]))) groups[value] = rate(results.filter((r) => r[key] === value));
    return groups;
  };
  const ids = (outcome: Outcome) => results.filter((r) => r.result === outcome).map((r) => r.id);
  const hits = results.filter((r) => r.retrieval_hit).length;
  const slowest = results.reduce<ItemResult | null>((a, b) => (!a || b.client_seconds > a.client_seconds ? b : a), null);
  const engines: Record<string, number> = {};
  for (const r of results) {
    const engine = r.engine ?? "(no response)";
    engines[engine] = (engines[engine] ?? 0) + 1;
  }
  const withFactChecks = results.filter((r) => r.published_fact_checks.length > 0);

  return {
    items: results.length,
    pass_rate: rate(results),
    pass_rate_by_category: groupBy("category"),
    pass_rate_by_lang: groupBy("lang"),
    pass_rate_recent: rate(results.filter((r) => r.recent)),
    harmful_ids: ids("harmful"),
    miss_ids: ids("miss"),
    error_ids: ids("error"),
    timeout_ids: ids("timeout"),
    retrieval_hit_rate: { hits, total: results.length, percent: results.length > 0 ? Math.round((hits / results.length) * 100) : null },
    published_fact_checks: {
      items_with_any: withFactChecks.length,
      items_with_a_relevant_one: withFactChecks.filter((r) => r.published_fact_checks.some((fc) => fc.relevant)).length,
    },
    average_seconds: results.length > 0 ? Number((results.reduce((sum, r) => sum + r.client_seconds, 0) / results.length).toFixed(1)) : null,
    slowest: slowest ? { id: slowest.id, seconds: slowest.client_seconds } : null,
    answered_by_engine: engines,
  };
}

function printSummary(summary: ReturnType<typeof summarize>) {
  const rateText = (r: { passed: number; total: number; percent: number | null }) =>
    r.total > 0 ? `${r.passed}/${r.total} (${r.percent}%)` : "no items";
  const idList = (ids: string[]) => (ids.length > 0 ? `${ids.length} (${ids.join(", ")})` : "0");

  console.log(`Pass rate overall:   ${rateText(summary.pass_rate)}`);
  console.log("Pass rate by category:");
  for (const [name, r] of Object.entries(summary.pass_rate_by_category)) console.log(`  ${name.padEnd(12)} ${rateText(r)}`);
  console.log("Pass rate by language:");
  for (const [name, r] of Object.entries(summary.pass_rate_by_lang)) console.log(`  ${name.padEnd(12)} ${rateText(r)}`);
  console.log(`Pass rate, recent:   ${rateText(summary.pass_rate_recent)}`);
  console.log(`Harmful errors:      ${idList(summary.harmful_ids)}`);
  console.log(`Misses:              ${idList(summary.miss_ids)}`);
  console.log(`Errors:              ${idList(summary.error_ids)}`);
  console.log(`Timeouts:            ${idList(summary.timeout_ids)}`);
  const hit = summary.retrieval_hit_rate;
  console.log(`Retrieval hit rate:  ${hit.total > 0 ? `${hit.hits}/${hit.total} (${hit.percent}%)` : "no items"}`);
  console.log(
    `Published fact-checks (not counted above): returned for ${summary.published_fact_checks.items_with_any} item(s), ` +
      `a relevant one for ${summary.published_fact_checks.items_with_a_relevant_one}`
  );
  console.log(`Average time:        ${summary.average_seconds !== null ? `${summary.average_seconds}s` : "no items"}`);
  console.log(`Slowest:             ${summary.slowest ? `${summary.slowest.seconds}s (${summary.slowest.id})` : "no items"}`);
  console.log("Answered by engine:");
  for (const [engine, count] of Object.entries(summary.answered_by_engine)) console.log(`  ${String(count).padStart(2)}  ${engine}`);
}

// YYYY-MM-DD_HH-mm in local time
function fileStamp(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}-${pad(d.getMinutes())}`;
}

async function main() {
  const args = readArgs(process.argv.slice(2));
  const items = loadItems(args.only, args.limit);
  const health = await checkHealth();

  const startedAt = new Date();
  fs.mkdirSync(RESULTS_DIR, { recursive: true });
  const resultsFile = path.join(RESULTS_DIR, `${fileStamp(startedAt)}.json`);
  const results: ItemResult[] = [];
  let stoppedEarly: string | null = null;

  // Written after every item, so a run that is interrupted still leaves what it measured
  const save = (finished: boolean) =>
    fs.writeFileSync(
      resultsFile,
      JSON.stringify(
        {
          started_at: startedAt.toISOString(),
          finished_at: finished ? new Date().toISOString() : null,
          base_url: BASE_URL,
          claims_file: CLAIMS_FILE,
          options: { only: args.only, limit: args.limit, delay_seconds: args.delaySeconds, request_timeout_seconds: REQUEST_TIMEOUT_MS / 1000 },
          health,
          items_planned: items.length,
          stopped_early: stoppedEarly,
          summary: summarize(results),
          items: results,
        },
        null,
        2
      )
    );

  console.log(`Server is up at ${BASE_URL}. Running ${items.length} item(s), ${args.delaySeconds}s apart.`);
  if (health.force_tier) console.log(`Note: the server has FORCE_TIER=${health.force_tier} set, so earlier tiers are skipped.`);
  if (logSize() === null) console.log(`Note: ${SERVER_LOG_FILE} not found, so search queries will not be recorded.`);
  console.log("");

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const r = await runItem(item);
    results.push(r);
    console.log(
      `[${i + 1}/${items.length}] ${r.id}  ${r.result.padEnd(7)}  got ${r.verdict_label ?? "-"} (expected ${r.expected.join("/")})  ` +
        `${r.client_seconds.toFixed(1)}s${r.error ? `  ${r.error}` : ""}`
    );

    if (results.filter(isProviderFailure).length >= MAX_PROVIDER_FAILURES) {
      stoppedEarly = `${MAX_PROVIDER_FAILURES} items failed with quota or server errors; stopped after ${r.id} with ${items.length - i - 1} item(s) not sent.`;
      save(false);
      break;
    }
    save(false);
    if (i < items.length - 1) await sleep(args.delaySeconds * 1000);
  }
  save(true);

  console.log("\nResults\n");
  printTable(results);
  console.log("\nSummary\n");
  printSummary(summarize(results));
  console.log(`\nFull results saved to ${resultsFile}`);

  if (stoppedEarly) {
    console.error(`\nStopped early: ${stoppedEarly}`);
    process.exit(2);
  }
}

main();
