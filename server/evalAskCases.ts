// The permanent ask cases (eval/ask-cases.json, run by eval/ask.ts --cases): questions whose answer
// must not be lost again. A case passes when the answer has at least one statement, answering the
// question or related to it, whose quote passes the citation check. The wording is not compared,
// since the model words and picks its quotes a little differently from run to run.

export interface AskCase {
  // The item of eval/claims.json whose saved tape is replayed
  id: string;
  // What the case is, for its result line
  name: string;
  question: string;
}

/** What eval/ask.ts's mechanical citation check found for one statement */
export interface CitationCheck {
  // Whether the quote is on the cited source's own page; null when the page could not be read
  on_source_page: boolean | null;
  // The numbers of the sources whose title, snippet or page excerpt has the quote
  quote_found_in: number[];
  // What the statement has and its quote does not
  missing_numbers: string[];
  missing_names: string[];
  // Set when the statement is in another script than its quote
  script: string | null;
}

/**
 * Whether a statement passes the citation check: its quote is in the cited source, on its page or
 * in the text the result gives of it, and it has no number, name or script that its quote does
 * not. A quote found only in another source does not pass.
 */
export const citationPasses = (source: number, check: CitationCheck): boolean =>
  (check.on_source_page === true || check.quote_found_in.includes(source)) && check.missing_numbers.length === 0 && check.missing_names.length === 0 && check.script === null;

/** Whether an answer passes its case, and why (not) */
export function askCaseResult(answer: {
  status: number;
  refused: string | null;
  statements: Array<{ fit: string; source: number; check: CitationCheck }>;
}): { pass: boolean; why: string } {
  if (answer.status !== 200) return { pass: false, why: `no answer (HTTP ${answer.status})` };
  if (answer.refused) return { pass: false, why: `refused as ${answer.refused.replace(/_/g, " ")}` };
  if (answer.statements.length === 0) return { pass: false, why: "the answer has no statement" };
  const cited = answer.statements.filter((s) => (s.fit === "direct" || s.fit === "related") && citationPasses(s.source, s.check));
  if (cited.length === 0) return { pass: false, why: `none of its ${answer.statements.length} statement(s) passes the citation check` };
  const direct = cited.filter((s) => s.fit === "direct").length;
  return { pass: true, why: `${direct} direct and ${cited.length - direct} related statement(s) pass the citation check` };
}

/** The cases in a file's JSON, or an error that says what is wrong with it */
export function readAskCases(json: unknown): AskCase[] {
  const ok = (c: any): c is AskCase => [c?.id, c?.name, c?.question].every((t) => typeof t === "string" && t.trim() !== "");
  if (!Array.isArray(json) || json.length === 0 || !json.every(ok)) throw new Error("The ask cases must be a non-empty JSON array of { id, name, question }");
  return json;
}
