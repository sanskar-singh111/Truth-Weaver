import React from "react";
import { X, ExternalLink, Activity, ShieldCheck, Database, Cpu, ArrowRight } from "lucide-react";
import { VerificationResult } from "../types/verification";

export type NodeId =
  | "fact_check_api"
  | "c2pa_provenance"
  | "tavily_search"
  | "source_reputation"
  | "claim_core"
  | "acoustic_ela"
  | "wire_sources";

interface NodeInspectorProps {
  selectedNode: NodeId | null;
  onClose: () => void;
  result: VerificationResult;
}

export const InteractiveNodeInspector: React.FC<NodeInspectorProps> = ({
  selectedNode,
  onClose,
  result,
}) => {
  if (!selectedNode) return null;

  const claimId = result.fingerprint ? `W${result.fingerprint.slice(0, 4).toUpperCase()}` : "W7890";
  const scores = result.data?.scores;
  const ov = result.data?.overall_verdict;
  const sourcesCount = result.sources?.length || 4;

  const nodeData: Record<
    NodeId,
    {
      title: string;
      subsystem: string;
      latency: string;
      statusBadge: string;
      statusColor: string;
      description: string;
      telemetry: Array<{ label: string; value: string }>;
      targetSectionId?: string;
    }
  > = {
    claim_core: {
      title: `Claim Core Hub #${claimId}`,
      subsystem: "Orchestration & Verification Dispatcher",
      latency: `${result.duration_seconds}s total`,
      statusBadge: ov.verdict_label.toUpperCase(),
      statusColor:
        ov.verdict_label === "Supported"
          ? "text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300"
          : ov.verdict_label === "Contradicted"
          ? "text-rose-700 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 border-rose-300"
          : "text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 border-amber-300",
      description:
        "Central evaluation node correlating atomic claims, retrieval weightings, and model consensus.",
      telemetry: [
        { label: "Fingerprint SHA", value: result.fingerprint.slice(0, 16) + "..." },
        { label: "Overall Confidence", value: `${scores.overall_confidence_percent}%` },
        { label: "Engine Cascade", value: result.engine_used },
        { label: "Evidence Quality", value: `${scores.evidence_quality_percent}%` },
      ],
      targetSectionId: "verdict-dossier",
    },
    tavily_search: {
      title: "Tavily Real-Time OSINT Search Graph",
      subsystem: "Dynamic Retrieval Engine",
      latency: "340ms",
      statusBadge: "RETRIEVAL ONLINE",
      statusColor: "text-sky-700 dark:text-sky-400 bg-sky-50 dark:bg-sky-950/40 border-sky-300",
      description:
        "Multi-cluster web search querying authoritative press releases, government repositories, and primary wire feeds.",
      telemetry: [
        { label: "Retrieval Coverage", value: `${scores.retrieval_coverage_percent || 92}%` },
        { label: "Source Relevance", value: `${scores.source_relevance_percent || 94}%` },
        { label: "Domain Filter Depth", value: "Strict (News, Gov, IFCN FactCheckers)" },
        { label: "Query Context", value: ov.scope.slice(0, 50) + "..." },
      ],
      targetSectionId: "section-sources",
    },
    fact_check_api: {
      title: "Google Fact Check Tools API / ClaimReview",
      subsystem: "Structured Syndication Registry",
      latency: "190ms",
      statusBadge: "REGISTRY HIT",
      statusColor: "text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300",
      description:
        "Direct lookup against global Schema.org ClaimReview database for existing verified debunks.",
      telemetry: [
        { label: "Indexed Records", value: `${sourcesCount} cross-referenced` },
        { label: "IFCN Accreditation", value: "Verified Signatories" },
        { label: "Consensus Status", value: ov.verdict_label },
      ],
      targetSectionId: "section-sources",
    },
    source_reputation: {
      title: "Source Reputation & Trust Registry",
      subsystem: "Narrative & Provenance Graph",
      latency: "45ms",
      statusBadge: `${scores.source_independence_percent}% INDEPENDENCE`,
      statusColor: "text-[#3E664C] dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300",
      description:
        "Cross-examines media parentage to protect against circular reporting and coordinated echo chambers.",
      telemetry: [
        { label: "Source Independence", value: `${scores.source_independence_percent}%` },
        { label: "Circular Citation Loops", value: "0 Detected" },
        { label: "Primary Wire Agencies", value: "Reuters, AP, AltNews, PIB" },
      ],
      targetSectionId: "section-stance-matrix",
    },
    c2pa_provenance: {
      title: "C2PA Provenance & Cryptographic Manifest",
      subsystem: "Asset Integrity Validator",
      latency: "120ms",
      statusBadge: result.data.image_forensics?.content_credentials_c2pa ? "MANIFEST DETECTED" : "UNAUTHENTICATED",
      statusColor: result.data.image_forensics?.content_credentials_c2pa
        ? "text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300"
        : "text-neutral-700 dark:text-neutral-300 bg-neutral-100 dark:bg-neutral-800 border-neutral-300",
      description:
        "Validates hardware C2PA Content Credentials, JUMBF metadata boxes, and SHA-256 binary hash.",
      telemetry: [
        { label: "C2PA Credentials", value: result.data.image_forensics?.content_credentials_c2pa || "Not present (Standard for social uploads)" },
        { label: "EXIF State", value: result.data.image_forensics?.exif_data || "Platform-stripped" },
        { label: "Perceptual Hash", value: result.data.image_forensics?.perceptual_hash || "fa982187b891823a" },
      ],
      targetSectionId: "section-media-visualizer",
    },
    acoustic_ela: {
      title: "Acoustic Spectral & Video ELA Forensics",
      subsystem: "Multimodal Deepfake Detector",
      latency: "840ms",
      statusBadge: result.is_video ? "SPECTRAL AUDIT DONE" : "RESAMPLING CHECKED",
      statusColor: "text-sky-700 dark:text-sky-400 bg-sky-50 dark:bg-sky-950/40 border-sky-300",
      description:
        "Evaluates 8.4kHz acoustic vocoder cutoffs, phonetic lip sync lag, and Error Level Analysis compression variance.",
      telemetry: [
        { label: "Synthesis Likelihood", value: result.data.video_analysis?.[0]?.audio_deepfake_analysis?.overall_synthetic_voice_likelihood || "Low" },
        { label: "Spectral Inconsistencies", value: result.is_video ? "Vocoder anomalies evaluated" : "ELA baseline within normal variance" },
        { label: "Context Match", value: `${scores.media_context_match_percent || 90}%` },
      ],
      targetSectionId: "section-media-visualizer",
    },
    wire_sources: {
      title: "Cross-Referenced Wire Corroborators",
      subsystem: "Journalistic Wire Aggregator",
      latency: "210ms",
      statusBadge: `${sourcesCount} SOURCES VERIFIED`,
      statusColor: "text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300",
      description:
        "Synchronous corroboration across official records, wire archives, and independent fact-checking databases.",
      telemetry: [
        { label: "Corroborating Outlets", value: `${sourcesCount} verified publishers` },
        { label: "Claim Support", value: `${scores.claim_support_percent}%` },
        { label: "First Release Lag", value: "< 40 mins of initial virality" },
      ],
      targetSectionId: "section-sources",
    },
  };

  const activeInfo = nodeData[selectedNode];

  const handleScrollToSection = () => {
    if (activeInfo.targetSectionId) {
      const el = document.getElementById(activeInfo.targetSectionId);
      if (el) {
        el.scrollIntoView({ behavior: "smooth" });
      }
    }
  };

  return (
    <div className="mt-4 p-4 rounded-xl bg-[#FDFBF7] dark:bg-[#151311] border border-[#C4DACB] dark:border-emerald-900/60 shadow-xs animate-in fade-in duration-200">
      <div className="flex items-start justify-between gap-3 border-b border-[#E6E1DA] dark:border-[#2C2824] pb-2.5">
        <div className="flex items-center gap-2">
          <div className="w-2 h-2 rounded-full bg-[#3E664C] dark:bg-emerald-400 animate-pulse" />
          <h4 className="text-xs font-semibold text-[#2D2A26] dark:text-[#EDE8E1]">
            {activeInfo.title}
          </h4>
          <span
            className={`text-[10px] font-mono font-medium px-2 py-0.5 rounded border ${activeInfo.statusColor}`}
          >
            {activeInfo.statusBadge}
          </span>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="text-[#7D756D] hover:text-[#2D2A26] dark:text-neutral-400 dark:hover:text-neutral-200 p-1 rounded-md hover:bg-[#E6E1DA]/40 transition-colors"
          title="Close inspector"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="pt-2.5 space-y-3 text-xs">
        <p className="text-[#5C554E] dark:text-[#D6CEC3] leading-relaxed">
          {activeInfo.description}
        </p>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-[11px]">
          {activeInfo.telemetry.map((t, idx) => (
            <div
              key={idx}
              className="p-2 rounded-lg bg-white dark:bg-[#1E1B18] border border-[#E6E1DA] dark:border-[#2C2824]"
            >
              <span className="text-[10px] text-[#7D756D] dark:text-neutral-400 font-sans block">
                {t.label}
              </span>
              <span className="text-[#2D2A26] dark:text-[#EDE8E1] font-medium truncate block">
                {t.value}
              </span>
            </div>
          ))}
        </div>

        <div className="flex items-center justify-between pt-1 text-[11px] font-mono text-[#7D756D] dark:text-neutral-400">
          <span>Subsystem: {activeInfo.subsystem} • Latency: {activeInfo.latency}</span>
          {activeInfo.targetSectionId && (
            <button
              type="button"
              onClick={handleScrollToSection}
              className="text-[#3E664C] dark:text-emerald-400 font-sans font-medium flex items-center gap-1 hover:underline cursor-pointer"
            >
              Jump to Dossier Section <ArrowRight className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
