// Tests for how the permanent ask cases are judged, with made-up answers. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import { askCaseResult, citationPasses, readAskCases, type CitationCheck } from "./evalAskCases";

const check = (over: Partial<CitationCheck> = {}): CitationCheck => ({ on_source_page: true, quote_found_in: [], missing_numbers: [], missing_names: [], script: null, ...over });
const answer = (statements: Array<{ fit: string; source: number; check: CitationCheck }>, over = {}) => askCaseResult({ status: 200, refused: null, statements, ...over });

test("a case passes on one direct or related statement whose quote is in its source", () => {
  assert.equal(answer([{ fit: "direct", source: 2, check: check() }]).pass, true);
  assert.equal(answer([{ fit: "related", source: 2, check: check() }]).pass, true);
  const bad = { fit: "direct", source: 1, check: check({ on_source_page: false }) };
  assert.equal(answer([bad, { fit: "related", source: 2, check: check() }]).pass, true);
  assert.equal(answer([bad]).pass, false);
});

test("a case fails with no statement, a refusal or a failed call", () => {
  assert.match(answer([]).why, /no statement/);
  assert.match(answer([], { refused: "off_topic" }).why, /refused as off topic/);
  assert.match(answer([], { status: 503 }).why, /HTTP 503/);
});

test("the citation check wants the cited source, and nothing the quote does not have", () => {
  // The page could not be read: the quote must be in the text the result gives of that source
  assert.equal(citationPasses(2, check({ on_source_page: null, quote_found_in: [2] })), true);
  assert.equal(citationPasses(2, check({ on_source_page: null, quote_found_in: [1] })), false);
  assert.equal(citationPasses(2, check({ on_source_page: null })), false);
  assert.equal(citationPasses(2, check({ missing_numbers: ["40"] })), false);
  assert.equal(citationPasses(2, check({ missing_names: ["Eastvale"] })), false);
  assert.equal(citationPasses(2, check({ script: "statement in Devanagari, quote in Latin" })), false);
});

test("the saved cases can be read, and each names an item of the claim set", () => {
  const read = (name: string) => JSON.parse(fs.readFileSync(new URL(`../eval/${name}`, import.meta.url), "utf8"));
  const claims = read("claims.json");
  const ids = new Set((Array.isArray(claims) ? claims : claims.items).map((i: any) => i.id));
  for (const c of readAskCases(read("ask-cases.json"))) assert.ok(ids.has(c.id), c.id);
  assert.throws(() => readAskCases([]));
  assert.throws(() => readAskCases([{ id: "x1", name: "no question" }]));
});
