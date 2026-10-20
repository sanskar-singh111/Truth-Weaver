// Tests for reading Indian numbers in claims and transcripts. Run with: npm test
// The sentences are made up for these tests.

import { test } from "node:test";
import assert from "node:assert/strict";
import { compareNumbers, indianDigits, numberForms, parseNumbers, matchingFigure, FIGURE_TOLERANCE } from "./indianNumbers";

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
