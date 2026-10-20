// Tests for reading Indian numbers in claims and transcripts. Run with: npm test
// The sentences are made up for these tests.

import { test } from "node:test";
import assert from "node:assert/strict";
import { compareNumbers, indianDigits, numberForms, parseNumbers, matchingFigure, FIGURE_TOLERANCE, screenFigureConflict, keyFigures, textHasFigure } from "./indianNumbers";

const values = (text: string) => parseNumbers(text).map((n) => (n.percent ? `${n.value}%` : n.value));

test('"nau lakh crore" is 9,00,000 crore, in Latin, Devanagari and Urdu script and in digits', () => {
  const nineLakhCrore = 9 * 1e5 * 1e7;
  assert.deepEqual(values("the state got nau lakh crore"), [nineLakhCrore]);
  assert.deepEqual(values("राज्य को नौ लाख करोड़ मिले"), [nineLakhCrore]);
  assert.deepEqual(values("ریاست کو نو لاکھ کروڑ ملے"), [nineLakhCrore]);
  assert.deepEqual(values("9 lakh crore"), [nineLakhCrore]);
  assert.deepEqual(values("9,00,000 crore"), [nineLakhCrore]);
  assert.equal(numberForms(nineLakhCrore).join(" | "), "9 lakh crore | 9,00,000 crore");
});

test("hazaar, lakh, crore and arab, with number words, compounds and decimals", () => {
  assert.deepEqual(values("17 hazaar crore"), [1.7e11]);
  assert.deepEqual(values("sattrah hazaar crore"), [1.7e11]);
  assert.deepEqual(values("17,000 crore"), [1.7e11]);
  assert.deepEqual(values("das hazaar paanch sau"), [10_500]);
  assert.deepEqual(values("2 lakh 50 hazaar"), [250_000]);
  assert.deepEqual(values("दो अरब"), [2e9]);
  assert.ok(Math.abs(parseNumbers("8,59,196.43 crore")[0].value - 8_59_196.43e7) < 1);
  assert.deepEqual(values("१०० करोड़ लोग"), [1e9]);
  assert.deepEqual(values("grew 4.7% a year, or 4.69 प्रतिशत"), ["4.7%", "4.69%"]);
});

test("ordinary words and lone units are not numbers; separate numbers stay separate", () => {
  assert.deepEqual(values("they do the work and bees make honey"), []);
  assert.deepEqual(values("crores of people saw it"), []);
  assert.deepEqual(values("one of the reasons"), []);
  assert.deepEqual(values("since 2019, 17 hazaar crore"), [2019, 1.7e11]);
  assert.deepEqual(values("90,000 crore 2019"), [9e11, 2019]);
  assert.deepEqual(values("9 crore 50 lakh"), [9.5e7]);
});

test("indianDigits groups in twos after the first three", () => {
  assert.equal(indianDigits(900000), "9,00,000");
  assert.equal(indianDigits(17000), "17,000");
  assert.equal(indianDigits(123), "123");
  assert.equal(indianDigits(8_59_196.43), "8,59,196.43");
  assert.deepEqual(numberForms(1.7e11), ["17 hazaar crore", "17,000 crore"]);
  assert.deepEqual(numberForms(2019), ["2,019"]);
});

test("compareNumbers finds a claim's number the speaker did not say", () => {
  const line = "isi samay mein us rajya ne nau lakh crore attract kiya";
  const wrong = compareNumbers("The state attracted 90,000 crore rupees in the same period", line);
  assert.deepEqual(wrong.unsaid.map((n) => n.value), [9e11]);
  assert.deepEqual(wrong.unused.map((n) => n.value), [9e12]);
  const right = compareNumbers("The state attracted 9 lakh crore rupees in the same period", line);
  assert.deepEqual(right.unsaid, []);
  // A percentage only matches a percentage, within rounding
  assert.deepEqual(compareNumbers("grew 4.7% a year", "growth of 4.69 percent").unsaid, []);
  assert.equal(compareNumbers("grew 4.7 times", "growth of 4.7 percent").unsaid.length, 1);
});

test("a claim's figure matches a source's within 5%, in Indian units, words or digits", () => {
  // 17,000 crore and Rs. 16,949.75 crore: 0.3% apart
  assert.equal(matchingFigure("The valley drew 17,000 crore in investment.", "Inflows stood at Rs. 16,949.75 crore (US$ 2,137 million).")?.source.text, "16,949.75 crore");
  // Words and lakh crore against digits in Indian commas
  assert.ok(matchingFigure("The budget is chaar lakh crore.", "A ₹4,10,000 crore budget was presented."));
  assert.ok(matchingFigure("The budget is 4.38 lakh crore.", "The budget of ₹4,38,775.29 crore"));
  // Percentages only match percentages
  assert.ok(matchingFigure("Growth was 4.7% a year.", "it grew 4.8% a year"));
  assert.equal(matchingFigure("Growth was 4.7% a year.", "4.7 million people"), null);
});

test("figures more than 5% apart, years and small bare numbers do not match", () => {
  // 17,000 crore against 13,945.50 crore: 18% apart
  assert.equal(matchingFigure("The valley drew 17,000 crore in investment.", "Inflows stood at ₹13,945.50 crore."), null);
  // 4,000,000 crore against 4,38,775 crore: far apart
  assert.equal(matchingFigure("The budget is 4,000,000 crore.", "A ₹4,38,775 crore budget."), null);
  // A year, or a small number with no unit, is not a figure to match
  assert.equal(matchingFigure("It opened in 2019 after 15 years.", "In 2019, 15 people came."), null);
  assert.equal(FIGURE_TOLERANCE, 0.05);
});

test("million, billion and trillion in English, Devanagari and Urdu", () => {
  const value = (text: string) => parseNumbers(text).map((n) => n.value);
  // 1 trillion is 1 lakh crore, 1 billion is 100 crore, 1 million is 10 lakh
  assert.deepEqual(value("a Rs 4.38 trillion budget"), [4.38e12]);
  assert.deepEqual(value("1 trillion"), value("1 lakh crore"));
  assert.deepEqual(value("1 billion"), value("100 crore"));
  assert.deepEqual(value("1 million"), value("10 lakh"));
  assert.deepEqual(value("4.38 ट्रिलियन का बजट"), [4.38e12]);
  assert.deepEqual(value("1.5 बिलियन डॉलर"), [1.5e9]);
  assert.deepEqual(value("3 मिलियन लोग"), [3e6]);
  assert.deepEqual(value("2 ٹریلین"), [2e12]);
  assert.deepEqual(value("$1.2 bn"), [1.2e9]);
  // A unit with no number before it is not a figure
  assert.deepEqual(value("trillions of stars"), []);
});

test("a claim figure the screen suggests was misheard: a unit off by a power of ten", () => {
  // "4,000,000 crore" (40 lakh crore) said over a screen showing 4.38 trillion (4.38 lakh crore)
  const conflict = screenFigureConflict("The valley budget is 4,000,000 crore.", "Minister presents a Rs 4.38 trillion Budget");
  assert.equal(conflict?.claim.text, "4,000,000 crore");
  assert.equal(conflict?.screen.text, "4.38 trillion");
  // The screen agrees with the claim: no conflict
  assert.equal(screenFigureConflict("The valley budget is 4.4 lakh crore.", "a Rs 4.38 trillion Budget"), null);
  // A figure on screen that is not the claim's at any scale: no conflict (3.6 is not a rounded "4")
  assert.equal(screenFigureConflict("The valley budget is 4,000,000 crore.", "Rs 36,000 crore scheme for women"), null);
  // A rounded figure just under the claim's leading digit still counts within 5%
  assert.ok(screenFigureConflict("The valley budget is 4,000,000 crore.", "a Rs 3.9 trillion budget"));
  // No figure on screen, or only a year
  assert.equal(screenFigureConflict("The valley budget is 4,000,000 crore.", "Budget focuses on industry in 2026"), null);
  // Percentages only against percentages
  assert.equal(screenFigureConflict("Growth was 47%.", "Growth 4.7 lakh"), null);
  assert.ok(screenFigureConflict("Growth was 47%.", "Growth: 4.7%"));
});

test("a text's key figures are percentages, amounts with a unit and amounts in a currency, of any size", () => {
  const keys = (text: string) => keyFigures(text).map((k) => [k.figure.value, k.figure.percent, k.currency]);
  assert.deepEqual(keys("Land is offered at 99 paise an acre."), [[99, false, "paise"]]);
  assert.deepEqual(keys("जमीन 99 पैसे में दी जा रही है"), [[99, false, "paise"]]);
  assert.deepEqual(keys("a ₹500 fine and a $2 fee"), [[500, false, "rupees"], [2, false, "dollars"]]);
  assert.deepEqual(keys("The valley drew 17,000 crore."), [[1.7e11, false, null]]);
  assert.deepEqual(keys("It grew 4.7% a year."), [[4.7, true, null]]);
  // Years and counts are not key figures
  assert.deepEqual(keys("Three seats were won in 2019 by 15 people."), []);
});

test("a key figure is found by value, a currency amount only in the same currency", () => {
  const paise = keyFigures("Land is offered at 99 paise an acre.")[0];
  assert.equal(textHasFigure(paise, "Plots go for 99 paise per acre in the scheme."), true);
  assert.equal(textHasFigure(paise, "भूखंड 99 पैसे प्रति एकड़ में"), true);
  // 100 acres is near 99 but not an amount in paise; no figure at all is no match
  assert.equal(textHasFigure(paise, "The scheme covers 100 acres."), false);
  assert.equal(textHasFigure(paise, "The state offers cheaper land near its hubs."), false);
  // An amount with a unit is found by value, in any unit or script
  const crore = keyFigures("The valley drew 17,000 crore.")[0];
  assert.equal(textHasFigure(crore, "Inflows stood at Rs. 16,949.75 crore."), true);
  assert.equal(textHasFigure(crore, "Inflows stood at ₹13,945.50 crore."), false);
  assert.equal(textHasFigure(keyFigures("a 4.4 lakh crore budget")[0], "a Rs 4.38 trillion budget"), true);
  // A percentage only as a percentage
  const pct = keyFigures("It grew 4.7% a year.")[0];
  assert.equal(textHasFigure(pct, "growth of 4.7 per cent"), true);
  assert.equal(textHasFigure(pct, "4.7 million people"), false);
});
