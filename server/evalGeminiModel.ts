// Eval switch: one Gemini model answers a request alone. The eval runner asks for it with the
// x-eval-gemini-model header (npm run eval -- --replay=... --gemini-model=<model>), so the same
// items can be replayed from the same tapes on two Gemini models and their outcomes compared.
// The switch is read only where the eval tapes are on (EVAL_TAPES_ENABLED, never on Render),
// only with a tape, and only for a model in the cascade's Gemini list. Under it the answering
// tier tries that model only, and Groq and OpenRouter are not asked: an item the model does not
// answer ends without an answer, so it is never counted for the wrong model. The other Gemini
// calls (visual notes, the query writer, Know more) are unchanged.

import { AsyncLocalStorage } from "async_hooks";

export const EVAL_GEMINI_MODEL_HEADER = "x-eval-gemini-model";

const storage = new AsyncLocalStorage<string>();

export type ForcedGeminiModel = { model: string } | { error: string } | null;

/**
 * Reads the header's value: null when it is absent or the switch is off, an error when it names
 * a model outside `models` or comes without a tape (a request without one may be served from the
 * result cache, answered by whichever model answered it first).
 */
export function parseForcedGeminiModel(header: string | undefined, opts: { enabled: boolean; withTape: boolean; models: readonly string[] }): ForcedGeminiModel {
  if (!opts.enabled || header === undefined) return null;
  const model = header.trim();
  if (!model) return null;
  if (!opts.models.includes(model)) return { error: `${EVAL_GEMINI_MODEL_HEADER} must name one of the Gemini models: ${opts.models.join(", ")}.` };
  if (!opts.withTape) return { error: `${EVAL_GEMINI_MODEL_HEADER} works only with x-eval-replay or x-eval-record.` };
  return { model };
}

/** Runs `fn` with `model` as the only Gemini model that may answer. */
export function runWithForcedGeminiModel<T>(model: string | null, fn: () => Promise<T>): Promise<T> {
  return model ? storage.run(model, fn) : fn();
}

/** The model the running request is held to, or null. */
export function forcedGeminiModel(): string | null {
  return storage.getStore() ?? null;
}

/** The Gemini models the answering tier tries: the forced one alone, else all of them in order. */
export function answeringGeminiModels(models: readonly string[], forced: string | null): string[] {
  return forced && models.includes(forced) ? [forced] : [...models];
}
