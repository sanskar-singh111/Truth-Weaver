// Numbers as Indian speakers say and write them: digits (with Indian or Western commas, and
// Devanagari digits), Hindi number words in Latin, Devanagari and Urdu script, English number
// words, and the units hazaar, lakh, crore and arab (and thousand, million, billion, trillion). A claim
// picked from a video's transcript is checked against its transcript line with these values in
// code, so a model that converts "nau lakh crore" into the wrong figure is caught.

export interface ParsedNumber {
  // The value: "nau lakh crore" is 9,00,000 crore, that is 9 × 10^12
  value: number;
  // true for a percentage ("4.7%", "4.7 percent", "4.7 प्रतिशत")
  percent: boolean;
  // The words as written, and where they are in the text
  text: string;
  start: number;
  end: number;
}

// Each written form, lower case, NFC
const WORDS: Record<string, number> = {};
const add = (value: number, ...forms: string[]) => forms.forEach((f) => (WORDS[f.normalize("NFC").toLowerCase()] = value));

// Hindi in Latin letters (common spellings)
add(1, "ek");
add(2, "do");
add(3, "teen", "tin");
add(4, "char", "chaar");
add(5, "paanch", "panch", "paach");
add(6, "chhe", "chhah", "chheh", "chah");
add(7, "saat");
add(8, "aath", "aat");
add(9, "nau", "nao");
add(10, "das");
add(11, "gyarah", "gyaarah", "gyara");
add(12, "barah", "baarah", "bara");
add(13, "terah", "tera");
add(14, "chaudah", "chaudha");
add(15, "pandrah", "pandrah", "pandra");
add(16, "solah", "sola");
add(17, "satrah", "sattrah", "satra", "sattra");
add(18, "atharah", "athaarah", "athara");
add(19, "unnis", "unees", "unnees");
add(20, "bees", "bis");
add(25, "pachchis", "pachees");
add(30, "tees");
add(40, "chalis", "chaalis", "chalees");
add(50, "pachas", "pachaas");
add(60, "saath");
add(70, "sattar");
add(80, "assi", "assee");
add(90, "nabbe", "nabbay");
// Hindi in Devanagari
add(1, "एक");
add(2, "दो");
add(3, "तीन");
add(4, "चार");
add(5, "पांच", "पाँच");
add(6, "छह", "छः", "छे");
add(7, "सात");
add(8, "आठ");
add(9, "नौ");
add(10, "दस");
add(11, "ग्यारह");
add(12, "बारह");
add(13, "तेरह");
add(14, "चौदह");
add(15, "पंद्रह", "पन्द्रह");
add(16, "सोलह");
add(17, "सत्रह");
add(18, "अठारह");
add(19, "उन्नीस");
add(20, "बीस");
add(25, "पच्चीस");
add(30, "तीस");
add(40, "चालीस");
add(50, "पचास");
add(60, "साठ");
add(70, "सत्तर");
add(80, "अस्सी");
add(90, "नब्बे");
// Urdu script (Whisper sometimes writes Hindi speech this way)
add(1, "ایک");
add(2, "دو");
add(3, "تین");
add(4, "چار");
add(5, "پانچ");
add(6, "چھ");
add(7, "سات");
add(8, "آٹھ");
add(9, "نو");
add(10, "دس");
add(15, "پندرہ");
add(17, "سترہ");
add(20, "بیس");
add(50, "پچاس");
// English
add(1, "one");
add(2, "two");
add(3, "three");
add(4, "four");
add(5, "five");
add(6, "six");
add(7, "seven");
add(8, "eight");
add(9, "nine");
add(10, "ten");
add(11, "eleven");
add(12, "twelve");
add(15, "fifteen");
add(17, "seventeen");
add(20, "twenty");
add(30, "thirty");
add(40, "forty");
add(50, "fifty");
add(60, "sixty");
add(70, "seventy");
add(80, "eighty");
add(90, "ninety");

// Units: a hundred multiplies the small number before it; the others start a new group
const UNITS: Record<string, number> = {};
const unit = (value: number, ...forms: string[]) => forms.forEach((f) => (UNITS[f.normalize("NFC").toLowerCase()] = value));
unit(100, "sau", "सौ", "سو", "hundred");
unit(1_000, "hazaar", "hazar", "hajar", "hazaar", "हज़ार", "हजार", "ہزار", "thousand");
unit(100_000, "lakh", "lac", "lakhs", "lacs", "लाख", "لاکھ");
// Million, billion and trillion in English, Devanagari and Urdu: 1 million is 10 lakh, 1 billion
// is 100 crore and 1 trillion is 1 lakh crore
unit(1_000_000, "million", "millions", "mn", "मिलियन", "ملین");
unit(10_000_000, "crore", "crores", "karod", "karor", "करोड़", "करोड", "کروڑ");
unit(1_000_000_000, "arab", "अरब", "ارب", "billion", "billions", "bn", "बिलियन", "بلین", "بلئین");
unit(1_000_000_000_000, "trillion", "trillions", "ट्रिलियन", "ٹریلین");

const PERCENT_WORDS = new Set(["percent", "pratishat", "प्रतिशत", "फीसदी", "फ़ीसदी", "فیصد"].map((w) => w.normalize("NFC")));

// Devanagari and Arabic-Indic digits as ASCII
function asciiDigits(text: string): string {
  return text
    .replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x0966))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

type Token = { kind: "number" | "unit" | "percent" | "other"; value: number; text: string; start: number; end: number };

// Words (letters and marks), digit runs (with commas and one decimal point) and % signs
const TOKEN = /(\d[\d,]*(?:\.\d+)?)|(%)|([\p{L}\p{M}]+)/gu;

function tokenize(text: string): Token[] {
  // "per cent" is one percent word; written as "percent " it keeps every position in the text
  const normalized = asciiDigits(text.normalize("NFC")).replace(/\bper cent\b/gi, "percent ");
  const tokens: Token[] = [];
  for (const m of normalized.matchAll(TOKEN)) {
    const start = m.index ?? 0;
    const end = start + m[0].length;
    if (m[1]) {
      // Commas group digits; a trailing comma is punctuation
      const digits = m[1].replace(/,+$/, "");
      const value = Number(digits.replace(/,/g, ""));
      tokens.push({ kind: Number.isFinite(value) ? "number" : "other", value, text: digits, start, end: start + digits.length });
    } else if (m[2]) {
      tokens.push({ kind: "percent", value: 0, text: "%", start, end });
    } else {
      const word = m[3].toLowerCase();
      if (word in WORDS) tokens.push({ kind: "number", value: WORDS[word], text: m[3], start, end });
      else if (word in UNITS) tokens.push({ kind: "unit", value: UNITS[word], text: m[3], start, end });
      else if (PERCENT_WORDS.has(word)) tokens.push({ kind: "percent", value: 0, text: m[3], start, end });
      else tokens.push({ kind: "other", value: 0, text: m[3], start, end });
    }
  }
  return tokens;
}

// A gap between two tokens of one number: spaces, "-" or "and"/"aur"/"और" is not allowed (it joins two numbers)
const JOINS = /^[\s-]*$/;

/**
 * Every number in `text` with its value, in order. Number words and units next to each other are
 * one number: "nau lakh crore" is 9 × 10^5 × 10^7, "das hazaar paanch sau" is 10,500, "2 lakh 50
 * hazaar" is 2,50,000. A unit after a larger one multiplies everything before it ("lakh crore");
 * after a smaller one it adds a group. "%" or a percent word after a number marks it a percentage.
 */
export function parseNumbers(text: string): ParsedNumber[] {
  const source = asciiDigits(text.normalize("NFC"));
  const tokens = tokenize(text);
  const out: ParsedNumber[] = [];
  let i = 0;
  while (i < tokens.length) {
    if (tokens[i].kind !== "number" && tokens[i].kind !== "unit") {
      i++;
      continue;
    }
    let total = 0;
    let group = 0;
    let lastUnit = 0;
    let sawNumber = false;
    // Number words alone ("do", "one", "bees") are too often ordinary words: they count only
    // with a unit or a percent sign after them; digits always count
    let sawDigits = false;
    const first = i;
    let last = i;
    while (i < tokens.length && (tokens[i].kind === "number" || tokens[i].kind === "unit")) {
      if (i > first && !JOINS.test(source.slice(tokens[i - 1].end, tokens[i].start))) break;
      const t = tokens[i];
      if (t.kind === "number") {
        // A number right after another small number starts a new number ("2019 17 hazaar")
        if (sawNumber && group > 0 && lastUnit === 0 && t.value >= 1 && group >= 10 && t.value >= 10) break;
        // After a unit, a number belongs to this one only when a smaller unit follows it
        // ("2 lakh 50 hazaar"); otherwise it starts a new number ("90,000 crore 2019")
        if (lastUnit > 0) {
          const next = tokens[i + 1];
          const joins = next && next.kind === "unit" && next.value < lastUnit && JOINS.test(source.slice(t.end, next.start));
          if (!joins) break;
        }
        group += t.value;
        sawNumber = true;
        if (/\d/.test(t.text)) sawDigits = true;
      } else if (t.value === 100) {
        group = (group || 1) * 100;
      } else if (lastUnit > 0 && t.value > lastUnit) {
        total = (total + group) * t.value;
        group = 0;
        lastUnit = t.value;
      } else {
        total += (group || 1) * t.value;
        group = 0;
        lastUnit = t.value;
      }
      last = i;
      i++;
    }
    const value = total + group;
    const percent = i < tokens.length && tokens[i].kind === "percent" && JOINS.test(source.slice(tokens[last].end, tokens[i].start));
    if (percent) i++;
    // A unit with no number before it ("crores of people") is not a figure
    if (!sawNumber) continue;
    if (!sawDigits && lastUnit === 0 && !percent) continue;
    out.push({ value, percent, text: source.slice(tokens[first].start, tokens[last].end), start: tokens[first].start, end: tokens[last].end });
  }
  return out;
}

/** A whole number in Indian grouping: 900000 as "9,00,000" */
export function indianDigits(n: number): string {
  const [whole, fraction] = String(n).split(".");
  const last3 = whole.slice(-3);
  const rest = whole.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return (rest ? `${rest},${last3}` : last3) + (fraction ? `.${fraction}` : "");
}

/**
 * The ways a value is written in Indian reporting, for a search query: 9 × 10^12 as
 * "9 lakh crore" and "9,00,000 crore"; 1.7 × 10^11 as "17 hazaar crore", "17,000 crore". Values
 * under a lakh come back as the digits alone.
 */
export function numberForms(value: number): string[] {
  const round = (n: number) => Number(n.toFixed(2));
  if (value >= 10_000_000) {
    const crore = value / 10_000_000;
    const forms = [`${indianDigits(round(crore))} crore`];
    if (crore >= 100_000) forms.unshift(`${round(crore / 100_000)} lakh crore`);
    else if (crore >= 1_000) forms.unshift(`${round(crore / 1_000)} hazaar crore`);
    return forms;
  }
  if (value >= 100_000) return [`${round(value / 100_000)} lakh`, indianDigits(round(value))];
  return [indianDigits(round(value))];
}

/** Whether two parsed numbers are the same figure (a percentage only matches a percentage) */
export function sameNumber(a: ParsedNumber, b: ParsedNumber): boolean {
  if (a.percent !== b.percent) return false;
  const tolerance = Math.max(Math.abs(a.value), Math.abs(b.value)) * 0.005;
  return Math.abs(a.value - b.value) <= tolerance;
}

/**
 * The numbers in a claim that its transcript line does not hold (a year: that the whole
 * transcript does not hold), and the line's numbers, years aside, that the claim does not use.
 * An empty first list means every number in the claim was said.
 */
// A plain year (1900 to 2100, digits, no unit): a date, which a claim may take from an earlier line
const isYear = (n: ParsedNumber) => !n.percent && Number.isInteger(n.value) && n.value >= 1900 && n.value <= 2100 && /^\d{4}$/.test(n.text);

export function compareNumbers(claim: string, line: string, transcript: string = line): { unsaid: ParsedNumber[]; unused: ParsedNumber[] } {
  const claimNumbers = parseNumbers(claim);
  const lineNumbers = parseNumbers(line);
  const transcriptNumbers = parseNumbers(transcript);
  // A year is checked against the whole transcript, every other number against the claim's line
  const said = (c: ParsedNumber) => (isYear(c) ? transcriptNumbers : lineNumbers).some((l) => sameNumber(c, l));
  const unsaid = claimNumbers.filter((c) => !said(c));
  const unused = lineNumbers.filter((l) => !isYear(l) && !claimNumbers.some((c) => sameNumber(c, l)));
  return { unsaid, unused };
}

// A claim's figure and a source's are the same when they differ by at most this share of the larger
export const FIGURE_TOLERANCE = 0.05;

// A figure worth matching: not a plain year, and a percentage or at least 1,000 (a small bare
// number such as "15" turns up in almost any text)
const isFigure = (n: ParsedNumber) => !isYear(n) && (n.percent || Math.abs(n.value) >= 1000);

/**
 * The first figure in `claim` that `source` also gives, within `tolerance` of each other
 * (a percentage only matches a percentage), with the source's figure; null when none does.
 * Indian units count: "17,000 crore" matches "Rs. 16,949.75 crore".
 */
export function matchingFigure(claim: string, source: string, tolerance: number = FIGURE_TOLERANCE): { claim: ParsedNumber; source: ParsedNumber } | null {
  const sourceFigures = parseNumbers(source).filter(isFigure);
  for (const c of parseNumbers(claim).filter(isFigure)) {
    const match = sourceFigures.find((f) => f.percent === c.percent && Math.abs(f.value - c.value) <= tolerance * Math.max(Math.abs(f.value), Math.abs(c.value)));
    if (match) return { claim: c, source: match };
  }
  return null;
}

// How close a screen figure must come to the claim's figure scaled by a power of ten to be taken
// as the figure the speaker said: within FIGURE_TOLERANCE, or within MISHEARD_TOLERANCE when both
// start with the same digit (a speaker rounds 4.38 to "4"; 3.6 is not "4")
const MISHEARD_TOLERANCE = 0.1;
const leadingDigit = (value: number) => Number(Math.abs(value).toExponential().charAt(0));

/**
 * A claim figure that the text on screen at the same moment suggests was misheard: the screen
 * gives no figure within FIGURE_TOLERANCE of it, but gives one close to it times a power of ten
 * (see MISHEARD_TOLERANCE) (a unit heard wrong: "4 lakh crore" taken as "4,000,000 crore" while the
 * screen shows "Rs 4.38 trillion"). Returns the claim's figure and the screen's, or null.
 */
export function screenFigureConflict(claim: string, screen: string): { claim: ParsedNumber; screen: ParsedNumber } | null {
  const shown = parseNumbers(screen).filter(isFigure);
  if (shown.length === 0) return null;
  for (const c of parseNumbers(claim).filter(isFigure)) {
    const close = (a: number, b: number, share: number) => Math.abs(a - b) <= share * Math.max(Math.abs(a), Math.abs(b));
    if (shown.some((f) => f.percent === c.percent && close(f.value, c.value, FIGURE_TOLERANCE))) continue;
    for (const f of shown.filter((x) => x.percent === c.percent)) {
      for (let k = -6; k <= 6; k++) {
        if (k === 0) continue;
        const scaled = c.value * 10 ** k;
        if (close(f.value, scaled, FIGURE_TOLERANCE) || (leadingDigit(f.value) === leadingDigit(scaled) && close(f.value, scaled, MISHEARD_TOLERANCE))) return { claim: c, screen: f };
      }
    }
  }
  return null;
}

// ------------------------------------------------------------------------------
// A claim's key figures, and whether a text gives them
// ------------------------------------------------------------------------------

// Currency words after a number, and signs before it, each with the currency it names
const CURRENCY_AFTER: Record<string, string> = {
  paise: "paise", paisa: "paise", पैसे: "paise", पैसा: "paise", پیسے: "paise",
  rupees: "rupees", rupee: "rupees", rs: "rupees", inr: "rupees", रुपये: "rupees", रुपए: "rupees", रुपया: "rupees", روپے: "rupees",
  dollars: "dollars", dollar: "dollars", usd: "dollars", डॉलर: "dollars", ڈالر: "dollars",
};
const CURRENCY_BEFORE: Array<[RegExp, string]> = [
  [/(?:₹|\brs\.?|\binr)\s*$/i, "rupees"],
  [/(?:\$|\busd|\bus\$)\s*$/i, "dollars"],
];
// The multiplier units: a figure written with one is large enough to compare by value alone
const MULTIPLIER = /(hazaar|hazar|hajar|thousand|lakh|lac|million|mn|crore|karod|karor|arab|billion|bn|trillion|हज़ार|हजार|लाख|करोड़|करोड|अरब|मिलियन|बिलियन|ट्रिलियन|ہزار|لاکھ|کروڑ|ارب|ملین|بلین|ٹریلین)/i;

export interface KeyFigure {
  figure: ParsedNumber;
  // The currency it is in ("paise", "rupees", "dollars"); null for a percentage or an amount
  // with a multiplier unit, which are compared by value
  currency: string | null;
}

/**
 * The key figures of a text: percentages, amounts with a multiplier unit ("17,000 crore",
 * "4.38 trillion") and amounts in a currency ("99 paise", "₹500", "$2"), of any size. A bare
 * number (a year, a count) is not one.
 */
export function keyFigures(text: string): KeyFigure[] {
  const plain = text.normalize("NFC");
  const out: KeyFigure[] = [];
  for (const n of parseNumbers(text)) {
    const after = plain.slice(n.end).match(/^\s*([\p{L}\p{M}]+)/u)?.[1]?.toLowerCase() ?? "";
    const before = plain.slice(Math.max(0, n.start - 6), n.start);
    const currency = CURRENCY_AFTER[after] ?? CURRENCY_BEFORE.find(([re]) => re.test(before))?.[1] ?? null;
    if (n.percent || MULTIPLIER.test(n.text)) out.push({ figure: n, currency: n.percent ? null : currency && !MULTIPLIER.test(n.text) ? currency : null });
    else if (currency) out.push({ figure: n, currency });
  }
  return out;
}

/**
 * Whether `text` gives `key` within FIGURE_TOLERANCE: a percentage as a percentage, an amount in
 * a currency as an amount in the same currency, any other key figure by value.
 */
export function textHasFigure(key: KeyFigure, text: string): boolean {
  const near = (n: ParsedNumber) => n.percent === key.figure.percent && Math.abs(n.value - key.figure.value) <= FIGURE_TOLERANCE * Math.max(Math.abs(n.value), Math.abs(key.figure.value));
  if (key.currency) return keyFigures(text).some((k) => k.currency === key.currency && near(k.figure));
  return parseNumbers(text).some(near);
}

export interface NumberCheck {
  // "ok": every number in the claim was said in its line. "fixed": each number the speaker did
  // not say was swapped for the one the line holds. "line": they could not be paired, so the
  // claim is the transcript line itself.
  status: "ok" | "fixed" | "line";
  // The numbers as the line and as the model's claim had them
  said: string[];
  picked: string[];
}

/**
 * A picked claim with its numbers checked against its transcript line (see compareNumbers).
 * When the claim has numbers the line does not, and the line has as many it does not use, each
 * is replaced, in order, by the spoken words with their value: `"nau lakh crore" (9 lakh crore
 * = 9,00,000 crore)`. When they cannot be paired, the claim becomes the line itself.
 */
export function checkClaimNumbers(claim: string, line: string, transcript: string = line): { claim: string; check: NumberCheck } {
  const { unsaid, unused } = compareNumbers(claim, line, transcript);
  const describe = (list: ParsedNumber[]) => list.map((n) => `${n.text}${n.percent ? "%" : ""} (${numberForms(n.value).join(" = ")})`);
  if (unsaid.length === 0) return { claim, check: { status: "ok", said: [], picked: [] } };
  const check = { said: describe(unused), picked: describe(unsaid) };
  if (unused.length !== unsaid.length) return { claim: line, check: { status: "line", ...check } };
  // The claim was parsed after asciiDigits, which keeps every position, so the spans fit it
  let fixed = claim;
  for (let k = unsaid.length - 1; k >= 0; k--) {
    const wrong = unsaid[k];
    const spoken = unused[k];
    const forms = spoken.percent ? [`${spoken.value}%`] : numberForms(spoken.value);
    fixed = `${fixed.slice(0, wrong.start)}"${spoken.text}" (${forms.join(" = ")})${fixed.slice(wrong.end)}`;
  }
  return { claim: fixed, check: { status: "fixed", ...check } };
}

const INDIAN_UNIT_WORD = /lakh|lac|crore|karod|karor|hazaa?r|hajar|arab|लाख|करोड|हज़ार|हजार|अरब|لاکھ|کروڑ|ہزار|ارب/i;

/**
 * A search query with the claim's amounts written both ways Indian reporting writes them: a
 * number in the query the speaker did not say is taken out, and each amount of a lakh or more
 * in `amounts` is added in every form (see numberForms) the query does not have yet.
 */
export function queryWithNumbers(query: string, line: string, amounts: ParsedNumber[], maxChars: number): string {
  const said = parseNumbers(line);
  let out = query;
  // Only amounts (a lakh or more) the speaker did not say are taken out; years and small numbers stay
  for (const n of parseNumbers(query).reverse()) {
    if (!n.percent && n.value >= 100_000 && !said.some((s) => sameNumber(s, n))) out = `${out.slice(0, n.start)}${out.slice(n.end)}`;
  }
  out = out.replace(/\s+/g, " ").trim();
  for (const amount of amounts) {
    // Only an amount the speaker put in Indian units is written the Indian ways
    if (amount.percent || amount.value < 100_000 || !INDIAN_UNIT_WORD.test(amount.text)) continue;
    for (const form of numberForms(amount.value)) {
      if (!out.includes(form) && out.length + form.length + 1 <= maxChars) out = `${out} ${form}`;
    }
  }
  return out;
}
