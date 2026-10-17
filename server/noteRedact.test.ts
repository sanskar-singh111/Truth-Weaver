// Tests for the personal-details filter on visual notes. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanNoteText, redactNoteText, REMOVED } from "./noteRedact";

test("phone numbers are removed", () => {
  assert.equal(redactNoteText("Call +91 98765 43210 today"), `Call ${REMOVED} today`);
  assert.equal(redactNoteText("Office: 011-2345 6789"), `Office: ${REMOVED}`);
});

test("email addresses are removed", () => {
  assert.equal(redactNoteText("Write to help.desk@example.com for details"), `Write to ${REMOVED} for details`);
});

test("the PIN code at the end of an address is removed", () => {
  const out = redactNoteText("12 Park Street, Sector 4, Lucknow 226001");
  assert.ok(!out.includes("226001"));
  assert.ok(out.endsWith(REMOVED));
  assert.equal(redactNoteText("Main Road, Pune-411001"), `Main Road, Pune-${REMOVED}`);
});

test("ID numbers written in groups are removed", () => {
  assert.equal(redactNoteText("ID 1234 5678 9012"), `ID ${REMOVED}`);
});

test("dates in common formats are kept", () => {
  for (const date of ["17-10-2026", "17/10/2026", "17.10.2026", "2026-10-17"]) {
    assert.equal(redactNoteText(`Dated ${date}.`), `Dated ${date}.`);
  }
});

test("short numbers such as section numbers are kept", () => {
  assert.equal(redactNoteText("Section 152"), "Section 152");
  assert.equal(redactNoteText("u/s 152/148/147"), "u/s 152/148/147");
});

test("a date next to a phone number keeps the date and removes the number", () => {
  assert.equal(redactNoteText("17-10-2026 Ph: 98765 43210"), `17-10-2026 Ph: ${REMOVED}`);
});

test("text is cut after removal, so a long number cannot slip through by being cut short", () => {
  assert.equal(cleanNoteText("Ph 98765 43210", 8), "Ph [remo");
  assert.equal(cleanNoteText("  a   b  ", 100), "a b");
  assert.equal(cleanNoteText("   ", 100), null);
  assert.equal(cleanNoteText(42, 100), null);
});
