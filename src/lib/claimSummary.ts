// The claims the report's summary shows: the video's claims when the speech check found any
// (most important first, as the server ranks them), else the model's atomic claims in its order.

export interface SummaryClaim {
  // The video claim's ID ("V1"), or null for an atomic claim
  videoId: string | null;
  text: string;
  verdict: string | null;
}

export interface ClaimSet {
  kind: "video" | "atomic";
  claims: SummaryClaim[];
}

export const SUMMARY_TOP_CLAIMS = 3;

export function summaryClaims(input: {
  videoClaims?: Array<{ id: string; claim: string; verdict: string | null }> | null;
  atomicClaims?: Array<{ claim_text: string; verdict?: string | null }> | null;
}): ClaimSet | null {
  const video = input.videoClaims ?? [];
  if (video.length > 0) return { kind: "video", claims: video.map((c) => ({ videoId: c.id, text: c.claim, verdict: c.verdict })) };
  const atomic = (input.atomicClaims ?? []).filter((c) => c.claim_text?.trim());
  if (atomic.length > 0) return { kind: "atomic", claims: atomic.map((c) => ({ videoId: null, text: c.claim_text, verdict: c.verdict ?? null })) };
  return null;
}

// The order verdicts are counted in: the ones that say the claim is wrong first
export const VERDICT_ORDER = ["Contradicted", "Misleading", "Mixed", "Supported", "Unverified", "Opinion"];
export const NOT_RATED = "Not rated";

/** How many claims got each verdict, in VERDICT_ORDER, then any other label, then "Not rated"; none with no claims */
export function verdictCounts(claims: Array<{ verdict: string | null }>): Array<{ verdict: string; count: number }> {
  const counts = new Map<string, number>();
  for (const c of claims) {
    const key = c.verdict?.trim() || NOT_RATED;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const rank = (v: string) => (v === NOT_RATED ? VERDICT_ORDER.length + 1 : VERDICT_ORDER.includes(v) ? VERDICT_ORDER.indexOf(v) : VERDICT_ORDER.length);
  return [...counts.entries()].map(([verdict, count]) => ({ verdict, count })).sort((a, b) => rank(a.verdict) - rank(b.verdict));
}
