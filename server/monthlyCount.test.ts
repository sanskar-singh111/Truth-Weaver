// Tests for the saved monthly count. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import os from "os";
import path from "path";
import { createMonthlyCounter } from "./monthlyCount";

const tempFile = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), "monthly_test_")), "usage.json");

test("the count is saved, survives a restart, and starts again at 0 in a new month", () => {
  const file = tempFile();
  let now = Date.parse("2026-10-18T10:00:00Z");
  const first = createMonthlyCounter(file, () => now);
  first.add();
  first.add(2);
  assert.deepEqual(first.get(), { month: "2026-10", count: 3 });
  const restarted = createMonthlyCounter(file, () => now);
  assert.deepEqual(restarted.get(), { month: "2026-10", count: 3 });
  now = Date.parse("2026-11-01T00:00:01Z");
  assert.deepEqual(restarted.get(), { month: "2026-11", count: 0 });
});

test("raiseTo takes a higher figure and ignores a lower one", () => {
  const counter = createMonthlyCounter(tempFile(), () => Date.parse("2026-10-18T10:00:00Z"));
  counter.add(5);
  assert.equal(counter.raiseTo(3).count, 5);
  assert.equal(counter.raiseTo(412).count, 412);
});

test("a broken file starts the count at 0", () => {
  const file = tempFile();
  fs.writeFileSync(file, "{not json");
  assert.deepEqual(createMonthlyCounter(file, () => Date.parse("2026-10-18T10:00:00Z")).get(), { month: "2026-10", count: 0 });
});
