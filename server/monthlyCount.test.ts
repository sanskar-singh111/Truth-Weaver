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

test("a broken file starts the count at 0", () => {
  const file = tempFile();
  fs.writeFileSync(file, "{not json");
  assert.deepEqual(createMonthlyCounter(file, () => Date.parse("2026-10-18T10:00:00Z")).get(), { month: "2026-10", count: 0 });
});

test("setTo follows the provider's own figure down as well as up, and is saved", () => {
  const file = tempFile();
  const now = () => Date.parse("2026-11-19T10:00:00Z");
  fs.writeFileSync(file, JSON.stringify({ month: "2026-11", count: 807 }));
  const counter = createMonthlyCounter(file, now);
  assert.equal(counter.setTo(0).count, 0);
  assert.deepEqual(createMonthlyCounter(file, now).get(), { month: "2026-11", count: 0 });
  counter.add(2);
  assert.equal(counter.setTo(5).count, 5);
  assert.equal(counter.setTo(Number.NaN).count, 5);
  assert.equal(counter.setTo(-1).count, 5);
});
