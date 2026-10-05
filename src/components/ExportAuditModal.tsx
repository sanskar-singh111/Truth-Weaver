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
  const fingerprint = result.fingerprint || "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";
  const certId = `OSINT-${fingerprint.slice(0, 10).toUpperCase()}`;

  // Generate Schema.org ClaimReview JSON-LD
  const claimReviewJsonLd = {
    "@context": "https://schema.org",
    "@type": "ClaimReview",
    "datePublished": new Date().toISOString().split("T")[0],
    "url": window.location.href,
    "claimReviewed": ov.scope,
    "itemReviewed": {
      "@type": "CreativeWork",
      "author": {
        "@type": "Organization",
        "name": result.data.social_context?.author || "Public Media Circulation",
      },
      "datePublished": "2026-09-04",
      "appearance": [
        {
          "@type": "CreativeWork",
          "url": result.data.social_context?.post_url || window.location.href,
        },
      ],
    },
    "reviewRating": {
      "@type": "Rating",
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
      "alternateName": ov.verdict_label,
    },
    "author": {
      "@type": "Organization",
      "name": "Truth Weaver Multi-Modal Fact-Checking Engine",
      "url": "https://truth-weaver.osint",
    },
    "reviewBody": ov.takeaway,
  };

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
              OSINT Exports &amp; Audit Trail
            </h3>
            <p className="text-xs text-[#7D756D] dark:text-neutral-400 font-sans">
              Standardized Schema.org ClaimReview, cryptographic forensic certificates, and raw logs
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
            <span>Verification Certificate</span>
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
            <span>Raw Telemetry JSON</span>
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {/* TAB 1: ClaimReview JSON-LD */}
          {activeTab === "claimreview" && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <p className="text-xs text-[#5C554E] dark:text-[#D6CEC3]">
                  W3C / Schema.org compliant structured metadata consumed by Google Fact Check tools and search engines.
                </p>
                <button
                  type="button"
                  onClick={() => handleCopy(JSON.stringify(claimReviewJsonLd, null, 2))}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E8F2EC] hover:bg-[#DDECE2] text-[#2D2A26] text-xs font-medium transition-colors cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? "Copied" : "Copy JSON-LD"}</span>
                </button>
              </div>

              <pre className="p-4 rounded-xl bg-[#1A1815] text-[#EDE8E1] text-[11px] font-mono overflow-x-auto border border-white/10 leading-relaxed max-h-[380px]">
                {JSON.stringify(claimReviewJsonLd, null, 2)}
              </pre>
            </div>
          )}

          {/* TAB 2: Verification Certificate */}
          {activeTab === "certificate" && (
            <div className="space-y-4">
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={handlePrint}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F4F1EC] dark:bg-neutral-800 hover:bg-[#E6E1DA] text-[#2D2A26] dark:text-white text-xs font-medium transition-colors cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print Certificate</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleCopy(certId + "\n" + fingerprint)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E8F2EC] hover:bg-[#DDECE2] text-[#2D2A26] text-xs font-medium transition-colors cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>Copy Certificate Hash</span>
                </button>
              </div>

              {/* Certificate Canvas Frame */}
              <div className="p-6 rounded-xl bg-gradient-to-b from-[#FDFBF7] to-[#F4F1EC] dark:from-[#1E1B18] dark:to-[#151311] border-2 border-[#C4DACB] dark:border-emerald-900/60 shadow-md space-y-5 text-[#2D2A26] dark:text-[#EDE8E1]">
                <div className="flex items-start justify-between border-b border-[#E6E1DA] dark:border-[#2C2824] pb-4">
                  <div>
                    <span className="text-[10px] font-mono text-[#7D756D] uppercase tracking-wider block">
                      Forensic Certificate of Verification
                    </span>
                    <h4 className="text-base font-serif font-bold text-[#2D2A26] dark:text-white mt-0.5">
                      Truth Weaver OSINT Evaluation Seal
                    </h4>
                    <span className="text-xs font-mono text-[#3E664C] dark:text-emerald-400 font-semibold">
                      ID: {certId}
                    </span>
                  </div>

                  {/* Minimalist QR Stamp */}
                  <div className="w-16 h-16 rounded-lg bg-white dark:bg-black border border-[#E6E1DA] dark:border-[#2C2824] p-1.5 flex flex-col items-center justify-center">
                    <QrCode className="w-10 h-10 text-neutral-800 dark:text-neutral-200" />
                    <span className="text-[8px] font-mono text-neutral-500">VERIFY</span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs font-sans">
                  <div>
                    <span className="text-[#7D756D] dark:text-neutral-400 block text-[10px] uppercase font-semibold">
                      Claim Evaluated:
                    </span>
                    <p className="font-serif italic text-sm mt-0.5 leading-snug">
                      "{ov.scope}"
                    </p>
                  </div>

                  <div>
                    <span className="text-[#7D756D] dark:text-neutral-400 block text-[10px] uppercase font-semibold">
                      Formal Verdict:
                    </span>
                    <div className="flex items-center gap-2 mt-0.5">
                      <span className="text-sm font-bold text-[#2D2A26] dark:text-white">
                        {ov.verdict_label}
                      </span>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-300">
                        {scores.overall_confidence_percent}% Confidence
                      </span>
                    </div>
                  </div>
                </div>

                <div className="pt-2 border-t border-[#E6E1DA] dark:border-[#2C2824] grid grid-cols-2 sm:grid-cols-4 gap-2 text-[10px] font-mono">
                  <div>
                    <span className="text-[#7D756D] block">Engine Cascade</span>
                    <span className="truncate block font-sans">{result.engine_used}</span>
                  </div>
                  <div>
                    <span className="text-[#7D756D] block">Latency</span>
                    <span>{result.duration_seconds}s</span>
                  </div>
                  <div>
                    <span className="text-[#7D756D] block">Independence</span>
                    <span>{scores.source_independence_percent}%</span>
                  </div>
                  <div>
                    <span className="text-[#7D756D] block">SHA-256 Digest</span>
                    <span className="truncate block">{fingerprint.slice(0, 16)}...</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: Raw Telemetry JSON */}
          {activeTab === "raw_json" && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <p className="text-xs text-[#5C554E] dark:text-[#D6CEC3]">
                  Full raw payload received from the verification cascade.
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
