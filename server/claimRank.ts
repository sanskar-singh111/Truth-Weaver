// The order of a video's picked claims. The claim picker lists them most important first, but
// its order changes from run to run, and only the first few claims are rated by a backup model,
// cut a frame for and searched. A claim that charges someone (a loaded word such as fake or
// rigged, or an accusation against a person or body it names) is what a fact-checker checks
// first, so it goes ahead of plain facts; each kind keeps the picker's order.

import { loadedWordsIn } from "./loadedWords";

// Words that accuse someone of doing something wrong, in English and Hindi (Devanagari, and the
// romanized words Hindi speech is often transcribed with). The loaded words are counted
// separately (see server/loadedWords.ts). Words with an everyday sense ("forces", "lies") are
// left out.
const ACCUSATION_FORMS = [
  "accused", "accuses", "accusing", "forced", "forcing", "coerced", "pressured", "threatened", "threatens",
  "bribed", "bribe", "bribes", "lied", "lying", "cheated", "cheating", "stole", "stolen", "steals", "looted",
  "manipulated", "manipulating", "tampered", "tampering", "suppressed", "concealed", "covered up", "hid", "misused",
  "abused", "harassed", "violated", "corrupt", "corruption", "embezzled", "extorted", "colluded", "collusion",
  "आरोप", "धमकी", "धमकाया", "धमकाते", "रिश्वत", "घूस", "भ्रष्टाचार", "लूट", "लूटा", "चोरी", "चुराया", "चुराए", "झूठ",
  "दबाव", "हेराफेरी", "छिपाया", "छुपाया", "जबरन", "मजबूर", "उत्पीड़न", "गबन", "jabran", "majboor", "rishwat",
];

const escape = (word: string) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const ACCUSATION_PATTERNS = ACCUSATION_FORMS.map(
  (form) => new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])${escape(form).replace(/ /g, "\\s+")}(?![\\p{L}\\p{M}\\p{N}])`, "iu")
);

// A name in an English claim: an abbreviation of capitals ("ECI", "UP CEO") or two capitalised
// words in a row ("Election Commission"), as the claim picker writes names
const NAME_IN_ENGLISH = /(?<![\p{L}\p{N}])(\p{Lu}{2,}|\p{Lu}\p{Ll}+\s+\p{Lu}\p{Ll}*)(?![\p{L}\p{N}])/u;

export interface RankedClaim {
  // The claim in English, and the words it quotes from its transcript line
  claim: string;
  quote: string;
  // Names the claim picker listed for it
  named: unknown[];
}

/** True when the claim accuses a person or body it names of doing something wrong */
export function accusesSomeone(claim: RankedClaim): boolean {
  const texts = [claim.claim, claim.quote].map((t) => t.normalize("NFC"));
  const accuses = texts.some((t) => ACCUSATION_PATTERNS.some((p) => p.test(t)));
  return accuses && (claim.named.length > 0 || NAME_IN_ENGLISH.test(claim.claim));
}

/** True when the claim charges someone: a loaded word (see loadedWordsIn) or an accusation */
export function chargesSomeone(claim: RankedClaim): boolean {
  return loadedWordsIn(`${claim.claim} ${claim.quote}`).length > 0 || accusesSomeone(claim);
}

/** The claims with every claim that charges someone ahead of the plain facts, each in its order */
export function rankClaims<T extends RankedClaim>(claims: T[]): T[] {
  return [...claims.filter(chargesSomeone), ...claims.filter((c) => !chargesSomeone(c))];
}
