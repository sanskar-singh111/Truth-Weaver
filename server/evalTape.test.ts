// Tests for recording and replaying a request's searches. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import os from "os";
import path from "path";
import { emptyTape, latestTapes, nearestKey, queryOverlap, readTape, runWithTape, taped, tapedModel, tapePath, writeTape } from "./evalTape";

// A stand-in for a search call that counts how often it really runs
function counter(answer: unknown) {
  const call = { runs: 0, fn: async () => { call.runs++; return structuredClone(answer); } };
  return call;
}

test("outside a tape the call simply runs", async () => {
  const search = counter({ results: ["a"] });
  assert.deepEqual(await taped("search|q", search.fn, () => null), { results: ["a"] });
  assert.equal(search.runs, 1);
});

test("a recorded answer is replayed without the call running, and a missing one is noted", async () => {
  const tape = emptyTape();
  const search = counter({ results: ["a", "b"], error: null });
  const recorded = await runWithTape("record", tape, () => taped("search|dam opens", search.fn, () => null));
  assert.equal(recorded.calls, 1);
  assert.equal(search.runs, 1);

  const replayed = await runWithTape("replay", tape, async () => ({
    hit: await taped("search|dam opens", search.fn, () => ({ results: [], error: "missing" })),
    miss: await taped("page|https://valleytimes.example/a", search.fn, () => ({ error: "not on the replay tape" })),
  }));
  assert.equal(search.runs, 1);
  assert.deepEqual(replayed.value.hit, { results: ["a", "b"], error: null });
  assert.deepEqual(replayed.value.miss, { error: "not on the replay tape" });
  assert.deepEqual(replayed.misses, ["page|https://valleytimes.example/a"]);
});

test("a replayed answer is a copy, and two requests keep their own tapes", async () => {
  const first = emptyTape();
  const second = emptyTape();
  await Promise.all([
    runWithTape("record", first, async () => {
      await new Promise((r) => setTimeout(r, 10));
      return taped("search|q", async () => ({ results: ["first"] }), () => null);
    }),
    runWithTape("record", second, () => taped("search|q", async () => ({ results: ["second"] }), () => null)),
  ]);
  assert.deepEqual(first.entries["search|q"], { results: ["first"] });
  assert.deepEqual(second.entries["search|q"], { results: ["second"] });
  const { value } = await runWithTape("replay", first, () => taped<{ results: string[] }>("search|q", async () => ({ results: [] }), () => ({ results: [] })));
  value.results.push("changed");
  assert.deepEqual(first.entries["search|q"], { results: ["first"] });
});

test("tapes are read and written only as .json files under eval/results/tapes", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "tape_test_"));
  const file = tapePath(root, "run-1/r01.json");
  assert.equal(file, path.join(root, "eval", "results", "tapes", "run-1", "r01.json"));
  assert.equal(tapePath(root, "../../server.json"), null);
  assert.equal(tapePath(root, "/etc/passwd.json"), null);
  assert.equal(tapePath(root, "run-1/r01.txt"), null);
  assert.equal(tapePath(root, ""), null);
  const tape = emptyTape(new Date("2026-10-19T00:00:00Z"));
  tape.entries["factcheck|dam"] = { status: "none_found", items: [] };
  writeTape(file!, tape);
  assert.deepEqual(readTape(file!), tape);
  fs.writeFileSync(file!, "{broken");
  assert.equal(readTape(file!), null);
});

test("a replayed search worded a little differently uses the closest recorded one of the same kind", async () => {
  const tape = emptyTape();
  tape.entries["search|Tavily|rivermouth dam opening crowd october 2026|maxResults=10"] = { results: ["recorded"] };
  tape.entries["search|SerpAPI|rivermouth dam opening crowd october 2026|maxResults=5"] = { results: ["serp"] };
  tape.entries["search|Tavily|valley mayor resigns|maxResults=10"] = { results: ["other"] };
  assert.ok(queryOverlap("rivermouth dam opening october 2026", "rivermouth dam opening crowd october 2026") >= 0.6);
  assert.equal(
    nearestKey(tape, "search|Tavily|rivermouth dam opening october 2026|maxResults=10"),
    "search|Tavily|rivermouth dam opening crowd october 2026|maxResults=10"
  );
  // Another provider or other options never match, nor does a query with little in common
  assert.equal(nearestKey(tape, "search|Tavily|rivermouth dam opening october 2026|maxResults=5"), null);
  assert.equal(nearestKey(tape, "search|Tavily|hilltop festival|maxResults=10"), null);
  const run = await runWithTape("replay", tape, () =>
    taped("search|Tavily|rivermouth dam opening october 2026|maxResults=10", async () => ({ results: ["live"] }), () => ({ results: [] }))
  );
  assert.deepEqual(run.value, { results: ["recorded"] });
  assert.equal(run.approximate.length, 1);
  assert.deepEqual(run.misses, []);
});

test("a model call is replayed when the tape holds it, and runs live when it does not", async () => {
  const tape = emptyTape();
  const writer = counter({ query: "dam opens" });
  await runWithTape("record", tape, () => tapedModel("model|quick|abc", writer.fn));
  assert.equal(writer.runs, 1);
  const replayed = await runWithTape("replay", tape, async () => ({
    hit: await tapedModel("model|quick|abc", writer.fn),
    live: await tapedModel("model|quick|other", writer.fn),
  }));
  assert.deepEqual(replayed.value.hit, { query: "dam opens" });
  assert.deepEqual(replayed.value.live, { query: "dam opens" });
  assert.equal(writer.runs, 2);
  assert.deepEqual(replayed.misses, []);
});

test("a search for another year or month is not matched approximately", () => {
  const tape = emptyTape();
  tape.entries["search|Tavily|crowds cheer as the home side is crowned champions|maxResults=10"] = { results: [] };
  tape.entries["search|Tavily|harbour crane collapse october 2026|maxResults=10"] = { results: [] };
  assert.equal(nearestKey(tape, "search|Tavily|crowds cheer as the home side is crowned champions 2024|maxResults=10"), null);
  assert.equal(nearestKey(tape, "search|Tavily|harbour crane collapse riverton november 2026|maxResults=10"), null);
  assert.equal(nearestKey(tape, "search|Tavily|riverton harbour crane collapse october 2026|maxResults=10"), "search|Tavily|harbour crane collapse october 2026|maxResults=10");
});

test("a filling replay answers misses live within its Tavily allowance and adds them to the tape", async () => {
  const tape = emptyTape();
  tape.entries["search|Tavily|on the tape|maxResults=10"] = { results: ["taped"] };
  let live = 0;
  const call = (key: string) => taped(key, async () => ({ results: [`live ${++live}`] }), () => ({ results: [] as string[] }));
  const run = await runWithTape(
    "replay",
    tape,
    async () => [
      await call("search|Tavily|on the tape|maxResults=10"),
      await call("search|Tavily|first miss|maxResults=10"),
      await call("page|https://news.example/a"),
      await call("search|Tavily|second miss|maxResults=10"),
    ],
    1
  );
  assert.deepEqual(run.value.map((v) => v.results), [["taped"], ["live 1"], ["live 2"], []]);
  // The page read is free; the second Tavily search was over the allowance of 1
  assert.deepEqual(run.fill?.filled, ["search|Tavily|first miss|maxResults=10", "page|https://news.example/a"]);
  assert.deepEqual(run.fill?.refused, ["search|Tavily|second miss|maxResults=10"]);
  assert.equal(run.misses.length, 3);
  assert.deepEqual(tape.entries["search|Tavily|first miss|maxResults=10"], { results: ["live 1"] });
  assert.equal("search|Tavily|second miss|maxResults=10" in tape.entries, false);
  // A plain replay never runs the call
  const plain = await runWithTape("replay", emptyTape(), () => call("search|Tavily|another|maxResults=10"));
  assert.deepEqual(plain.value.results, []);
  assert.equal(plain.fill, null);
  assert.equal(live, 2);
});

test("a filling replay's tape is saved with its live answers even when the check fails", async () => {
  const tape = emptyTape();
  const search = counter({ results: ["live"] });
  let saved: unknown = null;
  await assert.rejects(
    runWithTape(
      "replay",
      tape,
      async () => {
        await taped("search|Tavily|some query|maxResults=10", search.fn, () => ({ results: [] }));
        throw new Error("the check failed after the search");
      },
      1,
      (t) => (saved = structuredClone(t))
    )
  );
  assert.deepEqual((saved as any).entries["search|Tavily|some query|maxResults=10"], { results: ["live"] });
  // A plain replay saves nothing
  let plainSaved = false;
  await runWithTape("replay", emptyTape(), async () => null, null, () => (plainSaved = true));
  assert.equal(plainSaved, false);
});

test("each item's latest tape is the newest run's that saved one", () => {
  const runs = [
    { startedAt: 1, items: [{ id: "a1", tape: "old/a1.json" }, { id: "b1", tape: "old/b1.json" }] },
    { startedAt: 3, items: [{ id: "a1", tape: "new/a1.json" }, { id: "b1", tape: "gone/b1.json" }] },
    { startedAt: 2, items: [{ id: "b1", tape: "mid/b1.json", result: "wrong_server" }, { id: "c1" }] },
  ];
  const tapes = latestTapes(runs, (file) => !file.startsWith("gone/"));
  assert.equal(tapes.get("a1"), "new/a1.json");
  assert.equal(tapes.get("b1"), "old/b1.json");
  assert.equal(tapes.has("c1"), false);
});
