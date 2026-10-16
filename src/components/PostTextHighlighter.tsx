import React, { useState, useMemo } from "react";
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Highlighter,
  Info,
  ShieldCheck,
  Copy,
  Check,
  X,
} from "lucide-react";
import { VerificationResult, IncorrectTextSegment } from "../types/verification";
import { CitedText } from "./CitedText";
import { OPINION_NOTE } from "../lib/mediaFacts";

interface PostTextHighlighterProps {
  postText?: string;
  result: VerificationResult;
  title?: string;
  subtitle?: string;
  className?: string;
  compact?: boolean;
}

interface TextSpan {
  text: string;
  isIncorrect: boolean;
  issue?: string;
  verdict?: string;
}

/**
 * Finds the segments of the post text that the model flagged as false or misleading,
 * from its text audit and its Contradicted / Misleading atomic claims. It never picks a
 * sentence on its own: with nothing flagged, nothing is highlighted.
 */
export function extractIncorrectSegments(
  text: string,
  result: VerificationResult
): { hasInaccuracies: boolean; segments: IncorrectTextSegment[] } {
  if (!text || !text.trim()) {
    return { hasInaccuracies: false, segments: [] };
  }
  // The server set this verdict to Unverified because the model cited no usable source, so
  // the statements the model flagged rest on the same unsupported answer
  if (result.verdict_adjustment) {
    return { hasInaccuracies: false, segments: [] };
  }

  const ov = result.data.overall_verdict;
  // An opinion is not rated true or false, so no part of it is marked as false
  if (ov.verdict_label === "Opinion") {
    return { hasInaccuracies: false, segments: [] };
  }
  const isOverallSupported = ov.verdict_label === "Supported";
  const explicitAudit = result.data.text_audit;

  // 1. If explicit text audit says no inaccuracies AND overall is supported
  if (explicitAudit && explicitAudit.has_inaccuracies === false && isOverallSupported) {
    return { hasInaccuracies: false, segments: [] };
  }

  const foundSegments: IncorrectTextSegment[] = [];

  // 2. Add any segments from explicit text_audit
  if (explicitAudit?.incorrect_segments && explicitAudit.incorrect_segments.length > 0) {
    for (const seg of explicitAudit.incorrect_segments) {
      if (seg.segment_text && text.toLowerCase().includes(seg.segment_text.toLowerCase())) {
        foundSegments.push(seg);
      }
    }
  }

  // 3. Extract from atomic claims with Contradicted or Misleading verdicts
  const atomicClaims = result.data.atomic_claims || [];
  for (const claim of atomicClaims) {
    if (claim.verdict === "Contradicted" || claim.verdict === "Misleading") {
      // Find matching sentences or key phrases in text
      const cleanClaim = claim.claim_text.trim();
      
      // Check direct inclusion
      if (text.toLowerCase().includes(cleanClaim.toLowerCase())) {
        if (!foundSegments.some((s) => s.segment_text.toLowerCase() === cleanClaim.toLowerCase())) {
          foundSegments.push({
            segment_text: cleanClaim,
            issue: claim.reasoning,
            verdict: claim.verdict,
          });
        }
      } else {
        // Sentence-level fuzzy search
        const sentences = text.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [text];
        for (const rawSent of sentences) {
          const sent = rawSent.trim();
          if (sent.length < 15) continue;
          
          // Check common distinctive words (excluding stopwords)
          const stopwords = new Set([
            "the", "is", "at", "which", "on", "a", "an", "and", "or", "in", "to",
            "of", "for", "with", "this", "that", "it", "by", "from", "as", "are",
            "was", "were", "be", "been", "has", "have", "had", "watch", "before",
            "breaking", "alert", "share"
          ]);
          const claimWords = cleanClaim
            .toLowerCase()
            .replace(/[^\w\s]/g, "")
            .split(/\s+/)
            .filter((w) => w.length > 3 && !stopwords.has(w));

          const sentLower = sent.toLowerCase();
          const matchCount = claimWords.filter((w) => sentLower.includes(w)).length;
          
          if (claimWords.length > 0 && matchCount / claimWords.length >= 0.45) {
            if (!foundSegments.some((s) => s.segment_text.toLowerCase() === sent.toLowerCase())) {
              foundSegments.push({
                segment_text: sent,
                issue: claim.reasoning,
                verdict: claim.verdict,
              });
            }
          }
        }
      }
    }
  }

  // If after checks, no inaccuracies found or overall is supported
  const hasInaccuracies = foundSegments.length > 0 && !isOverallSupported;

  return {
    hasInaccuracies,
    segments: hasInaccuracies ? foundSegments : [],
  };
}

/**
 * Splits text into spans (either normal colored or red highlighted)
 */
function buildHighlightedSpans(
  text: string,
  incorrectSegments: IncorrectTextSegment[]
): TextSpan[] {
  if (incorrectSegments.length === 0) {
    return [{ text, isIncorrect: false }];
  }

  // Find all matches with their start and end indices
  interface MatchRange {
    start: number;
    end: number;
    issue: string;
    verdict?: string;
  }

  const matches: MatchRange[] = [];

  for (const seg of incorrectSegments) {
    const query = seg.segment_text.trim();
    if (!query) continue;

    let searchIndex = 0;
    const lowerText = text.toLowerCase();
    const lowerQuery = query.toLowerCase();

    while (searchIndex < text.length) {
      const idx = lowerText.indexOf(lowerQuery, searchIndex);
      if (idx === -1) break;

      matches.push({
        start: idx,
        end: idx + query.length,
        issue: seg.issue,
        verdict: seg.verdict,
      });

      searchIndex = idx + query.length;
    }
  }

  if (matches.length === 0) {
    return [{ text, isIncorrect: false }];
  }

  // Sort matches by start position
  matches.sort((a, b) => a.start - b.start);

  // Merge overlapping matches
  const merged: MatchRange[] = [];
  for (const m of matches) {
    if (merged.length === 0) {
      merged.push(m);
    } else {
      const prev = merged[merged.length - 1];
      if (m.start <= prev.end) {
        prev.end = Math.max(prev.end, m.end);
        if (!prev.issue.includes(m.issue)) {
          prev.issue = `${prev.issue} | ${m.issue}`;
        }
      } else {
        merged.push(m);
      }
    }
  }

  // Assemble spans
  const spans: TextSpan[] = [];
  let currentIndex = 0;

  for (const m of merged) {
    if (m.start > currentIndex) {
      spans.push({
        text: text.slice(currentIndex, m.start),
        isIncorrect: false,
      });
    }

    spans.push({
      text: text.slice(m.start, m.end),
      isIncorrect: true,
      issue: m.issue,
      verdict: m.verdict,
    });

    currentIndex = m.end;
  }

  if (currentIndex < text.length) {
    spans.push({
      text: text.slice(currentIndex),
      isIncorrect: false,
    });
  }

  return spans;
}

export const PostTextHighlighter: React.FC<PostTextHighlighterProps> = ({
  postText,
  result,
  title,
  subtitle,
  className = "",
  compact = false,
}) => {
  const [activeHighlight, setActiveHighlight] = useState<IncorrectTextSegment | null>(null);
  const [copied, setCopied] = useState(false);

  // Effective text to display
  const text = useMemo(() => {
    return (
      postText ||
      result.data.social_context?.original_post_content ||
      result.social_context?.original_post_content ||
      result.submitted_claim ||
      result.data.overall_verdict.scope ||
      ""
    ).trim();
  }, [postText, result]);

  const { hasInaccuracies, segments } = useMemo(() => {
    return extractIncorrectSegments(text, result);
  }, [text, result]);

  const spans = useMemo(() => {
    return buildHighlightedSpans(text, segments);
  }, [text, segments]);

  // Overlapping segments merge into one highlight, so count the highlights themselves
  const highlightedCount = spans.filter((span) => span.isIncorrect).length;

  const handleCopy = () => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (!text) return null;

  // Set by the server when the text shown is the words in a URL, not text read from the page
  const contentNote = result.data.social_context?.content_note || result.social_context?.content_note;

  // What can honestly be said when nothing is highlighted: only a Supported verdict
  // means the text was found accurate.
  const verdictLabel = result.data.overall_verdict.verdict_label;
  const isSupported = !result.is_fallback && verdictLabel === "Supported";
  const isOpinion = !result.is_fallback && verdictLabel === "Opinion";
  const noFlagBadge = result.is_fallback
    ? "Not checked"
    : isSupported
    ? "Accurate"
    : isOpinion
    ? "Opinion"
    : "No specific false statement identified";
  const noFlagSummary = result.is_fallback
    ? "No model checked this text, so nothing is highlighted."
    : isSupported
    ? "Rated Supported. No statement was flagged as false."
    : isOpinion
    ? `${OPINION_NOTE} Nothing is highlighted.`
    : `Rated ${verdictLabel} overall. No specific statement was flagged as false, so nothing is highlighted.`;

  return (
    <div
      id="post-text-highlighter-audit"
      className={`rounded-xl border transition-all ${
        hasInaccuracies
          ? "border-rose-200 dark:border-rose-900/60 bg-[#FFFDFD] dark:bg-[#1A1214]"
          : "border-[#E6E1DA] dark:border-[#2C2824] bg-white dark:bg-[#1E1B18]"
      } p-4 sm:p-5 shadow-xs space-y-3.5 ${className}`}
    >
      {/* Header bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-2.5 border-b border-[#F4F1EC] dark:border-[#282420]">
        <div className="flex items-center gap-2">
          <div
            className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
              hasInaccuracies
                ? "bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-800"
                : isSupported
                ? "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800"
                : "bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400 border border-neutral-200 dark:border-neutral-700"
            }`}
          >
            {hasInaccuracies ? (
              <Highlighter className="w-4 h-4 text-rose-600 dark:text-rose-400" />
            ) : isSupported ? (
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <Info className="w-4 h-4" />
            )}
          </div>
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#2D2A26] dark:text-[#EDE8E1] flex items-center gap-1.5">
              <span>{title || "Post Text Factual Highlighter"}</span>
              {hasInaccuracies ? (
                <span className="text-[10px] px-1.5 py-0.2 rounded bg-rose-500/15 text-rose-700 dark:text-rose-300 font-mono font-semibold">
                  Inaccuracies Flagged
                </span>
              ) : (
                <span
                  className={`text-[10px] px-1.5 py-0.2 rounded font-mono font-semibold ${
                    isSupported
                      ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                      : "bg-neutral-500/15 text-neutral-600 dark:text-neutral-300"
                  }`}
                >
                  {noFlagBadge}
                </span>
              )}
            </h4>
            <p className="text-[11px] text-[#7D756D] dark:text-neutral-400">
              {subtitle ||
                (hasInaccuracies
                  ? "Statements the model flagged as false or misleading are highlighted in red below"
                  : noFlagSummary)}
            </p>
          </div>
        </div>

        {/* Action / Copy button */}
        <div className="flex items-center gap-2 self-end sm:self-center">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 text-[11px] font-mono text-[#7D756D] dark:text-neutral-400 hover:text-[#2D2A26] dark:hover:text-[#EDE8E1] px-2 py-1 rounded bg-[#F4F1EC] dark:bg-neutral-800 border border-[#E6E1DA] dark:border-[#2C2824] transition-colors cursor-pointer"
            title="Copy original post text"
          >
            {copied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
            <span>{copied ? "Copied" : "Copy Text"}</span>
          </button>
        </div>
      </div>

      {/* Main Text Content Box with Red Highlighter styling */}
      <div
        className={`p-4 rounded-xl border leading-relaxed text-sm font-sans tracking-normal select-text ${
          hasInaccuracies
            ? "bg-[#FCF9F9] dark:bg-[#150F11] border-rose-100 dark:border-rose-950 text-[#2D2A26] dark:text-[#EDE8E1]"
            : "bg-[#FDFBF7] dark:bg-[#121110] border-[#E6E1DA] dark:border-[#2C2824] text-[#2D2A26] dark:text-[#EDE8E1]"
        }`}
      >
        {spans.map((span, idx) => {
          if (!span.isIncorrect) {
            // NORMAL COLOURED TEXT: kept exactly standard/normal
            return (
              <span
                key={idx}
                className="text-[#2D2A26] dark:text-[#EDE8E1] transition-colors"
              >
                {span.text}
              </span>
            );
          }

          // RED HIGHLIGHTER for what is wrong:
          // Distinct red highlighter aesthetic with soft background marker pen fill and bottom stroke
          return (
            <mark
              key={idx}
              onClick={() =>
                setActiveHighlight({
                  segment_text: span.text,
                  issue: span.issue || "No explanation was provided.",
                  verdict: span.verdict || "Flagged",
                })
              }
              title={`Click to view why this was flagged: ${span.issue || "no explanation provided"}`}
              className="bg-rose-500/25 hover:bg-rose-500/35 dark:bg-rose-500/35 dark:hover:bg-rose-500/45 text-rose-950 dark:text-rose-100 border-b-2 border-rose-600 dark:border-rose-400 px-1 py-0.5 rounded-xs font-semibold cursor-pointer transition-all duration-150 inline-block my-0.5"
            >
              {span.text}
              <AlertOctagon className="w-3 h-3 inline-block ml-1 text-rose-600 dark:text-rose-400 align-baseline" />
            </mark>
          );
        })}
      </div>

      {contentNote && (
        <p id="post-text-content-note" className="flex items-start gap-1.5 text-[11px] text-[#7D756D] dark:text-neutral-400 leading-relaxed">
          <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span>{contentNote}</span>
        </p>
      )}

      {/* Interactive Debunk Inspector Drawer for Clicked/Active Highlight */}
      {activeHighlight && (
        <div className="p-3.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800/80 text-xs space-y-2 animate-in fade-in duration-200">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-1.5 text-rose-700 dark:text-rose-300 font-bold uppercase tracking-wider text-[11px]">
              <AlertTriangle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
              <span>Why This Statement Was Flagged:</span>
              <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-rose-600 text-white">
                {activeHighlight.verdict?.toUpperCase() || "FLAGGED"}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setActiveHighlight(null)}
              className="text-rose-600 dark:text-rose-400 hover:text-rose-800 cursor-pointer px-1"
              title="Close"
              aria-label="Close"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <p className="font-mono text-rose-900 dark:text-rose-200 bg-white/70 dark:bg-neutral-900/60 p-2 rounded border border-rose-200 dark:border-rose-900 text-[11px]">
            "{activeHighlight.segment_text}"
          </p>
          <p className="text-rose-800 dark:text-rose-300 text-xs leading-relaxed font-sans">
            <strong>Model&apos;s explanation:</strong>{" "}
            <CitedText text={activeHighlight.issue} citations={result.citations} />
          </p>
        </div>
      )}

      {/* Footer Legend Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-[#7D756D] dark:text-neutral-400">
        <div className="flex items-center gap-3">
          {hasInaccuracies ? (
            <>
              <div className="flex items-center gap-1.5">
                <span className="inline-block w-3.5 h-3 bg-rose-500/30 border-b-2 border-rose-600 rounded-xs" />
                <span className="font-medium text-rose-700 dark:text-rose-400">Red highlight = flagged by the model</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="inline-block w-3.5 h-3 bg-[#E6E1DA] dark:bg-neutral-700 rounded-xs" />
                <span>Normal text = not flagged</span>
              </div>
            </>
          ) : isSupported ? (
            <div className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-medium">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              <span>{noFlagSummary}</span>
            </div>
          ) : (
            <div className="flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5" />
              <span>{noFlagSummary}</span>
            </div>
          )}
        </div>

        {hasInaccuracies && highlightedCount > 0 && (
          <span className="font-mono text-[10px] text-rose-600 dark:text-rose-400">
            {highlightedCount} flagged passage{highlightedCount === 1 ? "" : "s"} highlighted
          </span>
        )}
      </div>
    </div>
  );
};
