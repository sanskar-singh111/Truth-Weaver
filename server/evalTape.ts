// Evaluation tapes: the raw answers of a request's web searches, Fact Check API lookups and page
// reads, saved when the eval runner records an item, and played back when it replays that item.
// A replay runs everything else as usual (reading the post, the query writer, the models and the
// rules) on the saved answers, with no search, fact-check or page-read call made. That is how a
// change to a prompt or a rule is tested without spending search credits.
//
// The tape of the request that is running is found through AsyncLocalStorage, so calls made
// deep inside the pipeline need no extra parameter. Tapes are used only when the server runs
// with EVAL_TAPES_ENABLED=true, and only files under eval/results/tapes are read or written.

import { AsyncLocalStorage } from "async_hooks";
import fs from "fs";
import path from "path";

export interface Tape {
  version: 1;
  recorded_at: string;
  // By call key: "search|Tavily|<query>|<options>", "factcheck|<query>", "page|<url>"
  entries: Record<string, unknown>;
}

// A replay that searches live when the tape misses (see taped): each live answer is added to
// the tape. Live Tavily searches stop at `tavilyLeft`; any after that is a miss as usual.
export interface TapeFill {
  tavilyLeft: number;
  // Keys answered live, and keys refused because the Tavily allowance was used up
  filled: string[];
  refused: string[];
}

interface TapeContext {
  mode: "record" | "replay";
  tape: Tape;
  fill: TapeFill | null;
  // Keys asked for in a replay that the tape does not hold
  misses: string[];
  // Searches a replay answered with a recorded search of a slightly different query: "asked ≈ used"
  approximate: string[];
  // Calls answered from the tape (replay) or recorded (record)
  calls: number;
}

const storage = new AsyncLocalStorage<TapeContext>();

export const TAPE_DIR = path.join("eval", "results", "tapes");

export function emptyTape(now: Date = new Date()): Tape {
  return { version: 1, recorded_at: now.toISOString(), entries: {} };
}

/**
 * Runs `fn` with `tape` recording or replaying every taped call made inside it. When recording,
 * or when a replay fills misses live, `save` is given the tape at the end, also when `fn` fails:
 * a search made live is always kept, so the next replay of the item reproduces it.
 */
export function runWithTape<T>(
  mode: TapeContext["mode"],
  tape: Tape,
  fn: () => Promise<T>,
  // For a replay: search live on a miss, within this many Tavily searches
  fillTavilyLeft: number | null = null,
  save: ((tape: Tape) => void) | null = null
): Promise<{ value: T; misses: string[]; approximate: string[]; calls: number; fill: TapeFill | null }> {
  const fill = mode === "replay" && fillTavilyLeft !== null ? { tavilyLeft: Math.max(0, Math.floor(fillTavilyLeft)), filled: [], refused: [] } : null;
  const context: TapeContext = { mode, tape, fill, misses: [], approximate: [], calls: 0 };
  return storage.run(context, async () => {
    try {
      const value = await fn();
      return { value, misses: context.misses, approximate: context.approximate, calls: context.calls, fill: context.fill };
    } finally {
      if (save && (mode === "record" || fill)) save(tape);
    }
  });
}

/**
 * For a replay of each item's latest tape: by item id, the tape of the most recent run that
 * saved one for it (runs newest first by start time), as a path; an item whose result was
 * answered by another program, or whose tape file is gone, falls back to an older run.
 */
export function latestTapes(runs: Array<{ startedAt: number; items: unknown[] }>, tapeExists: (file: string) => boolean): Map<string, string> {
  const byId = new Map<string, string>();
  for (const run of [...runs].sort((a, b) => b.startedAt - a.startedAt)) {
    for (const item of run.items as any[]) {
      if (typeof item?.id !== "string" || byId.has(item.id) || item.result === "wrong_server") continue;
      if (typeof item.tape === "string" && tapeExists(item.tape)) byId.set(item.id, item.tape);
    }
  }
  return byId;
}

// A search or fact-check key split into its kind (provider and options) and its query
function splitKey(key: string): { kind: string; query: string } | null {
  const search = key.match(/^search\|(Tavily|SerpAPI)\|(.*)\|([^|]*)$/);
  if (search) return { kind: `search|${search[1]}|${search[3]}`, query: search[2] };
  const factcheck = key.match(/^factcheck\|(.*)$/);
  return factcheck ? { kind: "factcheck", query: factcheck[1] } : null;
}

const words = (text: string) => new Set(text.split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean));

// The years and month names a query states, as one key: a query searched for another time is a
// different search, however many words it shares
const MONTH_WORDS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
function timeWords(query: string): string {
  const found = [...query.toLowerCase().matchAll(/(?<![\p{L}\p{N}])((?:19|20)\d{2}|[a-z]+)(?![\p{L}\p{N}])/gu)]
    .map((m) => m[1])
    .filter((w) => /^\d{4}$/.test(w) || MONTH_WORDS.includes(w));
  return [...new Set(found)].sort().join(" ");
}

// Share of words two queries have in common, of all the words in either
export function queryOverlap(a: string, b: string): number {
  const x = words(a);
  const y = words(b);
  const shared = [...x].filter((w) => y.has(w)).length;
  const all = new Set([...x, ...y]).size;
  return all === 0 ? 0 : shared / all;
}

export const APPROXIMATE_MIN_OVERLAP = 0.6;

/**
 * For a search or fact-check the tape does not hold: the recorded one of the same provider and
 * options whose query shares the most words with it, at least APPROXIMATE_MIN_OVERLAP, or null.
 * A model that writes the queries can word one slightly differently on a replay.
 */
export function nearestKey(tape: Tape, key: string): string | null {
  const asked = splitKey(key);
  if (!asked) return null;
  let best: { key: string; overlap: number } | null = null;
  for (const candidate of Object.keys(tape.entries)) {
    const recorded = splitKey(candidate);
    if (!recorded || recorded.kind !== asked.kind || timeWords(recorded.query) !== timeWords(asked.query)) continue;
    const overlap = queryOverlap(asked.query, recorded.query);
    if (overlap >= APPROXIMATE_MIN_OVERLAP && (!best || overlap > best.overlap)) best = { key: candidate, overlap };
  }
  return best?.key ?? null;
}

/** True while a replay is running for this request */
export function isReplaying(): boolean {
  return storage.getStore()?.mode === "replay";
}

/**
 * One call through the tape: outside a tape, `real` runs; when recording, `real` runs and a copy
 * of its answer is saved under `key`; when replaying, the saved answer comes back and `real`
 * never runs. A replay of a key the tape does not hold returns `missing` and notes the key,
 * unless the replay fills misses (see TapeFill): then `real` runs and its answer is added to the
 * tape, a Tavily search only while the allowance lasts.
 */
export async function taped<T>(key: string, real: () => Promise<T>, missing: () => T): Promise<T> {
  const context = storage.getStore();
  if (!context) return real();
  if (context.mode === "replay") {
    if (Object.prototype.hasOwnProperty.call(context.tape.entries, key)) {
      context.calls++;
      return structuredClone(context.tape.entries[key]) as T;
    }
    const near = nearestKey(context.tape, key);
    if (near) {
      context.approximate.push(`${key} ≈ ${near}`);
      context.calls++;
      return structuredClone(context.tape.entries[near]) as T;
    }
    context.misses.push(key);
    const fill = context.fill;
    if (fill) {
      const tavily = key.startsWith("search|Tavily|");
      if (!tavily || fill.tavilyLeft > 0) {
        if (tavily) fill.tavilyLeft--;
        fill.filled.push(key);
        const value = await real();
        context.tape.entries[key] = structuredClone(value);
        return value;
      }
      fill.refused.push(key);
    }
    return missing();
  }
  const value = await real();
  context.tape.entries[key] = structuredClone(value);
  context.calls++;
  return value;
}

/**
 * The absolute path of a tape file named by the eval runner, or null when it is not a .json file
 * under `root`/eval/results/tapes (no other path is ever read or written).
 */
export function tapePath(root: string, name: unknown): string | null {
  if (typeof name !== "string" || !name.trim() || !name.endsWith(".json")) return null;
  const base = path.resolve(root, TAPE_DIR);
  const full = path.resolve(base, name);
  return full.startsWith(base + path.sep) ? full : null;
}

export function readTape(file: string): Tape | null {
  try {
    const tape = JSON.parse(fs.readFileSync(file, "utf8"));
    return tape?.version === 1 && tape.entries && typeof tape.entries === "object" ? (tape as Tape) : null;
  } catch {
    return null;
  }
}

export function writeTape(file: string, tape: Tape): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(tape));
}

/**
 * A model call through the tape, for the calls that come before the searches (the query writer,
 * the claim picker, the visual notes, the transcript): recorded, and replayed when the tape holds
 * the same call, so a replay searches with the same queries. Unlike a search, a call the tape does
 * not hold runs live. The answering model is never taped: a replay exists to test it.
 */
export async function tapedModel<T>(key: string, real: () => Promise<T>): Promise<T> {
  const context = storage.getStore();
  if (!context) return real();
  if (context.mode === "replay" && Object.prototype.hasOwnProperty.call(context.tape.entries, key)) {
    context.calls++;
    return structuredClone(context.tape.entries[key]) as T;
  }
  const value = await real();
  context.tape.entries[key] = structuredClone(value);
  if (context.mode === "record") context.calls++;
  return value;
}
