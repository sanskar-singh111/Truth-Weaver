// The Fact Check API lookups made for a video's claims, one per claim (see
// lookupVideoClaimFactChecks in server.ts), counted for the report. A request with no post text
// makes no overall lookup, but its video's claims can still be looked up one by one.

export interface ClaimFactCheck {
  status: string;
  hits: number;
}

export interface ClaimLookupCount {
  // Lookups sent: the API answered (`answered`) or the request failed (`failed`)
  lookups: number;
  answered: number;
  failed: number;
  // Entries the API returned, over all the lookups (one article can come back for two claims)
  entries: number;
}

/** The per-claim lookups that were sent, or null when none was */
export function countClaimLookups(claims: Array<{ fact_check?: ClaimFactCheck | null }> | null | undefined): ClaimLookupCount | null {
  const sent = (claims ?? []).map((c) => c.fact_check).filter((f): f is ClaimFactCheck => Boolean(f && ["found", "none_found", "error"].includes(f.status)));
  if (sent.length === 0) return null;
  const answered = sent.filter((f) => f.status !== "error");
  return { lookups: sent.length, answered: answered.length, failed: sent.length - answered.length, entries: answered.reduce((n, f) => n + f.hits, 0) };
}

/**
 * For a request with no overall lookup whose media has claims, none of them looked up on its
 * own: that, in one sentence; null when there are no claims or some were looked up
 */
export function unlookedClaimsText(claims: Array<{ fact_check?: ClaimFactCheck | null }> | null | undefined, noun: string = "video"): string | null {
  const list = claims ?? [];
  if (list.length === 0 || countClaimLookups(list)) return null;
  const notConfigured = list.every((c) => c.fact_check?.status === "not_configured");
  const claimsText = `${list.length} claim${list.length === 1 ? "" : "s"}`;
  return `No lookup for the post as a whole, which had no text, and none of the ${noun}'s ${claimsText} was looked up on its own${notConfigured ? ": the Fact Check API is not configured on this server" : ""}.`;
}

/** "3 entries from 6 lookups of the video's claims (1 failed)"; `noun` names the media ("audio file", "image") */
export function describeClaimLookups(count: ClaimLookupCount, noun: string = "video"): string {
  const entries = `${count.entries} ${count.entries === 1 ? "entry" : "entries"}`;
  const lookups = `${count.lookups} ${count.lookups === 1 ? "lookup" : "lookups"} of the ${noun}'s claims`;
  return `${entries} from ${lookups}${count.failed > 0 ? ` (${count.failed} failed)` : ""}`;
}

/**
 * The lines above the "Other fact-checks" list, one per place its entries came from: Google's
 * Fact Check API (the answering model did not judge them to review this claim, or no model
 * judged them), the search of fact-checkers' sites for the post's media (pages about a
 * different or earlier event, never used as sources), and Google Lens (fact-checkers' pages with
 * the post's picture that a search did not return, so not read). Each counts only its own entries.
 */
export function otherFactChecksLines(items: Array<{ found_by?: string | null }>, judged: boolean): string[] {
  const fromMediaSearch = items.filter((fc) => fc.found_by === "media_fact_check_search").length;
  const fromLens = items.filter((fc) => fc.found_by === "reverse_image_search").length;
  const fromApi = items.length - fromMediaSearch - fromLens;
  const lines: string[] = [];
  if (fromApi > 0) {
    lines.push(
      judged
        ? `${fromApi} returned by Google's Fact Check API that the answering model did not judge to review this claim.`
        : `${fromApi} returned by Google's Fact Check API by keyword search. No model checked which of them review this claim.`
    );
  }
  if (fromMediaSearch > 0) {
    lines.push(
      `${fromMediaSearch} found by a search of fact-checkers' sites for this media ${fromMediaSearch === 1 ? "is" : "are"} about a different or earlier event, so ${
        fromMediaSearch === 1 ? "it is" : "they are"
      } listed here and not used as a source.`
    );
  }
  if (fromLens > 0) {
    lines.push(
      `${fromLens} ${fromLens === 1 ? "page" : "pages"} of fact-checkers where Google Lens found the post's picture ${fromLens === 1 ? "was" : "were"} not returned by a search of ${
        fromLens === 1 ? "its" : "their"
      } site, so ${fromLens === 1 ? "it was" : "they were"} not read and ${fromLens === 1 ? "is" : "are"} not used as a source.`
    );
  }
  return lines;
}
