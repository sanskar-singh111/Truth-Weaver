// The queries sent to Google's Fact Check Tools API: at most FACT_CHECK_MAX_QUERIES calls.
// The API matches the words of the claims fact-checkers reviewed, so a query with a word the
// reviewed claims do not use (a date, an extra name) can find nothing. Two queries are sent:
//   1. the written neutral query in English (names and what happened, no claimed outcome or
//      date), or, without one, the query the search used;
//   2. a short keyword query: the anchors' English names, plus the first English event word
//      when there is only one anchor.

import type { RelevanceTerms } from "./relevance";

export const FACT_CHECK_MAX_QUERIES = 2;
const KEYWORD_MAX_ANCHORS = 3;

/** The short keyword query from the anchors (see the top of this file), or null without English names */
export function factCheckKeywordQuery(relevance: RelevanceTerms | null): string | null {
  const names = (relevance?.anchors ?? []).map((a) => a.en).filter((en): en is string => Boolean(en && /[A-Za-z]/.test(en)));
  if (names.length === 0) return null;
  const words = names.slice(0, KEYWORD_MAX_ANCHORS);
  if (names.length === 1) {
    const event = relevance?.eventWords.find((w) => /^[A-Za-z][A-Za-z -]*$/.test(w));
    if (event) words.push(event);
  }
  return words.join(" ");
}

/** The queries to send, in order, without repeats (case is ignored), at most FACT_CHECK_MAX_QUERIES */
export function factCheckQueries(input: { neutralQuery: string | null; searchQuery: string; relevance: RelevanceTerms | null }): string[] {
  const queries: string[] = [];
  for (const q of [input.neutralQuery?.trim() || input.searchQuery.trim(), factCheckKeywordQuery(input.relevance)]) {
    if (q && !queries.some((kept) => kept.toLowerCase() === q.toLowerCase())) queries.push(q);
  }
  return queries.slice(0, FACT_CHECK_MAX_QUERIES);
}
