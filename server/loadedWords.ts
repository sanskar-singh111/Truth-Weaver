// Loaded words: a claim that calls something fake, a fraud, illegal, deliberate, a conspiracy, a
// scam or rigged says more than what happened. Sources can confirm the event and still not say
// that, so such a claim is not "Supported" unless a source the model was given uses a word of
// the same kind itself (see missingLoadedWords). The answering prompts ask for the same.

// Each kind of characterization, with its forms in English and Hindi (Devanagari and the
// romanized words Hindi speech is often transcribed with). `word` names it in a reason, and
// `hindi` in a Hindi one.
const LOADED_KINDS: Array<{ word: string; hindi: string; forms: string[] }> = [
  { word: "fake", hindi: "फर्जी", forms: ["fake", "faked", "fakes", "bogus", "forged", "forgery", "फर्जी", "फ़र्ज़ी", "फर्ज़ी", "फ़र्जी", "फेक", "नकली", "farzi"] },
  { word: "fraud", hindi: "धोखाधड़ी", forms: ["fraud", "frauds", "fraudulent", "fraudulently", "defraud", "defrauded", "धोखाधड़ी", "धोखाधडी", "धोखा", "फ्रॉड", "फ्राड", "जालसाजी", "जालसाज़ी"] },
  { word: "illegal", hindi: "अवैध", forms: ["illegal", "illegally", "unlawful", "unlawfully", "अवैध", "गैरकानूनी", "ग़ैरक़ानूनी", "गैर-कानूनी", "ग़ैर-क़ानूनी"] },
  { word: "deliberate", hindi: "जानबूझकर किया गया", forms: ["deliberate", "deliberately", "intentional", "intentionally", "on purpose", "जानबूझकर", "जान-बूझकर", "जानबूझ कर", "जान बूझकर"] },
  { word: "a conspiracy", hindi: "साजिश", forms: ["conspiracy", "conspiracies", "conspired", "conspiring", "साजिश", "साज़िश", "षड्यंत्र", "षडयंत्र", "साजिशन"] },
  { word: "a scam", hindi: "घोटाला", forms: ["scam", "scams", "scammed", "घोटाला", "घोटाले", "घोटालों", "स्कैम"] },
  { word: "rigged", hindi: "धांधली", forms: ["rigged", "rigging", "धांधली", "धाँधली", "रिग्ड", "रिगिंग"] },
];

import { deniesInHeadline } from "./claimEvidence";

const escape = (word: string) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// A form as a whole word or phrase: no letter, mark or digit on either side
const formPattern = (form: string) => new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])${escape(form).replace(/ /g, "\\s+")}(?![\\p{L}\\p{M}\\p{N}])`, "iu");
const KIND_PATTERNS = LOADED_KINDS.map((kind) => ({ word: kind.word, patterns: kind.forms.map(formPattern) }));

/** The kinds of loaded word in `text`, by the word that names each, in the fixed order above */
export function loadedWordsIn(text: string): string[] {
  const clean = text.normalize("NFC");
  return KIND_PATTERNS.filter((kind) => kind.patterns.some((p) => p.test(clean))).map((kind) => kind.word);
}

// A source the model was given, as the loaded-words check reads it: the text the model saw,
// and its headline
export interface LoadedWordSource {
  text: string;
  title?: string | null;
}

/**
 * The loaded words of a claim (any of `claimTexts`: its English wording, the words it quotes
 * from its transcript line) that no source uses a word of the same kind for. A source whose
 * headline denies or debunks something (see deniesInHeadline) does not count: "'Fake news': X
 * rejects..." calls the report fake, not the thing the claim calls fake. Empty when the claim
 * has no loaded word, or every one is in a source that counts.
 */
export function missingLoadedWords(claimTexts: string[], sources: LoadedWordSource[]): string[] {
  const inClaim = new Set(claimTexts.flatMap(loadedWordsIn));
  if (inClaim.size === 0) return [];
  const counted = sources.filter((source) => !deniesInHeadline(source.title ?? ""));
  // Only what the model was shown counts; the headline is read for the denial alone
  const inSources = new Set(counted.flatMap((source) => loadedWordsIn(source.text)));
  return LOADED_KINDS.map((k) => k.word).filter((word) => inClaim.has(word) && !inSources.has(word));
}

/** "Sources confirm part of this, but not that it was fake or deliberate." (in Hindi with `hindi`) */
export function loadedWordsReason(missing: string[], hindi = false): string {
  if (!hindi) return `Sources confirm part of this, but not that it was ${missing.join(" or ")}.`;
  const words = missing.map((w) => LOADED_KINDS.find((k) => k.word === w)?.hindi ?? w);
  return `स्रोत इसके एक हिस्से की पुष्टि करते हैं, लेकिन यह नहीं कि यह ${words.join(" या ")} था।`;
}

// ------------------------------------------------------------------------------
// Loaded words inside an attribution
// ------------------------------------------------------------------------------
//
// "X alleged illegal detentions" claims that X alleged it, not that the detentions were illegal.
// So a loaded word that sits inside an attribution (after "alleged", "said", "claimed" or
// "accused") is exempt from the rule when a cited source ties the attribution to X (see
// attributionTied) and a source the model was given reports X using that word, or a close
// synonym, in one sentence. Otherwise the rule applies to it as to any other loaded word.

// The verbs that report what someone said, and the words around a subject that name no one
const ATTRIBUTION_VERBS = ["alleged", "alleges", "allege", "alleging", "said", "says", "say", "saying", "claimed", "claims", "claim", "claiming", "accused", "accuses", "accuse", "accusing"];
const ATTRIBUTION_PATTERN = new RegExp(`^(.*?)(?<![\\p{L}\\p{M}\\p{N}])(${ATTRIBUTION_VERBS.join("|")})(?![\\p{L}\\p{M}\\p{N}])(.*)$`, "iu");
const LEADING_WORDS = new Set(["the", "a", "an", "some", "several", "many", "its", "their", "his", "her", "two", "three", "senior", "top", "local"]);
const GROUP_NOUNS = new Set([
  "leader", "leaders", "member", "members", "official", "officials", "activist", "activists", "worker", "workers", "supporter", "supporters",
  "spokesperson", "spokesman", "spokeswoman", "representative", "representatives", "people", "residents", "protesters", "protestors", "lawyer", "lawyers",
  "student", "students", "family", "families", "group", "groups", "party", "parties", "team", "staff", "also", "had", "have", "has", "who", "which",
]);

// Close synonyms a source may use for a kind, besides the forms the rule already counts
const ATTRIBUTION_SYNONYMS: Record<string, string[]> = { illegal: ["illegitimate", "illegitimately"] };

export interface Attribution {
  // The words before the verb, as written ("CJP leaders"), and the name in them a source must
  // carry ("CJP"): the subject without articles and words for a group's members
  subject: string;
  name: string;
  verb: string;
  // The kinds of loaded word after the verb
  words: string[];
}

/**
 * The first attribution in a claim that has a loaded word after its verb: "<subject> alleged /
 * said / claimed / accused ... <loaded word>", the subject read from the start of its clause.
 * null when there is none, or its subject names no one.
 */
export function attributionIn(claim: string): Attribution | null {
  for (const sentence of claim.normalize("NFC").split(/(?<=[.!?।])\s+|\n+/)) {
    const m = sentence.match(ATTRIBUTION_PATTERN);
    if (!m) continue;
    const words = loadedWordsIn(m[3]);
    if (words.length === 0) continue;
    // The clause the verb is in: after the last comma, semicolon or colon before it
    const subject = (m[1].split(/[,;:]/).pop() ?? "").trim().split(/\s+/).slice(-8).join(" ");
    // "Leaders of the X party" names X
    const owner = subject.split(/\s+of\s+/i).pop() ?? subject;
    const parts = owner.split(/\s+/).map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "")).filter(Boolean);
    while (parts.length > 0 && LEADING_WORDS.has(parts[0].toLowerCase())) parts.shift();
    while (parts.length > 0 && GROUP_NOUNS.has(parts[parts.length - 1].toLowerCase())) parts.pop();
    const name = parts.join(" ");
    if (name.replace(/[^\p{L}\p{N}]/gu, "").length < 2) continue;
    return { subject, name, verb: m[2].toLowerCase(), words };
  }
  return null;
}

// A source as this check reads it
export interface AttributionSource {
  number: number;
  text: string;
  title?: string | null;
  source_type: string;
  url: string;
}

export interface AttributedWordsCheck {
  attribution: Attribution;
  // The cited source that ties the attribution to its subject (see attributionTied), or null
  tied_by: number | null;
  // For each loaded word inside the attribution that was missing: the source reporting the
  // subject using it, or null
  reported_by: Record<string, number | null>;
  // The words the loaded-words rule no longer applies to
  exempt: string[];
}

const sentencesOf = (text: string) => text.normalize("NFC").split(/(?<=[.!?।])\s+|\n+/);

/**
 * The attribution check for the `missing` loaded words of `claim` (see missingLoadedWords):
 * null when the claim has no attribution, or none of the missing words is inside it. `tied`
 * says whether a source ties the attribution to a name (see attributionTied); `names` whether a
 * text names it (see namesSpeaker). `cited` are the sources the answer cited, `given` every
 * source the model was shown. A source whose headline denies or debunks something does not
 * report the subject using the word (see deniesInHeadline).
 */
export function attributedWordsCheck(
  claim: string,
  missing: string[],
  cited: AttributionSource[],
  given: AttributionSource[],
  tied: (source: AttributionSource, name: string) => boolean,
  names: (text: string, name: string) => boolean
): AttributedWordsCheck | null {
  const attribution = attributionIn(claim);
  if (!attribution) return null;
  const inside = missing.filter((w) => attribution.words.includes(w));
  if (inside.length === 0) return null;
  const tiedBy = cited.find((s) => tied(s, attribution.name))?.number ?? null;
  const reported_by: Record<string, number | null> = {};
  for (const word of inside) {
    const kind = LOADED_KINDS.find((k) => k.word === word);
    const patterns = [...(kind?.forms ?? []), ...(ATTRIBUTION_SYNONYMS[word] ?? [])].map(formPattern);
    const reporting = given.find(
      (s) => !deniesInHeadline(s.title ?? "") && sentencesOf(`${s.title ?? ""}\n${s.text}`).some((line) => names(line, attribution.name) && patterns.some((p) => p.test(line)))
    );
    reported_by[word] = reporting?.number ?? null;
  }
  const exempt = tiedBy === null ? [] : inside.filter((w) => reported_by[w] !== null);
  return { attribution, tied_by: tiedBy, reported_by, exempt };
}

/** One log line for a check */
export function describeAttributedWords(check: AttributedWordsCheck): string {
  const { attribution: a } = check;
  const words = Object.entries(check.reported_by)
    .map(([w, n]) => `"${w}" ${n === null ? `in no source sentence naming ${a.name}` : `reported in [${n}]`}`)
    .join(", ");
  return (
    `Loaded words in an attribution ("${a.subject}" ${a.verb}, name "${a.name}"): ` +
    `${check.tied_by === null ? "no cited source ties it to them" : `tied by [${check.tied_by}]`}; ${words}. ` +
    (check.exempt.length > 0 ? `The rule does not apply to ${check.exempt.join(", ")}.` : "The rule applies as usual.")
  );
}
