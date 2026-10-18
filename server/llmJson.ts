// Reading JSON out of a model's answer, and saying why an answer is not a usable verdict.

const VERDICT_LABELS = ["Supported", "Contradicted", "Misleading", "Unverified", "Mixed", "Opinion"];

// error is null when the text parsed
type Parsed = { ok: boolean; value?: any; error: string | null; repair?: string };

function tryParse(text: string): Parsed {
  try {
    return { ok: true, value: JSON.parse(text), error: null };
  } catch (err: any) {
    return { ok: false, error: String(err?.message ?? err) };
  }
}

// Stray closing braces removed at most by closeEarlyRepair
const MAX_EARLY_CLOSE_REPAIRS = 3;

/**
 * Seen from gemini-3.5-flash-lite in JSON mode: the root object is closed one brace early, in
 * the middle of the answer, and the remaining keys follow it (`..."atomic_claims":[{...}]},
 * "text_audit":{...},"sources":[]}`). JSON.parse then stops at "after JSON". The brace that
 * closed the object early is removed, when what follows it starts another key, and the text is
 * parsed again. Nothing else in the answer is changed. null when it is not that case.
 */
function closeEarlyRepair(text: string, error: string | null): { value: any; removed: number } | null {
  let current = text;
  let currentError = error;
  for (let removed = 1; removed <= MAX_EARLY_CLOSE_REPAIRS; removed++) {
    const position = Number(currentError?.match(/after JSON at position (\d+)/)?.[1]);
    if (!Number.isFinite(position)) return null;
    let brace = position - 1;
    while (brace >= 0 && /\s/.test(current[brace])) brace--;
    if (current[brace] !== "}" || !/^\s*,\s*"/.test(current.slice(position))) return null;
    current = current.slice(0, brace) + current.slice(brace + 1);
    const parsed = tryParse(current);
    if (parsed.ok) return parsed.value && typeof parsed.value === "object" && !Array.isArray(parsed.value) ? { value: parsed.value, removed } : null;
    currentError = parsed.error;
  }
  return null;
}

/**
 * The JSON in a model's answer: the whole answer, else the answer with an object that closed
 * early repaired (see closeEarlyRepair), else the inside of a ```json fence, else the text from
 * the first "{" to the last "}". The first parse error when none of them parses.
 */
export function parseLlmJson(rawText: string): Parsed {
  const cleaned = (rawText ?? "").trim();
  if (!cleaned) return { ok: false, error: "the answer is empty" };
  const direct = tryParse(cleaned);
  if (direct.ok) return direct;
  const repaired = closeEarlyRepair(cleaned, direct.error);
  if (repaired) return { ok: true, value: repaired.value, error: null, repair: `removed ${repaired.removed} closing brace(s) that ended the object early` };
  const fenced = cleaned.includes("```") ? cleaned.match(/```(?:json)?\s*([\s\S]*?)\s*```/)?.[1] : undefined;
  if (fenced) {
    const parsed = tryParse(fenced.trim());
    if (parsed.ok) return parsed;
  }
  const outermost = cleaned.match(/(\{[\s\S]*\})/)?.[1];
  if (outermost) {
    const parsed = tryParse(outermost.trim());
    if (parsed.ok) return parsed;
  }
  return direct;
}

/** The parsed JSON, or null when the answer has none (see parseLlmJson) */
export function cleanLlmJson(rawText: string): any | null {
  const parsed = parseLlmJson(rawText);
  return parsed.ok ? parsed.value : null;
}

const oneLine = (text: string) => text.replace(/\s+/g, " ");

// Up to `chars` characters on each side of a parse error's position, when the message gives one
function aroundError(text: string, error: string, chars = 60): string | null {
  const position = Number(error.match(/position (\d+)/)?.[1]);
  if (!Number.isFinite(position)) return null;
  const start = Math.max(0, position - chars);
  return `${start > 0 ? "…" : ""}${oneLine(text.slice(start, position))}⟦here⟧${oneLine(text.slice(position, position + chars))}${position + chars < text.length ? "…" : ""}`;
}

// problem is null when the verdict can be used
// repair: what was fixed in the text before it parsed, when anything was
export type VerdictRead = { ok: boolean; parsed?: any; problem: string | null; repair?: string };

/**
 * The model's verdict JSON, or why it cannot be used: the answer is empty or not JSON (with the
 * parse error and the text around it), the JSON is not an object, it has no "overall_verdict"
 * object, or its "verdict_label" is missing or not one of the six labels.
 */
export function readVerdictJson(rawText: string): VerdictRead {
  const text = (rawText ?? "").trim();
  const parsed = parseLlmJson(text);
  if (!parsed.ok) {
    if (!text) return { ok: false, problem: "the answer is empty" };
    const error = parsed.error ?? "parse error";
    const around = aroundError(text, error);
    return {
      ok: false,
      problem:
        `not valid JSON: ${error}` +
        (around ? `, at ${around}` : "") +
        `; the answer is ${text.length} chars, starting "${oneLine(text.slice(0, 80))}"`,
    };
  }
  const value = parsed.value;
  if (Array.isArray(value)) return { ok: false, problem: `the JSON is an array of ${value.length}, not an object` };
  if (!value || typeof value !== "object") return { ok: false, problem: `the JSON is ${value === null ? "null" : `a ${typeof value}`}, not an object` };
  const verdict = value.overall_verdict;
  if (!verdict || typeof verdict !== "object" || Array.isArray(verdict)) {
    const keys = Object.keys(value).slice(0, 8).join(", ") || "none";
    return {
      ok: false,
      problem: verdict === undefined ? `no "overall_verdict" field (top-level keys: ${keys})` : `"overall_verdict" is ${Array.isArray(verdict) ? "an array" : `a ${typeof verdict}`}, not an object`,
    };
  }
  const label = verdict.verdict_label;
  if (label === undefined || label === null || label === "") return { ok: false, problem: `no "overall_verdict.verdict_label"` };
  if (!VERDICT_LABELS.includes(label)) {
    return { ok: false, problem: `"overall_verdict.verdict_label" is ${JSON.stringify(label).slice(0, 60)}, not one of ${VERDICT_LABELS.join(", ")}` };
  }
  return { ok: true, parsed: value, problem: null, ...(parsed.repair ? { repair: parsed.repair } : {}) };
}
