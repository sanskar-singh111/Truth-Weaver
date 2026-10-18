// The name and handle of the account that posted something stay out of its search queries,
// unless the claim is about that person. A display name is often a common first name, and a
// query with it finds other people of that name instead of reporting on the claim.

import { containsWord } from "./relevance";

export interface AuthorNames {
  name?: string | null;
  handle?: string | null;
}

// A display name without emoji, flags, brackets and what follows a separator ("Name | Party"),
// as words of letters and digits
function cleanName(name: string): string {
  return name
    .normalize("NFKC")
    .replace(/[([{].*$/u, " ")
    .replace(/\s[|•·\-–—:]\s.*$/u, " ")
    .replace(/[^\p{L}\p{M}\p{N}\s.'’-]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** The author's name and handle as they could appear in a query, longest first */
export function authorTerms(author: AuthorNames): string[] {
  const terms = new Set<string>();
  const name = cleanName(author.name ?? "");
  if (name.replace(/[^\p{L}\p{N}]/gu, "").length >= 3) terms.add(name);
  const handle = (author.handle ?? "").trim().replace(/^@/, "");
  if (handle.length >= 3) {
    terms.add(handle);
    terms.add(`@${handle}`);
  }
  return [...terms].sort((a, b) => b.length - a.length);
}

/** True when any of `texts` names the author by display name or handle */
export function mentionsAuthor(texts: Array<string | null | undefined>, author: AuthorNames): boolean {
  const terms = authorTerms(author);
  return texts.some((text) => Boolean(text) && terms.some((term) => containsWord(text as string, term)));
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** `text` with each of `terms` (and a possessive "'s" after it) taken out wherever it stands as whole words, without case */
export function removeTerms(text: string, terms: string[]): string {
  let out = text;
  for (const term of terms) {
    if (!term.trim()) continue;
    const pattern = new RegExp(`(?<![\\p{L}\\p{M}\\p{N}@])${escapeRegExp(term.trim()).replace(/\s+/g, "\\s+")}(?:['’]s)?(?![\\p{L}\\p{M}\\p{N}])`, "giu");
    out = out.replace(pattern, " ");
  }
  return out.replace(/\s+/g, " ").replace(/^[\s,;:-]+|[\s,;:-]+$/g, "").trim();
}
