import React from "react";
import { VideoClaim } from "../types/verification";
import { clock, timelineRows, timelineSeconds } from "../lib/claimTimeline";
import { useVideoSeek } from "./VideoSeek";
import { openAround } from "./ReportDetails";

// A claim's marker and label, by verdict. The verdict is always written beside the marker, so
// the colour is never the only sign of it; a claim not rated has a hollow marker.
export const VERDICT_MARKER: Record<string, string> = {
  Supported: "bg-emerald-600 dark:bg-emerald-400 border-emerald-700 dark:border-emerald-300",
  Contradicted: "bg-rose-600 dark:bg-rose-400 border-rose-700 dark:border-rose-300",
  Misleading: "bg-amber-500 dark:bg-amber-400 border-amber-700 dark:border-amber-300",
  Unverified: "bg-stone-400 dark:bg-stone-500 border-stone-600 dark:border-stone-300",
  Mixed: "bg-orange-500 dark:bg-orange-400 border-orange-700 dark:border-orange-300",
  Opinion: "bg-slate-500 dark:bg-slate-400 border-slate-700 dark:border-slate-300",
};
export const NOT_RATED_MARKER = "bg-transparent border-dashed border-stone-500 dark:border-stone-400";
export const VERDICT_TEXT: Record<string, string> = {
  Supported: "text-emerald-800 dark:text-emerald-300",
  Contradicted: "text-rose-800 dark:text-rose-300",
  Misleading: "text-amber-800 dark:text-amber-300",
  Unverified: "text-[#5C554E] dark:text-[#D6CEC3]",
  Mixed: "text-orange-800 dark:text-orange-300",
  Opinion: "text-slate-700 dark:text-slate-300",
};

/** The card of a video claim, by its ID (see ClaimCard in VideoClaimsSection) */
export function videoClaimCardId(claimId: string): string {
  return `video-claim-${claimId}`;
}

/** Brings a video claim's card into view and moves the focus to it */
export function openVideoClaimCard(claimId: string): void {
  const card = document.getElementById(videoClaimCardId(claimId));
  if (!card) return;
  // The card may sit in a closed section of the report's details
  openAround(card);
  card.scrollIntoView({ block: "start" });
  card.focus({ preventScroll: true });
}

/**
 * The video's claims on its timeline, one row each, in the order they are said: a marker at the
 * moment, the claim's ID, verdict and time. Tapping a row plays the video from that moment when
 * the player can seek, and otherwise opens the claim's card (`whyNoSeek` says why).
 */
export const ClaimTimeline: React.FC<{ claims: VideoClaim[]; videoSeconds: number | null; whyNoSeek: string }> = ({
  claims,
  videoSeconds,
  whyNoSeek,
}) => {
  const { canSeek, seek } = useVideoSeek();
  const seconds = timelineSeconds(claims, videoSeconds);
  if (claims.length === 0 || seconds === null) return null;
  const rows = timelineRows<VideoClaim>(claims, seconds);
  return (
    <div id="claim-timeline" className="space-y-2 text-xs">
      <div className="space-y-0.5">
        <h4 className="text-[11px] font-semibold uppercase tracking-wider text-[#7D756D] dark:text-[#9E9589]">Claims along the video</h4>
        <p className="text-[11px] leading-relaxed text-[#7D756D] dark:text-neutral-400">
          {canSeek ? "Tap a claim to play the video from the moment it is said." : `${whyNoSeek} Tapping a claim opens its card below.`}
        </p>
      </div>
      <ol className="space-y-0.5">
        {rows.map(({ claim, percent, labelSide }) => {
          const verdict = claim.verdict ?? "Not rated";
          return (
            <li key={claim.id}>
              <button
                type="button"
                onClick={() => (canSeek ? seek(claim.start) : openVideoClaimCard(claim.id))}
                aria-label={`${claim.id}, said at ${clock(claim.start)}, ${claim.verdict ? `rated ${claim.verdict}` : "not rated"}: ${claim.claim}. ${
                  canSeek ? "Play the video from here." : "Open its card."
                }`}
                title={claim.claim}
                className="relative block w-full h-6 overflow-hidden rounded-sm cursor-pointer hover:bg-[#F4F1EC] dark:hover:bg-[#282420] focus:outline-2 focus:outline-offset-1 focus:outline-[#3E664C] dark:focus:outline-emerald-400"
              >
                <span aria-hidden="true" className="absolute inset-x-2 top-1/2 h-px bg-[#E6E1DA] dark:bg-[#38332E]" />
                <span aria-hidden="true" className="absolute inset-x-2 top-0 bottom-0">
                  <span
                    className={`absolute top-1/2 w-2.5 h-2.5 -translate-x-1/2 -translate-y-1/2 rounded-xs border ${
                      claim.verdict ? VERDICT_MARKER[claim.verdict] : NOT_RATED_MARKER
                    }`}
                    style={{ left: `${percent}%` }}
                  />
                  <span
                    className={`absolute top-1/2 -translate-y-1/2 whitespace-nowrap font-mono text-[11px] ${
                      claim.verdict ? VERDICT_TEXT[claim.verdict] : "text-[#7D756D] dark:text-neutral-400"
                    }`}
                    style={labelSide === "right" ? { left: `calc(${percent}% + 10px)` } : { right: `calc(${100 - percent}% + 10px)` }}
                  >
                    {claim.id} · {verdict}
                    {/* On a phone the time is left to the axis, so the label fits beside its marker */}
                    <span className="hidden sm:inline"> · {clock(claim.start)}</span>
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      <div aria-hidden="true" className="flex justify-between px-2 font-mono text-[10px] text-[#7D756D] dark:text-neutral-400 border-t border-[#E6E1DA] dark:border-[#2C2824] pt-1">
        <span>0:00</span>
        <span>{clock(seconds)}</span>
      </div>
    </div>
  );
};
