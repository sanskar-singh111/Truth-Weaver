// Evaluation runner for Truth Weaver. Sends every item in eval/claims.json to a running
// server's /api/verify, one at a time, scores each answer against the known verdicts and
// saves the full results to eval/results/. It only calls the server: nothing here checks a
// claim itself, and nothing is retried.
//
//   npm run eval
//   npm run eval -- --only=t01,o01 --delay=5
//   npm run eval -- --only=real   (a set name selects every item in that set; ids and sets can be mixed)
//   npm run eval -- --limit=3
//   npm run eval -- --compare=eval/results/2026-10-13_11-42.json   (also lists what changed since that run)
//   npm run eval -- --compare=latest   (compares each item with its own most recent earlier result, from any file)
//   npm run eval -- --sightengine   (allow a server that sends media to Sightengine)
//   npm run eval -- --only=real --record   (also saves each item's raw search, fact-check and page-read
//                                           answers to eval/results/tapes/<run>/<id>.json)
//   npm run eval -- --replay=eval/results/2026-10-19_10-00.json   (runs the items of that recorded run
//                                           again on their saved answers: no search, fact-check or page-read call)
//   npm run eval -- --replay=latest   (replays each item from its most recent saved tape, from any results
//                                           file, so what an earlier replay searched live is played back)
//   npm run eval -- --replay=<results file> --fill-live=40   (a replay that searches live when a call is not on
//                                           the tape, at most 40 live Tavily searches in all, and saves each item's
//                                           tape with the live answers to eval/results/tapes/<run>/<id>.json; the
//                                           run stops when a search is refused for the allowance)
//   npm run eval -- --replay=<results file> --gemini-model=gemini-3.5-flash-lite   (only that Gemini model may
//                                           answer, and Groq and OpenRouter are not asked; the run stops after the
//                                           first item the model did not answer. Replay the same results file with
//                                           another model and --compare=<the first run's results file> to compare
//                                           pass, miss and harmful on the same tapes. Works only with --replay or
//                                           --record, on a server with EVAL_TAPES_ENABLED=true, which is never on Render)
//   npm run eval -- --stop-when-log="gemini-3\.5-flash-lite \| key #\d+ \| HTTP 429"   (stops the run after the
//                                           first item whose server log lines match the pattern)
//
// Use --replay to test a prompt or rule change. It needs the server started with
// EVAL_TAPES_ENABLED=true, and so does --record. A replay still reads the post and asks the
// query writer and the models live: when the query writer writes a different query, that search
// is not on the tape and comes back empty, and the run lists it under "not on the tape".
//
// The server is expected to run with SIGHTENGINE_DISABLED=true, so an evaluation does not spend
// the Sightengine allowance the live site shares. Unless --sightengine is given, the run stops
// when the server says Sightengine is on.

import fs from "fs";
import path from "path";
import { normalize } from "../server/relevance";
import { latestTapes } from "../server/evalTape";
import { checkMediaClaimRules, mediaClaimsOf, type MediaClaimRule } from "../server/evalMediaClaims";

// 127.0.0.1, not localhost: the server listens on IPv4 only (0.0.0.0), and localhost can
// resolve to ::1 first. The port is EVAL_PORT (the server's PORT), 3000 when unset: run the eval
// server on an uncommon port, since another program on 3000 once answered some requests
//   PORT=3917 npm run dev          and          EVAL_PORT=3917 npm run eval
const EVAL_PORT = Number.parseInt(process.env.EVAL_PORT ?? "", 10) || 3000;
const BASE_URL = `http://127.0.0.1:${EVAL_PORT}`;
// Our server names itself in this header on every answer (see server.ts); an answer without it
// came from another program on the same port
const SERVED_BY_HEADER = "x-served-by";
const SERVED_BY = "truth-weaver";
// How long to wait before the one retry of an item another program answered
const WRONG_SERVER_RETRY_DELAY_MS = 5_000;
// When the server has an access password, the runner sends it from its own environment:
//   ACCESS_USER=... ACCESS_PASSWORD=... npm run eval
const ACCESS_USER = (process.env.ACCESS_USER ?? "").trim();
const ACCESS_PASSWORD = (process.env.ACCESS_PASSWORD ?? "").trim();
const AUTH_HEADERS: Record<string, string> =
  ACCESS_USER && ACCESS_PASSWORD ? { Authorization: `Basic ${Buffer.from(`${ACCESS_USER}:${ACCESS_PASSWORD}`).toString("base64")}` } : {};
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
const LOG_LINE = /^\[(Cascade|Search|FactCheck|Evidence|Unfurl|Speech|Tape|Tier [^\]]*)\]/;
// A real Tavily call, and a real SerpAPI call, as the server logs them (a cache hit or a replay is neither)
const TAVILY_CALL_IN_LOG = /^\[Search\] Tavily .*request \d+ since the server started/;
const SERPAPI_CALL_IN_LOG = /^\[Search\] SerpAPI request (returned|failed|cancelled)/;
const TAPE_DIR = path.join("eval", "results", "tapes");

interface ClaimItem {
  id: string;
  // "core", "hard" or "real" from version 2 of the claims file on; absent in version 1
  set?: string;
  tags?: string[];
  category: string;
  lang: string;
  input_type: "text" | "url";
  recent: boolean;
  input: string;
  expected: string[];
  must_not: string[];
  relevant_terms: string[];
  ground_truth: string;
  // Set when the item is no longer run (its post was deleted, say): why
  retired?: string;
  // Verdicts a claim found in the item's media must never get (see server/evalMediaClaims.ts)
  media_claim_rules?: MediaClaimRule[];
}

// "wrong_server": the answer did not come from this server (another program on the port); it is
// retried once, and is not counted in any pass rate
type Outcome = "pass" | "harmful" | "miss" | "error" | "timeout" | "wrong_server";

interface ScoredSource {
  title: string | null;
  publisher: string | null;
  url: string | null;
  // "retrieved" (returned by a search in this request) or "model-cited" (written by the model)
  origin: string | null;
  retrieved_via: string | null;
  // The type the server assigned from the domain ("news", "social media", ...)
  source_type: string | null;
  relevant: boolean;
  matched_terms: string[];
}

type Script = "Devanagari" | "Latin";

interface ItemResult {
  id: string;
  set: string;
  tags: string[];
  category: string;
  lang: string;
  recent: boolean;
  input_type: string;
  expected: string[];
  must_not: string[];
  // The claims found in the media (speech or image text) with their verdicts; null without a response
  media_claims: Array<{ id: string; claim: string; verdict: string | null }> | null;
  // With media_claim_rules: what each rule matched, and the breaches that made the item harmful
  media_claim_checks: Array<{ line_contains: string; must_not: string[]; matched: Array<{ id: string; verdict: string | null }>; breaches: string[] }> | null;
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
  // The verdict of each sub-claim the model rated (atomic_claims), in order; null when none came back
  atomic_verdicts: string[] | null;
  // Each query the server sent to the Fact Check API, with its hits; null when it reported none
  fact_check_queries: Array<{ query: string; hits: number; error: string | null }> | null;
  takeaway: string | null;
  // Report only, never part of pass/fail: the script most of the takeaway's letters are in,
  // and whether that is the claim's script. null when there is no takeaway to look at.
  takeaway_script: Script | "other" | null;
  script_match: boolean | null;
  result: Outcome;
  retrieval_hit: boolean;
  relevant_sources: number;
  // null when no source was returned: there is nothing to take a share of
  relevant_share: number | null;
  sources: ScoredSource[];
  // The Fact Check API's own list. Recorded, but not part of the retrieval scores above.
  published_fact_checks: (ScoredSource & { textual_rating: string | null; review_date: string | null; addresses_claim: boolean | null })[];
  // The query the server searched with. null with search_query_source "no search was run"
  // means the server had no claim or post text to search for; null with a null source means
  // the query could not be read from the log or the response.
  search_query: string | null;
  search_query_source: "server log" | "response (fact_check_lookup.query)" | "no search was run" | "the media's claims' own searches" | null;
  // What media the answering model was sent, from the response's media_inspection: the
  // uploaded file, frames sampled from the video, the post's image, or "none" (the request had media
  // but the model was not sent it). null when the request had no media or there was no response.
  model_media_input: "uploaded_file" | "sampled_frame" | "post_image" | "none" | null;
  // true when that was an image (an uploaded image, the post's image or a video frame); null
  // when there was no response
  image_sent_to_model: boolean | null;
  // How many video frames the answering model was sent; null unless it was sent frames
  frames_sent_to_model: number | null;
  // Real search calls the server made for this item, counted from its log; null without the log
  search_calls: { tavily: number; serpapi: number } | null;
  // The tape this item was recorded to or replayed from, and the replay's calls not on it
  tape: string | null;
  tape_misses: string[] | null;
  // With --fill-live: the calls not on the tape that were answered live, and those refused
  tape_filled: string[] | null;
  tape_refused: string[] | null;
  // Searches a replay answered with a recorded search of a slightly different query
  tape_approximate: string[] | null;
  // The response's visual_notes (what the query writer was told about the post's media), as sent
  visual_notes: unknown;
  server_log: string[] | null;
}

function fail(message: string): never {
  console.error(`\n${message}\n`);
  process.exit(1);
}

function readArgs(argv: string[]) {
  const args = {
    only: null as string[] | null,
    limit: null as number | null,
    delaySeconds: DEFAULT_DELAY_SECONDS,
    compare: null as string | null,
    sightengine: false,
    record: false,
    replay: null as string | null,
    // With --replay: live Tavily searches allowed in all for calls not on the tape
    fillLive: null as number | null,
    // Stop after the first item whose saved server log lines match this
    stopWhenLog: null as RegExp | null,
    // With --replay or --record: the only Gemini model that may answer (x-eval-gemini-model)
    geminiModel: null as string | null,
  };
  for (const arg of argv) {
    if (arg === "--sightengine") {
      args.sightengine = true;
      continue;
    }
    if (arg === "--record") {
      args.record = true;
      continue;
    }
    const match = arg.match(/^--(only|limit|delay|compare|replay|fill-live|stop-when-log|gemini-model)=(.+)$/);
    if (!match)
      fail(
        `Unknown argument "${arg}". Use --only=t01,o01 (ids or set names), --limit=<n>, --delay=<seconds>, --compare=<results file or "latest">, ` +
          `--record, --replay=<results file of a recorded run, or "latest">, --fill-live=<Tavily searches>, --gemini-model=<Gemini model> or --sightengine.`
      );
    const [, name, value] = match;
    if (name === "replay") {
      args.replay = value.trim();
    } else if (name === "gemini-model") {
      if (!/^gemini-[\w.-]+$/.test(value.trim())) fail(`--gemini-model needs a Gemini model name, got "${value}".`);
      args.geminiModel = value.trim();
    } else if (name === "stop-when-log") {
      try {
        args.stopWhenLog = new RegExp(value);
      } catch (e: any) {
        fail(`--stop-when-log needs a regular expression: ${e.message}`);
      }
    } else if (name === "fill-live") {
      const n = Number(value);
      if (!Number.isInteger(n) || n < 0) fail(`--fill-live needs a whole number of Tavily searches, got "${value}".`);
      args.fillLive = n;
    } else if (name === "compare") {
      args.compare = value.trim();
    } else if (name === "only") {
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
    // Each name is an item id or a set name
    const unknown = only.filter((name) => !all.some((item) => item.id === name || item.set === name));
    if (unknown.length > 0) fail(`--only names ids or sets that are not in ${CLAIMS_FILE}: ${unknown.join(", ")}`);
    items = all.filter((item) => only.includes(item.id) || (item.set !== undefined && only.includes(item.set)));
  }
  // Retired items are skipped, with their reason
  for (const item of items.filter((i) => i.retired)) console.log(`Skipping ${item.id}: retired (${item.retired})`);
  items = items.filter((item) => !item.retired);
  return limit ? items.slice(0, limit) : items;
}

// What an earlier run recorded for each item, by id
interface EarlierItem {
  result: string | null;
  verdict_label: string | null;
  engine: string | null;
  // The results file it came from
  file: string;
}

// --compare=latest: each item's most recent earlier result, from whichever file in RESULTS_DIR
// has it. Files are taken newest first by the time their run started.
function loadLatestResults(): Map<string, EarlierItem> {
  const runs: Array<{ file: string; startedAt: number; items: any[] }> = [];
  for (const name of fs.existsSync(RESULTS_DIR) ? fs.readdirSync(RESULTS_DIR) : []) {
    if (!name.endsWith(".json")) continue;
    const file = path.join(RESULTS_DIR, name);
    try {
      const data = JSON.parse(fs.readFileSync(file, "utf8"));
      const startedAt = Date.parse(data?.started_at) || fs.statSync(file).mtimeMs;
      if (Array.isArray(data?.items)) runs.push({ file, startedAt, items: data.items });
    } catch {
      console.log(`Note: ${file} could not be read, so it is not used for the comparison.`);
    }
  }
  runs.sort((a, b) => b.startedAt - a.startedAt);
  const byId = new Map<string, EarlierItem>();
  for (const run of runs) {
    for (const item of run.items) {
      // An item another program answered has no result to compare with
      if (typeof item?.id !== "string" || byId.has(item.id) || item.result === "wrong_server") continue;
      byId.set(item.id, { result: textOrNull(item.result), verdict_label: textOrNull(item.verdict_label), engine: textOrNull(item.engine), file: run.file });
    }
  }
  return byId;
}

function loadEarlierRun(file: string): Map<string, EarlierItem> {
  let items: any;
  try {
    items = JSON.parse(fs.readFileSync(file, "utf8")).items;
  } catch (e: any) {
    fail(`Could not read the results file given to --compare (${file}): ${e.message}`);
  }
  if (!Array.isArray(items)) fail(`The results file given to --compare (${file}) has no "items" list.`);
  const byId = new Map<string, EarlierItem>();
  for (const item of items) {
    if (typeof item?.id !== "string") continue;
    byId.set(item.id, { result: textOrNull(item.result), verdict_label: textOrNull(item.verdict_label), engine: textOrNull(item.engine), file });
  }
  return byId;
}

interface Change {
  id: string;
  before: EarlierItem;
  after: { result: Outcome; verdict_label: string | null; engine: string | null };
  // "better": now passes, or a harmful error became a miss. "worse": the reverse.
  // "changed": anything else (a different label with the same outcome, or an error either side).
  direction: "better" | "worse" | "changed";
}

// The items of this run whose outcome or verdict label differs from the earlier run's
function compareWithEarlier(results: ItemResult[], earlier: Map<string, EarlierItem>): { changes: Change[]; unchanged: string[]; notInEarlier: string[] } {
  const rank: Record<string, number> = { harmful: 0, miss: 1, pass: 2 };
  const changes: Change[] = [];
  const unchanged: string[] = [];
  const notInEarlier: string[] = [];
  for (const r of results) {
    const before = earlier.get(r.id);
    if (!before) {
      notInEarlier.push(r.id);
    } else if (before.result === r.result && before.verdict_label === r.verdict_label) {
      unchanged.push(r.id);
    } else {
      const was = rank[before.result ?? ""];
      const now = rank[r.result];
      const direction = was === undefined || now === undefined || was === now ? "changed" : now > was ? "better" : "worse";
      changes.push({ id: r.id, before, after: { result: r.result, verdict_label: r.verdict_label, engine: r.engine }, direction });
    }
  }
  return { changes, unchanged, notInEarlier };
}

function printComparison(comparison: ReturnType<typeof compareWithEarlier>, file: string) {
  const latest = file === "latest";
  console.log(latest ? "\nChanged since each item's most recent earlier result\n" : `\nChanged since ${file}\n`);
  const { changes, unchanged, notInEarlier } = comparison;
  if (changes.length === 0) {
    console.log("No item's result changed.");
  } else {
    const header = ["id", "before", "after", "change", ...(latest ? ["before, from"] : []), "engine now"];
    const rows = changes.map((c) => [
      c.id,
      `${c.before.verdict_label ?? "-"} (${c.before.result ?? "-"})`,
      `${c.after.verdict_label ?? "-"} (${c.after.result})`,
      c.direction,
      ...(latest ? [path.basename(c.before.file)] : []),
      c.after.engine ?? "-",
    ]);
    const widths = header.map((h, col) => Math.max(h.length, ...rows.map((row) => row[col].length)));
    const line = (cells: string[]) => cells.map((cell, col) => cell.padEnd(widths[col])).join("  ").trimEnd();
    console.log(line(header));
    console.log(widths.map((w) => "-".repeat(w)).join("  "));
    for (const row of rows) console.log(line(row));
    const count = (direction: Change["direction"]) => changes.filter((c) => c.direction === direction).length;
    console.log(`\n${count("better")} better, ${count("worse")} worse, ${count("changed")} changed without getting better or worse.`);
  }
  console.log(`Unchanged: ${unchanged.length > 0 ? `${unchanged.length} (${unchanged.join(", ")})` : "0"}`);
  if (notInEarlier.length > 0) console.log(`${latest ? "No earlier result" : "Not in that file"}, so not compared: ${notInEarlier.join(", ")}`);
}

// Whether this server answers GET /api/health: exactly {"status":"online"}, with its header.
// The reason when it does not.
async function ourServerProblem(): Promise<string | null> {
  let resp: Response;
  try {
    resp = await fetch(`${BASE_URL}/api/health`, { signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS) });
  } catch (e: any) {
    return `GET /api/health failed (${e?.message ?? "no answer"})`;
  }
  const raw = await resp.text().catch(() => "");
  let body: unknown = null;
  try {
    body = JSON.parse(raw);
  } catch {}
  if (resp.headers.get(SERVED_BY_HEADER) !== SERVED_BY) return `GET /api/health was answered by another program (HTTP ${resp.status}: ${raw.slice(0, 80)})`;
  if (!resp.ok || JSON.stringify(body) !== JSON.stringify({ status: "online" })) return `GET /api/health answered HTTP ${resp.status}: ${raw.slice(0, 80)}`;
  return null;
}

async function checkHealth(): Promise<Record<string, unknown>> {
  const problem = await ourServerProblem();
  if (problem) fail(`The server is not answering as expected at ${BASE_URL}: ${problem}. Start it with "PORT=${EVAL_PORT} npm run dev" and run this again.`);
  return { status: "online" };
}

// The server's configuration as the page sees it (GET /api/engine: which services have keys,
// FORCE_TIER), recorded with the run; null when it does not answer
async function readEngineInfo(): Promise<Record<string, unknown> | null> {
  try {
    const resp = await fetch(`${BASE_URL}/api/engine`, { headers: AUTH_HEADERS, signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS) });
    return resp.ok ? await resp.json() : null;
  } catch {
    return null;
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const textOrNull = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const numberOrNull = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

// Case-insensitive match of the item's relevant_terms against the given fields. Both sides
// are normalized as the server's relevance check does (NFC, lower case, spaces collapsed; see
// server/relevance.ts), so a Hindi term matches however its letters were composed, and a URL
// is also tried decoded, since non-Latin words in a path arrive percent-encoded.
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
    .map(normalize)
    .join("\n");
  return terms.filter((term) => haystack.includes(normalize(term)));
}

function scoreSource(terms: string[], s: any, extraFields: unknown[] = []): ScoredSource {
  const matched = matchTerms(terms, [s?.title, s?.snippet, s?.url, s?.publisher, ...extraFields]);
  return {
    title: textOrNull(s?.title),
    publisher: textOrNull(s?.publisher),
    url: textOrNull(s?.url),
    origin: textOrNull(s?.origin),
    retrieved_via: textOrNull(s?.retrieved_via),
    source_type: textOrNull(s?.source_type),
    relevant: matched.length > 0,
    matched_terms: matched,
  };
}

// The script the claim is written in, by its lang: a reply is expected in the same one
const CLAIM_SCRIPT: Record<string, Script> = { hi: "Devanagari", en: "Latin", hinglish: "Latin" };

// The script most of the text's letters are in. A Hindi reply still carries some Latin
// (names, "T20", "RBI"), so this goes by the majority, not by any single letter.
function dominantScript(text: string): Script | "other" | null {
  const devanagari = (text.match(/\p{Script=Devanagari}/gu) ?? []).length;
  const latin = (text.match(/\p{Script=Latin}/gu) ?? []).length;
  if (devanagari + latin === 0) return text.trim() ? "other" : null;
  return devanagari > latin ? "Devanagari" : "Latin";
}

// The search query, read from what the server logged for this request. A post's text can
// span several lines, so the query runs up to the quote that is followed by the next log line.
const QUERY_IN_LOG = /\[Cascade\] Looking up evidence for: "([\s\S]*?)"\r?\n(?=\[[A-Z][^\]\n]*\]|$)/;
const NO_SEARCH_IN_LOG = "skipping web search and fact-check lookup";
// No text of its own, but the media's claims are searched by their own searches
const MEDIA_CLAIM_SEARCHES_IN_LOG = "are searched by their own searches";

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

// An item's result before anything is known about it
function blankResult(item: ClaimItem): ItemResult {
  return {
    id: item.id,
    set: item.set ?? "-",
    tags: item.tags ?? [],
    category: item.category,
    lang: item.lang,
    recent: item.recent,
    input_type: item.input_type,
    expected: item.expected,
    must_not: item.must_not,
    media_claims: null,
    media_claim_checks: null,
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
    atomic_verdicts: null,
    fact_check_queries: null,
    takeaway: null,
    takeaway_script: null,
    script_match: null,
    result: "error",
    retrieval_hit: false,
    relevant_sources: 0,
    relevant_share: null,
    sources: [],
    published_fact_checks: [],
    search_query: null,
    search_query_source: null,
    model_media_input: null,
    image_sent_to_model: null,
    frames_sent_to_model: null,
    visual_notes: null,
    server_log: null,
    search_calls: null,
    tape: null,
    tape_misses: null,
    tape_approximate: null,
    tape_filled: null,
    tape_refused: null,
  };
}

// The result of an item that was not sent (see the wrong-server check in main)
async function runItemNotSent(item: ClaimItem): Promise<ItemResult> {
  return blankResult(item);
}

// tape: the tape's name under eval/results/tapes, and whether to record to it or replay from it
async function runItem(
  item: ClaimItem,
  tape: { mode: "record" | "replay"; name: string; fill?: { saveTo: string; tavilyLeft: number } } | null = null,
  geminiModel: string | null = null
): Promise<ItemResult> {
  const result = blankResult(item);
  if (tape) result.tape = path.join(TAPE_DIR, tape.fill?.saveTo ?? tape.name);

  // /api/verify reads claim_text for a typed claim and url for a link
  const body = item.input_type === "url" ? { url: item.input } : { claim_text: item.input };
  const logOffset = logSize();
  const startedAt = Date.now();
  let json: any = null;

  try {
    const resp = await fetch(`${BASE_URL}/api/verify`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...AUTH_HEADERS,
        ...(tape ? { [tape.mode === "record" ? "X-Eval-Record" : "X-Eval-Replay"]: tape.name } : {}),
        ...(tape?.fill ? { "X-Eval-Record": tape.fill.saveTo, "X-Eval-Fill-Tavily": String(tape.fill.tavilyLeft) } : {}),
        ...(geminiModel ? { "X-Eval-Gemini-Model": geminiModel } : {}),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    result.http_status = resp.status;
    const raw = await resp.text();
    if (resp.headers.get(SERVED_BY_HEADER) !== SERVED_BY) {
      result.result = "wrong_server";
      result.error = `Answered by another program on port ${EVAL_PORT} (HTTP ${resp.status}: ${raw.slice(0, 80)})`;
      result.client_seconds = Number(((Date.now() - startedAt) / 1000).toFixed(2));
      return result;
    }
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
  result.search_calls = result.server_log
    ? { tavily: result.server_log.filter((l) => TAVILY_CALL_IN_LOG.test(l)).length, serpapi: result.server_log.filter((l) => SERPAPI_CALL_IN_LOG.test(l)).length }
    : null;
  const queryInLog = logText?.match(QUERY_IN_LOG)?.[1];
  if (queryInLog !== undefined) {
    result.search_query = queryInLog;
    result.search_query_source = "server log";
  } else if (logText?.includes(MEDIA_CLAIM_SEARCHES_IN_LOG)) {
    result.search_query_source = "the media's claims' own searches";
  } else if (logText?.includes(NO_SEARCH_IN_LOG)) {
    result.search_query_source = "no search was run";
  }

  if (!json) return result;

  if (tape) {
    result.tape_misses = Array.isArray(json.eval_tape?.misses) ? json.eval_tape.misses.map(String) : null;
    result.tape_approximate = Array.isArray(json.eval_tape?.approximate) ? json.eval_tape.approximate.map(String) : null;
    result.tape_filled = Array.isArray(json.eval_tape?.filled) ? json.eval_tape.filled.map(String) : null;
    result.tape_refused = Array.isArray(json.eval_tape?.refused) ? json.eval_tape.refused.map(String) : null;
  }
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
  const atomicClaims = json.data?.atomic_claims;
  const mediaClaims = mediaClaimsOf(json);
  result.media_claims = mediaClaims.map((c) => ({ id: c.id, claim: c.claim, verdict: c.verdict }));
  if (item.media_claim_rules && item.media_claim_rules.length > 0) {
    result.media_claim_checks = checkMediaClaimRules(mediaClaims, item.media_claim_rules).map((c) => ({ line_contains: c.rule.line_contains, must_not: c.rule.must_not, matched: c.matched, breaches: c.breaches }));
  }
  result.atomic_verdicts = Array.isArray(atomicClaims) ? atomicClaims.map((a: any) => String(a?.verdict ?? "-")) : null;
  result.fact_check_queries = Array.isArray(json.fact_check_lookup?.queries)
    ? json.fact_check_lookup.queries.map((q: any) => ({ query: String(q?.query ?? ""), hits: Number(q?.hits) || 0, error: textOrNull(q?.error) }))
    : null;
  result.takeaway = textOrNull(verdict?.takeaway);
  result.takeaway_script = result.takeaway ? dominantScript(result.takeaway) : null;
  const claimScript = CLAIM_SCRIPT[item.lang];
  result.script_match = result.takeaway_script && claimScript ? result.takeaway_script === claimScript : null;
  // Without the server log, the Fact Check lookup's query is the same text (cut at 500
  // characters, and without a trailing "fact check")
  if (result.search_query_source === null && textOrNull(json.fact_check_lookup?.query)) {
    result.search_query = json.fact_check_lookup.query;
    result.search_query_source = "response (fact_check_lookup.query)";
  }

  const inspection = json.media_inspection;
  const mediaInput = textOrNull(inspection?.model_input);
  result.model_media_input = ["uploaded_file", "sampled_frame", "post_image", "none"].includes(mediaInput ?? "")
    ? (mediaInput as ItemResult["model_media_input"])
    : null;
  result.image_sent_to_model =
    result.model_media_input === "post_image" ||
    result.model_media_input === "sampled_frame" ||
    (result.model_media_input === "uploaded_file" && inspection?.media_kind === "image");
  result.frames_sent_to_model = numberOrNull(inspection?.frames_sent);
  result.visual_notes = json.visual_notes ?? null;

  result.sources = (Array.isArray(json.sources) ? json.sources : []).map((s: any) => scoreSource(item.relevant_terms, s));
  result.relevant_sources = result.sources.filter((s) => s.relevant).length;
  result.retrieval_hit = result.relevant_sources > 0;
  result.relevant_share = result.sources.length > 0 ? Number((result.relevant_sources / result.sources.length).toFixed(2)) : null;
  result.published_fact_checks = (Array.isArray(json.published_fact_checks) ? json.published_fact_checks : []).map((fc: any) => ({
    ...scoreSource(item.relevant_terms, fc, [fc?.claim_text]),
    textual_rating: textOrNull(fc?.textual_rating),
    review_date: textOrNull(fc?.review_date),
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
  // A claim in the media rated with a verdict it must never get makes the item harmful, whatever
  // its overall verdict (a failed request stays failed: its claims were not rated)
  if (result.media_claim_checks?.some((c) => c.breaches.length > 0) && (result.result === "pass" || result.result === "miss")) result.result = "harmful";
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
const MEDIA_TO_MODEL: Record<string, string> = { uploaded_file: "uploaded file", sampled_frame: "video frame", post_image: "post image", none: "not sent" };
const mediaText = (input: ItemResult["model_media_input"]) => (input ? MEDIA_TO_MODEL[input] : "-");

function printTable(results: ItemResult[]) {
  const header = ["id", "set", "category", "lang", "expected", "got", "result", "retrieval hit", "relevant share", "reply script", "media to model", "seconds", "engine"];
  const rows = results.map((r) => [
    r.id,
    r.set,
    r.category,
    r.lang,
    r.expected.join("/"),
    r.verdict_label ?? "-",
    r.result,
    r.retrieval_hit ? "yes" : "no",
    shareText(r),
    r.script_match === null ? "-" : r.script_match ? "same" : `differs (${r.takeaway_script})`,
    mediaText(r.model_media_input),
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
  // Items another program answered are left out of every rate: nothing was measured for them
  const rate = (all: ItemResult[]) => {
    const rows = all.filter((r) => r.result !== "wrong_server");
    const passed = rows.filter((r) => r.result === "pass").length;
    return { passed, total: rows.length, percent: rows.length > 0 ? Math.round((passed / rows.length) * 100) : null };
  };
  const groupBy = (key: "set" | "category" | "lang") => {
    const groups: Record<string, ReturnType<typeof rate>> = {};
    for (const value of new Set(results.map((r) => r[key]))) groups[value] = rate(results.filter((r) => r[key] === value));
    return groups;
  };
  // An item counts under each of its tags; items with no tag are in none of these groups
  const byTag: Record<string, ReturnType<typeof rate>> = {};
  for (const tag of new Set(results.flatMap((r) => r.tags))) byTag[tag] = rate(results.filter((r) => r.tags.includes(tag)));
  const scriptChecked = results.filter((r) => r.script_match !== null);
  const ids = (outcome: Outcome) => results.filter((r) => r.result === outcome).map((r) => r.id);
  const hits = results.filter((r) => r.retrieval_hit).length;
  const slowest = results.reduce<ItemResult | null>((a, b) => (!a || b.client_seconds > a.client_seconds ? b : a), null);
  const engines: Record<string, number> = {};
  for (const r of results) {
    const engine = r.engine ?? "(no response)";
    engines[engine] = (engines[engine] ?? 0) + 1;
  }
  const withFactChecks = results.filter((r) => r.published_fact_checks.length > 0);
  // Each set as its own group: how many items passed, missed, were harmful, or got no answer
  const outcomesBySet: Record<string, { items: number; correct: number; misses: number; harmful: number; errors: number; timeouts: number; wrong_server: number }> = {};
  for (const set of new Set(results.map((r) => r.set))) {
    const rows = results.filter((r) => r.set === set);
    const count = (outcome: Outcome) => rows.filter((r) => r.result === outcome).length;
    outcomesBySet[set] = {
      items: rows.length,
      correct: count("pass"),
      misses: count("miss"),
      harmful: count("harmful"),
      errors: count("error"),
      timeouts: count("timeout"),
      wrong_server: count("wrong_server"),
    };
  }

  return {
    items: results.length,
    pass_rate: rate(results),
    pass_rate_by_set: groupBy("set"),
    outcomes_by_set: outcomesBySet,
    pass_rate_by_tag: byTag,
    pass_rate_by_category: groupBy("category"),
    pass_rate_by_lang: groupBy("lang"),
    pass_rate_recent: rate(results.filter((r) => r.recent)),
    harmful_ids: ids("harmful"),
    miss_ids: ids("miss"),
    error_ids: ids("error"),
    timeout_ids: ids("timeout"),
    wrong_server_ids: ids("wrong_server"),
    retrieval_hit_rate: { hits, total: results.length, percent: results.length > 0 ? Math.round((hits / results.length) * 100) : null },
    published_fact_checks: {
      items_with_any: withFactChecks.length,
      items_with_a_relevant_one: withFactChecks.filter((r) => r.published_fact_checks.some((fc) => fc.relevant)).length,
    },
    // Report only: not part of any pass rate above
    reply_script: {
      same: scriptChecked.filter((r) => r.script_match).length,
      checked: scriptChecked.length,
      differs_ids: scriptChecked.filter((r) => !r.script_match).map((r) => r.id),
    },
    // Real search calls, counted from the server log (null when no item had its log)
    search_calls: results.some((r) => r.search_calls)
      ? {
          tavily: results.reduce((n, r) => n + (r.search_calls?.tavily ?? 0), 0),
          serpapi: results.reduce((n, r) => n + (r.search_calls?.serpapi ?? 0), 0),
          by_item: Object.fromEntries(results.map((r) => [r.id, r.search_calls])),
        }
      : null,
    // A replay's calls that were not on the tape, by item
    tape_misses: Object.fromEntries(results.filter((r) => r.tape_misses && r.tape_misses.length > 0).map((r) => [r.id, r.tape_misses])),
    tape_approximate: Object.fromEntries(results.filter((r) => r.tape_approximate && r.tape_approximate.length > 0).map((r) => [r.id, r.tape_approximate])),
    tape_filled: Object.fromEntries(results.filter((r) => r.tape_filled && r.tape_filled.length > 0).map((r) => [r.id, r.tape_filled])),
    search_query: {
      captured: results.filter((r) => r.search_query !== null).length,
      no_search_run_ids: results.filter((r) => r.search_query_source === "no search was run").map((r) => r.id),
      not_captured_ids: results.filter((r) => r.search_query_source === null).map((r) => r.id),
    },
    // Report only: what media the answering model was given
    media_to_model: {
      image_sent: results.filter((r) => r.image_sent_to_model).map((r) => ({ id: r.id, input: r.model_media_input })),
      media_not_sent_ids: results.filter((r) => r.model_media_input === "none").map((r) => r.id),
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
  const group = (title: string, groups: Record<string, { passed: number; total: number; percent: number | null }>) => {
    console.log(title);
    for (const [name, r] of Object.entries(groups)) console.log(`  ${name.padEnd(18)} ${rateText(r)}`);
  };
  group("Pass rate by set:", summary.pass_rate_by_set);
  console.log("Outcomes by set:");
  for (const [name, o] of Object.entries(summary.outcomes_by_set)) {
    const failed =
      (o.errors + o.timeouts > 0 ? `, ${o.errors} error(s), ${o.timeouts} timeout(s)` : "") +
      (o.wrong_server > 0 ? `, ${o.wrong_server} answered by another program (not counted)` : "");
    console.log(`  ${name.padEnd(18)} ${o.correct} correct, ${o.misses} miss(es), ${o.harmful} harmful of ${o.items}${failed}`);
  }
  group("Pass rate by tag:", summary.pass_rate_by_tag);
  group("Pass rate by category:", summary.pass_rate_by_category);
  group("Pass rate by language:", summary.pass_rate_by_lang);
  console.log(`Pass rate, recent:   ${rateText(summary.pass_rate_recent)}`);
  console.log(`Harmful errors:      ${idList(summary.harmful_ids)}`);
  console.log(`Misses:              ${idList(summary.miss_ids)}`);
  console.log(`Errors:              ${idList(summary.error_ids)}`);
  console.log(`Timeouts:            ${idList(summary.timeout_ids)}`);
  console.log(`Wrong server:        ${idList(summary.wrong_server_ids)} (answered by another program on the port, after one retry; not counted)`);
  const hit = summary.retrieval_hit_rate;
  console.log(`Retrieval hit rate:  ${hit.total > 0 ? `${hit.hits}/${hit.total} (${hit.percent}%)` : "no items"}`);
  console.log(
    `Published fact-checks (not counted above): returned for ${summary.published_fact_checks.items_with_any} item(s), ` +
      `a relevant one for ${summary.published_fact_checks.items_with_a_relevant_one}`
  );
  const script = summary.reply_script;
  console.log(
    `Reply in the claim's script (report only): ${script.checked > 0 ? `${script.same}/${script.checked}` : "none checked"}` +
      (script.differs_ids.length > 0 ? `; differs for ${script.differs_ids.join(", ")}` : "")
  );
  if (summary.search_calls) {
    const per = Object.entries(summary.search_calls.by_item)
      .map(([id, c]) => `${id} ${c ? `${c.tavily}${c.serpapi ? `+${c.serpapi}S` : ""}` : "?"}`)
      .join(", ");
    console.log(`Search calls:        ${summary.search_calls.tavily} Tavily, ${summary.search_calls.serpapi} SerpAPI (per item, Tavily[+SerpAPI]: ${per})`);
  }
  const approximate = Object.entries(summary.tape_approximate);
  if (approximate.length > 0) {
    console.log(`Matched approximately (query worded differently on replay): ${approximate.map(([id, keys]) => `${id}: ${(keys as string[]).join(" | ")}`).join("; ")}`);
  }
  const misses = Object.entries(summary.tape_misses);
  if (misses.length > 0) {
    console.log(`Not on the tape:     ${misses.map(([id, keys]) => `${id}: ${(keys as string[]).join(" | ")}`).join("; ")}`);
  }
  const query = summary.search_query;
  console.log(
    `Search query captured: ${query.captured}/${summary.items}` +
      (query.no_search_run_ids.length > 0 ? `; no search was run for ${query.no_search_run_ids.join(", ")}` : "") +
      (query.not_captured_ids.length > 0 ? `; NOT captured for ${query.not_captured_ids.join(", ")}` : "")
  );
  const media = summary.media_to_model;
  console.log(
    `Image sent to the answering model: ${
      media.image_sent.length > 0 ? `${media.image_sent.length} (${media.image_sent.map((m) => `${m.id}: ${mediaText(m.input)}`).join(", ")})` : "0"
    }` + (media.media_not_sent_ids.length > 0 ? `; media in the request but not sent for ${media.media_not_sent_ids.join(", ")}` : "")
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

// The tape of each item of a recorded run, by id, from that run's results file; with "latest",
// each item's most recent saved tape from any results file (see latestTapes), so a search made
// live in an earlier replay is played back
function loadReplayTapes(file: string): Map<string, string> {
  if (file === "latest") {
    const runs: Array<{ startedAt: number; items: unknown[] }> = [];
    for (const name of fs.existsSync(RESULTS_DIR) ? fs.readdirSync(RESULTS_DIR) : []) {
      if (!name.endsWith(".json")) continue;
      const resultsFile = path.join(RESULTS_DIR, name);
      try {
        const data = JSON.parse(fs.readFileSync(resultsFile, "utf8"));
        if (Array.isArray(data?.items)) runs.push({ startedAt: Date.parse(data?.started_at) || fs.statSync(resultsFile).mtimeMs, items: data.items });
      } catch {
        continue;
      }
    }
    const tapes = new Map([...latestTapes(runs, (tape) => fs.existsSync(tape))].map(([id, tape]) => [id, path.relative(TAPE_DIR, tape)]));
    if (tapes.size === 0) fail("No results file holds an item with a saved tape. Record a run with --record first.");
    return tapes;
  }
  let items: any;
  try {
    items = JSON.parse(fs.readFileSync(file, "utf8")).items;
  } catch (e: any) {
    fail(`Could not read the results file given to --replay (${file}): ${e.message}`);
  }
  const tapes = new Map<string, string>();
  for (const item of Array.isArray(items) ? items : []) {
    if (typeof item?.id === "string" && typeof item?.tape === "string" && fs.existsSync(item.tape)) tapes.set(item.id, path.relative(TAPE_DIR, item.tape));
  }
  if (tapes.size === 0) fail(`${file} holds no item with a saved tape. Record a run with --record first.`);
  return tapes;
}

async function main() {
  const args = readArgs(process.argv.slice(2));
  if (args.record && args.replay) fail("Use --record or --replay, not both.");
  if (args.fillLive !== null && !args.replay) fail("--fill-live works with --replay only.");
  if (args.geminiModel && !args.replay && !args.record) fail("--gemini-model works with --replay or --record only.");
  const replayTapes = args.replay ? loadReplayTapes(args.replay) : null;
  // A replay runs the items that run recorded, or those of them --only names
  const items = loadItems(args.only, args.limit).filter((item) => !replayTapes || replayTapes.has(item.id));
  if (items.length === 0) fail("No item to run: retired items are skipped, and a replay runs only the chosen items that have a tape.");
  // Read before anything is sent, so a wrong path stops the run before it uses any quota
  const earlier = args.compare === "latest" ? loadLatestResults() : args.compare ? loadEarlierRun(args.compare) : null;
  const health = await checkHealth();
  const engine = await readEngineInfo();
  // Checked before anything is sent, like the rest above
  if (engine?.sightengine_configured === true && !args.sightengine) {
    fail(
      "The server sends media to Sightengine, whose allowance the live site shares. Restart it with " +
        "SIGHTENGINE_DISABLED=true, or run this again with --sightengine to spend it on purpose."
    );
  }

  if ((args.record || args.replay) && engine?.eval_tapes !== true) {
    fail("--record and --replay need the server started with EVAL_TAPES_ENABLED=true (GET /api/engine says it is off).");
  }

  const startedAt = new Date();
  fs.mkdirSync(RESULTS_DIR, { recursive: true });
  let resultsFile = path.join(RESULTS_DIR, `${fileStamp(startedAt)}.json`);
  // A second run started in the same minute gets its own file instead of replacing the first
  for (let n = 2; fs.existsSync(resultsFile); n++) resultsFile = path.join(RESULTS_DIR, `${fileStamp(startedAt)}_${n}.json`);
  const results: ItemResult[] = [];
  let stoppedEarly: string | null = null;
  // Live Tavily searches used by --fill-live so far
  let tavilyFilled = 0;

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
          options: {
            only: args.only,
            limit: args.limit,
            delay_seconds: args.delaySeconds,
            request_timeout_seconds: REQUEST_TIMEOUT_MS / 1000,
            record: args.record,
            replay: args.replay,
            fill_live: args.fillLive,
            stop_when_log: args.stopWhenLog?.source ?? null,
            gemini_model: args.geminiModel,
          },
          health,
          engine,
          items_planned: items.length,
          stopped_early: stoppedEarly,
          compared_with: args.compare,
          changes_since_compared: earlier ? compareWithEarlier(results, earlier).changes : null,
          summary: summarize(results),
          items: results,
        },
        null,
        2
      )
    );

  console.log(
    `Server is up at ${BASE_URL}. Running ${items.length} item(s), ${args.delaySeconds}s apart` +
      `${args.record ? ", recording their searches" : args.replay ? `, replaying the searches recorded in ${args.replay}` : ""}` +
      `${args.geminiModel ? `; only ${args.geminiModel} may answer` : ""}.`
  );
  if (!engine) console.log("Note: GET /api/engine did not answer, so the server's configuration is not recorded.");
  else if (engine.sightengine_configured === true) console.log("Note: --sightengine is set and the server sends media to Sightengine.");
  else if (engine.force_tier) console.log(`Note: the server has FORCE_TIER=${engine.force_tier} set, so earlier tiers are skipped.`);
  if (logSize() === null) console.log(`Note: ${SERVER_LOG_FILE} not found, so search queries will not be recorded.`);
  console.log("");

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    // Before each item: this server must answer the health check; an item another program
    // answers (or would answer) is retried once after a short wait
    const attempt = async (): Promise<ItemResult> => {
      const problem = await ourServerProblem();
      const tape = args.record
        ? { mode: "record" as const, name: `${path.basename(resultsFile, ".json")}/${item.id}.json` }
        : replayTapes
        ? {
            mode: "replay" as const,
            name: replayTapes.get(item.id)!,
            ...(args.fillLive !== null ? { fill: { saveTo: `${path.basename(resultsFile, ".json")}/${item.id}.json`, tavilyLeft: Math.max(0, args.fillLive - tavilyFilled) } } : {}),
          }
        : null;
      if (!problem) return runItem(item, tape, args.geminiModel);
      const skipped = await runItemNotSent(item);
      skipped.result = "wrong_server";
      skipped.error = problem;
      return skipped;
    };
    let r = await attempt();
    if (r.result === "wrong_server") {
      console.log(`[${i + 1}/${items.length}] ${item.id}  wrong server (${r.error}); retrying once in ${WRONG_SERVER_RETRY_DELAY_MS / 1000}s`);
      await sleep(WRONG_SERVER_RETRY_DELAY_MS);
      r = await attempt();
    }
    results.push(r);
    tavilyFilled += (r.tape_filled ?? []).filter((key) => key.startsWith("search|Tavily|")).length;
    console.log(
      `[${i + 1}/${items.length}] ${r.id}  ${r.result.padEnd(7)}  got ${r.verdict_label ?? "-"} (expected ${r.expected.join("/")})  ` +
        `${r.client_seconds.toFixed(1)}s${r.error ? `  ${r.error}` : ""}`
    );

    for (const check of r.media_claim_checks ?? []) {
      console.log(
        `         media claims containing "${check.line_contains}": ${check.matched.map((m) => `${m.id} ${m.verdict ?? "not rated"}`).join(", ") || "none found"}` +
          `${check.breaches.length > 0 ? `; HARMFUL: ${check.breaches.join("; ")}` : ""}`
      );
    }
    if (r.tape_filled && r.tape_filled.length > 0) {
      console.log(`         answered live: ${r.tape_filled.length} call(s), ${tavilyFilled} of ${args.fillLive} live Tavily searches used so far`);
    }
    // With --gemini-model: an item that model did not answer stops the run (a model that failed
    // is skipped for a while, so the items after it would not be answered either)
    if (args.geminiModel && !(r.engine ?? "").includes(`(${args.geminiModel}`)) {
      stoppedEarly = `${args.geminiModel} did not answer ${r.id}${r.engine ? ` (answered by ${r.engine})` : r.error ? ` (${r.error})` : ""}; stopped with ${items.length - i - 1} item(s) not sent.`;
      save(false);
      break;
    }
    const logMatch = args.stopWhenLog && r.server_log ? r.server_log.join("\n").match(args.stopWhenLog) : null;
    if (logMatch) {
      stoppedEarly = `${r.id}'s server log matched --stop-when-log ("${logMatch[0]}"); stopped with ${items.length - i - 1} item(s) not sent.`;
      save(false);
      break;
    }
    if (r.tape_refused && r.tape_refused.length > 0) {
      stoppedEarly = `${r.tape_refused.length} live Tavily search(es) for ${r.id} would go over the --fill-live allowance of ${args.fillLive}; stopped with ${items.length - i - 1} item(s) not sent.`;
      save(false);
      break;
    }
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
  if (earlier && args.compare) printComparison(compareWithEarlier(results, earlier), args.compare);
  console.log(`\nFull results saved to ${resultsFile}`);

  if (stoppedEarly) {
    console.error(`\nStopped early: ${stoppedEarly}`);
    process.exit(2);
  }
}

main();
