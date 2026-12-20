import React from "react";
import { SourceCitation } from "../types/verification";
import { QuickClaim, QuickLists, QuickWhy } from "../lib/quickAnswer";
import { CitedText } from "./CitedText";
import { clock } from "../lib/claimTimeline";
import { NOT_RATED_MARKER, VERDICT_MARKER, VERDICT_TEXT, openVideoClaimCard } from "./ClaimTimeline";

const NOT_RATED = "Not rated";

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

const numbersText = (numbers: number[]) => (numbers.length > 0 ? `[${numbers.join(", ")}]` : "");

const ClaimLine: React.FC<{ claim: QuickClaim; citations: SourceCitation[] }> = ({ claim, citations }) => {
  return (
    <li className="py-2 flex items-start gap-3 text-xs">
      {/* A video claim's own frame, where it is said */}
      {claim.frame && (
        <figure className="shrink-0 w-12 space-y-0.5">
          <img
            src={claim.frame.src}
            alt={`Frame of the video at ${clock(claim.frame.seconds)}, where ${claim.videoId ?? "the claim"} is said`}
            loading="lazy"
            decoding="async"
            className="w-full max-h-20 object-contain rounded-xs bg-black border border-[#E6E1DA] dark:border-[#2C2824]"
          />
          <figcaption className="font-mono text-[9px] leading-tight text-[#7D756D] dark:text-neutral-400">This video at {clock(claim.frame.seconds)}</figcaption>
        </figure>
      )}
      <div className="min-w-0 flex flex-col gap-1">
        <VerdictMark verdict={claim.verdict} />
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
          {claim.reason && `: ${claim.reason}`}
          {claim.numbers.length > 0 ? (
            <span className="ml-1">
              <CitedText text={numbersText(claim.numbers)} citations={citations} />
            </span>
          ) : claim.fromRule ? null : (
            <span className="ml-1.5 text-[10px] text-[#7D756D] dark:text-neutral-400">(no source cited)</span>
          )}
        </span>
        {claim.fromRule && <span className="text-[10px] text-[#7D756D] dark:text-neutral-400">Set by the server&apos;s checks, not by the model.</span>}
      </div>
    </li>
  );
};

function ClaimList({
  title,
  claims,
  more,
  empty,
  citations,
  onShowMore,
}: {
  title: string;
  claims: QuickClaim[];
  more: number;
  empty: string;
  citations: SourceCitation[];
  onShowMore: () => void;
}) {
  return (
    <div className="min-w-0 space-y-1">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-[#7D756D] dark:text-[#9E9589]">{title}</h3>
      {claims.length > 0 ? (
        <ul className="divide-y divide-[#F4F1EC] dark:divide-[#282420]">
          {claims.map((claim, i) => (
            <ClaimLine key={claim.videoId ?? i} claim={claim} citations={citations} />
          ))}
        </ul>
      ) : (
        <p className="py-2 text-xs text-[#7D756D] dark:text-neutral-400">{empty}</p>
      )}
      {more > 0 && (
        <button type="button" onClick={onShowMore} className="no-print text-[11px] font-medium text-[#3E664C] dark:text-emerald-400 hover:underline cursor-pointer">
          {more} more in Claims in detail
        </button>
      )}
    </div>
  );
}

/**
 * The quick answer, joined to the verdict banner: any notice that the server changed the verdict,
 * one plain sentence on why (from the model's takeaway), then what is true and what is false or
 * unproven, one line per claim with its verdict and source numbers. The media the result is about
 * sits beside it, with where it comes from.
 */
export const QuickAnswer: React.FC<{
  why: QuickWhy | null;
  whyLabel: string;
  lists: QuickLists | null;
  citations: SourceCitation[];
  thumbnail: { src: string; caption: string; alt: string } | null;
  notice?: React.ReactNode;
  // A detector's signal about the image, shown under the verdict; it never changes the verdict
  detectorLine?: string | null;
  onShowClaims: () => void;
}> = ({ why, whyLabel, lists, citations, thumbnail, notice, detectorLine, onShowClaims }) => (
  <section
    id="quick-answer"
    aria-label="Quick answer"
    className="rounded-b-2xl border border-t-0 border-[#E6E1DA] dark:border-[#2C2824] bg-white dark:bg-[#1E1B18] p-5 sm:p-6 space-y-5"
  >
    {detectorLine && (
      <p id="quick-answer-detector" className="text-xs leading-relaxed text-amber-800 dark:text-amber-300">
        {detectorLine}
      </p>
    )}
    {notice}
    <div className="flex flex-col sm:flex-row gap-5">
      {thumbnail && (
        <figure className="shrink-0 w-24 sm:w-36 space-y-1">
          <img
            src={thumbnail.src}
            alt={thumbnail.alt}
            referrerPolicy="no-referrer"
            decoding="async"
            className="w-full max-h-32 sm:max-h-48 object-contain rounded-md bg-black border border-[#E6E1DA] dark:border-[#2C2824]"
          />
          <figcaption className="text-[10px] leading-tight text-[#7D756D] dark:text-neutral-400">{thumbnail.caption}</figcaption>
        </figure>
      )}
      <div className="min-w-0 flex-1 space-y-5">
        {why && (
          <div className="space-y-1">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#7D756D] dark:text-[#9E9589]">{whyLabel}</h3>
            <p className="text-sm sm:text-base leading-relaxed text-[#2D2A26] dark:text-[#EDE8E1]">
              {why.text}
              {why.numbers.length > 0 && (
                <span className="ml-1">
                  <CitedText text={numbersText(why.numbers)} citations={citations} />
                </span>
              )}
            </p>
            {why.cut && <p className="text-[10px] text-[#7D756D] dark:text-neutral-400">Shortened from the model&apos;s takeaway; the full text is under Findings.</p>}
          </div>
        )}
        {lists && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <ClaimList
                title="What's true"
                claims={lists.truths}
                more={lists.moreTruths}
                empty="No claim was rated Supported."
                citations={citations}
                onShowMore={onShowClaims}
              />
              <ClaimList
                title="What's false or unproven"
                claims={lists.falseOrUnproven}
                more={lists.moreFalse}
                empty="No claim was rated false, misleading or unproven."
                citations={citations}
                onShowMore={onShowClaims}
              />
            </div>
            {lists.views > 0 && (
              <p className="text-[11px] text-[#7D756D] dark:text-neutral-400">
                {lists.views === 1 ? "One claim is a view" : `${lists.views} claims are views`}, not rated true or false, so {lists.views === 1 ? "it is" : "they are"} in neither list.
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  </section>
);
