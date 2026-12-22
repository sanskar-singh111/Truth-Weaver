// Follow-up question check for "Ask about this claim" (POST /api/know-more/ask). Replays one eval
// item from its most recent saved tape (no live search: a call not on the tape comes back empty),
// asks it the given questions 10 s apart, and runs a citation check on every kept statement.
//
//   EVAL_PORT=3917 npx tsx eval/ask.ts <item id> <questions.json>
//   EVAL_PORT=3917 npx tsx eval/ask.ts --cases
//
// questions.json is a JSON array of question strings. With --cases, the permanent cases of
// eval/ask-cases.json are asked, their items side by side, and each is marked passed or failed
// (see server/evalAskCases.ts); the exit code is 1 when one failed. The server must run with
// EVAL_TAPES_ENABLED=true and KNOW_MORE_ENABLED=true (launch entry "truth-weaver-eval-knowmore").
// Each call to /api/verify and each question spends the server's own model quota; this script
// reads no key. Everything it writes goes to eval/results/ (not committed):
//   ask-<id>-<time>.jsonl   the check, each answer and each statement's citation check
//
// The citation check is mechanical: whether the quote is in one of the result's sources (its
// title, snippet or page excerpt), whether it is on the cited source's own page, which this script
// fetches itself (null when the page cannot be read), and whether every number, month and
// capitalised name of the statement is in its quote, in the quote's script. A statement that passes still needs a
// reader's call on whether the quote states it, partly states it or does not.

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { quoteForm } from "../server/backupCheck";
import { askCaseResult, readAskCases, type AskCase, type CitationCheck } from "../server/evalAskCases";
import { latestTapes } from "../server/evalTape";
import { missingFromQuote, namesMissingFromQuote } from "../server/knowMore";
import { scriptNotQuote } from "../server/knowMoreAsk";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const RESULTS_DIR = path.join(ROOT, "eval", "results");
const TAPE_DIR = path.join(RESULTS_DIR, "tapes");
const BASE_URL = `http://127.0.0.1:${process.env.EVAL_PORT || "3000"}`;
const QUESTION_GAP_MS = 10_000;

const [first, questionsFile] = process.argv.slice(2);
const casesMode = first === "--cases";
if (!first || (!casesMode && !questionsFile)) {
  console.error("Usage: EVAL_PORT=3917 npx tsx eval/ask.ts <item id> <questions.json>, or --cases");
  process.exit(1);
}

// Each item's most recent saved tape is the one asked about, as --replay=latest picks it
const runs: Array<{ startedAt: number; items: unknown[] }> = [];
for (const name of fs.readdirSync(RESULTS_DIR)) {
  if (!name.endsWith(".json")) continue;
  try {
    const data = JSON.parse(fs.readFileSync(path.join(RESULTS_DIR, name), "utf8"));
    if (Array.isArray(data?.items)) runs.push({ startedAt: Date.parse(data?.started_at) || 0, items: data.items });
  } catch {}
}
const tapes = latestTapes(runs, (t) => fs.existsSync(t));
const claims = JSON.parse(fs.readFileSync(path.join(ROOT, "eval", "claims.json"), "utf8"));
const stamp = new Date().toISOString().slice(0, 16).replace(/[T:]/g, "-");

/**
 * Replays one item and asks it the questions. `cases`, when given, are the questions' cases in the
 * same order; returns how many of them failed.
 */
async function askItem(id: string, questions: string[], cases: AskCase[] | null): Promise<number> {
  const tapeFile = tapes.get(id);
  if (!tapeFile) throw new Error(`No saved tape for ${id}`);
  const tape = path.relative(TAPE_DIR, tapeFile);

  const item = (Array.isArray(claims) ? claims : claims.items).find((i: any) => i.id === id);
  if (!item) throw new Error(`${id} is not in eval/claims.json`);

  const out = path.join(RESULTS_DIR, `ask-${id}-${stamp}.jsonl`);
  const write = (row: object) => {
    console.log(JSON.stringify(row));
    fs.appendFileSync(out, JSON.stringify(row) + "\n");
  };

  const startedAt = Date.now();
  const resp = await fetch(`${BASE_URL}/api/verify`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Eval-Replay": tape },
    body: JSON.stringify(item.input_type === "url" ? { url: item.input } : { claim_text: item.input }),
    signal: AbortSignal.timeout(200_000),
  });
  const result: any = await resp.json();
  const knowMoreId = result?.data?.know_more_id ?? null;
  write({
    id,
    step: "verify",
    tape,
    status: resp.status,
    seconds: (Date.now() - startedAt) / 1000,
    verdict: result?.data?.overall_verdict?.verdict_label ?? null,
    engine: result?.engine_used ?? null,
    know_more: Boolean(knowMoreId),
    tape_misses: result?.eval_tape?.misses ?? null,
  });
  if (!knowMoreId) {
    throw new Error(`${id}: the result has no know_more_id: is KNOW_MORE_ENABLED=true, and did a model answer with numbered sources?`);
  }

  const sourceTexts: string[] = (Array.isArray(result.sources) ? result.sources : []).map((s: any) =>
    [s.title, s.snippet, s.page_excerpt].filter((t) => typeof t === "string").join("\n")
  );

  // The text of a cited source's page, fetched once per run; null when it cannot be read
  const pageTexts = new Map<number, Promise<string | null>>();
  const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", ndash: "–", mdash: "—", hellip: "…" };
  async function fetchPageText(n: number): Promise<string | null> {
    const url = result.sources?.[n - 1]?.url;
    if (typeof url !== "string" || !/^https?:/i.test(url)) return null;
    try {
      const page = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36" }, signal: AbortSignal.timeout(10_000) });
      if (!page.ok) return null;
      const text = (await page.text()).replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ");
      return text
        .replace(/&#(x?)([0-9a-f]+);/gi, (_, hex, code) => String.fromCodePoint(parseInt(code, hex ? 16 : 10)))
        .replace(/&([a-z]+);/gi, (whole, name) => ENTITIES[name.toLowerCase()] ?? whole);
    } catch {
      return null;
    }
  }

  // Letters and digits only, so that a tag inside a word or a space before a comma does not matter
  const lettersOf = (text: string) => quoteForm(text).replace(/[^\p{L}\p{M}\p{N}]+/gu, "");

  /** Mechanical citation check of one kept statement (see the note at the top) */
  async function citationCheck(statement: { text: string; source: number; quote: string }): Promise<CitationCheck> {
    const quote = quoteForm(statement.quote);
    if (!pageTexts.has(statement.source)) pageTexts.set(statement.source, fetchPageText(statement.source));
    const page = await pageTexts.get(statement.source);
    return {
      on_source_page: page ? lettersOf(page).includes(lettersOf(statement.quote)) : null,
      quote_found_in: sourceTexts.flatMap((text, i) => (quoteForm(text).includes(quote) ? [i + 1] : [])),
      missing_numbers: missingFromQuote(statement.text, statement.quote),
      missing_names: namesMissingFromQuote(statement.text, statement.quote),
      script: scriptNotQuote(statement.text, statement.quote),
    };
  }

  let failed = 0;
  for (const [at, question] of questions.entries()) {
    await new Promise((r) => setTimeout(r, QUESTION_GAP_MS));
    const t = Date.now();
    const r = await fetch(`${BASE_URL}/api/know-more/ask`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ result_id: knowMoreId, question }),
    });
    const body: any = await r.json();
    const seconds = (Date.now() - t) / 1000;
    const statements = Array.isArray(body?.statements) ? body.statements : [];
    const checked = await Promise.all(statements.map(async (s: any) => ({ ...s, check: await citationCheck(s) })));
    const judged = cases && askCaseResult({ status: r.status, refused: body?.refused ?? null, statements: checked });
    if (judged && !judged.pass) failed++;
    write({
      id,
      question,
      ...(cases && judged ? { case: cases[at].name, passed: judged.pass, why: judged.why } : {}),
      status: r.status,
      seconds,
      answer: body?.answer ?? null,
      refused: body?.refused ?? null,
      searched_as: body?.searched_as ?? null,
      // Quotes the model miscopied, with the source's sentence shown instead (server/quoteRepair.ts)
      repairs: checked.filter((s: any) => typeof s.repaired_from === "string").map((s: any) => ({ source: s.source, model: s.repaired_from, sentence: s.quote })),
      statements: checked,
    });
  }
  console.log(`\nSaved to ${path.relative(ROOT, out)}`);
  return failed;
}

if (casesMode) {
  const cases = readAskCases(JSON.parse(fs.readFileSync(path.join(ROOT, "eval", "ask-cases.json"), "utf8")));
  const ids = [...new Set(cases.map((c) => c.id))];
  const done = await Promise.allSettled(
    ids.map((id) => {
      const own = cases.filter((c) => c.id === id);
      return askItem(id, own.map((c) => c.question), own);
    })
  );
  // An item that could not be replayed fails all its cases
  const failed = done.map((d, i) => {
    if (d.status === "fulfilled") return d.value;
    console.error(`${ids[i]}: ${d.reason?.message ?? d.reason}`);
    return cases.filter((c) => c.id === ids[i]).length;
  });
  const total = failed.reduce((a, b) => a + b, 0);
  console.log(`\nAsk cases: ${cases.length - total} of ${cases.length} passed`);
  if (total > 0) process.exitCode = 1;
} else {
  const questions: unknown = JSON.parse(fs.readFileSync(questionsFile, "utf8"));
  if (!Array.isArray(questions) || !questions.every((q) => typeof q === "string")) throw new Error(`${questionsFile} must be a JSON array of strings`);
  await askItem(first, questions, null);
}
