// Tests for the loaded-words rule. Run with: npm test
// The places and events are made up.

import { test } from "node:test";
import assert from "node:assert/strict";
import { loadedWordsIn, loadedWordsReason, missingLoadedWords } from "./loadedWords";

test("loaded words are found in English and Hindi, as whole words", () => {
  assert.deepEqual(loadedWordsIn("The software generated fake forms."), ["fake"]);
  assert.deepEqual(loadedWordsIn("सॉफ्टवेयर ने फर्जी फॉर्म बनाए"), ["fake"]);
  assert.deepEqual(loadedWordsIn("The vote was rigged in a deliberate conspiracy."), ["deliberate", "a conspiracy", "rigged"]);
  assert.deepEqual(loadedWordsIn("पुल निर्माण में घोटाला हुआ, जानबूझकर देरी की गई"), ["deliberate", "a scam"]);
  assert.deepEqual(loadedWordsIn("The company carried out an unlawful demolition."), ["illegal"]);
  assert.deepEqual(loadedWordsIn("Fraudulent bills were paid."), ["fraud"]);
  // Not inside other words, and nothing in a plain report
  assert.deepEqual(loadedWordsIn("The scampi festival on the oil rig drew a crowd."), []);
  assert.deepEqual(loadedWordsIn("The council deleted 400 names from the roll."), []);
});

test("a loaded word is missing unless a source uses a word of the same kind", () => {
  const claim = ["The council deleted fake names from the roll.", "परिषद ने फर्जी नाम हटाए"];
  const text = (t: string) => ({ text: t, title: "Council roll report" });
  assert.deepEqual(missingLoadedWords(claim, [text("The council deleted 400 names from the roll.")]), ["fake"]);
  // Another form of the same kind, in either language, counts
  assert.deepEqual(missingLoadedWords(claim, [text("Officials said the names were bogus.")]), []);
  assert.deepEqual(missingLoadedWords(claim, [text("अधिकारियों ने कहा कि नाम फ़र्ज़ी थे")]), []);
  // A word of another kind does not
  assert.deepEqual(missingLoadedWords(claim, [text("The deletion was illegal, a court said.")]), ["fake"]);
  // No loaded word in the claim: nothing is missing
  assert.deepEqual(missingLoadedWords(["The council deleted 400 names."], []), []);
  assert.deepEqual(missingLoadedWords(["A deliberate and illegal scam."], [{ text: "It was illegal." }]), ["deliberate", "a scam"]);
});

test("the reason names the words no source supports", () => {
  assert.equal(loadedWordsReason(["fake"]), "Sources confirm part of this, but not that it was fake.");
  assert.equal(loadedWordsReason(["deliberate", "a scam"]), "Sources confirm part of this, but not that it was deliberate or a scam.");
  assert.equal(loadedWordsReason(["fake"], true), "स्रोत इसके एक हिस्से की पुष्टि करते हैं, लेकिन यह नहीं कि यह फर्जी था।");
});

test("a source whose headline denies something does not count as stating a loaded word", () => {
  const claim = ["The council's software generated fake deletion forms."];
  const denial = { title: "'Fake news': council rejects claim that software made deletion forms", text: "The council called the report fake news and said every form was checked." };
  assert.deepEqual(missingLoadedWords(claim, [denial]), ["fake"]);
  // The same words in a report that does not deny anything count
  const report = { title: "Council software made deletion forms, records show", text: "Officials said the forms were fake and withdrew them." };
  assert.deepEqual(missingLoadedWords(claim, [denial, report]), []);
  // Only the text the model saw counts, not the headline
  assert.deepEqual(missingLoadedWords(claim, [{ title: "Fake forms found in council records", text: "The council withdrew 400 forms." }]), ["fake"]);
});

import { attributedWordsCheck, attributionIn, describeAttributedWords, type AttributionSource } from "./loadedWords";
import { attributionTied, namesSpeaker } from "./evidenceRule";

test("an attribution's subject and the loaded words after its verb", () => {
  assert.deepEqual(attributionIn("RVP leaders alleged that the arrests at the rally were illegal."), { subject: "RVP leaders", name: "RVP", verb: "alleged", words: ["illegal"] });
  assert.deepEqual(attributionIn("On Monday, the Harbour Workers Union said the sale was a scam."), { subject: "the Harbour Workers Union", name: "Harbour Workers Union", verb: "said", words: ["a scam"] });
  assert.equal(attributionIn("Members of the Riverton council have claimed the vote was rigged.")?.name, "Riverton council");
  assert.equal(attributionIn("Asha Verma accused the board of fraud.")?.name, "Asha Verma");
  // A loaded word before the verb is not inside the attribution, and a plain claim has none
  assert.equal(attributionIn("The illegal arrests, police said, were made at night."), null);
  assert.equal(attributionIn("The detentions were illegal."), null);
  // A subject that names no one
  assert.equal(attributionIn("The claim that the vote was rigged spread fast."), null);
});

const src = (number: number, text: string, extra: Partial<AttributionSource> = {}): AttributionSource => ({
  number,
  text,
  title: "Arrests at the rally",
  source_type: "news",
  url: `https://news.example/${number}`,
  ...extra,
});
const check = (claim: string, cited: AttributionSource[], given: AttributionSource[] = cited) =>
  attributedWordsCheck(claim, ["illegal"], cited, given, attributionTied, namesSpeaker);
const CLAIM = "RVP leaders alleged that the arrests at the rally were illegal.";

test("an attributed loaded word is exempt when a source reports the subject using it", () => {
  const reporting = src(1, "Police held 300 people. RVP leaders called the arrests illegal and vowed to go to court.");
  const result = check(CLAIM, [reporting]);
  assert.deepEqual(result?.exempt, ["illegal"]);
  assert.equal(result?.tied_by, 1);
  assert.deepEqual(result?.reported_by, { illegal: 1 });
  assert.match(describeAttributedWords(result!), /tied by \[1\]; "illegal" reported in \[1\]\. The rule does not apply to illegal\./);
  // A close synonym counts, and the report may come from an uncited source the model was given
  const tie = src(1, "RVP leaders were among 300 people held at the rally.");
  const synonym = src(2, "The RVP said the arrests were illegitimate.");
  assert.deepEqual(check(CLAIM, [tie], [tie, synonym])?.exempt, ["illegal"]);
});

test("otherwise the loaded-words rule applies as usual", () => {
  // No source reports the subject using the word
  const noWord = src(1, "RVP leaders said police held 300 people at the rally.");
  assert.deepEqual(check(CLAIM, [noWord])?.exempt, []);
  assert.match(describeAttributedWords(check(CLAIM, [noWord])!), /in no source sentence naming RVP\. The rule applies as usual\./);
  // The word is there, but not in a sentence naming the subject
  const elsewhere = src(1, "RVP leaders spoke to reporters. A court later heard a case about illegal parking.");
  assert.deepEqual(check(CLAIM, [elsewhere])?.exempt, []);
  // No cited source ties the attribution: the reporting one is social media and not cited
  const social = src(2, "RVP leaders called the arrests illegal.", { source_type: "social media", url: "https://x.com/someone/status/1" });
  const unrelated = src(1, "Police held 300 people at the rally.");
  assert.deepEqual(check(CLAIM, [unrelated], [unrelated, social])?.exempt, []);
  // A headline that denies something does not report the subject using the word
  const denial = src(1, "RVP leaders called the arrests illegal.", { title: "Police reject claims of illegal arrests" });
  assert.deepEqual(check(CLAIM, [denial])?.exempt, []);
  // A claim with no attribution, or a missing word outside it: no check
  assert.equal(check("The arrests at the rally were illegal.", [src(1, "RVP leaders called the arrests illegal.")]), null);
  assert.equal(attributedWordsCheck(CLAIM, ["fake"], [], [], attributionTied, namesSpeaker), null);
});
