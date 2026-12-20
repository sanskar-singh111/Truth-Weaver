// Tests for the eval switch that holds a request to one Gemini model. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { answeringGeminiModels, forcedGeminiModel, parseForcedGeminiModel, runWithForcedGeminiModel } from "./evalGeminiModel";

const MODELS = ["model-big", "model-mid", "model-lite"];

test("the header is ignored when the switch is off (as on a hosted server) or absent", () => {
  assert.equal(parseForcedGeminiModel("model-lite", { enabled: false, withTape: true, models: MODELS }), null);
  assert.equal(parseForcedGeminiModel(undefined, { enabled: true, withTape: true, models: MODELS }), null);
  assert.equal(parseForcedGeminiModel("  ", { enabled: true, withTape: true, models: MODELS }), null);
});

test("a model in the list is accepted with a tape; one outside it, or a request without a tape, is refused", () => {
  assert.deepEqual(parseForcedGeminiModel(" model-big ", { enabled: true, withTape: true, models: MODELS }), { model: "model-big" });
  const unknown = parseForcedGeminiModel("model-other", { enabled: true, withTape: true, models: MODELS });
  assert.ok(unknown && "error" in unknown && unknown.error.includes("model-big, model-mid, model-lite"));
  const noTape = parseForcedGeminiModel("model-big", { enabled: true, withTape: false, models: MODELS });
  assert.ok(noTape && "error" in noTape && noTape.error.includes("x-eval-replay"));
});

test("inside the run the forced model alone answers; outside it, and with none, the full list in order", async () => {
  assert.equal(forcedGeminiModel(), null);
  const inside = await runWithForcedGeminiModel("model-lite", async () => {
    await new Promise((resolve) => setTimeout(resolve, 1));
    return answeringGeminiModels(MODELS, forcedGeminiModel());
  });
  assert.deepEqual(inside, ["model-lite"]);
  assert.equal(forcedGeminiModel(), null);
  assert.deepEqual(answeringGeminiModels(MODELS, forcedGeminiModel()), MODELS);
  assert.deepEqual(await runWithForcedGeminiModel(null, async () => answeringGeminiModels(MODELS, forcedGeminiModel())), MODELS);
  // A name outside the list never narrows it
  assert.deepEqual(answeringGeminiModels(MODELS, "model-other"), MODELS);
});
