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
  assert.deepEqual(missingLoadedWords(claim, ["The council deleted 400 names from the roll."]), ["fake"]);
  // Another form of the same kind, in either language, counts
  assert.deepEqual(missingLoadedWords(claim, ["Officials said the names were bogus."]), []);
  assert.deepEqual(missingLoadedWords(claim, ["अधिकारियों ने कहा कि नाम फ़र्ज़ी थे"]), []);
  // A word of another kind does not
  assert.deepEqual(missingLoadedWords(claim, ["The deletion was illegal, a court said."]), ["fake"]);
  // No loaded word in the claim: nothing is missing
  assert.deepEqual(missingLoadedWords(["The council deleted 400 names."], []), []);
  assert.deepEqual(missingLoadedWords(["A deliberate and illegal scam."], ["It was illegal."]), ["deliberate", "a scam"]);
});

test("the reason names the words no source supports", () => {
  assert.equal(loadedWordsReason(["fake"]), "Sources confirm part of this, but not that it was fake.");
  assert.equal(loadedWordsReason(["deliberate", "a scam"]), "Sources confirm part of this, but not that it was deliberate or a scam.");
  assert.equal(loadedWordsReason(["fake"], true), "स्रोत इसके एक हिस्से की पुष्टि करते हैं, लेकिन यह नहीं कि यह फर्जी था।");
});
