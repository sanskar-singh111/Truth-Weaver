// What the report shows when its overall verdict follows the media's own claims (an upload with
// no text, or a post whose text is only an opinion): the claim cards carry the claims, so the
// sections about a submitted text are left out or point at the top claim instead.

// Common words left out when claims are compared, in English and Hindi
const COMMON = new Set(
  (
    "a an the of to in on at by for from with and or but is are was were be been has have had it its this that these those as about into " +
    "over than then so not no do does did will would can could their there they he she his her who which what when where " +
    "का की के में है हैं और से को पर ने यह वह एक था थी थे कि भी"
  ).split(" ")
);

const wordsOf = (text: string): Set<string> =>
  new Set(
    text
      .normalize("NFKC")
      .toLowerCase()
      .split(/[^\p{L}\p{M}\p{N}]+/u)
      .filter((w) => w.length > 1 && !COMMON.has(w))
  );

// Share of the shorter claim's words a claim must share with another to be the same claim
const SAME_CLAIM_SHARE = 0.6;

/** Whether two claims say the same thing: most of the shorter one's words are in the other */
export function sameClaim(a: string, b: string): boolean {
  const x = wordsOf(a);
  const y = wordsOf(b);
  const smaller = x.size <= y.size ? x : y;
  const larger = smaller === x ? y : x;
  if (smaller.size === 0) return false;
  let shared = 0;
  for (const w of smaller) if (larger.has(w)) shared++;
  return shared / smaller.size >= SAME_CLAIM_SHARE;
}

/**
 * Whether the atomic claims only repeat the claim cards: every atomic claim says the same as one
 * of the media's claims (see sameClaim). False when there are no atomic claims or no media claims.
 */
export function atomicClaimsRepeatClaims(atomic: Array<{ claim_text?: string | null }>, mediaClaims: Array<{ claim: string }>): boolean {
  if (atomic.length === 0 || mediaClaims.length === 0) return false;
  return atomic.every((a) => Boolean(a.claim_text?.trim()) && mediaClaims.some((c) => sameClaim(a.claim_text as string, c.claim)));
}

/**
 * The claim the "Claim vs verdict vs evidence" matrix names as its target: when the verdict
 * follows the media's claims, the most important of them (the first), not the file's name or a
 * paraphrase; otherwise the submitted text.
 */
export function matrixTargetClaim(input: { fromMediaClaims: boolean; mediaClaims: Array<{ claim: string }>; submittedText: string | null | undefined }): string {
  if (input.fromMediaClaims && input.mediaClaims.length > 0) return input.mediaClaims[0].claim;
  return input.submittedText ?? "";
}
