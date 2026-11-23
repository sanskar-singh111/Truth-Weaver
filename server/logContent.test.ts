// Tests for what the log may quote from a user's post or media. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { describeClaimText, describeNotesContent, describeTextLines, quotedOrLength } from "./logContent";

// Made-up words that must never reach a production log line
const SECRET_WORDS = ["Zebrafinch", "Quillmoor", "Ravelstone", "Tamberlyn", "Oskwood", "Fennimore", "Brackwater"];

function assertNoWords(line: string) {
  for (const word of SECRET_WORDS) assert.equal(line.includes(word), false, `"${word}" leaked into: ${line}`);
}

const notes = {
  subject: "Zebrafinch announces a merger",
  names: ["Quillmoor", "Ravelstone"],
  dates: ["12 March"],
  place: "Tamberlyn",
  other_text: ["Oskwood Daily"],
  objects: ["podium", "flag"],
  oddities: [],
  claim_frames: [{ id: "c1", headline: "Fennimore wins", outlet: "Brackwater News", date: null, slide_text: null }],
};

test("in production a text is shown only by its length", () => {
  const line = quotedOrLength("Zebrafinch said Quillmoor lied", 60, false);
  assert.equal(line, "(30 chars)");
  assertNoWords(line);
});

test("in development a text is quoted and cut", () => {
  assert.equal(quotedOrLength("Zebrafinch   said\nso", 60, true), '"Zebrafinch said so"');
  assert.equal(quotedOrLength("a".repeat(70), 60, true), `"${"a".repeat(60)}..."`);
});

test("lines read in an image: a total length in production, every line in development", () => {
  const lines = [
    { role: "author", text: "Zebrafinch" },
    { role: "post_text", text: "Quillmoor closed the bridge" },
  ];
  const prod = describeTextLines(lines, false);
  assert.equal(prod, "37 chars in all");
  assertNoWords(prod);
  const dev = describeTextLines(lines, true);
  assert.match(dev, /\[0\] author "Zebrafinch" \| \[1\] post_text "Quillmoor closed the bridge"/);
});

test("visual notes: counts only in production", () => {
  const prod = describeNotesContent(notes, false);
  assertNoWords(prod);
  assert.equal(prod.includes("podium"), false);
  assert.equal(prod, "subject: yes | names: 2 | dates: 1 | place: yes | other text: 1 | objects: 2 | oddities: 0 | claim frames: 1");
});

test("visual notes: every field in development", () => {
  const dev = describeNotesContent(notes, true);
  for (const word of SECRET_WORDS) assert.ok(dev.includes(word), `"${word}" missing from: ${dev}`);
});

test("empty visual notes say none or zero", () => {
  const empty = { subject: null, names: [], dates: [], place: null, other_text: [], objects: [], oddities: null, claim_frames: [] };
  assert.equal(describeNotesContent(empty, false), "subject: no | names: 0 | dates: 0 | place: no | other text: 0 | objects: 0 | oddities: 0");
  assert.match(describeNotesContent(empty, true), /^subject: none \| names: none/);
});

test("a picked claim is its length in production", () => {
  assert.equal(describeClaimText("Ravelstone raised taxes", false), "(23 chars)");
  assert.equal(describeClaimText("Ravelstone raised taxes", true), '"Ravelstone raised taxes"');
});
