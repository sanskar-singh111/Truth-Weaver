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
