// "Know more" follow-up questions: a reader asks a question about a checked claim (POST
// /api/know-more/ask) and gets an answer written only from that check's numbered sources, the same
// ones kept in memory for the background points (see server/knowMore.ts). One Gemini call per
// question, never a backup tier.
//
// Gemini answers with 1 to KNOW_MORE_ASK_MAX_STATEMENTS short statements, each with the number of
// the source it comes from and a quote from that source (see KNOW_MORE_ASK_PROMPT and
// KNOW_MORE_ASK_SCHEMA). Each statement goes through the background points' checks in code (see
// knowMorePoints): its quote is in a numbered source word for word, and every number, date, month
// and capitalised name in it is in its quote. A statement that fails is dropped. When none is kept,
// the answer is KNOW_MORE_ASK_NOT_ANSWERED. The question is never stored on the server.

import { KNOW_MORE_QUOTE_MAX_WORDS, knowMorePoints, type KnowMoreContext, type KnowMoreDrop, type KnowMoreDropped, type KnowMorePoint } from "./knowMore";

// The longest question taken, in characters
export const KNOW_MORE_ASK_MAX_CHARS = 300;
// The most statements an answer shows
export const KNOW_MORE_ASK_MAX_STATEMENTS = 4;

// The answer when no statement is kept, or the sources do not cover the question
export const KNOW_MORE_ASK_NOT_ANSWERED = "The sources from this check don't answer that.";

/**
 * A question as the server takes it: trimmed, its control characters and runs of spaces made one
 * space. null when it is not text, empty, or longer than KNOW_MORE_ASK_MAX_CHARS.
 */
export function cleanQuestion(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const text = raw.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
  if (text === "" || text.length > KNOW_MORE_ASK_MAX_CHARS) return null;
  return text;
}

/** An answer to one question: its kept statements (none: `text` says the sources don't answer it) */
export interface KnowMoreAnswer {
  text: string | null;
  statements: KnowMorePoint[];
}

/**
 * The statements kept from the model's answer (at most KNOW_MORE_ASK_MAX_STATEMENTS, in its
 * order), with the drops and corrections for the server log. With none kept, the answer's text is
 * KNOW_MORE_ASK_NOT_ANSWERED.
 */
export function askStatements(
  raw: unknown,
  sources: number[],
  sourceTexts: (n: number) => string[]
): {
  answer: KnowMoreAnswer;
  offered: number;
  dropped: Partial<Record<KnowMoreDrop, number>>;
  drops: KnowMoreDropped[];
  corrections: Array<{ index: number; from: number[]; to: number }>;
} {
  // A statement is written as { statement, source, quote }: the points' checks read { point, source, quote }
  const items = (Array.isArray(raw) ? raw : []).map((s) =>
    s && typeof s === "object" && !Array.isArray(s) ? { point: (s as any).statement, source: (s as any).source, quote: (s as any).quote } : s
  );
  const kept = knowMorePoints(items, sources, sourceTexts);
  const statements = (kept.points ?? []).slice(0, KNOW_MORE_ASK_MAX_STATEMENTS);
  return {
    answer: statements.length > 0 ? { text: null, statements } : { text: KNOW_MORE_ASK_NOT_ANSWERED, statements: [] },
    offered: items.length,
    dropped: kept.dropped,
    drops: kept.drops,
    corrections: kept.corrections,
  };
}

// The follow-up call's system prompt. The user message is knowMoreAskUserMessage().
export const KNOW_MORE_ASK_PROMPT = [
  `You answer a reader's question about a fact-checked claim. The user message gives the claim, numbered sources and the question. Answer only from the numbered sources, in 1 to ${KNOW_MORE_ASK_MAX_STATEMENTS} short statements.`,
  `SOURCES: The numbered sources are your only sources; your own memory is not a source. Write only what a quote states.`,
  `EACH STATEMENT: "statement" is one short sentence from one source. "source" is that source's number. "quote" is one passage of at most ${KNOW_MORE_QUOTE_MAX_WORDS} words copied word for word from that source: no word changed, added or left out, and not shortened with "...". Every name, date, number, place and reason in the statement must appear in its quote. If a detail comes from a different source, make it a statement of its own with that source's number and quote. Write each statement in the language of its quote.`,
  `When the sources do not answer the question, return an empty list. Do not guess, and do not fill in from general knowledge.`,
  `Output strictly valid JSON of this shape, minified on one line, with no text outside it: {"statements":[{"statement":"<sentence>","source":<number>,"quote":"<words copied from that source>"}]}`,
].join("\n\n");

// The follow-up answer's JSON as a JSON Schema, for Gemini's structured output
export const KNOW_MORE_ASK_SCHEMA = {
  type: "object",
  properties: {
    statements: {
      type: "array",
      maxItems: KNOW_MORE_ASK_MAX_STATEMENTS,
      items: {
        type: "object",
        properties: { statement: { type: "string" }, source: { type: "integer" }, quote: { type: "string" } },
        required: ["statement", "source", "quote"],
      },
    },
  },
  required: ["statements"],
};

/** The follow-up call's user message: the claim, each numbered source with its text, then the question */
export function knowMoreAskUserMessage(context: KnowMoreContext, question: string): string {
  const sources = context.sources.map((s) => {
    const about = [s.publisher, s.date].filter(Boolean).join(", ");
    return `[${s.n}] ${s.title ?? "(no title)"}${about ? ` (${about})` : ""}\n${s.text}`;
  });
  return `CLAIM:\n${context.claim}\n\nNUMBERED SOURCES:\n${sources.join("\n\n")}\n\nQUESTION:\n${question}`;
}
