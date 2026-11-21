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

test("the provider's figure raises the count but a stale lower figure never lowers it", () => {
  const file = tempFile();
  const now = () => Date.parse("2026-11-19T10:00:00Z");
  const counter = createMonthlyCounter(file, now);
  // First read: the provider is ahead of this server
  assert.equal(counter.syncReported(40).count, 40);
  // This server searches 22 times; the provider still reports 40 (it lags): the count stays 62
  counter.add(22);
  assert.equal(counter.syncReported(40).count, 62);
  // It is saved, with the provider's figure, and a restart keeps both
  const restarted = createMonthlyCounter(file, now);
  assert.deepEqual(restarted.get(), { month: "2026-11", count: 62 });
  assert.equal(restarted.syncReported(40).count, 62);
  // The provider catches up and passes it
  assert.equal(restarted.syncReported(70).count, 70);
  // Bad figures change nothing
  assert.equal(restarted.syncReported(Number.NaN).count, 70);
  assert.equal(restarted.syncReported(-1).count, 70);
});

test("a figure lower than the provider's last one is a new cycle, and the count starts again from it", () => {
  const file = tempFile();
  const now = () => Date.parse("2026-11-19T10:00:00Z");
  fs.writeFileSync(file, JSON.stringify({ month: "2026-11", count: 807, reported: 800 }));
  const counter = createMonthlyCounter(file, now);
  assert.equal(counter.syncReported(3).count, 3);
  assert.equal(counter.syncReported(3).count, 3);
  // A file saved before the provider's figure was kept has none: the higher one is used
  fs.writeFileSync(file, JSON.stringify({ month: "2026-11", count: 62 }));
  assert.equal(createMonthlyCounter(file, now).syncReported(40).count, 62);
});

test("a new UTC month starts the count again but keeps the provider's last figure", () => {
  const file = tempFile();
  let now = Date.parse("2026-11-30T23:00:00Z");
  const counter = createMonthlyCounter(file, () => now);
  counter.syncReported(500);
  now = Date.parse("2026-12-01T01:00:00Z");
  assert.equal(counter.get().count, 0);
  // Tavily's cycle went on past the calendar month: its figure is taken, not treated as a new cycle
  assert.equal(counter.syncReported(505).count, 505);
});
