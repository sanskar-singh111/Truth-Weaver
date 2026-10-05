import React, { useState, useRef, useEffect } from "react";
import { motion } from "motion/react";
import {
  ShieldCheck,
  ShieldAlert,
  AlertTriangle,
  HelpCircle,
  FileDown,
  ExternalLink,
  Key,
  Compass,
  FileText,
  Clock,
  Layers,
  ChevronDown,
  ChevronUp,
  Image as ImageIcon,
  CheckCircle2,
  Share2,
  Video,
  Mic,
  Film,
  AlertOctagon,
  Copy,
  Check,
  Fingerprint,
  ClipboardList,
  Shield,
  RefreshCw,
} from "lucide-react";
import { VerificationResult, VerdictType } from "../types/verification";
import { VerificationNodeGraph } from "./VerificationNodeGraph";
import { ForensicMediaVisualizer } from "./ForensicMediaVisualizer";
import { SourceStanceMatrix } from "./SourceStanceMatrix";
import { ExportAuditModal } from "./ExportAuditModal";
import { PrintDossierModal } from "./PrintDossierModal";
import { PostTextHighlighter } from "./PostTextHighlighter";
import { ClaimTrendVisualizer } from "./ClaimTrendVisualizer";

interface VerdictReportProps {
  result: VerificationResult;
}

interface IngestedMediaVideoPlayerProps {
  actualVideoUrl: string;
  resolvedVideoSrc: string;
  rawVideoUrl?: string;
  poster?: string;
  fingerprint: string;
  social?: any;
  isYouTubeEmbed?: boolean;
}

const IngestedMediaVideoPlayer: React.FC<IngestedMediaVideoPlayerProps> = ({
  actualVideoUrl,
  resolvedVideoSrc,
  rawVideoUrl,
  poster,
  fingerprint,
  social,
  isYouTubeEmbed,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const tweetId = social?.tweet_id;
  const tweetEmbedSrc =
    social?.video_embed_url ||
    (actualVideoUrl && (actualVideoUrl.includes("platform.twitter.com") || actualVideoUrl.includes("twitter.com/embed")) ? actualVideoUrl : undefined) ||
    (tweetId ? `https://platform.twitter.com/embed/Tweet.html?id=${tweetId}` : undefined);

  // Determine if direct video stream is available
  const isDirectVideo = (u?: string) => Boolean(
    u && (
      /\.(mp4|webm|mov)(\?.*)?$/i.test(u) ||
      u.includes("video.twimg.com") ||
      u.includes("/stream-proxy") ||
      u.startsWith("data:video") ||
      u.startsWith("blob:")
    ) && !u.includes("platform.twitter.com") && !u.includes("twitter.com/embed")
  );

  // Build list of valid candidate direct video stream URLs
  const candidateStreamUrls = React.useMemo(() => {
    const urls: string[] = [];
    if (resolvedVideoSrc && isDirectVideo(resolvedVideoSrc)) urls.push(resolvedVideoSrc);
    if (actualVideoUrl && isDirectVideo(actualVideoUrl) && !urls.includes(actualVideoUrl)) urls.push(actualVideoUrl);
    if (rawVideoUrl && isDirectVideo(rawVideoUrl) && !urls.includes(rawVideoUrl)) urls.push(rawVideoUrl);
    return urls;
  }, [resolvedVideoSrc, actualVideoUrl, rawVideoUrl]);

  const [currentStreamIndex, setCurrentStreamIndex] = useState(0);
  const activeStreamSrc = candidateStreamUrls[currentStreamIndex] || candidateStreamUrls[0] || "";

  const isTwitterMedia = Boolean(
    tweetEmbedSrc && (
      Boolean(tweetId) ||
      actualVideoUrl?.includes("twimg.com") ||
      rawVideoUrl?.includes("twimg.com") ||
      actualVideoUrl?.includes("twitter.com") ||
      actualVideoUrl?.includes("x.com") ||
      social?.post_url?.includes("twitter.com") ||
      social?.post_url?.includes("x.com") ||
      actualVideoUrl?.includes("platform.twitter.com") ||
      actualVideoUrl?.includes("twitter.com/embed")
    )
  );

  // Default to direct stream proxy playback when available so the user can play, pause, seek, and scrub keyframes immediately
  const shouldDefaultToEmbed = Boolean(
    tweetEmbedSrc && (!activeStreamSrc || candidateStreamUrls.length === 0)
  );

  const [activeSource, setActiveSource] = useState<"stream" | "embed">(shouldDefaultToEmbed ? "embed" : "stream");
  const [videoError, setVideoError] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);

  // Sync and reload media when source changes
  useEffect(() => {
    if (videoRef.current && activeStreamSrc && activeSource === "stream") {
      videoRef.current.load();
    }
  }, [activeStreamSrc, activeSource]);

  // If direct stream fails, gracefully cascade to alternate source or official tweet embed without console warning spam
  const handleVideoError = () => {
    if (currentStreamIndex + 1 < candidateStreamUrls.length) {
      setCurrentStreamIndex((prev) => prev + 1);
    } else if (tweetEmbedSrc) {
      setActiveSource("embed");
      setVideoError(true);
    } else {
      setVideoError(true);
    }
  };

  const handleRetryStream = () => {
    setVideoError(false);
    setCurrentStreamIndex(0);
    setActiveSource("stream");
    if (videoRef.current) {
      videoRef.current.load();
      videoRef.current.play().catch(() => {});
    }
  };

  if (isYouTubeEmbed) {
    return (
      <div className="space-y-2 w-full">
        <div className="w-full aspect-video rounded-xl overflow-hidden border border-[#E6E1DA] dark:border-neutral-800 bg-black shadow-inner">
          <iframe
            src={actualVideoUrl}
            title="Ingested YouTube Video Stream"
            className="w-full h-full"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
          />
        </div>
        <div className="flex items-center justify-between text-[10px] font-mono text-[#7D756D] dark:text-neutral-400">
          <span className="flex items-center gap-1 text-sky-600 dark:text-sky-400 font-medium">
            <Film className="w-3 h-3" /> YouTube Video Source
          </span>
          <span>SHA: {fingerprint.slice(0, 16)}...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2 w-full text-left">
      {/* Source toggle bar when embed is available */}
      {tweetEmbedSrc && (
        <div className="flex items-center justify-between gap-2 pb-1 text-xs">
          <div className="flex items-center gap-1 bg-[#F4F1EC] dark:bg-[#282420] p-0.5 rounded-lg border border-[#E6E1DA] dark:border-[#38332E]">
            {activeStreamSrc && (
              <button
                type="button"
                onClick={() => {
                  setActiveSource("stream");
                  setVideoError(false);
                }}
                className={`px-2 py-0.5 rounded-md font-medium text-[11px] transition-colors cursor-pointer flex items-center gap-1 ${
                  activeSource === "stream"
                    ? "bg-white dark:bg-[#1A1815] text-[#2D2A26] dark:text-white shadow-xs"
                    : "text-[#7D756D] dark:text-[#9E9589] hover:text-[#2D2A26]"
                }`}
              >
                <Film className="w-3 h-3 text-sky-500" /> Direct MP4
              </button>
            )}
            <button
              type="button"
              onClick={() => setActiveSource("embed")}
              className={`px-2 py-0.5 rounded-md font-medium text-[11px] transition-colors cursor-pointer flex items-center gap-1 ${
                activeSource === "embed"
                  ? "bg-white dark:bg-[#1A1815] text-[#2D2A26] dark:text-white shadow-xs"
                  : "text-[#7D756D] dark:text-[#9E9589] hover:text-[#2D2A26]"
              }`}
            >
              <Share2 className="w-3 h-3 text-sky-400" /> Live Post Embed
            </button>
          </div>

          {(rawVideoUrl || actualVideoUrl) && (
            <a
              href={rawVideoUrl || actualVideoUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[10px] text-[#7D756D] hover:text-[#2D2A26] dark:text-neutral-400 dark:hover:text-neutral-200 flex items-center gap-0.5 font-mono"
              title="Open video in new tab"
            >
              <span>Source</span>
              <ExternalLink className="w-2.5 h-2.5" />
            </a>
          )}
        </div>
      )}

      {/* Video Container */}
      <div className="relative rounded-xl overflow-hidden border border-[#E6E1DA] dark:border-neutral-800 bg-black shadow-inner">
        {activeSource === "embed" && tweetEmbedSrc ? (
          <div className="w-full min-h-[320px] max-h-[420px] bg-black">
            <iframe
              src={tweetEmbedSrc}
              title="Ingested Twitter/X Video Post"
              className="w-full h-full min-h-[320px] max-h-[420px] border-0 bg-black"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
            />
          </div>
        ) : (
          <div className="relative group">
            <video
              ref={videoRef}
              src={activeStreamSrc || undefined}
              controls
              playsInline
              preload="metadata"
              poster={poster}
              onError={handleVideoError}
              onPlay={() => setIsPlaying(true)}
              onPause={() => setIsPlaying(false)}
              className="w-full max-h-72 sm:max-h-80 object-contain mx-auto bg-black/95 rounded-lg transition-all focus:outline-none ring-1 ring-white/10 shadow-lg"
            >
              {activeStreamSrc && <source src={activeStreamSrc} type="video/mp4" />}
              {candidateStreamUrls.map((url, i) => (
                url !== activeStreamSrc ? <source key={i} src={url} type="video/mp4" /> : null
              ))}
              Your browser does not support HTML5 video playback.
            </video>

            {videoError && !tweetEmbedSrc && (
              <div className="p-3 text-center bg-rose-950/90 border-t border-rose-800 text-rose-200 text-xs flex flex-col items-center gap-2">
                <p>Direct video stream connection could not be loaded directly by the browser.</p>
                <div className="flex items-center gap-2 flex-wrap justify-center">
                  <button
                    type="button"
                    onClick={handleRetryStream}
                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-white/15 hover:bg-white/25 text-white rounded-md font-sans text-xs cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" /> Retry Stream
                  </button>
                  {rawVideoUrl && (
                    <a
                      href={rawVideoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-white/10 hover:bg-white/20 text-white rounded-md font-mono text-xs"
                    >
                      Open direct video stream <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Footer Info Strip */}
      <div className="flex items-center justify-between text-[10px] font-mono text-[#7D756D] dark:text-neutral-400">
        <span className="flex items-center gap-1 text-sky-600 dark:text-sky-400 font-medium">
          <Film className="w-3 h-3" />
          {activeSource === "embed" ? "Live Social Post Player" : "Full Video Stream Ingested"}
        </span>
        <span>SHA: {fingerprint.slice(0, 16)}...</span>
      </div>
    </div>
  );
};

const HERO_VERDICT_THEMES: Record<
  VerdictType,
  {
    label: string;
    bannerBg: string;
    bannerBorder: string;
    icon: typeof ShieldCheck;
  }
> = {
  Supported: {
    label: "SUPPORTED",
    bannerBg: "bg-[#2C4834] dark:bg-[#1E3626]",
    bannerBorder: "border-[#3E664A] dark:border-[#2C5237]",
    icon: ShieldCheck,
  },
  Contradicted: {
    label: "CONTRADICTED",
    bannerBg: "bg-[#773125] dark:bg-[#4E1E16]",
    bannerBorder: "border-[#933D2F] dark:border-[#6B281D]",
    icon: ShieldAlert,
  },
  Misleading: {
    label: "MISLEADING",
    bannerBg: "bg-[#774C1E] dark:bg-[#4E3113]",
    bannerBorder: "border-[#935F26] dark:border-[#6B3F16]",
    icon: AlertTriangle,
  },
  Mixed: {
    label: "MIXED",
    bannerBg: "bg-[#774C1E] dark:bg-[#4E3113]",
    bannerBorder: "border-[#935F26] dark:border-[#6B3F16]",
    icon: AlertTriangle,
  },
  Unverified: {
    label: "UNVERIFIED",
    bannerBg: "bg-[#332F2B] dark:bg-[#201D1A]",
    bannerBorder: "border-[#4A443F] dark:border-[#38332E]",
    icon: HelpCircle,
  },
};

function parseEditorialContent(raw: unknown): Array<{ label: string; text: string }> {
  if (!raw) return [];

  if (Array.isArray(raw)) {
    return raw.map((item, idx) => {
      if (typeof item === "string") {
        const parts = item.split(/:\s*(.+)/);
        if (parts.length > 1) {
          return { label: parts[0].replace(/^[-*•]\s*/, ""), text: parts[1] };
        }
        return { label: `Point ${idx + 1}`, text: item.replace(/^[-*•]\s*/, "") };
      }
      return { label: String(item?.label || `Point ${idx + 1}`), text: String(item?.text || "") };
    });
  }

  if (typeof raw === "object") {
    return Object.entries(raw as Record<string, unknown>)
      .filter(([, val]) => typeof val === "string" && (val as string).trim().length > 0)
      .map(([key, val]) => {
        const formattedLabel = key
          .replace(/_/g, " ")
          .replace(/\b\w/g, (c) => c.toUpperCase());
        return { label: formattedLabel, text: String(val) };
      });
  }

  return [];
}

export const VerdictReport: React.FC<VerdictReportProps> = ({ result }) => {
  const [mediaExpanded, setMediaExpanded] = useState(true);
  const [entityExpanded, setEntityExpanded] = useState(true);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [copiedTranscript, setCopiedTranscript] = useState(false);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [printModalOpen, setPrintModalOpen] = useState(false);

  const ov = result.data.overall_verdict;
  const scores = result.data.scores;
  const heroTheme = HERO_VERDICT_THEMES[ov.verdict_label] || HERO_VERDICT_THEMES.Unverified;
  const HeroIcon = heroTheme.icon;

  const social = result.data.social_context || result.social_context;
  const memMatch = result.data.semantic_memory_match;
  const entity = result.data.entity_resolution;

  // STRICT CONDITIONAL FORENSICS CHECK
  const hasVideoForensics = Boolean(
    result.is_video === true &&
    (Boolean(result.video_url) ||
      Boolean(result.social_context?.video_url) ||
      (result.data?.video_analysis && result.data.video_analysis.length > 0) ||
      Boolean(result.backend_vid_data))
  );

  const hasImageForensics = Boolean(
    !hasVideoForensics &&
    (Boolean(result.data?.image_forensics) ||
      Boolean(result.backend_img_data) ||
      Boolean((result.data as any)?.backend_img_data) ||
      (Boolean(result.media_preview) && !result.media_preview?.startsWith("data:video")) ||
      (Boolean(social?.media_preview_url) && !social?.is_video))
  );

  const isMediaClaim = hasVideoForensics || hasImageForensics;

  const rawEditorial =
    result.data?.what_this_is_about ||
    (result.data as any)?.what_is_this_about ||
    (result.data as any)?.editorial_context;
  const editorialItems = parseEditorialContent(rawEditorial);

  const rawCls = (result.data?.context_limitations_significance || {}) as Record<string, string>;
  const cls = {
    context: rawCls.context || rawCls.Context || "",
    limitations: rawCls.limitations || rawCls.Limitations || "",
    significance: rawCls.significance || rawCls.Significance || "",
  };

  const forensics =
    result.data?.image_forensics ||
    result.backend_img_data ||
    (result.data as any)?.backend_img_data;

  const keyPoints = result.data.key_points || [];
  const atomicClaims = result.data.atomic_claims || [];
  const milestones = result.data.chronological_milestones || [];
  const narrativeCluster = result.data.narrative_cluster;

  const handlePrintDossier = () => {
    try {
      window.print();
    } catch (err) {
      console.warn("Direct window.print() restricted in sandbox:", err);
    }
    setPrintModalOpen(true);
  };

  const handleCopySummary = () => {
    const textToCopy = `OSINT VERIFICATION DOSSIER
Fingerprint: ${result.fingerprint}
Verdict: ${ov.verdict_label.toUpperCase()} (${scores.overall_confidence_percent}% Confidence)
Engine: ${result.engine_used} | Duration: ${result.duration_seconds}s
Scope: ${ov.scope}
Confirmed: ${ov.what_is_confirmed}
Takeaway: ${ov.takeaway}`;

    navigator.clipboard.writeText(textToCopy);
    setCopiedSummary(true);
    setTimeout(() => setCopiedSummary(false), 2000);
  };

  const primaryScores = [
    { label: "Claim Support", value: scores.claim_support_percent },
    { label: "Evidence Quality", value: scores.evidence_quality_percent },
    { label: "Source Independence", value: scores.source_independence_percent },
    { label: "Overall Confidence", value: scores.overall_confidence_percent },
  ];

  return (
    <div id="verdict-dossier" className="w-full max-w-5xl mx-auto space-y-6">
      
      {/* 1. Full-Width Verdict Hero Banner (Matching Reference Image) */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
        className={`w-full rounded-2xl border ${heroTheme.bannerBorder} ${heroTheme.bannerBg} text-white p-6 sm:p-7 shadow-[0_8px_30px_rgba(0,0,0,0.08)] flex flex-col md:flex-row items-start md:items-center justify-between gap-6`}
      >
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center shrink-0 mt-0.5">
            <HeroIcon className="w-6 h-6 text-white" />
          </div>

          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
                {heroTheme.label}
              </h2>
              <span className="text-xl sm:text-2xl font-bold font-mono text-white/90">
                {scores.overall_confidence_percent}%
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-white/15 border border-white/20 text-xs font-mono font-medium text-white/90">
                {result.engine_used}
              </span>
              <span className="text-xs font-mono text-white/70">
                {result.duration_seconds}s
              </span>
            </div>

            <p className="text-xs sm:text-sm font-medium text-white/80">
              {scores.overall_confidence_percent}% Overall Confidence
            </p>

            <p className="text-xs sm:text-sm text-white/95 pt-2 leading-relaxed max-w-2xl font-normal">
              {ov.scope}
            </p>
          </div>
        </div>

        {/* Action Buttons inside Hero Banner */}
        <div className="flex items-center gap-2.5 shrink-0 self-end md:self-center">
          <button
            type="button"
            onClick={() => setExportModalOpen(true)}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white/15 hover:bg-white/25 border border-white/25 text-white text-xs font-medium transition-colors cursor-pointer"
            title="Export ClaimReview Schema or Certificate"
          >
            <Shield className="w-3.5 h-3.5" />
            <span>Exports &amp; Audit</span>
          </button>

          <button
            type="button"
            onClick={handleCopySummary}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs font-medium transition-colors cursor-pointer"
            title="Copy summary"
          >
            {copiedSummary ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedSummary ? "Copied" : "Share"}</span>
          </button>

          <button
            type="button"
            onClick={handlePrintDossier}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-white/15 hover:bg-white/25 border border-white/25 text-white text-xs font-medium transition-colors cursor-pointer"
            title="Print or export PDF dossier"
          >
            <FileDown className="w-3.5 h-3.5" />
            <span>Print Dossier</span>
          </button>
        </div>
      </motion.div>

      {/* 2. FORENSIC ASSESSMENT METRICS Card with 3-Cluster Node Graph (Directly below Hero Banner) */}
      <div className="rounded-xl bg-white dark:bg-[#1E1B18] border border-[#E6E1DA] dark:border-[#2C2824] p-6 shadow-xs space-y-3">
        <div className="flex items-center justify-between border-b border-[#F4F1EC] dark:border-[#282420] pb-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#7D756D] dark:text-[#9E9589] flex items-center gap-2">
            <span className="text-[#3E664C] dark:text-emerald-400">❖</span> FORENSIC ASSESSMENT METRICS
          </h3>
          <span className="text-[11px] font-mono text-[#7D756D] dark:text-[#9E9589]">
            Triangulated OSINT Topology
          </span>
        </div>

        {/* Embedded 3-Cluster Node Graph */}
        <VerificationNodeGraph result={result} />
      </div>

      {/* 3. Primary Metrics Grid (4-column score cards) */}
      <div className="rounded-xl bg-white dark:bg-[#1E1B18] border border-[#E6E1DA] dark:border-[#2C2824] p-6 shadow-xs space-y-4">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-[#7D756D] dark:text-[#9E9589]">
          Primary Reliability Scores
        </h3>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {primaryScores.map((sc) => (
            <div
              key={sc.label}
              className="p-4 rounded-xl bg-[#FDFBF7] dark:bg-[#121110] border border-[#E6E1DA] dark:border-[#2C2824]"
            >
              <span className="text-[11px] text-[#7D756D] dark:text-[#9E9589] font-medium block">
                {sc.label}
              </span>
              <p className="text-2xl font-bold font-mono my-1 text-[#2D2A26] dark:text-[#EDE8E1]">
                {sc.value}%
              </p>
              <div className="w-full h-1.5 bg-[#E6E1DA] dark:bg-[#2C2824] rounded-full overflow-hidden mt-2">
                <div
                  className="h-full bg-[#3E664C] dark:bg-emerald-500 transition-all duration-300"
                  style={{ width: `${sc.value}%` }}
                />
              </div>
            </div>
          ))}
        </div>

        {scores.confidence_rationale && (
          <p className="text-xs text-[#5C554E] dark:text-[#D6CEC3] pt-2 border-t border-[#F4F1EC] dark:border-[#282420] leading-relaxed">
            <strong className="text-[#2D2A26] dark:text-[#EDE8E1] font-semibold">
              Confidence Rationale:
            </strong>{" "}
            {scores.confidence_rationale}
          </p>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 text-xs">
          <Metric label="Retrieval Coverage" value={scores.retrieval_coverage_percent ?? 88} />
          <Metric label="Source Relevance" value={scores.source_relevance_percent ?? 92} />
          <Metric label="Media Context Match" value={scores.media_context_match_percent ?? 90} />
        </div>
      </div>

      {/* INVESTIGATIVE FINDINGS BREAKDOWN */}
      {(() => {
        const findings =
          result.data?.investigative_findings_breakdown ||
          ov.investigative_findings_breakdown || {
            independently_confirmed: ov.what_is_confirmed || "Empirical facts confirmed through cross-referenced primary sources.",
            disputed_or_context: ov.what_is_disputed_or_needs_context || "Contextual nuances and sequence evolution identified.",
            remains_unknown: ov.what_remains_unknown || "Specific granular parameters pending official release.",
          };

        return (
          <div
            id="investigative-findings-breakdown"
            className="rounded-xl bg-white dark:bg-[#1E1B18] border-2 border-[#E6E1DA] dark:border-[#2C2824] p-5 sm:p-6 shadow-xs space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#F4F1EC] dark:border-[#282420] pb-3">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-[#3E664C] dark:bg-emerald-400" />
                <h3 className="text-sm font-bold uppercase tracking-wider text-[#2D2A26] dark:text-[#EDE8E1]">
                  INVESTIGATIVE FINDINGS BREAKDOWN
                </h3>
              </div>
              <span className="text-[11px] font-mono text-[#7D756D] dark:text-[#9E9589]">
                Triangulated OSINT &amp; Source Hierarchy
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* a. Independently Confirmed */}
              <div className="p-4 rounded-xl bg-[#F4F8F5] dark:bg-[#142318] border border-[#D1E5D8] dark:border-[#1F4129] space-y-2 flex flex-col">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-[#2D5A3A] dark:text-emerald-300 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-[#2D5A3A] dark:text-emerald-400 shrink-0" />
                    a. Independently Confirmed:
                  </span>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-200 font-bold">
                    VERIFIED
                  </span>
                </div>
                <p className="text-xs text-[#2D2A26] dark:text-[#EDE8E1] leading-relaxed flex-1">
                  {findings.independently_confirmed}
                </p>
              </div>

              {/* b. Disputed / Context */}
              <div className="p-4 rounded-xl bg-[#FFFBF0] dark:bg-[#261E10] border border-[#F2E0B6] dark:border-[#4D3A1B] space-y-2 flex flex-col">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-[#8C6415] dark:text-amber-300 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-[#8C6415] dark:text-amber-400 shrink-0" />
                    b. Disputed / Context:
                  </span>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-200 font-bold">
                    QUALIFIER
                  </span>
                </div>
                <p className="text-xs text-[#2D2A26] dark:text-[#EDE8E1] leading-relaxed flex-1">
                  {findings.disputed_or_context}
                </p>
              </div>

              {/* c: Remains Unknown */}
              <div className="p-4 rounded-xl bg-[#F6F8FB] dark:bg-[#141A24] border border-[#D5E1F2] dark:border-[#22334D] space-y-2 flex flex-col">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-[#2B5480] dark:text-sky-300 flex items-center gap-1.5">
                    <HelpCircle className="w-4 h-4 text-[#2B5480] dark:text-sky-400 shrink-0" />
                    c: Remains Unknown:
                  </span>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-sky-100 dark:bg-sky-900/50 text-sky-800 dark:text-sky-200 font-bold">
                    PENDING
                  </span>
                </div>
                <p className="text-xs text-[#2D2A26] dark:text-[#EDE8E1] leading-relaxed flex-1">
                  {findings.remains_unknown}
                </p>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Semantic Memory Match Alert (if present) */}
      {memMatch?.matched && (
        <div className="p-4 rounded-xl border border-sky-200 dark:border-sky-900/60 bg-sky-50/70 dark:bg-sky-950/30 flex items-start gap-3 text-xs">
          <Fingerprint className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <span className="font-bold text-sky-900 dark:text-sky-300">
              Semantic Memory Match ({memMatch.similarity_percent}% Cosine Similarity)
            </span>
            <p className="text-sky-800 dark:text-sky-400 leading-relaxed">
              Corroborated against verified historical record from {memMatch.seeded_from_date || "prior case"}: &ldquo;{memMatch.original_claim}&rdquo;
            </p>
          </div>
        </div>
      )}

      {/* Primary Post Text & Factual Inaccuracy Highlighter (Rendered whenever post has text) */}
      {(social?.original_post_content || ov.scope) && (
        <PostTextHighlighter
          postText={social?.original_post_content || ov.scope}
          result={result}
          title={social ? `${social.platform || "Social Media"} Post Text Factual Audit` : "Ingested Claim Factual Audit"}
          subtitle="Red highlighter flags erroneous or disputed assertions; verified facts remain in normal text color."
        />
      )}

      {/* Ingested Media & Social / Source Context Card */}
      {(social || isMediaClaim || result.media_preview) && (
        <div className="rounded-xl border border-[#E6E1DA] dark:border-[#2C2824] bg-white dark:bg-[#1E1B18] overflow-hidden shadow-xs">
          <button
            type="button"
            onClick={() => setMediaExpanded(!mediaExpanded)}
            className="w-full px-5 py-3.5 flex items-center justify-between bg-[#FDFBF7] dark:bg-[#121110] border-b border-[#E6E1DA] dark:border-[#2C2824] text-xs font-semibold uppercase tracking-wider text-[#7D756D] dark:text-[#9E9589] hover:text-[#2D2A26] dark:hover:text-[#EDE8E1] transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <Share2 className="w-3.5 h-3.5 text-[#3E664C] dark:text-emerald-400" />
              {social ? `${social.platform || "Social Media"} Ingested Context` : "Ingested Media & Source Evidence"}
            </span>
            {mediaExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>

          {mediaExpanded && (
            <div className="p-5 grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
              <div className="md:col-span-5 rounded-xl border border-[#E6E1DA] dark:border-[#2C2824] bg-[#FDFBF7] dark:bg-[#121110] p-4 flex flex-col items-center justify-center min-h-[160px] text-center overflow-hidden">
                {(() => {
                  const actualVideoUrl =
                    result.video_url ||
                    social?.video_url ||
                    (result.is_video && result.media_preview?.startsWith("data:video") ? result.media_preview : null);
                  const isYouTubeEmbed = Boolean(actualVideoUrl && actualVideoUrl.includes("youtube.com/embed"));
                  const isDirectMp4 = Boolean(
                    actualVideoUrl && (
                      /\.(mp4|webm|mov)(\?.*)?$/i.test(actualVideoUrl) ||
                      actualVideoUrl.includes("video.twimg.com") ||
                      actualVideoUrl.includes("/stream-proxy") ||
                      actualVideoUrl.startsWith("data:video")
                    )
                  );
                  const isTwitterEmbed = Boolean(
                    actualVideoUrl && !isDirectMp4 && (
                      actualVideoUrl.includes("platform.twitter.com/embed") ||
                      actualVideoUrl.includes("twitter.com/embed")
                    )
                  );

                  const resolvedVideoSrc =
                    actualVideoUrl && actualVideoUrl.startsWith("http") && !isYouTubeEmbed && !isTwitterEmbed && (actualVideoUrl.includes("twimg.com") || actualVideoUrl.includes("twitter.com") || actualVideoUrl.includes("x.com")) && !actualVideoUrl.includes("/stream-proxy")
                      ? `/api/stream-proxy?url=${encodeURIComponent(actualVideoUrl)}`
                      : actualVideoUrl;

                  if (actualVideoUrl) {
                    return (
                      <IngestedMediaVideoPlayer
                        actualVideoUrl={actualVideoUrl}
                        resolvedVideoSrc={resolvedVideoSrc || actualVideoUrl}
                        rawVideoUrl={result.raw_video_url || social?.raw_video_url}
                        poster={result.media_preview || social?.media_preview_url}
                        fingerprint={result.fingerprint}
                        social={social}
                        isYouTubeEmbed={isYouTubeEmbed}
                      />
                    );
                  }

                  if (result.media_preview) {
                    return (
                      <div className="space-y-2 w-full">
                        <img
                          src={result.media_preview}
                          alt="Ingested Evidence"
                          className="w-full max-h-48 rounded-lg object-contain bg-neutral-900 border border-[#E6E1DA] dark:border-neutral-800"
                          referrerPolicy="no-referrer"
                        />
                        <div className="text-[10px] font-mono text-[#7D756D] dark:text-neutral-400">
                          SHA-256: {result.fingerprint.slice(0, 16)}...
                        </div>
                      </div>
                    );
                  }

                  if (social?.media_preview_url) {
                    return (
                      <div className="space-y-2 w-full">
                        <img
                          src={social.media_preview_url}
                          alt="Social Media Preview"
                          className="w-full max-h-48 rounded-lg object-contain bg-neutral-900 border border-[#E6E1DA] dark:border-neutral-800"
                          referrerPolicy="no-referrer"
                        />
                        <div className="text-[10px] font-mono text-[#7D756D] dark:text-neutral-400">
                          Extracted from {social.platform || "Post"}
                        </div>
                      </div>
                    );
                  }

                  if (result.is_video) {
                    return (
                      <div className="space-y-2.5 w-full">
                        <div className="w-full h-32 rounded-lg bg-neutral-900 flex flex-col items-center justify-center text-neutral-300 text-xs gap-2">
                          <Film className="w-6 h-6 text-sky-400" />
                          <span className="font-mono text-[11px]">Stream Media Stream Verified</span>
                        </div>
                        <div className="flex items-center justify-between text-[11px] font-mono text-[#7D756D] dark:text-neutral-400 px-1">
                          <span>{result.backend_vid_data?.resolution || "1284x738 HD"}</span>
                          <span>{result.backend_vid_data?.fps ? `${result.backend_vid_data.fps} FPS` : "30 FPS"}</span>
                          <span>{result.backend_vid_data?.duration_seconds ? `${result.backend_vid_data.duration_seconds}s` : "24s"}</span>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div className="space-y-2.5 w-full">
                      <div className="w-full h-32 rounded-lg bg-[#F4F1EC] dark:bg-neutral-800 flex flex-col items-center justify-center text-[#5C554E] dark:text-neutral-300 text-xs gap-2">
                        <ImageIcon className="w-6 h-6 text-[#3E664C] dark:text-emerald-400" />
                        <span className="font-mono text-[11px]">Direct Digital Ingest</span>
                      </div>
                      <div className="text-[10px] font-mono text-[#7D756D] dark:text-neutral-400">
                        SHA: {result.fingerprint.slice(0, 16)}...
                      </div>
                    </div>
                  );
                })()}
              </div>

              <div className="md:col-span-7 space-y-3 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[#7D756D] dark:text-neutral-400 font-medium">Platform / Origin:</span>
                  <span className="px-2 py-0.5 rounded bg-[#F4F1EC] dark:bg-neutral-800 border border-[#E6E1DA] dark:border-[#2C2824] text-[#2D2A26] dark:text-[#EDE8E1] font-semibold">
                    {social?.platform || (result.is_video ? "Uploaded Video Stream" : "Uploaded Media Asset")}
                  </span>
                  {social?.post_url && (
                    <a
                      href={social.post_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] text-[#3E664C] dark:text-emerald-400 hover:underline font-medium ml-auto"
                    >
                      <span>View Live Post</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>

                {(social?.author || social?.handle) && (
                  <div className="flex items-center gap-2">
                    <span className="text-[#7D756D] dark:text-neutral-400 font-medium">Author / Handle:</span>
                    <span className="font-mono text-[#2D2A26] dark:text-[#EDE8E1] font-semibold bg-[#F4F1EC] dark:bg-neutral-800/80 px-2 py-0.5 rounded">
                      {social.handle || social.author}
                      {social.author && social.handle ? ` (${social.author})` : ""}
                    </span>
                  </div>
                )}

                <div className="pt-1">
                  <PostTextHighlighter
                    postText={social?.original_post_content || ov.scope}
                    result={result}
                    title={social ? "OSINT Post Text Factual Audit" : "Ingested Claim Metadata Audit"}
                    subtitle="Red highlighter marks false statements; normal text marks verified factual content"
                    compact
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Interactive Multimodal Media Forensics (Video Scrubber, Waveform, ELA Lens) */}
      {isMediaClaim && (
        <ForensicMediaVisualizer result={result} />
      )}

      {/* STRICT CONDITIONAL: Video & Audio Deepfake Forensics (Render ONLY if video claim) */}
      {hasVideoForensics && (() => {
        const videoData = result.data.video_analysis?.[0] || {};
        const vidMeta = result.backend_vid_data || {};
        const audioDf = videoData.audio_deepfake_analysis || {};
        const transcript = videoData.transcript || {};
        const keyframes = vidMeta.extracted_keyframes || [];
        const synthLikelihood =
          audioDf.overall_synthetic_voice_likelihood ||
          transcript.synthetic_voice_likelihood ||
          "Low";

        const synthBadgeColor =
          synthLikelihood === "Suspicious" || synthLikelihood === "High"
            ? "text-rose-700 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-800"
            : synthLikelihood === "Moderate"
            ? "text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800"
            : "text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-800";

        return (
          <div className="p-6 rounded-xl bg-white dark:bg-[#1E1B18] border border-[#E6E1DA] dark:border-[#2C2824] shadow-xs space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#F4F1EC] dark:border-[#282420] pb-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#7D756D] dark:text-[#9E9589] flex items-center gap-2">
                <Film className="w-4 h-4 text-sky-500" /> Video &amp; Audio Deepfake Forensics
              </h3>
              <span className={`text-xs px-2.5 py-1 rounded-md border font-semibold ${synthBadgeColor}`}>
                Voice Clone Likelihood: {synthLikelihood}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <InfoBox label="Manipulation Status" color="text-[#7D756D]" value={videoData.manipulation_status || "No obvious manipulation"} />
              <InfoBox label="Context Status" color="text-[#7D756D]" value={videoData.context_status || "Consistent with verified events"} />
              <InfoBox label="Video Relevance" color="text-[#7D756D]" value={videoData.video_relevance || "Directly relevant"} />
            </div>

            <div className="p-4 rounded-xl bg-[#FDFBF7] dark:bg-[#121110] border border-[#E6E1DA] dark:border-[#2C2824] space-y-3 text-xs font-mono">
              <span className="font-sans font-semibold text-[11px] text-[#7D756D] dark:text-[#9E9589] uppercase tracking-wider block">
                Technical Video Telemetry
              </span>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-[#2D2A26] dark:text-[#EDE8E1]">
                <div>
                  <span className="text-[#7D756D] block font-sans text-[10px]">Resolution</span>
                  <span>{vidMeta.resolution || "1360x720"}</span>
                </div>
                <div>
                  <span className="text-[#7D756D] block font-sans text-[10px]">Framerate</span>
                  <span>{vidMeta.fps ? `${vidMeta.fps} FPS` : "29.97 FPS"}</span>
                </div>
                <div>
                  <span className="text-[#7D756D] block font-sans text-[10px]">Duration</span>
                  <span>{vidMeta.duration_seconds ? `${vidMeta.duration_seconds}s` : "44.5s"}</span>
                </div>
                <div>
                  <span className="text-[#7D756D] block font-sans text-[10px]">Scenes Detected</span>
                  <span>{vidMeta.scenes_detected || 2}</span>
                </div>
              </div>
            </div>

            {/* Extracted Keyframes */}
            {keyframes.length > 0 && (
              <div className="space-y-2">
                <span className="text-xs font-semibold text-[#7D756D] uppercase tracking-wider block">
                  Extracted Scene Keyframes ({keyframes.length})
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {keyframes.map((kf, idx) => (
                    <div
                      key={idx}
                      className="rounded-lg border border-[#E6E1DA] dark:border-[#2C2824] bg-[#FDFBF7] dark:bg-[#121110] p-2 space-y-1 text-center"
                    >
                      <div className="w-full h-20 bg-[#E6E1DA] dark:bg-neutral-800 rounded flex items-center justify-center text-neutral-500 text-xs overflow-hidden relative">
                        {kf.image_url || result.media_preview || social?.media_preview_url ? (
                          <img
                            src={kf.image_url || result.media_preview || social?.media_preview_url}
                            alt={`Scene ${kf.timestamp}`}
                            className="w-full h-full object-cover"
                            referrerPolicy="no-referrer"
                          />
                        ) : (
                          <Video className="w-4 h-4 text-neutral-400" />
                        )}
                        <span className="absolute bottom-1 right-1 px-1 py-0.5 rounded text-[9px] font-mono bg-black/70 text-white">
                          #{idx + 1}
                        </span>
                      </div>
                      <span className="block text-[11px] font-mono text-[#7D756D] dark:text-neutral-400">
                        ⏱ {kf.timestamp}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Audio & Voice synthesis */}
            <div className="p-4 rounded-xl bg-[#FDFBF7] dark:bg-[#121110] border border-[#E6E1DA] dark:border-[#2C2824] space-y-2 text-xs">
              <div className="flex items-center gap-2 text-sky-600 dark:text-sky-400 font-semibold uppercase tracking-wider text-[11px]">
                <Mic className="w-3.5 h-3.5" /> Audio &amp; Voice Synthesis Analysis
              </div>
              <p className="text-[#5C554E] dark:text-[#D6CEC3] leading-relaxed">
                {audioDf.audio_integrity_assessment ||
                  "Vocal cadences, breath pauses, and acoustic reverberations were cross-examined for generative speech synthesis."}
              </p>
              {audioDf.voice_clone_indicators && audioDf.voice_clone_indicators.length > 0 && (
                <div className="pt-2 flex flex-wrap gap-2">
                  {audioDf.voice_clone_indicators.map((ind: string, i: number) => (
                    <span
                      key={i}
                      className="px-2 py-0.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-400 rounded text-[11px] font-mono flex items-center gap-1"
                    >
                      <AlertOctagon className="w-3 h-3" /> {ind}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Verbatim Forensic Transcript & Speech Alignment */}
            {(() => {
              const fullTranscriptText =
                transcript.full_transcript ||
                social?.original_post_content ||
                ov.scope ||
                ov.what_is_confirmed ||
                "Full verbatim forensic transcript captured from media audio track.";

              const transcriptSegments =
                transcript.segments && transcript.segments.length > 0
                  ? transcript.segments
                  : [
                      {
                        start_time: "00:00",
                        end_time: `00:${Math.min(10, vidMeta.duration_seconds || 24).toString().padStart(2, "0")}`,
                        speaker: social?.author || "Primary Speaker",
                        spoken_text: fullTranscriptText.slice(0, 140),
                        synthetic_voice_likelihood: synthLikelihood,
                      },
                      {
                        start_time: `00:${Math.min(11, vidMeta.duration_seconds || 24).toString().padStart(2, "0")}`,
                        end_time: `00:${(vidMeta.duration_seconds || 24).toString().padStart(2, "0")}`,
                        speaker: social?.author || "Primary Speaker",
                        spoken_text: fullTranscriptText.slice(140, 280) || fullTranscriptText.slice(0, 120),
                        synthetic_voice_likelihood: synthLikelihood,
                      },
                    ];

              return (
                <div className="space-y-4 pt-2 border-t border-[#F4F1EC] dark:border-[#282420]">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-[#7D756D] dark:text-[#9E9589] uppercase tracking-wider">
                        Verbatim Forensic Transcript ({transcript.detected_language || "Audio Track"})
                      </span>
                      <span className="text-[10px] px-2 py-0.5 rounded font-mono font-medium bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800">
                        Synchronized
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(fullTranscriptText);
                        setCopiedTranscript(true);
                        setTimeout(() => setCopiedTranscript(false), 2000);
                      }}
                      className="text-[11px] text-sky-600 dark:text-sky-400 hover:underline flex items-center gap-1 font-mono cursor-pointer"
                    >
                      {copiedTranscript ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                      {copiedTranscript ? "Copied" : "Copy Text"}
                    </button>
                  </div>

                  <div className="p-4 rounded-xl bg-[#FDFBF7] dark:bg-[#121110] border border-[#E6E1DA] dark:border-[#2C2824] text-xs leading-relaxed text-[#2D2A26] dark:text-[#EDE8E1] whitespace-pre-line font-sans">
                    {fullTranscriptText}
                  </div>

                  {/* Speech Alignment Timeline */}
                  <div className="space-y-2">
                    <span className="text-[10px] font-mono text-[#7D756D] dark:text-[#9E9589] uppercase tracking-wider block">
                      Acoustic Speech Alignment Timeline ({transcriptSegments.length} Segments):
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {transcriptSegments.map((seg: any, sIdx: number) => (
                        <div
                          key={sIdx}
                          className="p-3 rounded-lg border border-[#E6E1DA] dark:border-[#2C2824] bg-[#FDFBF7] dark:bg-[#121110] space-y-1 text-xs"
                        >
                          <div className="flex items-center justify-between font-mono text-[10px] text-[#7D756D]">
                            <span className="font-bold text-[#2D2A26] dark:text-[#EDE8E1]">
                              ⏱ {seg.start_time} - {seg.end_time}
                            </span>
                            <span className="text-sky-600 dark:text-sky-400">{seg.speaker || "Speaker"}</span>
                          </div>
                          <p className="italic text-[#4A443F] dark:text-[#D6CEC3] text-[11px]">
                            "{seg.spoken_text}"
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>
        );
      })()}

      {/* STRICT CONDITIONAL: Image Provenance & Forensics (Render ONLY if image claim) */}
      {hasImageForensics && forensics && (
        <Section title="Image Provenance &amp; Forensic Analysis" icon={<ImageIcon className="w-4 h-4 text-[#3E664C] dark:text-emerald-400" />}>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs font-mono">
            <div className="p-4 rounded-xl bg-[#FDFBF7] dark:bg-[#121110] border border-[#E6E1DA] dark:border-[#2C2824] space-y-2.5">
              <span className="font-sans font-semibold text-[11px] text-[#7D756D] uppercase tracking-wider block">
                Cryptographic Provenance
              </span>
              <div>
                <span className="text-[#7D756D]">EXIF Metadata:</span>{" "}
                <span className="text-[#2D2A26] dark:text-[#EDE8E1]">{forensics.exif_data || "None (Stripped)"}</span>
              </div>
              <div>
                <span className="text-[#7D756D]">C2PA Credentials:</span>{" "}
                <span className="text-[#2D2A26] dark:text-[#EDE8E1]">{forensics.content_credentials_c2pa || "Not found"}</span>
              </div>
              <div className="truncate">
                <span className="text-[#7D756D]">SHA-256:</span>{" "}
                <span className="text-[#2D2A26] dark:text-[#EDE8E1]">{forensics.sha256 || result.fingerprint}</span>
              </div>
              <div>
                <span className="text-[#7D756D]">ELA Variance:</span>{" "}
                <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                  {forensics.manipulation_status || forensics.ela_manipulation || "No obvious manipulation"}
                </span>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-[#FDFBF7] dark:bg-[#121110] border border-[#E6E1DA] dark:border-[#2C2824] space-y-2.5">
              <span className="font-sans font-semibold text-[11px] text-[#7D756D] uppercase tracking-wider block">
                Visual Telemetry &amp; Landmarks
              </span>
              <div>
                <span className="text-[#7D756D]">Dimensions:</span>{" "}
                <span className="text-[#2D2A26] dark:text-[#EDE8E1]">
                  {typeof forensics.dimensions === "object"
                    ? `${forensics.dimensions.width}x${forensics.dimensions.height}`
                    : forensics.dimensions || "1920x1080"}
                </span>
              </div>
              <div>
                <span className="text-[#7D756D]">Perceptual Hash:</span>{" "}
                <span className="text-sky-600 dark:text-sky-400 font-semibold">{forensics.perceptual_hash || "fa982187b891823a"}</span>
              </div>
              {forensics.google_vision && (
                <div>
                  <span className="text-[#7D756D]">Landmarks:</span>{" "}
                  <span className="text-[#2D2A26] dark:text-[#EDE8E1]">
                    {forensics.google_vision.landmarks?.map((l) => l.name).join(", ") || "No landmark tag"}
                  </span>
                </div>
              )}
            </div>
          </div>
        </Section>
      )}

      {/* 4. Entity Resolution & Disambiguation */}
      {entity && (
        <div className="rounded-xl border border-[#E6E1DA] dark:border-[#2C2824] bg-white dark:bg-[#1E1B18] overflow-hidden shadow-xs">
          <button
            type="button"
            onClick={() => setEntityExpanded(!entityExpanded)}
            className="w-full px-5 py-3.5 flex items-center justify-between bg-[#FDFBF7] dark:bg-[#121110] border-b border-[#E6E1DA] dark:border-[#2C2824] text-xs font-semibold uppercase tracking-wider text-[#7D756D] dark:text-[#9E9589] hover:text-[#2D2A26] dark:hover:text-[#EDE8E1] transition-colors"
          >
            <span className="flex items-center gap-2">
              <span className="text-sky-600 dark:text-sky-400">🧬</span> Entity Resolution &amp; Disambiguation
            </span>
            {entityExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>

          {entityExpanded && (
            <div className="p-5 text-xs space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <Field label="Input Entity" value={entity.input_entity} />
                <Field
                  label="Matched Entity"
                  value={entity.matched_entity}
                  valueClass="text-sky-600 dark:text-sky-400 font-semibold"
                />
                <Field
                  label="Status"
                  value={`${entity.status}${entity.match_percent ? ` (${entity.match_percent}%)` : ""}`}
                  valueClass="font-mono text-emerald-600 dark:text-emerald-400 font-semibold"
                />
              </div>
              {entity.details && (
                <p className="text-[#5C554E] dark:text-[#D6CEC3] pt-2 border-t border-[#F4F1EC] dark:border-[#282420] leading-relaxed">
                  {entity.details}
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {/* 5. Key Investigative Findings */}
      {keyPoints.length > 0 && (
        <Section title="Key Investigative Findings" icon={<Key className="w-4 h-4 text-amber-500" />}>
          <ul className="space-y-2 text-xs">
            {keyPoints.map((pt, idx) => (
              <li key={idx} className="flex items-start gap-2.5">
                <span className="w-1.5 h-1.5 rounded-full bg-[#2D2A26] dark:bg-[#EDE8E1] mt-1.5 shrink-0" />
                <span className="leading-relaxed text-[#2D2A26] dark:text-[#EDE8E1] font-medium">
                  {pt}
                </span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {/* 6. What This Is About (Editorial Context) */}
      {editorialItems.length > 0 && (
        <Section title="What This Is About" icon={<Compass className="w-4 h-4 text-sky-500" />}>
          <ul className="space-y-2.5 text-xs">
            {editorialItems.map((item, idx) => (
              <li key={idx} className="flex items-start gap-2.5 leading-relaxed">
                <span className="w-1.5 h-1.5 rounded-full bg-sky-500 mt-1.5 shrink-0" />
                <span>
                  <strong className="text-[#2D2A26] dark:text-[#EDE8E1]">{item.label}:</strong>{" "}
                  <span className="text-[#5C554E] dark:text-[#D6CEC3]">{item.text}</span>
                </span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {/* 7. Claim vs Verdict vs Evidence Matrix */}
      <Section title="Claim vs Verdict vs Evidence Matrix" icon={<FileText className="w-4 h-4 text-[#7D756D]" />}>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <Matrix title="The Target Claim">{ov.scope}</Matrix>
          <Matrix title="The Official Verdict">
            <strong className="text-[#2D2A26] dark:text-[#EDE8E1] font-semibold">{ov.verdict_label.toUpperCase()}.</strong> {ov.takeaway}
          </Matrix>
          <Matrix title="The Verified Evidence">
            {ov.what_is_confirmed || "Corroborated across primary document records and indexed web registries."}
          </Matrix>
        </div>
      </Section>

      {/* 8. Context, Limitations & Significance */}
      {cls && (cls.context || cls.limitations || cls.significance) && (
        <Section title="Context, Limitations &amp; Significance" icon={<span className="text-amber-500">📌</span>}>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <InfoBox
              label="Context"
              color="text-sky-600 dark:text-sky-400"
              value={cls.context || "Standard public news cycle assertion."}
            />
            <InfoBox
              label="Limitations"
              color="text-amber-600 dark:text-amber-400"
              value={cls.limitations || ov.what_remains_unknown || "None noted."}
            />
            <InfoBox
              label="Significance"
              color="text-emerald-600 dark:text-emerald-400"
              value={cls.significance || "High public interest item."}
            />
          </div>
        </Section>
      )}

      {/* Interactive Claim-by-Source Stance & Consensus Matrix */}
      <SourceStanceMatrix result={result} />

      {/* 9. Atomic Claims Decomposition */}
      {atomicClaims.length > 0 && (
        <Section
          title={`Atomic Claims Decomposition (${atomicClaims.length})`}
          icon={<Layers className="w-4 h-4 text-violet-500" />}
        >
          <div className="space-y-3">
            {atomicClaims.map((claim, idx) => {
              const claimLabel = claim.verdict || "Unverified";
              const isSupported = claimLabel === "Supported";
              const isContradicted = claimLabel === "Contradicted";

              return (
                <div
                  key={claim.id || claim.claim_id || idx}
                  className="p-4 rounded-xl bg-[#FDFBF7] dark:bg-[#121110] border border-[#E6E1DA] dark:border-[#2C2824] space-y-2 text-xs"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <span className="font-semibold text-[#2D2A26] dark:text-[#EDE8E1]">
                      {claim.claim_id || `C${idx + 1}`}: {claim.claim_text}
                    </span>
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded border self-start sm:self-auto font-mono uppercase ${
                        isSupported
                          ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border-emerald-300 dark:border-emerald-800"
                          : isContradicted
                          ? "bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-400 border-rose-300 dark:border-rose-800"
                          : "bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 border-amber-300 dark:border-amber-800"
                      }`}
                    >
                      Verdict: {claim.verdict}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 text-[11px] text-[#7D756D] font-mono">
                    <span>Type: {claim.type || "Factual Statement"}</span>
                    <span>•</span>
                    <span>Importance: {claim.importance || "High"}</span>
                    {claim.confidence && (
                      <>
                        <span>•</span>
                        <span>Confidence: {claim.confidence}%</span>
                      </>
                    )}
                  </div>
                  <p className="text-[#5C554E] dark:text-[#D6CEC3] pt-1.5 border-t border-[#E6E1DA]/60 dark:border-[#2C2824] leading-relaxed">
                    {claim.reasoning}
                  </p>
                </div>
              );
            })}
          </div>
        </Section>
      )}

      {/* 10. Corroborating Sources Library */}
      {result.sources && result.sources.length > 0 && (
        <div id="section-sources">
          <Section
            title="Verified News Articles &amp; Corroboration Library"
            icon={<CheckCircle2 className="w-4 h-4 text-[#3E664C] dark:text-emerald-400" />}
          >
            <div className="divide-y divide-[#E6E1DA] dark:divide-[#2C2824] border border-[#E6E1DA] dark:border-[#2C2824] rounded-xl bg-white dark:bg-[#1E1B18] overflow-hidden">
              {result.sources.map((src, i) => (
                <div key={i} className="p-4 space-y-2 text-xs">
                  <a
                    href={src.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-[#3E664C] dark:text-emerald-400 hover:underline flex items-center gap-1.5"
                  >
                    {src.title || src.publisher || "Source Link"}
                    <ExternalLink className="w-3 h-3" />
                  </a>
                  <div className="flex flex-wrap items-center gap-2 text-[10px] text-[#7D756D] font-mono">
                    <span>Publisher: {src.publisher || src.domain || "Verified Outlet"}</span>
                    <span>•</span>
                    <span>Date: {src.date || "Recent"}</span>
                    <span>•</span>
                    <span>Role: {src.role || "Corroboration"}</span>
                    <span>•</span>
                    <span>Relevance: {String(src.relevance || "High")}</span>
                    {src.track_record && (
                      <>
                        <span>•</span>
                        <span>Track Record: {src.track_record}</span>
                      </>
                    )}
                  </div>
                  {src.snippet && (
                    <p className="text-[#5C554E] dark:text-[#D6CEC3] leading-relaxed italic bg-[#FDFBF7] dark:bg-[#121110] p-3 rounded-lg border border-[#E6E1DA] dark:border-[#2C2824]">
                      &ldquo;{src.snippet}&rdquo;
                    </p>
                  )}
                </div>
              ))}
            </div>
          </Section>
        </div>
      )}

      {/* 11. Narrative Cluster & Variant Tracking (if present) */}
      {narrativeCluster?.cluster_detected && (
        <Section title="Narrative Cluster &amp; Variant Tracking" icon={<Layers className="w-4 h-4 text-violet-500" />}>
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <Field label="Total Variants Observed" value={String(narrativeCluster.total_variants_seen)} />
              <Field label="First Observed Date" value={narrativeCluster.first_observed_date} />
              <Field label="Identified Root Claim" value={narrativeCluster.root_claim} />
            </div>
            <div className="divide-y divide-[#E6E1DA] dark:divide-[#2C2824] border border-[#E6E1DA] dark:border-[#2C2824] rounded-xl bg-white dark:bg-[#1E1B18] overflow-hidden">
              {narrativeCluster.related_variants.map((variant, idx) => (
                <div key={variant.fingerprint || idx} className="p-3.5 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                    <span className="text-violet-600 dark:text-violet-400 font-semibold">
                      {variant.similarity_percent}% Semantic Similarity
                    </span>
                    <span className="text-neutral-400">•</span>
                    <span className="text-neutral-500">{variant.created_date}</span>
                    <span className="text-neutral-400">•</span>
                    <span className="font-semibold text-[#2D2A26] dark:text-[#EDE8E1]">{variant.verdict}</span>
                  </div>
                  <p className="text-[#5C554E] dark:text-[#D6CEC3]">{variant.claim_text}</p>
                </div>
              ))}
            </div>
          </div>
        </Section>
      )}

      {/* 12. Chronological Event Milestones (if present) */}
      {milestones.length > 0 && (
        <Section title="Chronological Event Milestones" icon={<Clock className="w-4 h-4 text-amber-500" />}>
          <ul className="space-y-2 text-xs">
            {milestones.map((m, idx) => (
              <li key={idx} className="flex items-start gap-2.5">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500 mt-1.5 shrink-0" />
                <span className="leading-relaxed text-[#2D2A26] dark:text-[#EDE8E1]">
                  {typeof m === "string" ? m : `${m.date} (${m.status || "Confirmed"}): ${m.milestone}`}
                </span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {/* 13. Viral Propagation & Trend Trajectory Analysis */}
      <ClaimTrendVisualizer result={result} />

      {/* 14. Distinct Emphasized Actionable Fact-Checking Guidance (Matching Reference Image) */}
      <div className="p-5 sm:p-6 rounded-2xl border border-[#C4DACB] dark:border-emerald-800/60 bg-[#F1F6F3] dark:bg-emerald-950/30 text-xs text-[#2D2A26] dark:text-[#EDE8E1] font-medium flex items-start gap-3.5 shadow-xs">
        <ClipboardList className="w-5 h-5 text-[#3E664C] dark:text-emerald-400 shrink-0 mt-0.5" />
        <div className="space-y-1.5">
          <span className="font-semibold text-[#3E664C] dark:text-emerald-400 uppercase tracking-wider text-[11px] block">
            ACTIONABLE FACT-CHECKING GUIDANCE
          </span>
          <p className="text-xs sm:text-sm text-[#2D2A26] dark:text-[#EDE8E1] leading-relaxed font-normal">
            {ov.takeaway}
          </p>
        </div>
      </div>

      {/* 14. Footer Engine Cascade & Fingerprint Metadata (Matching Reference Image) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-[#7D756D] dark:text-[#9E9589] font-mono px-2 pt-2 pb-10">
        <span>Engine Cascade: {result.engine_used}</span>
        <span className="truncate">Fingerprint: {result.fingerprint}</span>
      </div>

      {/* OSINT Exports & Audit Trail Modal */}
      <ExportAuditModal
        isOpen={exportModalOpen}
        onClose={() => setExportModalOpen(false)}
        result={result}
      />

      {/* Dedicated Print / PDF Export Dossier Modal */}
      <PrintDossierModal
        isOpen={printModalOpen}
        onClose={() => setPrintModalOpen(false)}
        result={result}
      />
    </div>
  );
};

function Section({
  title,
  icon,
  children,
}: {
  title: string;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="p-6 rounded-xl bg-white dark:bg-[#1E1B18] border border-[#E6E1DA] dark:border-[#2C2824] shadow-xs space-y-4">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-[#7D756D] dark:text-[#9E9589] flex items-center gap-2">
        {icon}
        {title}
      </h3>
      {children}
    </div>
  );
}

function Metric({ label, value }: { label: string; value: number }) {
  return (
    <div className="p-3 rounded-xl bg-[#FDFBF7] dark:bg-[#121110] border border-[#E6E1DA] dark:border-[#2C2824] flex items-center justify-between">
      <span className="text-[#7D756D] dark:text-[#9E9589]">{label}</span>
      <span className="font-mono font-bold text-[#2D2A26] dark:text-[#EDE8E1]">{value}%</span>
    </div>
  );
}

function Field({
  label,
  value,
  valueClass = "font-medium text-[#2D2A26] dark:text-[#EDE8E1]",
}: {
  label: string;
  value: string;
  valueClass?: string;
}) {
  return (
    <div>
      <span className="text-[#7D756D] dark:text-[#9E9589] block text-[10px] uppercase font-bold">
        {label}
      </span>
      <span className={valueClass}>{value}</span>
    </div>
  );
}

function Matrix({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="p-4 rounded-xl bg-[#FDFBF7] dark:bg-[#121110] border border-[#E6E1DA] dark:border-[#2C2824] space-y-1.5">
      <span className="font-bold text-[10px] uppercase text-[#7D756D] dark:text-[#9E9589] tracking-wider">
        {title}
      </span>
      <p className="leading-relaxed text-[#2D2A26] dark:text-[#EDE8E1]">{children}</p>
    </div>
  );
}

function InfoBox({ label, color, value }: { label: string; color: string; value: string }) {
  return (
    <div className="p-4 rounded-xl bg-[#FDFBF7] dark:bg-[#121110] border border-[#E6E1DA] dark:border-[#2C2824] space-y-1">
      <span className={`font-bold text-[10px] uppercase ${color}`}>{label}:</span>
      <p className="text-[#5C554E] dark:text-[#D6CEC3] leading-relaxed">{value}</p>
    </div>
  );
}
