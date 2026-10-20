// Which words of a video's transcript are highlighted as false: the exact words of each claim
// rated Contradicted or Misleading, in the line the claim was said in (see VideoClaimsSection).

export const FALSE_VERDICTS = ["Contradicted", "Misleading"] as const;

export interface HighlightPiece {
  text: string;
  // The id of the claim whose words these are; absent for words that are not highlighted
  claimId?: string;
}

/**
 * A transcript line cut into pieces around the claim's quoted words: the quote is highlighted
 * where the line holds it (case aside); when it does not, or there is no quote (an older
 * result), the whole line is.
 */
export function highlightLine(line: string, claim: { id: string; quote?: string | null }): HighlightPiece[] {
  const quote = (claim.quote ?? "").trim();
  const at = quote ? line.toLowerCase().indexOf(quote.toLowerCase()) : -1;
  if (at === -1 || line.toLowerCase().length !== line.length) return [{ text: line, claimId: claim.id }];
  return [
    { text: line.slice(0, at) },
    { text: line.slice(at, at + quote.length), claimId: claim.id },
    { text: line.slice(at + quote.length) },
  ].filter((piece) => piece.text.length > 0);
}

/** The claims to highlight, by the transcript line each is in: those rated Contradicted or Misleading */
export function falseClaimsByLine<T extends { segment: number; verdict: string | null }>(claims: T[]): Map<number, T> {
  const byLine = new Map<number, T>();
  for (const claim of claims) {
    if ((FALSE_VERDICTS as readonly string[]).includes(claim.verdict ?? "") && !byLine.has(claim.segment)) byLine.set(claim.segment, claim);
  }
  return byLine;
}
