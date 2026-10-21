import React, { useState } from "react";
import {
  X,
  Copy,
  Check,
  Download,
  FileCode,
  Shield,
  QrCode,
  FileJson,
  Printer,
  ExternalLink,
} from "lucide-react";
import { VerificationResult } from "../types/verification";
import { OPINION_NOTE, headlineConfidence, isOpinionResult } from "../lib/mediaFacts";
import { postAuthor } from "../lib/postAuthor";

interface ExportAuditModalProps {
  isOpen: boolean;
  onClose: () => void;
  result: VerificationResult;
}

export const ExportAuditModal: React.FC<ExportAuditModalProps> = ({
  isOpen,
  onClose,
  result,
}) => {
  const [activeTab, setActiveTab] = useState<"claimreview" | "certificate" | "raw_json">("claimreview");
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const ov = result.data.overall_verdict;
  const scores = result.data.scores;
  const isFallback = Boolean(result.is_fallback);
  const fingerprint = result.fingerprint || "";
  const reportId = fingerprint ? `TW-${fingerprint.slice(0, 10).toUpperCase()}` : "";
  const percent = (v?: number | null) => (typeof v === "number" ? `${v}%` : "Not provided");
  const social = result.data.social_context || result.social_context;
  // The text that was actually submitted; the verdict's scope is the model's paraphrase
  const claimText = social?.original_post_content || result.submitted_claim || ov.scope;

  // Schema.org ClaimReview JSON-LD built from this result only. Fields the result does not
  // contain (the claim's author, where it appeared, when it was published) are left out.
  const itemReviewed: Record<string, unknown> = { "@type": "CreativeWork" };
  const authorName = postAuthor(social).name;
  if (authorName) {
    itemReviewed.author = { "@type": "Person", "name": authorName };
  }
  if (social?.post_url) {
    itemReviewed.appearance = [{ "@type": "CreativeWork", "url": social.post_url }];
  }

  const claimReviewJsonLd = {
    "@context": "https://schema.org",
    "@type": "ClaimReview",
    "datePublished": new Date().toISOString().split("T")[0],
    "claimReviewed": claimText,
    itemReviewed,
    "reviewRating": {
      "@type": "Rating",
      // An opinion is not rated true or false, so it gets no number on the 1 to 5 scale
      ...(ov.verdict_label === "Opinion"
        ? {}
        : {
            "ratingValue":
              ov.verdict_label === "Supported"
                ? 5
                : ov.verdict_label === "Contradicted"
                ? 1
                : ov.verdict_label === "Misleading"
                ? 2
                : 3,
            "bestRating": 5,
            "worstRating": 1,
          }),
      "alternateName": ov.verdict_label,
    },
    "author": {
      "@type": "Organization",
      "name": "Truth Weaver (automated)",
    },
    "reviewBody": ov.takeaway,
  };
  const claimReviewText = JSON.stringify(claimReviewJsonLd, null, 2);

  const handleCopy = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="relative w-full max-w-3xl max-h-[90vh] flex flex-col bg-white dark:bg-[#1E1B18] rounded-2xl border border-[#E6E1DA] dark:border-[#2C2824] shadow-2xl overflow-hidden">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E6E1DA] dark:border-[#2C2824]">
          <div>
            <h3 className="text-base font-serif font-semibold text-[#2D2A26] dark:text-[#EDE8E1]">
              Exports
            </h3>
            <p className="text-xs text-[#7D756D] dark:text-neutral-400 font-sans">
              Schema.org ClaimReview markup, a summary card, and the raw server response
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#7D756D] hover:text-[#2D2A26] dark:text-neutral-400 dark:hover:text-neutral-200 hover:bg-[#F4F1EC] dark:hover:bg-neutral-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Navigation */}
        <div className="flex items-center gap-2 px-6 pt-3 border-b border-[#E6E1DA] dark:border-[#2C2824] bg-[#FDFBF7] dark:bg-[#151311]">
          <button
            type="button"
            onClick={() => setActiveTab("claimreview")}
            className={`pb-2.5 px-3 text-xs font-medium border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 ${
              activeTab === "claimreview"
                ? "border-[#3E664C] text-[#3E664C] dark:text-emerald-400 dark:border-emerald-400 font-semibold"
                : "border-transparent text-[#7D756D] hover:text-[#2D2A26] dark:text-neutral-400"
            }`}
          >
            <FileCode className="w-3.5 h-3.5" />
            <span>ClaimReview (JSON-LD)</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("certificate")}
            className={`pb-2.5 px-3 text-xs font-medium border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 ${
              activeTab === "certificate"
                ? "border-[#3E664C] text-[#3E664C] dark:text-emerald-400 dark:border-emerald-400 font-semibold"
                : "border-transparent text-[#7D756D] hover:text-[#2D2A26] dark:text-neutral-400"
            }`}
          >
            <Shield className="w-3.5 h-3.5" />
            <span>Summary Card</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("raw_json")}
            className={`pb-2.5 px-3 text-xs font-medium border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 ${
              activeTab === "raw_json"
                ? "border-[#3E664C] text-[#3E664C] dark:text-emerald-400 dark:border-emerald-400 font-semibold"
                : "border-transparent text-[#7D756D] hover:text-[#2D2A26] dark:text-neutral-400"
            }`}
          >
            <FileJson className="w-3.5 h-3.5" />
            <span>Raw Response JSON</span>
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {/* TAB 1: ClaimReview JSON-LD */}
          {activeTab === "claimreview" &&
            (isFallback ? (
              <p className="text-xs text-[#5C554E] dark:text-[#D6CEC3] leading-relaxed">
                No ClaimReview is available: no model answered this request, so there is no review to export.
              </p>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-xs text-[#5C554E] dark:text-[#D6CEC3]">
                    Schema.org ClaimReview markup generated from this result. The rating is the model&apos;s verdict; this app does not publish the markup anywhere.
                  </p>
                  <button
                    type="button"
                    onClick={() => handleCopy(claimReviewText)}
                    className="shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E8F2EC] hover:bg-[#DDECE2] text-[#2D2A26] text-xs font-medium transition-colors cursor-pointer"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copied ? "Copied" : "Copy JSON-LD"}</span>
                  </button>
                </div>

                <pre className="p-4 rounded-xl bg-[#1A1815] text-[#EDE8E1] text-[11px] font-mono overflow-x-auto border border-white/10 leading-relaxed max-h-[380px]">
                  {claimReviewText}
                </pre>
              </div>
            ))}

          {/* TAB 2: Summary card (a plain recap of this result, not a certificate) */}
          {activeTab === "certificate" && (
            <div className="space-y-4">
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={handlePrint}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F4F1EC] dark:bg-neutral-800 hover:bg-[#E6E1DA] text-[#2D2A26] dark:text-white text-xs font-medium transition-colors cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleCopy(fingerprint)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E8F2EC] hover:bg-[#DDECE2] text-[#2D2A26] text-xs font-medium transition-colors cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>Copy Request ID</span>
                </button>
              </div>

              <div className="p-6 rounded-xl bg-gradient-to-b from-[#FDFBF7] to-[#F4F1EC] dark:from-[#1E1B18] dark:to-[#151311] border-2 border-[#E6E1DA] dark:border-[#2C2824] shadow-md space-y-5 text-[#2D2A26] dark:text-[#EDE8E1]">
                <div className="border-b border-[#E6E1DA] dark:border-[#2C2824] pb-4">
                  <span className="text-[10px] font-mono text-[#7D756D] uppercase tracking-wider block">
                    Automated verification summary (not a certificate)
                  </span>
                  <h4 className="text-base font-serif font-bold text-[#2D2A26] dark:text-white mt-0.5">
                    Truth Weaver Result
                  </h4>
                  {reportId && (
                    <span className="text-xs font-mono text-[#7D756D] dark:text-neutral-400 font-semibold">
                      ID: {reportId}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs font-sans">
                  <div>
                    <span className="text-[#7D756D] dark:text-neutral-400 block text-[10px] uppercase font-semibold">
                      Claim:
                    </span>
                    <p className="font-serif italic text-sm mt-0.5 leading-snug">
                      "{claimText}"
                    </p>
                  </div>

                  <div>
                    <span className="text-[#7D756D] dark:text-neutral-400 block text-[10px] uppercase font-semibold">
                      Verdict:
                    </span>
                    <div className="flex flex-wrap items-center gap-2 mt-0.5">
                      <span className="text-sm font-bold text-[#2D2A26] dark:text-white">
                        {result.media_check_only ? "None: media check, no claim was submitted" : isFallback ? "Not checked (no model answered)" : ov.verdict_label}
                      </span>
                      {headlineConfidence(result) !== null && (
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300">
                          {headlineConfidence(result)}% model confidence
                        </span>
                      )}
                      {!isFallback && !result.media_check_only && ov.verdict_label === "Opinion" && (
                        <span className="text-[10px] text-[#7D756D] dark:text-neutral-400">{OPINION_NOTE}</span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="pt-2 border-t border-[#E6E1DA] dark:border-[#2C2824] grid grid-cols-2 sm:grid-cols-4 gap-2 text-[10px] font-mono">
                  <div>
                    <span className="text-[#7D756D] block">Engine</span>
                    <span className="truncate block font-sans" title={result.engine_used}>{result.engine_used}</span>
                  </div>
                  <div>
                    <span className="text-[#7D756D] block">Request time</span>
                    <span>{result.duration_seconds}s</span>
                  </div>
                  {/* A model score: not shown for an Opinion, like the scores block in the report */}
                  {!isOpinionResult(result) && (
                    <div>
                      <span className="text-[#7D756D] block">Independence (model)</span>
                      <span>{percent(scores.source_independence_percent)}</span>
                    </div>
                  )}
                  <div>
                    <span className="text-[#7D756D] block">Request ID</span>
                    <span className="truncate block">{fingerprint ? `${fingerprint.slice(0, 16)}...` : "Not provided"}</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: Raw response JSON */}
          {activeTab === "raw_json" && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <p className="text-xs text-[#5C554E] dark:text-[#D6CEC3]">
                  The full response the server returned for this request.
                </p>
                <button
                  type="button"
                  onClick={() => handleCopy(JSON.stringify(result, null, 2))}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E8F2EC] hover:bg-[#DDECE2] text-[#2D2A26] text-xs font-medium transition-colors cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? "Copied" : "Copy Raw JSON"}</span>
                </button>
              </div>

              <pre className="p-4 rounded-xl bg-[#1A1815] text-[#EDE8E1] text-[11px] font-mono overflow-x-auto border border-white/10 leading-relaxed max-h-[380px]">
                {JSON.stringify(result, null, 2)}
              </pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
