// Where each of a video's claims sits on the claim timeline under the video: one row per claim,
// in the order they are said, with a marker at the moment the claim is said.

// m:ss, as the transcript times are shown
export function clock(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

export interface TimelineClaim {
  id: string;
  start: number;
  end: number;
  verdict: string | null;
}

export interface TimelineRow<T extends TimelineClaim> {
  claim: T;
  // How far into the video the claim is said, 0 to 100
  percent: number;
  // The label goes on the side of the marker with more room
  labelSide: "right" | "left";
}

/**
 * The timeline's length in seconds: the video's own length when it was measured, else the end
 * of the last claim (a transcript cannot run past the video). null when neither is known.
 */
export function timelineSeconds(claims: TimelineClaim[], videoSeconds: number | null | undefined): number | null {
  if (typeof videoSeconds === "number" && videoSeconds > 0) return videoSeconds;
  const lastEnd = Math.max(0, ...claims.map((c) => c.end).filter((n) => Number.isFinite(n)));
  return lastEnd > 0 ? lastEnd : null;
}

/** The claims in the order they are said, each placed at its moment of a video `seconds` long */
export function timelineRows<T extends TimelineClaim>(claims: T[], seconds: number): TimelineRow<T>[] {
  return [...claims]
    .sort((a, b) => a.start - b.start)
    .map((claim) => {
      const percent = Math.min(100, Math.max(0, (claim.start / seconds) * 100));
      return { claim, percent, labelSide: percent <= 50 ? "right" : "left" };
    });
}
