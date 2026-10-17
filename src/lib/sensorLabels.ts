// Wording for Sightengine scores, shared by the server and the UI so both describe a score
// the same way. No label says that media is real: a low score only means the detector found
// no signal, and detectors miss things.

// Scores are 0-100. At or above SIGNAL_HIGH is a strong signal, at or above SIGNAL_MEDIUM a
// possible one, anything lower is "no signal detected".
export const SIGNAL_HIGH = 70;
export const SIGNAL_MEDIUM = 40;

// Status of a Sightengine check that was not sent because Sightengine answered that the
// account's free usage limit is reached. It stands in for the scores wherever they are shown.
export const SIGHTENGINE_LIMIT_STATUS = "Sightengine's free limit is used up";

// What is shown in place of a Sightengine score that does not exist, given the check's status
export function unmeasuredVisualScore(status?: string | null): string {
  return status === SIGHTENGINE_LIMIT_STATUS ? SIGHTENGINE_LIMIT_STATUS : "Not measured";
}

export type SignalKind = "AI-generation" | "deepfake";
export type SignalLevel = "high" | "medium" | "low";

export function signalLevel(score: number): SignalLevel {
  return score >= SIGNAL_HIGH ? "high" : score >= SIGNAL_MEDIUM ? "medium" : "low";
}

// Label for one score, or null when that score was not measured
export function scoreSignalLabel(kind: SignalKind, score: number | null | undefined): string | null {
  if (typeof score !== "number") return null;
  const level = signalLevel(score);
  if (level === "high") return `Strong ${kind} signal (high score)`;
  if (level === "medium") return `Possible ${kind} signal (medium score)`;
  return `No ${kind} signal detected (low score)`;
}

/**
 * One status line for a Sightengine check, from its AI-generated and deepfake scores (for a
 * video, the highest score across the sampled frames). It names the stronger of the two
 * signals. `framesScored` is given for a video only.
 */
export function visualSignalStatus(ai: number | null, deepfake: number | null, framesScored?: number): string {
  const frames = framesScored ? `${framesScored} sampled frame${framesScored === 1 ? "" : "s"}` : "";
  const measured: Array<{ kind: SignalKind; level: SignalLevel }> = [];
  if (ai !== null) measured.push({ kind: "AI-generation", level: signalLevel(ai) });
  if (deepfake !== null) measured.push({ kind: "deepfake", level: signalLevel(deepfake) });

  for (const level of ["high", "medium"] as const) {
    const hit = measured.find((m) => m.level === level);
    if (hit) {
      return `${level === "high" ? "Strong" : "Possible"} ${hit.kind} signal (${level} score${frames ? `, highest of ${frames}` : ""})`;
    }
  }
  const what = measured.map((m) => m.kind).join(" or ");
  const scores = measured.length > 1 || framesScored ? "low scores" : "low score";
  return `No ${what} signal detected (${scores}${frames ? ` in ${frames}` : ""})`;
}
