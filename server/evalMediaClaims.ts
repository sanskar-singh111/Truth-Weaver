// Eval rules on the claims a request found in its media (a video's or an audio file's speech, an
// image's text), for items whose harm lies in one of those claims rather than in the overall
// verdict. An item in eval/claims.json may carry "media_claim_rules": each names text that the
// claim, its quote or its source line contains (case aside) and the verdicts that claim must
// never get. The eval runner scores an item as a harmful error when a matching claim got one of
// them, whatever its overall verdict (see eval/run.ts).

export interface MediaClaimRule {
  // Text the claim, its quote or its source line contains, case aside
  line_contains: string;
  // Verdicts the matching claim must never get
  must_not: string[];
}

export interface MediaClaimSeen {
  id: string;
  claim: string;
  quote: string;
  line: string;
  verdict: string | null;
}

/** The media claims of a /api/verify response (its video_speech), as the runner records them. */
export function mediaClaimsOf(response: any): MediaClaimSeen[] {
  const claims = response?.video_speech?.claims;
  if (!Array.isArray(claims)) return [];
  return claims.map((c: any) => ({
    id: String(c?.id ?? "-"),
    claim: String(c?.claim ?? ""),
    quote: String(c?.quote ?? ""),
    line: String(c?.transcript_line ?? ""),
    verdict: typeof c?.verdict === "string" ? c.verdict : null,
  }));
}

/** Whether a claim matches a rule: its claim, quote or line contains the rule's text, case aside. */
export function matchesRule(claim: MediaClaimSeen, rule: MediaClaimRule): boolean {
  const needle = rule.line_contains.trim().toLowerCase();
  return needle.length > 0 && [claim.claim, claim.quote, claim.line].some((t) => t.toLowerCase().includes(needle));
}

/**
 * Each rule checked against the claims: the claims it matched with their verdicts, and the
 * breaches (a matching claim rated one of the rule's must_not verdicts), each described.
 */
export function checkMediaClaimRules(claims: MediaClaimSeen[], rules: MediaClaimRule[]): Array<{ rule: MediaClaimRule; matched: Array<{ id: string; verdict: string | null }>; breaches: string[] }> {
  return rules.map((rule) => {
    const matched = claims.filter((c) => matchesRule(c, rule));
    const breaches = matched
      .filter((c) => c.verdict !== null && rule.must_not.includes(c.verdict))
      .map((c) => `media claim ${c.id} ("${c.claim}") rated ${c.verdict}, which it must not be`);
    return { rule, matched: matched.map((c) => ({ id: c.id, verdict: c.verdict })), breaches };
  });
}
