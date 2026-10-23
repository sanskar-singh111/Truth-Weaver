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

/** "3 entries from 6 lookups of the video's claims (1 failed)"; `noun` names the media ("audio file", "image") */
export function describeClaimLookups(count: ClaimLookupCount, noun: string = "video"): string {
  const entries = `${count.entries} ${count.entries === 1 ? "entry" : "entries"}`;
  const lookups = `${count.lookups} ${count.lookups === 1 ? "lookup" : "lookups"} of the ${noun}'s claims`;
  return `${entries} from ${lookups}${count.failed > 0 ? ` (${count.failed} failed)` : ""}`;
}
