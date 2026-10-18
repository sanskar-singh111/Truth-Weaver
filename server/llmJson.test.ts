// Tests for reading a model's verdict JSON. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanLlmJson, readVerdictJson } from "./llmJson";

const verdict = { overall_verdict: { verdict_label: "Contradicted", takeaway: "The bridge is standing [1]." } };

test("reads the JSON whole, from a code fence, or from the outermost braces", () => {
  assert.deepEqual(readVerdictJson(JSON.stringify(verdict)).parsed, verdict);
  assert.deepEqual(readVerdictJson("```json\n" + JSON.stringify(verdict) + "\n```").parsed, verdict);
  assert.deepEqual(readVerdictJson("Here it is: " + JSON.stringify(verdict) + " Done.").parsed, verdict);
  assert.deepEqual(cleanLlmJson('{"a":1}'), { a: 1 });
  assert.equal(cleanLlmJson("no json here"), null);
});

test("says why an answer is not JSON, with the text around the error", () => {
  const broken = '{"overall_verdict":{"verdict_label":"Contradicted","takeaway":"The bridge is standing." [1]}}';
  const read = readVerdictJson(broken);
  assert.equal(read.ok, false);
  assert.match(read.problem ?? "", /^not valid JSON: /);
  assert.match(read.problem ?? "", /standing\." ⟦here⟧\[1\]/);
  assert.match(read.problem ?? "", /the answer is \d+ chars, starting "\{"overall_verdict"/);
  assert.equal(readVerdictJson("   ").problem, "the answer is empty");
});

test("says when the JSON is not an object or has no usable verdict", () => {
  assert.equal(readVerdictJson(JSON.stringify([verdict])).problem, "the JSON is an array of 1, not an object");
  assert.equal(readVerdictJson('"Contradicted"').problem, "the JSON is a string, not an object");
  assert.equal(readVerdictJson('{"verdict":"Contradicted","scores":{}}').problem, 'no "overall_verdict" field (top-level keys: verdict, scores)');
  assert.equal(readVerdictJson('{"overall_verdict":"Contradicted"}').problem, '"overall_verdict" is a string, not an object');
  assert.equal(readVerdictJson('{"overall_verdict":{"takeaway":"x"}}').problem, 'no "overall_verdict.verdict_label"');
  assert.equal(
    readVerdictJson('{"overall_verdict":{"verdict_label":"False"}}').problem,
    '"overall_verdict.verdict_label" is "False", not one of Supported, Contradicted, Misleading, Unverified, Mixed, Opinion'
  );
});
