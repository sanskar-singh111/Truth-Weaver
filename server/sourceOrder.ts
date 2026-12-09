// The order search results are numbered and shown to a model in.
//
// With a relevance check (the query writer gave anchors, see server/relevance.ts):
//   1. results that pass it, in type order, then by search score;
//   2. results that fail it and came from the first search, in type order, then by score;
//   3. results that fail it and came from an extra search (news, Hindi, "fact check",
//      caption search, mainstream fallback), in type order, then by score.
// Without one: type order, then score.
// Type order is fact-checker, official, news, other, social media. Within a group, results
// with a search score come first, best first; results without one (SerpAPI gives none) follow
// in the order they arrived.

export type SourceType = "fact-checker" | "news" | "official" | "social media" | "other";

export const SOURCE_TYPE_ORDER: SourceType[] = ["fact-checker", "official", "news", "other", "social media"];

export interface OrderOptions<T> {
  typeOf: (source: T) => SourceType;
  // null when there is no relevance check: then only type and score decide
  isRelevant: ((source: T) => boolean) | null;
  // true for a result that came from a search after the first one
  isExtra: (source: T) => boolean;
}

export function orderSources<T extends { score?: unknown }>(sources: T[], options: OrderOptions<T>): T[] {
  const group = (s: T) => (!options.isRelevant ? 0 : options.isRelevant(s) ? 0 : options.isExtra(s) ? 2 : 1);
  const rank = (s: T) => SOURCE_TYPE_ORDER.indexOf(options.typeOf(s));
  const score = (s: T) => (typeof s.score === "number" ? s.score : null);
  return sources
    .map((source, arrived) => ({ source, arrived, group: group(source), rank: rank(source) }))
    .sort((a, b) => {
      if (a.group !== b.group) return a.group - b.group;
      if (a.rank !== b.rank) return a.rank - b.rank;
      const sa = score(a.source);
      const sb = score(b.source);
      if (sa !== null && sb !== null && sa !== sb) return sb - sa;
      if ((sa === null) !== (sb === null)) return sa === null ? 1 : -1;
      return a.arrived - b.arrived;
    })
    .map((entry) => entry.source);
}

export interface AssembleOptions<T> extends OrderOptions<T> {
  // How many sources the searches may fill
  maxSources: number;
  // How many results of the mainstream fallback may be added on top of them
  maxAdded: number;
  // true when two results are the same article (see isSameSource in server.ts)
  isSame: (a: T, b: T) => boolean;
  // Sources kept whatever their place in the order, up to `max` of them (see keepWithReserved):
  // a post's own outlet's pages, which the media rule's outlet tie needs
  reserved?: { isReserved: (source: T) => boolean; max: number };
}

/**
 * The first `limit` of `ordered`, with up to `max` reserved sources kept even when they come
 * later: each takes the place of the last source that is not reserved. The order is kept.
 */
export function keepWithReserved<T>(ordered: T[], limit: number, isReserved: (source: T) => boolean, max: number): { kept: T[]; leftOut: T[] } {
  const reserved = ordered.filter(isReserved).slice(0, Math.max(0, max));
  const slotsForOthers = Math.max(0, limit - reserved.length);
  let others = 0;
  const kept = ordered.filter((source) => {
    if (reserved.includes(source)) return true;
    if (others >= slotsForOthers) return false;
    others++;
    return true;
  });
  return { kept, leftOut: ordered.filter((source) => !kept.includes(source)) };
}

const MAINSTREAM_TYPES: SourceType[] = ["fact-checker", "official", "news"];

/**
 * The sources a model is given. `searched` (every search but the mainstream fallback) is put
 * in order (see orderSources) and cut to maxSources. Then up to maxAdded results of the
 * mainstream fallback are added on top: fact-checkers, official sources and news only, none
 * that is already listed, those that pass the relevance check first, then by search score.
 * The fallback never takes a slot from another search. With `reserved`, up to its `max` reserved
 * sources are kept whatever their place (see keepWithReserved).
 */
export function assembleSources<T extends { score?: unknown }>(
  searched: T[],
  fallback: T[],
  options: AssembleOptions<T>
): { kept: T[]; added: T[]; leftOut: T[] } {
  const ordered = orderSources(searched, options);
  const { kept, leftOut } = options.reserved
    ? keepWithReserved(ordered, options.maxSources, options.reserved.isReserved, options.reserved.max)
    : { kept: ordered.slice(0, options.maxSources), leftOut: ordered.slice(options.maxSources) };
  const score = (s: T) => (typeof s.score === "number" ? s.score : null);
  const candidates = fallback
    .map((source, arrived) => ({ source, arrived, relevant: options.isRelevant ? options.isRelevant(source) : false }))
    .filter(({ source }) => MAINSTREAM_TYPES.includes(options.typeOf(source)))
    .filter(({ source }) => !kept.some((k) => options.isSame(k, source)))
    .sort((a, b) => {
      if (a.relevant !== b.relevant) return a.relevant ? -1 : 1;
      const sa = score(a.source);
      const sb = score(b.source);
      if (sa !== null && sb !== null && sa !== sb) return sb - sa;
      if ((sa === null) !== (sb === null)) return sa === null ? 1 : -1;
      return a.arrived - b.arrived;
    });
  const added: T[] = [];
  for (const { source } of candidates) {
    if (added.length >= options.maxAdded) break;
    if (!added.some((a) => options.isSame(a, source))) added.push(source);
  }
  return { kept, added, leftOut };
}

/**
 * Up to `max` of `candidates`, in their own order, that are not already in `listed` (or among
 * those picked): sources added on top of a list, never in place of one of its entries.
 */
export function addOnTop<T>(listed: T[], candidates: T[], max: number, isSame: (a: T, b: T) => boolean): T[] {
  const added: T[] = [];
  for (const candidate of candidates) {
    if (added.length >= max) break;
    if (!listed.some((l) => isSame(l, candidate)) && !added.some((a) => isSame(a, candidate))) added.push(candidate);
  }
  return added;
}

/**
 * The sources cut to `max` when there are more: dropped by tier, the lowest first, and within a
 * tier the last first, so the order of what stays is kept. Tiers (see `tierOf`): 0, a source that
 * fails the relevance check; 1, any other source; 2, a fact-check page about the event, dropped
 * last; 3, never dropped (the post's own outlet's pages, which the media rule's outlet tie needs).
 */
export function fitSourcesToLimit<T>(listed: T[], max: number, tierOf: (source: T) => 0 | 1 | 2 | 3): { kept: T[]; dropped: T[] } {
  let over = listed.length - max;
  const dropped = new Set<T>();
  for (const tier of [0, 1, 2] as const) {
    for (let i = listed.length - 1; i >= 0 && over > 0; i--) {
      if (tierOf(listed[i]) !== tier || dropped.has(listed[i])) continue;
      dropped.add(listed[i]);
      over--;
    }
  }
  return { kept: listed.filter((source) => !dropped.has(source)), dropped: listed.filter((source) => dropped.has(source)) };
}

/**
 * `listed` with the sources that `ranksAbove` picks (relevant exact-text and fact-check pages)
 * moved up to just before the first news-search result that comes ahead of them. Nothing moves
 * when no news-search result is ahead of them; the order is otherwise kept.
 */
export function rankAboveNews<T>(listed: T[], ranksAbove: (source: T) => boolean, isNews: (source: T) => boolean): T[] {
  const firstNews = listed.findIndex((source) => isNews(source) && !ranksAbove(source));
  if (firstNews < 0) return [...listed];
  const before = listed.slice(0, firstNews);
  const after = listed.slice(firstNews);
  return [...before, ...after.filter(ranksAbove), ...after.filter((source) => !ranksAbove(source))];
}

/**
 * The sources whose pages are read (see addPageExcerpts in server.ts): up to `max` that are
 * about the claim, fact-checkers first, then news, each in the order the model is shown them.
 * No other type is read, and snippet length plays no part.
 */
export function pickPagesToRead<T>(sources: T[], typeOf: (source: T) => SourceType, isAboutClaim: (source: T) => boolean, max: number): T[] {
  const about = sources.filter(isAboutClaim);
  return [...about.filter((s) => typeOf(s) === "fact-checker"), ...about.filter((s) => typeOf(s) === "news")].slice(0, max);
}
