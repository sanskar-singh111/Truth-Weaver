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

const escape = (word: string) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// A form as a whole word or phrase: no letter, mark or digit on either side
const formPattern = (form: string) => new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])${escape(form).replace(/ /g, "\\s+")}(?![\\p{L}\\p{M}\\p{N}])`, "iu");
const KIND_PATTERNS = LOADED_KINDS.map((kind) => ({ word: kind.word, patterns: kind.forms.map(formPattern) }));

/** The kinds of loaded word in `text`, by the word that names each, in the fixed order above */
export function loadedWordsIn(text: string): string[] {
  const clean = text.normalize("NFC");
  return KIND_PATTERNS.filter((kind) => kind.patterns.some((p) => p.test(clean))).map((kind) => kind.word);
}

/**
 * The loaded words of a claim (any of `claimTexts`: its English wording, the transcript line it
 * comes from) that none of `sourceTexts` uses a word of the same kind for. Empty when the claim
 * has none, or every one is in a source.
 */
export function missingLoadedWords(claimTexts: string[], sourceTexts: string[]): string[] {
  const inClaim = new Set(claimTexts.flatMap(loadedWordsIn));
  if (inClaim.size === 0) return [];
  const inSources = new Set(sourceTexts.flatMap(loadedWordsIn));
  return LOADED_KINDS.map((k) => k.word).filter((word) => inClaim.has(word) && !inSources.has(word));
}

/** "Sources confirm part of this, but not that it was fake or deliberate." (in Hindi with `hindi`) */
export function loadedWordsReason(missing: string[], hindi = false): string {
  if (!hindi) return `Sources confirm part of this, but not that it was ${missing.join(" or ")}.`;
  const words = missing.map((w) => LOADED_KINDS.find((k) => k.word === w)?.hindi ?? w);
  return `स्रोत इसके एक हिस्से की पुष्टि करते हैं, लेकिन यह नहीं कि यह ${words.join(" या ")} था।`;
}
