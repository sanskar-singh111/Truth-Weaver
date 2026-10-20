// Matching a name across scripts and spellings: "West Bengal", "वेस्ट बंगाल" and "वेस्ट बंगॉल" are
// the same name. Both sides are reduced to one romanized consonant skeleton: Devanagari vowel
// signs, nukta, chandrabindu, anusvara and halant are dropped, each consonant maps to one Latin
// letter (aspiration dropped), and in Latin the vowels are dropped and like sounds share a
// letter. Two skeletons match within a small edit distance for their length, so a machine
// transcript's spelling noise does not hide a name, while different names stay different.

// Devanagari consonants (with their nukta forms) as one Latin letter each
const DEVANAGARI: Record<string, string> = {
  क: "k", ख: "k", ग: "g", घ: "g", ङ: "n",
  च: "c", छ: "c", ज: "j", झ: "j", ञ: "n",
  ट: "t", ठ: "t", ड: "d", ढ: "d", ण: "n",
  त: "t", थ: "t", द: "d", ध: "d", न: "n",
  प: "p", फ: "p", ब: "b", भ: "b", म: "m",
  य: "y", र: "r", ल: "l", ळ: "l", व: "v",
  श: "s", ष: "s", स: "s", ह: "h",
  क़: "k", ख़: "k", ग़: "g", ज़: "j", ड़: "d", ढ़: "d", फ़: "p", य़: "y",
};
// Everything else in Devanagari is dropped: vowel signs, nukta, chandrabindu, anusvara, visarga,
// halant and independent vowels

function devanagariSkeleton(word: string): string {
  let out = "";
  for (const ch of word.normalize("NFC")) {
    if (DEVANAGARI[ch]) out += DEVANAGARI[ch];
    else if (/[ऀ-ॿ]/u.test(ch)) {
      // A consonant with a separate nukta sign (NFD form) keeps its base letter; signs are dropped
      const base = ch.normalize("NFD")[0];
      if (DEVANAGARI[base]) out += DEVANAGARI[base];
    }
  }
  return out;
}

function latinSkeleton(word: string): string {
  return word
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z]/g, "")
    // "ch" and "chh" are one sound; any other "c" sounds like "k"
    .replace(/chh|ch/g, "\u0001")
    .replace(/c/g, "k")
    .replace(/\u0001/g, "c")
    .replace(/sh/g, "s")
    // Aspiration is dropped, as in Devanagari
    .replace(/([kgjtdpb])h/g, "$1")
    .replace(/w/g, "v")
    .replace(/f/g, "p")
    .replace(/z/g, "j")
    .replace(/q/g, "k")
    .replace(/x/g, "ks")
    .replace(/[aeiou]/g, "");
}

/** A word's romanized consonant skeleton, from Devanagari or Latin letters ("" for anything else) */
export function skeleton(word: string): string {
  const s = /[ऀ-ॿ]/u.test(word) ? devanagariSkeleton(word) : latinSkeleton(word);
  // Doubled letters count once, as spellings differ in them
  return s.replace(/(.)\1+/g, "$1");
}

/** Levenshtein distance between two short strings */
export function editDistance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const keep = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = keep;
    }
  }
  return row[b.length];
}

/** The edit distance allowed for a skeleton of this length: none up to 3 letters, then about 1 in 4 */
export function allowedDistance(length: number): number {
  return length <= 3 ? 0 : Math.max(1, Math.floor(length / 4));
}

/** Whether two names are the same, after spelling noise (see skeleton) */
export function sameName(a: string, b: string): boolean {
  const x = a.split(/\s+/).map(skeleton).join("");
  const y = b.split(/\s+/).map(skeleton).join("");
  if (!x || !y) return false;
  return editDistance(x, y) <= allowedDistance(Math.max(x.length, y.length));
}

// ------------------------------------------------------------------------------
// Short forms: initials of a longer name
// ------------------------------------------------------------------------------

// Words a long name's initials may skip ("Bank of Rivermouth" is BR or BOR)
const FILLER_WORDS = new Set(["of", "the", "and", "for", "in", "on", "to", "&", "का", "की", "के", "और", "एवं"]);
// Devanagari letters that can start a word an initial in Latin stands for. Vowel letters are
// one class: a transcript spells the vowel of an English word in many ways.
const DEVANAGARI_VOWEL = /^[अआइईउऊऋएऐओऔ]/u;
const INITIAL_SOUNDS: Record<string, string[]> = {
  b: ["b"], c: ["k", "c", "s"], d: ["d"], f: ["p"], g: ["g", "j"], h: ["h"], j: ["j"], k: ["k"], l: ["l"], m: ["m"],
  n: ["n"], p: ["p"], q: ["k"], r: ["r"], s: ["s"], t: ["t"], v: ["v"], w: ["v"], x: ["k", "e"], y: ["y"], z: ["j"],
};

// Whether one letter of a short form can be the initial of `word`
function initialFits(letter: string, word: string): boolean {
  const l = letter.toLowerCase();
  if (/[ऀ-ॿ]/u.test(word)) {
    if (DEVANAGARI_VOWEL.test(word)) return "aeiou".includes(l);
    const first = devanagariSkeleton(word)[0];
    return Boolean(first) && (INITIAL_SOUNDS[l] ?? []).includes(first);
  }
  return word[0]?.toLowerCase() === l;
}

/** A word in capitals of 2 to 6 letters, which may be a short form ("PWD", "UP") */
export function isShortForm(word: string): boolean {
  return /^[A-Z]{2,6}$/.test(word);
}

/**
 * Whether `text` holds a longer name whose initials are the letters of `short` (a short form in
 * capitals): a run of its words whose first letters, filler words such as "of" skipped or
 * counted, spell it. Works in Latin and Devanagari letters.
 */
export function textHasInitials(text: string, short: string): boolean {
  if (!isShortForm(short)) return false;
  const letters = [...short];
  const words = text.normalize("NFC").split(/[^\p{L}\p{M}&]+/u).filter(Boolean);
  for (let start = 0; start < words.length; start++) {
    if (FILLER_WORDS.has(words[start].toLowerCase())) continue;
    // Walk on, matching each letter in turn; a filler word may be skipped or used
    const walk = (w: number, k: number): boolean => {
      if (k === letters.length) return true;
      if (w >= words.length) return false;
      const word = words[w];
      if (initialFits(letters[k], word) && walk(w + 1, k + 1)) return true;
      return FILLER_WORDS.has(word.toLowerCase()) && walk(w + 1, k);
    };
    if (walk(start, 0)) return true;
  }
  return false;
}

/**
 * Whether `text` says `name`, after spelling noise: some run of its words, of the name's word
 * count or one more (a transcript may split a name: "करनाट का" for Karnataka), has the same
 * skeleton within the allowed distance. A name with short forms in it ("PWD", "UP PWD") is also
 * said when each of its words is, a short form counting as said when the text holds the longer
 * name it is the initials of (see textHasInitials).
 */
export function textHasName(text: string, name: string): boolean {
  if (textHasSpelledName(text, name)) return true;
  const parts = name.split(/\s+/).filter(Boolean);
  if (!parts.some(isShortForm)) return false;
  return parts.every((part) => textHasSpelledName(text, part) || textHasInitials(text, part));
}

function textHasSpelledName(text: string, name: string): boolean {
  const target = name.split(/\s+/).map(skeleton).join("");
  if (!target) return false;
  const words = text.normalize("NFC").split(/[^\p{L}\p{M}]+/u).filter(Boolean);
  const size = name.split(/\s+/).filter(Boolean).length;
  for (let n = Math.max(1, size - 1); n <= size + 1; n++) {
    for (let i = 0; i + n <= words.length; i++) {
      const run = words.slice(i, i + n).map(skeleton).join("");
      if (run && editDistance(run, target) <= allowedDistance(Math.max(run.length, target.length))) return true;
    }
  }
  return false;
}
