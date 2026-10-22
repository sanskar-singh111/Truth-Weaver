import React from "react";
import { ClaimSet, NOT_RATED, SUMMARY_TOP_CLAIMS, verdictCounts } from "../lib/claimSummary";
import { NOT_RATED_MARKER, VERDICT_MARKER, VERDICT_TEXT, openVideoClaimCard } from "./ClaimTimeline";

// A verdict as a marker and its word, so the colour is never the only sign of it
function VerdictMark({ verdict }: { verdict: string | null }) {
  const label = verdict || NOT_RATED;
  return (
    <span className={`inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold whitespace-nowrap ${VERDICT_TEXT[label] ?? "text-[#7D756D] dark:text-neutral-400"}`}>
      <span aria-hidden="true" className={`w-2.5 h-2.5 rounded-xs border shrink-0 ${VERDICT_MARKER[label] ?? NOT_RATED_MARKER}`} />
      {label}
    </span>
  );
}

/**
 * Under the verdict banner: the media the result is about (with where the picture comes from),
 * the top claims with their verdicts, and how many of all the claims got each verdict. Nothing
 * here is new: it is the result's own claims and media, gathered at the top.
 */
export const ReportSummary: React.FC<{
  claimSet: ClaimSet | null;
  // The verdict rests on the video's top claims (verdict_basis "video_claims")
  verdictFromVideo: boolean;
  // What the claims were found in: "video", "audio file" or "image"
  mediaNoun?: string;
  thumbnail: { src: string; caption: string; alt: string } | null;
}> = ({ claimSet, verdictFromVideo, mediaNoun = "video", thumbnail }) => {
  if (!claimSet && !thumbnail) return null;
  const claims = claimSet?.claims ?? [];
  const top = claims.slice(0, SUMMARY_TOP_CLAIMS);
  const counts = verdictCounts(claims);
  const topNote =
    claimSet?.kind === "video"
      ? claims.length === 1
        ? `The one claim made in the ${mediaNoun}${verdictFromVideo ? "; the verdict rests on it" : ""}.`
        : `The ${top.length === claims.length ? `${claims.length} claims` : `${top.length} most important claims`} made in the ${mediaNoun}${verdictFromVideo ? "; the verdict rests on these" : ""}.`
      : claims.length === 1
      ? "The one claim the model rated."
      : `The ${top.length === claims.length ? `${claims.length} claims` : `first ${top.length} claims`} the model rated, in the order it listed them.`;
  return (
    <section
      id="report-summary"
      aria-label="Summary"
      className="rounded-b-2xl border border-t-0 border-[#E6E1DA] dark:border-[#2C2824] bg-white dark:bg-[#1E1B18] p-5 sm:p-6 flex flex-col sm:flex-row gap-5"
    >
      {thumbnail && (
        <figure className="shrink-0 w-24 sm:w-36 space-y-1">
          <img src={thumbnail.src} alt={thumbnail.alt} referrerPolicy="no-referrer" className="w-full max-h-32 sm:max-h-48 object-contain rounded-md bg-black border border-[#E6E1DA] dark:border-[#2C2824]" />
          <figcaption className="text-[10px] leading-tight text-[#7D756D] dark:text-neutral-400">{thumbnail.caption}</figcaption>
        </figure>
      )}
      {claimSet && (
        <div className="min-w-0 flex-1 space-y-5">
          <div className="space-y-2">
            <div className="space-y-0.5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#7D756D] dark:text-[#9E9589]">{claims.length === 1 ? "The claim" : "Top claims"}</h3>
              <p className="text-[11px] text-[#7D756D] dark:text-neutral-400">{topNote}</p>
            </div>
            <ol className="divide-y divide-[#F4F1EC] dark:divide-[#282420]">
              {top.map((claim, i) => (
                <li key={claim.videoId ?? i} className="py-2 flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-3 text-xs">
                  <span className="sm:w-28 shrink-0">
                    <VerdictMark verdict={claim.verdict} />
                  </span>
                  <span className="min-w-0 text-[#2D2A26] dark:text-[#EDE8E1] leading-relaxed break-words">
                    {claim.videoId && (
                      <button
                        type="button"
                        onClick={() => openVideoClaimCard(claim.videoId as string)}
                        className="font-mono text-[11px] text-[#3E664C] dark:text-emerald-400 hover:underline cursor-pointer mr-1.5"
                        aria-label={`Open claim ${claim.videoId}'s card`}
                      >
                        {claim.videoId}
                      </button>
                    )}
                    {claim.text}
                  </span>
                </li>
              ))}
            </ol>
          </div>
          {/* With one claim there is nothing to count */}
          {claims.length > 1 && (
            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#7D756D] dark:text-[#9E9589]">Verdicts of all {claims.length} claims</h3>
              <div aria-hidden="true" className="flex h-3 w-full gap-0.5">
                {counts.map(({ verdict, count }) => (
                  <span
                    key={verdict}
                    className={`h-full border first:rounded-l-sm last:rounded-r-sm ${VERDICT_MARKER[verdict] ?? NOT_RATED_MARKER}`}
                    style={{ width: `${(count / claims.length) * 100}%` }}
                  />
                ))}
              </div>
              <ul className="flex flex-wrap gap-x-4 gap-y-1">
                {counts.map(({ verdict, count }) => (
                  <li key={verdict} className="inline-flex items-center gap-1.5">
                    <VerdictMark verdict={verdict === NOT_RATED ? null : verdict} />
                    <span className="font-mono text-[11px] text-[#2D2A26] dark:text-[#EDE8E1]">{count}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
