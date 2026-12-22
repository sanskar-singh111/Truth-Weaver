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
  Film,
  Copy,
  Check,
  ClipboardList,
  Shield,
  RefreshCw,
  EyeOff,
  Link2,
  BadgeCheck,
  MessageSquareQuote,
  Info,
  Mic,
  Send,
} from "lucide-react";
import { KnowMoreAskAnswer, KnowMorePoint, VerificationResult, VerdictType } from "../types/verification";
import { VerificationNodeGraph } from "./VerificationNodeGraph";
import { ForensicMediaVisualizer } from "./ForensicMediaVisualizer";
import { SourceStanceMatrix } from "./SourceStanceMatrix";
import { ExportAuditModal } from "./ExportAuditModal";
import { PrintDossierModal } from "./PrintDossierModal";
import { PostTextHighlighter } from "./PostTextHighlighter";
import { CitedText } from "./CitedText";
import { askAboutClaim, loadKnowMorePoints } from "../lib/verifier";
import { PostUnavailable } from "./PostUnavailable";
import { VideoClaimsSection } from "./VideoClaimsSection";
import {
  DETECTOR_CAVEAT,
  NO_CAMERA_METADATA_HINT,
  NOT_MEASURED,
  OPINION_NOTE,
  claimMediaNoun,
  claimsBasisNote,
  audioFileFacts,
  uploadKindNoun,
  headlineConfidence,
  imageMetadataFacts,
  imageTextNote,
  isMediaCheck,
  lacksCameraMetadata,
  UPLOADED_VIDEO_NOT_KEPT,
} from "../lib/mediaFacts";
import { scoreSignalLabel } from "../lib/sensorLabels";
import { cleanSnippet, snippetExcerpt } from "../lib/snippets";
import { isExpiredProxyLink } from "../lib/mediaLinks";
import { atomicClaimsRepeatClaims, matrixTargetClaim } from "../lib/mediaClaims";
import { countClaimLookups, describeClaimLookups, otherFactChecksLines, unlookedClaimsText } from "../lib/factCheckLookups";
import { lensSummary } from "../lib/lensSummary";
import { ExpiredVideoPreview } from "./ExpiredVideoPreview";
import { VideoSeekProvider, seekVideoElement, useSeekTarget } from "./VideoSeek";
import { ClaimTimeline } from "./ClaimTimeline";
import { QuickAnswer } from "./QuickAnswer";
import { YouTubePlayer } from "./YouTubePlayer";
import { UploadedMediaPlayer } from "./UploadedMediaPlayer";
import { SiteIcon } from "./SiteIcon";
import { DateTimeline } from "./DateTimeline";
import { timelineItems } from "../lib/dateTimeline";
import { youTubeVideoId } from "../lib/youTube";
import { DetailsControl, DetailsSection, openSection, useOpenSectionsForPrint, useReportSections } from "./ReportDetails";
import { PostCard } from "./PostCard";
import { aiImageSignalLine, quickLists, quickWhy, ruleWhy, takeawayLabel, verdictColumns } from "../lib/quickAnswer";
import { AUTHOR_NOT_SHOWN, postAuthor } from "../lib/postAuthor";

// The host name of a link, without "www."; null when it is not a link
function hostOf(url?: string | null): string | null {
  try {
    return url ? new URL(url).hostname.replace(/^www\./, "") : null;
  } catch {
    return null;
  }
}

// The server's marker for a verdict field the model left empty
const NOT_PROVIDED = "Not provided by the model.";

// The report's detail sections, by element id
const SECTION_IDS = {
  knowMore: "details-know-more",
  media: "details-media",
  claims: "details-claims",
  findings: "details-findings",
  sources: "details-sources",
  how: "how-this-was-checked",
};

interface VerdictReportProps {
  result: VerificationResult;
}

interface IngestedMediaVideoPlayerProps {
  actualVideoUrl: string;
  resolvedVideoSrc: string;
  rawVideoUrl?: string;
  poster?: string;
  social?: any;
  isYouTubeEmbed?: boolean;
}

const IngestedMediaVideoPlayer: React.FC<IngestedMediaVideoPlayerProps> = ({
  actualVideoUrl,
  resolvedVideoSrc,
  rawVideoUrl,
  poster,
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

  // A proxied link saved in the history may have expired: the thumbnail is shown instead
  const previewExpired = isExpiredProxyLink(actualVideoUrl);

  // Build list of valid candidate direct video stream URLs
  const candidateStreamUrls = React.useMemo(() => {
    const urls: string[] = [];
    if (previewExpired) return urls;
    if (resolvedVideoSrc && isDirectVideo(resolvedVideoSrc)) urls.push(resolvedVideoSrc);
    if (actualVideoUrl && isDirectVideo(actualVideoUrl) && !urls.includes(actualVideoUrl)) urls.push(actualVideoUrl);
    if (rawVideoUrl && isDirectVideo(rawVideoUrl) && !urls.includes(rawVideoUrl)) urls.push(rawVideoUrl);
    return urls;
  }, [resolvedVideoSrc, actualVideoUrl, rawVideoUrl, previewExpired]);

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

  // The rest of the report can jump to a moment of the video when there is a stream to play: from
  // the post embed, the stream is switched to first
  const pendingSeek = useRef<number | null>(null);
  useSeekTarget(Boolean(activeStreamSrc) && !previewExpired && !videoError, (seconds) => {
    if (activeSource === "stream") return seekVideoElement(videoRef.current, seconds);
    pendingSeek.current = seconds;
    setActiveSource("stream");
  });
  useEffect(() => {
    if (activeSource !== "stream" || pendingSeek.current === null) return;
    seekVideoElement(videoRef.current, pendingSeek.current);
    pendingSeek.current = null;
  }, [activeSource]);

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

  // A YouTube video: its thumbnail first, and the privacy-enhanced player only on Play
  const youTubeId = isYouTubeEmbed ? youTubeVideoId(actualVideoUrl) : null;
  if (youTubeId) return <YouTubePlayer videoId={youTubeId} title={social?.original_post_content} className="w-full text-left" />;

  if (isYouTubeEmbed) {
    return (
      <div className="space-y-2 w-full">
        <div className="w-full aspect-video rounded-xl overflow-hidden border border-[#E6E1DA] dark:border-neutral-800 bg-black shadow-inner">
          <iframe
            src={actualVideoUrl}
            title="Ingested YouTube Video Stream"
            className="w-full h-full"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
          />
        </div>
        <div className="flex items-center justify-between text-[10px] font-mono text-[#7D756D] dark:text-neutral-400">
          <span className="flex items-center gap-1 text-sky-600 dark:text-sky-400 font-medium">
            <Film className="w-3 h-3" /> YouTube Video Source
          </span>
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
              referrerPolicy="strict-origin-when-cross-origin"
              allowFullScreen
            />
          </div>
        ) : previewExpired ? (
          <ExpiredVideoPreview poster={poster} sourceUrl={rawVideoUrl || social?.post_url} />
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
          {activeSource === "embed" ? "Live Social Post Player" : "Video Stream"}
        </span>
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
  // Neutral on purpose: neither the green of Supported nor the red of Contradicted
  Opinion: {
    label: "OPINION",
    bannerBg: "bg-[#3D4650] dark:bg-[#252B32]",
    bannerBorder: "border-[#525D69] dark:border-[#38414B]",
    icon: MessageSquareQuote,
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

const VerdictReportBody: React.FC<VerdictReportProps> = ({ result }) => {
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [printModalOpen, setPrintModalOpen] = useState(false);

  const ov = result.data.overall_verdict;
  const scores = result.data.scores;
  // Media with no claim text: the result is a media check, not a verdict
  const mediaCheck = isMediaCheck(result);
  const heroTheme = mediaCheck ? HERO_VERDICT_THEMES.Unverified : HERO_VERDICT_THEMES[ov.verdict_label] || HERO_VERDICT_THEMES.Unverified;
  const HeroIcon = mediaCheck ? (result.is_audio ? Mic : result.is_video ? Film : ImageIcon) : heroTheme.icon;

  // A fallback response is the server's non-answer: no model produced a verdict or scores
  const isFallback = Boolean(result.is_fallback);
  // No evidence was retrieved, so the server did not ask any model
  const noEvidence = isFallback && result.fallback_reason === "no_evidence";
  // Media check where no vision model answered: the sensor results stand, the description is missing
  const visionUnavailable = isFallback && result.fallback_reason === "vision_models_unavailable";
  const adjustment = result.verdict_adjustment;
  // The table's verdict columns: the server's verdict apart from the model's own reading after a change
  const matrixVerdicts = verdictColumns({ isFallback, verdict: ov.verdict_label, originalVerdict: !isFallback && adjustment ? adjustment.original_verdict : null });
  const confidence = scores.overall_confidence_percent;
  const hasConfidence = typeof confidence === "number";
  // After a downgrade the confidence belongs to the model's original verdict, not to
  // "Unverified", so it is shown only in the downgrade notice. It is not shown beside an
  // Opinion or an Unverified verdict either (see headlineConfidence).
  const showConfidence = headlineConfidence(result) !== null;
  const isOpinion = !isFallback && !mediaCheck && ov.verdict_label === "Opinion";
  const isUnverified = !isFallback && !mediaCheck && !adjustment && ov.verdict_label === "Unverified";

  const social = result.data.social_context || result.social_context;
  // Who posted it, without any value an older server filled in (see postAuthor)
  const author = postAuthor(social);
  const inspection = result.media_inspection;
  // What the query writer was told about the post's media before the search
  const visualNotes = result.visual_notes;
  // The text that was actually submitted: the post's own text, else the claim as typed.
  // The verdict's scope is the model's paraphrase and is only a last resort here.
  const submittedText = social?.original_post_content || result.submitted_claim || ov.scope;

  // The server sets media_inspection exactly when the request involved an image or video
  const isMediaClaim = Boolean(inspection || result.backend_vid_data || result.backend_img_data);

  // The claims made in the video, shown on its timeline and as cards (not for a media check)
  const videoClaims = !mediaCheck ? result.video_speech?.claims ?? [] : [];
  const previewSrc = [result.media_full_url, result.media_preview, social?.media_preview_url].find(
    (u): u is string => Boolean(u) && !u!.startsWith("data:video") && !u!.includes("/stream-proxy") && !/\.(mp4|webm|mov|m3u8)(\?.*)?$/i.test(u!)
  );
  const platformName = social?.platform || "the post";
  const summaryThumbnail = previewSrc
    ? social
      ? {
          src: previewSrc,
          caption: `${result.is_video ? "Video thumbnail" : "Image"} from ${platformName}`,
          alt: `${result.is_video ? "Thumbnail of the video" : "The image"} in the ${platformName} post`,
        }
      : result.is_video
      ? { src: previewSrc, caption: "A frame of the uploaded video", alt: "A frame of the uploaded video" }
      : { src: previewSrc, caption: "The uploaded image", alt: "The uploaded image" }
    : null;
  // The quick answer under the verdict banner (not for a media check, whose banner holds the facts)
  const quickShown = !mediaCheck;
  // The image detector's AI-generated score, when it is 90% or more: one line under the verdict,
  // which it never changes
  const detectorLine = aiImageSignalLine({
    mediaKind: result.media_inspection?.media_kind,
    checked: result.data.video_forensics?.visual_checked,
    aiScorePercent: result.data.video_forensics?.visual_analysis?.ai_generated_score_percent,
  });
  // Why the claim timeline cannot play the video from a claim, when the player cannot seek
  const playableVideoUrl = result.video_url || social?.video_url;
  const whyNoSeek =
    result.video_proxy_off && !playableVideoUrl
      ? "The video plays here only after you press Play from X above."
      : !playableVideoUrl && !social
      ? "The uploaded video is not kept after a reload, so it cannot be played here."
      : isExpiredProxyLink(playableVideoUrl)
      ? "The video's link has expired, so it cannot be played here."
      : "This player cannot be moved to a moment of the video.";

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

  const keyPoints = result.data.key_points || [];
  const atomicClaims = result.data.atomic_claims || [];
  // The verdict follows the media's own claims: the claim cards carry them, so the sections about
  // a submitted text are left out, and the matrix names the top claim (see src/lib/mediaClaims.ts)
  const fromMediaClaims = Boolean(result.verdict_from_media_claims) && videoClaims.length > 0;
  const atomicRepeatsCards = fromMediaClaims && atomicClaimsRepeatClaims(atomicClaims, videoClaims);
  const matrixTarget = matrixTargetClaim({ fromMediaClaims, mediaClaims: videoClaims, submittedText });
  const milestones = result.data.chronological_milestones || [];
  const sources = result.sources || [];
  const retrievedCount = sources.filter((s) => s.origin === "retrieved").length;
  // Sources the model named that were not among the search results ("model-cited")
  const modelAddedCount = sources.length - retrievedCount;
  const factChecks = result.published_fact_checks || [];
  const factCheckLookup = result.fact_check_lookup;
  // The numbered sources the model was shown. Its text cites them as [n]; the same number
  // is shown beside each source so the two can be matched.
  const citations = result.citations || [];
  const knownNumbers = new Set<number>(citations.map((c) => c.number));
  // When a server rule changed the verdict, the why line is the rule's reason, and the rule's
  // line goes under false or unproven (see ruleWhy and ruleLine)
  const why = adjustment && !mediaCheck ? ruleWhy(adjustment) : quickWhy(ov.takeaway, knownNumbers);
  const lists = isFallback
    ? null
    : quickLists({
        videoClaims,
        atomicClaims: result.data.atomic_claims,
        known: knownNumbers,
        rule: mediaCheck ? null : adjustment,
        verdict: ov.verdict_label,
        verdictFollowsClaims: result.verdict_basis === "video_claims",
      });
  const citationNumberByUrl = new Map<string, number>();
  for (const c of citations) citationNumberByUrl.set(c.url, c.number);
  // Source type, assigned by the server from the domain. Social media is marked out because
  // it cannot be used as proof.
  const sourceTypeChip = (type?: string) =>
    type ? (
      <span
        className={`text-[10px] font-mono px-2 py-0.5 rounded border ${
          type === "social media"
            ? "bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800"
            : "bg-[#F4F1EC] dark:bg-neutral-800 text-[#5C554E] dark:text-neutral-300 border-[#E6E1DA] dark:border-[#2C2824]"
        }`}
        title={
          type === "social media"
            ? "Assigned from the domain. A social media post can show a claim is circulating but is not accepted as proof."
            : "Assigned from the source's domain using a fixed list. It is not a quality rating."
        }
      >
        {type}
      </span>
    ) : null;
  // When a model answered, a source without a number was found but left out of its prompt
  const modelAnswered = Boolean(result.model_evidence);
  const citationBadge = (url?: string) => {
    const n = url ? citationNumberByUrl.get(url) : undefined;
    if (n === undefined) {
      return modelAnswered ? (
        <span
          className="text-[10px] font-mono px-2 py-0.5 rounded border border-dashed border-[#D9D2C8] dark:border-[#3A3530] text-[#7D756D] dark:text-neutral-400"
          title="Found for this request but not in the answering model's prompt, so the model could not read or cite it."
        >
          not given to the model
        </span>
      ) : null;
    }
    return (
      <span className="font-mono text-[10px] font-semibold text-[#7D756D] dark:text-neutral-400" title={`Cited in the text as [${n}]`}>
        [{n}]
      </span>
    );
  };
  // Each video claim's own Fact Check API lookup, counted (null when none was sent)
  const claimLookups = countClaimLookups(result.video_speech?.claims);
  // The answering model sorts the API's keyword matches into those that review this claim
  // and those that do not. Anything it did not judge stays in the second group.
  const matchingFactChecks = factChecks.filter((fc) => fc.addresses_claim === true);
  const otherFactChecks = factChecks.filter((fc) => fc.addresses_claim !== true);
  const factChecksWereJudged = factChecks.some((fc) => typeof fc.addresses_claim === "boolean");
  const renderFactCheckList = (items: typeof factChecks) => (
    <div className="print-flow divide-y divide-[#E6E1DA] dark:divide-[#2C2824] border border-[#E6E1DA] dark:border-[#2C2824] rounded-xl bg-white dark:bg-[#1E1B18] overflow-hidden">
      {items.map((fc, i) => (
        <div key={i} className="p-4 space-y-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            {citationBadge(fc.url)}
            <a
              href={fc.url}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-[#3E664C] dark:text-emerald-400 hover:underline flex items-center gap-1.5"
            >
              {fc.title || fc.publisher || fc.url}
              <ExternalLink className="w-3 h-3 shrink-0" />
            </a>
            <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded border bg-[#F4F1EC] dark:bg-neutral-800 text-[#2D2A26] dark:text-[#EDE8E1] border-[#E6E1DA] dark:border-[#2C2824]">
              Rating: {fc.textual_rating || "not stated"}
            </span>
            {sourceTypeChip(fc.source_type)}
          </div>
          {fc.note && <p className="text-[10px] text-amber-700 dark:text-amber-400">{fc.note}</p>}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-[#7D756D] font-mono">
            <span className="inline-flex items-center gap-1">
              <SiteIcon host={fc.publisher_site || hostOf(fc.url)} />
              Publisher: {fc.publisher || fc.publisher_site || "not stated"}
            </span>
            {fc.review_date && <span>Reviewed: {fc.review_date.slice(0, 10)}</span>}
            {fc.claimant && <span>Claimant: {fc.claimant}</span>}
            {fc.claim_date && <span>Claim date: {fc.claim_date.slice(0, 10)}</span>}
          </div>
          {fc.claim_text && (
            <p className="text-[#5C554E] dark:text-[#D6CEC3] leading-relaxed bg-[#FDFBF7] dark:bg-[#121110] p-3 rounded-lg border border-[#E6E1DA] dark:border-[#2C2824]">
              <span className="font-semibold text-[#2D2A26] dark:text-[#EDE8E1]">Claim reviewed:</span>{" "}
              &ldquo;{fc.claim_text}&rdquo;
            </p>
          )}
        </div>
      ))}
    </div>
  );
  const retrievedViaLabel: Record<string, string> = {
    tavily: "Tavily search",
    serpapi: "SerpAPI search",
    google_factcheck: "Google Fact Check API",
    google_lens: "Google Lens match on the outlet's own site",
  };

  const handlePrintDossier = () => {
    try {
      window.print();
    } catch (err) {
      console.warn("Direct window.print() restricted in sandbox:", err);
    }
    setPrintModalOpen(true);
  };

  // What the "Media check" header shows in place of a verdict: the sensor readings, then the
  // file's metadata. A reading that does not exist is shown as its "Not checked" status.
  const sensors = result.data.video_forensics;
  const sensorReading = (kind: "AI-generation" | "deepfake", score?: number | null) =>
    typeof score === "number"
      ? `${score}%. ${scoreSignalLabel(kind, score)}`
      : sensors?.visual_checked
      ? "Sightengine returned no score"
      : sensors?.manipulation_status || "Not checked";
  const vidMeta = result.backend_vid_data;
  const mediaFileFacts: Array<{ label: string; value: string }> = result.is_audio
    ? audioFileFacts(result.audio_file)
    : result.is_video
    ? [
        { label: "Frames checked", value: typeof sensors?.frames_analyzed === "number" ? String(sensors.frames_analyzed) : NOT_MEASURED },
        { label: "Duration", value: typeof vidMeta?.duration_seconds === "number" ? `${vidMeta.duration_seconds}s` : NOT_MEASURED },
        { label: "Resolution", value: vidMeta?.resolution || NOT_MEASURED },
        { label: "Codec", value: vidMeta?.codec || NOT_MEASURED },
      ]
    : imageMetadataFacts(result.backend_img_data || result.data.image_forensics);
  const mediaCheckFacts: Array<{ label: string; value: string }> = mediaCheck
    ? [
        // Sightengine checks images and video frames, never an audio file
        ...(result.is_audio
          ? []
          : [
              { label: "AI-generated (Sightengine)", value: sensorReading("AI-generation", sensors?.visual_analysis?.ai_generated_score_percent) },
              { label: "Deepfake (Sightengine)", value: sensorReading("deepfake", sensors?.visual_analysis?.deepfake_score_percent) },
            ]),
        // Left out when none was read (a linked file is not downloaded); the media panel says why
        ...(mediaFileFacts.some((fact) => fact.value !== NOT_MEASURED) ? mediaFileFacts : []),
      ]
    : [];

  const handleCopySummary = () => {
    const verdictLine = mediaCheck
      ? "MEDIA CHECK (no claim was submitted, so there is no verdict)"
      : isFallback
      ? "NOT CHECKED (no model answered)"
      : adjustment
      ? `${ov.verdict_label.toUpperCase()} (changed by the server's checks: the model answered ${adjustment.original_verdict}${hasConfidence ? ` with ${confidence}% confidence` : ""})${result.verdict_basis === "video_claims" ? `. ${claimsBasisNote(result.video_speech?.from)}` : ""}`
      : result.verdict_basis === "video_claims"
      ? `${ov.verdict_label.toUpperCase()} (${claimsBasisNote(result.video_speech?.from)})`
      : isOpinion
      ? "OPINION (a view, not a factual claim, so it is not rated true or false)"
      : `${ov.verdict_label.toUpperCase()} (${hasConfidence ? `${confidence}% model confidence` : "confidence not provided"})`;
    const textToCopy = `VERIFICATION RESULT
Request ID: ${result.fingerprint}
Verdict: ${verdictLine}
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
    { label: "Overall Confidence", value: scores.overall_confidence_percent, inNotice: Boolean(adjustment) },
  ];

  const extraScores = [
    { label: "Retrieval Coverage", value: scores.retrieval_coverage_percent },
    { label: "Source Relevance", value: scores.source_relevance_percent },
    { label: "Media Context Match", value: scores.media_context_match_percent },
  ].filter((m): m is { label: string; value: number } => typeof m.value === "number");

  // What "How this was checked" holds for this result
  const howCheckedParts = [
    "the pipeline overview",
    ...(!mediaCheck && !isOpinion ? ["the answering model's own scores"] : []),
    ...(isMediaClaim && !mediaCheck ? ["the file facts and sensor readings"] : []),
  ];
  // The server changed the model's verdict: what it was and why, kept beside the verdict
  const adjustmentNotice =
    adjustment && !mediaCheck ? (
      <div
        id="verdict-adjustment"
        className="p-4 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-3"
      >
        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
        <div className="space-y-1">
          <span className="font-bold uppercase tracking-wider text-[11px] block">
            Verdict changed from {adjustment.original_verdict} to {ov.verdict_label}
          </span>
          <p id="verdict-adjustment-original" className="leading-relaxed">
            Model&apos;s original answer: <strong>{adjustment.original_verdict}</strong>
            {hasConfidence ? `, with ${confidence}% confidence (the model's own estimate)` : ", with no confidence score reported"}.
          </p>
          <p className="leading-relaxed">{adjustment.reason}</p>
          <p className="leading-relaxed">
            The model&apos;s own text and scores in the details are unchanged and should be read with that in mind.
          </p>
        </div>
      </div>
    ) : null;

  // An uploaded video or audio file whose speech was transcribed plays above its transcript, from
  // this browser's own copy of the file (gone after a reload, which the player then says)
  const uploadPlayer =
    !social && (result.is_video || result.is_audio) && (result.video_speech?.from ?? "video") !== "image" && (result.video_speech?.transcript?.segments.length ?? 0) > 0 ? (
      <UploadedMediaPlayer
        kind={result.is_audio ? "audio" : "video"}
        src={result.is_audio ? result.audio_url : result.video_url?.startsWith("blob:") ? result.video_url : null}
        poster={result.is_video ? result.media_preview : null}
      />
    ) : null;

  // The details below the quick answer, each in a section that starts closed
  // Background points ("Know more"): loaded on request with the result's know_more_id (see
  // KnowMorePanel). An older result came with its points, from a Gemini answer: alone, as text,
  // or each with its source's quote.
  const knowMoreId = !isFallback && !mediaCheck && typeof result.data.know_more_id === "string" ? result.data.know_more_id : null;
  const knowMoreGiven: KnowMoreShown[] =
    !isFallback && !mediaCheck && /gemini/i.test(result.engine_used)
      ? (result.data.know_more ?? [])
          .map((p: KnowMorePoint | string) =>
            typeof p === "string"
              ? { text: p, source: null, quote: null }
              : { text: typeof p?.text === "string" ? p.text : "", source: typeof p?.source === "number" ? p.source : null, quote: typeof p?.quote === "string" && p.quote.trim() ? p.quote.trim() : null }
          )
          .filter((p) => p.text.trim())
      : [];
  const hasKnowMore = knowMoreId !== null || knowMoreGiven.length > 0;
  const hasMediaSection = Boolean(social || isMediaClaim || result.media_preview);
  const hasClaimsSection = Boolean(result.video_speech || atomicClaims.length > 0 || (submittedText && !fromMediaClaims));
  const hasSourcesSection =
    sources.length > 0 || Boolean(factCheckLookup) || result.grounding?.status === "skipped_opinion" || result.grounding?.status === "limit_reached";
  const sectionIds = [
    hasKnowMore && SECTION_IDS.knowMore,
    hasMediaSection && SECTION_IDS.media,
    hasClaimsSection && SECTION_IDS.claims,
    !visionUnavailable && SECTION_IDS.findings,
    hasSourcesSection && SECTION_IDS.sources,
    SECTION_IDS.how,
  ].filter((id): id is string => Boolean(id));
  const sectionState = useReportSections(sectionIds);
  const sectionProps = (id: string) => ({ open: Boolean(sectionState.open[id]), onToggle: (value: boolean) => sectionState.setOpen(id, value) });
  useOpenSectionsForPrint();
  const claimCount = videoClaims.length > 0 ? videoClaims.length : atomicClaims.length;
  const mediaSectionSummary = social
    ? [author.handle || author.name, result.is_video ? "its video" : social.media_preview_url ? "its image" : null, visualNotes ? "what a model read in it" : null, result.reverse_image ? "the reverse image search" : null]
        .filter(Boolean)
        .join(", ") || "Where the post comes from"
    : mediaCheck
    ? "The file facts and sensor readings, and the file itself"
    : `The ${uploadKindNoun(result)} and what was read from it`;
  const claimsSectionSummary =
    claimCount > 0
      ? `${claimCount} claim${claimCount === 1 ? "" : "s"}, each with its verdict, reasoning and sources${(result.video_speech?.transcript?.segments.length ?? 0) > 0 ? `, and the ${result.video_speech.from === "image" ? "text read in the image" : "transcript"}` : ""}`
      : result.video_speech
      ? `What was read from the ${claimMediaNoun(result.video_speech.from)}`
      : "The submitted text with the statements the model flagged";
  // The timeline: the post's date, the sources' dates and the fact-checks' dates, when real
  const timeline = timelineItems({
    post: social ? { postedAt: social.posted_at, platform: social.platform, url: social.post_url } : null,
    sources: sources.map((src) => ({ date: src.date, title: src.title, publisher: src.publisher || src.domain, url: src.url, number: citationNumberByUrl.get(src.url) ?? null })),
    factChecks: factChecks.map((fc) => ({ reviewDate: fc.review_date, title: fc.title, publisher: fc.publisher || fc.publisher_site, url: fc.url, rating: fc.textual_rating, aboutThisClaim: fc.addresses_claim === true })),
  });
  const sourcesSectionSummary =
    (sources.length > 0
      ? `${sources.length} source${sources.length === 1 ? "" : "s"}${factChecks.length > 0 ? ` and ${factChecks.length} published fact-check${factChecks.length === 1 ? "" : "s"}` : ""}`
      : factChecks.length > 0
      ? `${factChecks.length} published fact-check${factChecks.length === 1 ? "" : "s"}`
      : "Why no source is listed") + (timeline.length > 0 ? `, with a timeline of ${timeline.length} dated items` : "");
  const howCheckedListed =
    howCheckedParts.length > 1 ? `${howCheckedParts.slice(0, -1).join(", ")} and ${howCheckedParts[howCheckedParts.length - 1]}` : howCheckedParts[0];

  // The atomic claims: in the claims' place when the video made none, else after the video's claims
  const atomicClaimsSection =
    atomicClaims.length > 0 ? (
      <Section
        title={`Atomic Claims Decomposition (${atomicClaims.length})`}
        flow
        icon={<Layers className="w-4 h-4 text-violet-500" />}
      >
        <div className="space-y-3">
          {atomicClaims.map((claim, idx) => {
            const claimLabel = claim.verdict || "Unverified";
            const isSupported = claimLabel === "Supported";
            const isContradicted = claimLabel === "Contradicted";
            const isOpinionClaim = claimLabel === "Opinion";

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
                        : isOpinionClaim
                        ? "bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-400 border-neutral-300 dark:border-neutral-700"
                        : "bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 border-amber-300 dark:border-amber-800"
                    }`}
                  >
                    Verdict: {claim.verdict}
                  </span>
                </div>
                {(claim.type || claim.importance || typeof claim.confidence === "number") && (
                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#7D756D] font-mono">
                    {claim.type && <span>Type: {claim.type}</span>}
                    {claim.importance && <span>Importance: {claim.importance}</span>}
                    {typeof claim.confidence === "number" && <span>Confidence: {claim.confidence}%</span>}
                  </div>
                )}
                <p className="text-[#5C554E] dark:text-[#D6CEC3] pt-1.5 border-t border-[#E6E1DA]/60 dark:border-[#2C2824] leading-relaxed">
                  <CitedText text={claim.reasoning} citations={citations} />
                </p>
              </div>
            );
          })}
        </div>
      </Section>
    ) : null;

  return (
    <div id="verdict-dossier" className="w-full max-w-5xl mx-auto space-y-6">

      {/* 1. Full-Width Verdict Hero Banner (Matching Reference Image) */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
        className={`w-full ${quickShown ? "rounded-t-2xl !mb-0" : "rounded-2xl"} border ${heroTheme.bannerBorder} ${heroTheme.bannerBg} text-white p-6 sm:p-7 shadow-[0_8px_30px_rgba(0,0,0,0.08)] flex flex-col md:flex-row items-start md:items-center justify-between gap-6`}
      >
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center shrink-0 mt-0.5">
            <HeroIcon className="w-6 h-6 text-white" />
          </div>

          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
                {mediaCheck ? "MEDIA CHECK" : noEvidence ? "UNVERIFIED" : isFallback ? "NOT CHECKED" : heroTheme.label}
              </h2>
              {showConfidence && (
                <span className="text-xl sm:text-2xl font-bold font-mono text-white/90">
                  {confidence}%
                </span>
              )}
              <span className="px-2 py-0.5 rounded-md bg-white/15 border border-white/20 text-xs font-mono font-medium text-white/90">
                {result.engine_used}
              </span>
              <span className="text-xs font-mono text-white/70">
                {result.duration_seconds}s
              </span>
            </div>

            <p className="text-xs sm:text-sm font-medium text-white/80">
              {mediaCheck
                ? `No claim was submitted with this ${uploadKindNoun(result)}, so there was nothing to verify. These are automated sensor results and file metadata, not a verdict.`
                : noEvidence
                ? result.grounding?.status === "limit_reached"
                  ? "Search limit is used up this month, so no evidence could be retrieved and no model was asked."
                  : "No evidence could be retrieved for this claim, so no model was asked."
                : isFallback
                ? "No model answered. This is not a fact-check result."
                : result.verdict_basis === "video_claims"
                ? `${claimsBasisNote(result.video_speech?.from)}. ${result.verdict_basis_reason === "no_text" ? `No text was sent with the ${claimMediaNoun(result.video_speech?.from)}.` : "The post's own text is an opinion and is not rated."}`
                : adjustment
                ? `Shown as ${ov.verdict_label} by the server's checks. See the notice below.`
                : isOpinion
                ? OPINION_NOTE
                : isUnverified
                ? `Not rated true or false.${hasConfidence ? ` The model's confidence in this label: ${confidence}%.` : ""}`
                : hasConfidence
                ? `${confidence}% confidence, as reported by the model`
                : "The model did not report a confidence score"}
            </p>

            {mediaCheck ? (
              <div id="media-check-summary" className="pt-3 space-y-2 max-w-2xl">
                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5 text-xs">
                  {mediaCheckFacts.map((fact) => (
                    <div key={fact.label} className="min-w-0">
                      <dt className="text-[10px] uppercase tracking-wider text-white/60">{fact.label}</dt>
                      <dd className="font-mono text-white/95 break-words">{fact.value}</dd>
                    </div>
                  ))}
                </dl>
                {sensors?.visual_checked && <p className="text-[11px] text-white/75 leading-relaxed">{DETECTOR_CAVEAT}</p>}
                {!result.is_video && !result.is_audio && lacksCameraMetadata(result.backend_img_data || result.data.image_forensics) && (
                  <p className="text-[11px] text-white/75 leading-relaxed">{NO_CAMERA_METADATA_HINT}</p>
                )}
              </div>
            ) : (
              <p className="text-xs sm:text-sm text-white/95 pt-2 leading-relaxed max-w-2xl font-normal">
                {ov.scope}
              </p>
            )}
          </div>
        </div>

        {/* Action Buttons inside Hero Banner */}
        <div className="no-print flex items-center gap-2.5 shrink-0 self-end md:self-center">
          <button
            type="button"
            onClick={() => setExportModalOpen(true)}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white/15 hover:bg-white/25 border border-white/25 text-white text-xs font-medium transition-colors cursor-pointer"
            title="Export ClaimReview markup, a summary card, or the raw response"
          >
            <Shield className="w-3.5 h-3.5" />
            <span>Exports</span>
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
            title="Print or export this report"
          >
            <FileDown className="w-3.5 h-3.5" />
            <span>Print Report</span>
          </button>
        </div>
      </motion.div>

      {/* The quick answer, joined to the banner: why, then what is true and what is false or unproven */}
      {quickShown && (
        <QuickAnswer
          why={why}
          whyLabel={isFallback ? "Why there is no result" : "Why"}
          lists={lists}
          citations={citations}
          thumbnail={summaryThumbnail}
          notice={adjustmentNotice}
          detectorLine={detectorLine}
          onShowClaims={() => openSection(SECTION_IDS.claims)}
        />
      )}

      {/* A result kept from an earlier check of the same file and text (server/resultCache.ts) */}
      {result.result_cache?.hit && (
        <p className="no-print mt-3 px-4 py-2.5 rounded-xl border border-sky-200 dark:border-sky-900/60 bg-sky-50 dark:bg-sky-950/30 text-xs leading-relaxed text-sky-900 dark:text-sky-200 flex items-start gap-2">
          <Info className="w-4 h-4 shrink-0 mt-px" aria-hidden="true" />
          <span>
            This file was checked with the same text at {new Date(result.result_cache.checked_at).toLocaleString()}, and this is that result: nothing was
            searched or asked again. Results are kept for 24 hours; upload it again after that for a new check.
          </span>
        </p>
      )}

      {/* The post the result is about: who posted it, when, and a link to it */}
      {social?.post_url && <PostCard social={social} />}

      {/* In place of a model answer when no vision model responded */}
      {visionUnavailable && (
        <div
          id="ai-description-unavailable"
          className="p-4 rounded-xl border border-[#E6E1DA] dark:border-[#2C2824] bg-white dark:bg-[#1E1B18] text-xs text-[#2D2A26] dark:text-[#EDE8E1] flex items-start gap-3"
        >
          <EyeOff className="w-4 h-4 shrink-0 mt-0.5 text-[#7D756D]" />
          <div className="space-y-1">
            <span className="font-semibold block">{ov.what_is_confirmed}</span>
            <p className="leading-relaxed text-[#5C554E] dark:text-[#D6CEC3]">
              {ov.what_is_disputed_or_needs_context} The Sightengine results and file metadata above do not depend on it.
            </p>
          </div>
        </div>
      )}

      {/* Fact-checkers rated media matching this post's, and none is tied to this post */}
      {result.same_clip_warning && !mediaCheck && (
        <div
          id="same-clip-warning"
          className="p-4 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-3"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
          <div className="space-y-1.5 min-w-0">
            <p className="leading-relaxed font-semibold">{result.same_clip_warning.text}</p>
            <ul className="space-y-1">
              {result.same_clip_warning.links.map((link, i) => (
                <li key={i} className="break-words">
                  <a href={link.url} target="_blank" rel="noopener noreferrer" className="underline hover:no-underline">
                    {link.title || link.url}
                  </a>
                  {link.rating
                    ? link.publisher ? ` (${link.publisher}, rated ${link.rating})` : ` (rated ${link.rating})`
                    : link.publisher ? ` (${link.publisher}, no rating stated)` : " (no rating stated)"}
                  {link.note && <span className="block text-[11px] font-normal">{link.note}</span>}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {/* Everything else, in sections that stay closed until opened */}
      <DetailsControl allOpen={sectionState.allOpen} onToggleAll={() => sectionState.setAll(!sectionState.allOpen)} count={sectionIds.length} />

      {hasKnowMore && (
        <DetailsSection
          id={SECTION_IDS.knowMore}
          title="Know more"
          summary="Background on the claim from the sources: who, when, where and what led to it"
          icon={<Info className="w-3.5 h-3.5 text-[#3E664C] dark:text-emerald-400" />}
          {...sectionProps(SECTION_IDS.knowMore)}
        >
          <KnowMorePanel resultId={knowMoreId} given={knowMoreGiven} citations={citations} />
        </DetailsSection>
      )}

      {hasMediaSection && (
        <DetailsSection
          id={SECTION_IDS.media}
          title={social ? `The ${social.platform || "social media"} post and its media` : `The uploaded ${uploadKindNoun(result)}`}
          summary={mediaSectionSummary}
          icon={<Share2 className="w-3.5 h-3.5 text-[#3E664C] dark:text-emerald-400" />}
          {...sectionProps(SECTION_IDS.media)}
        >
          {/* Media check: the file facts and sensor readings come first, since they are the result */}
          {mediaCheck && isMediaClaim && <ForensicMediaVisualizer result={result} />}
          {(social || isMediaClaim || result.media_preview) && (
            <div className="rounded-xl border border-[#E6E1DA] dark:border-[#2C2824] bg-white dark:bg-[#1E1B18] overflow-hidden shadow-xs">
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
                      actualVideoUrl.startsWith("data:video") ||
                      actualVideoUrl.startsWith("blob:")
                    )
                  );
                  const isTwitterEmbed = Boolean(
                    actualVideoUrl && !isDirectMp4 && (
                      actualVideoUrl.includes("platform.twitter.com/embed") ||
                      actualVideoUrl.includes("twitter.com/embed")
                    )
                  );

                  // X videos arrive already as signed media-proxy links made by the server
                  const resolvedVideoSrc = actualVideoUrl;

                  // An uploaded file with a transcript plays above its transcript instead (see uploadPlayer)
                  if (uploadPlayer && result.is_video) {
                    return (
                      <div className="space-y-2 w-full">
                        {result.media_preview && (
                          <img
                            src={result.media_preview}
                            alt="A frame of the uploaded video"
                            loading="lazy"
                            className="w-full max-h-48 rounded-lg object-contain bg-neutral-900 border border-[#E6E1DA] dark:border-neutral-800"
                          />
                        )}
                        <p className="text-left text-[11px] leading-relaxed text-[#5C554E] dark:text-neutral-300">
                          {result.media_preview ? "A frame of the uploaded video. " : ""}The video plays above its transcript, under Claims in detail.
                        </p>
                      </div>
                    );
                  }

                  if (actualVideoUrl) {
                    return (
                      <IngestedMediaVideoPlayer
                        actualVideoUrl={actualVideoUrl}
                        resolvedVideoSrc={resolvedVideoSrc || actualVideoUrl}
                        rawVideoUrl={result.raw_video_url || social?.raw_video_url}
                        poster={
                          result.media_preview && !result.media_preview.startsWith("data:video")
                            ? result.media_preview
                            : social?.media_preview_url
                        }
                        social={social}
                        isYouTubeEmbed={isYouTubeEmbed}
                      />
                    );
                  }

                  // The server's video proxy is off: the thumbnail and a link to the post, no player
                  if (result.is_video && result.video_proxy_off) {
                    return (
                      <ExpiredVideoPreview
                        reason="proxy_off"
                        poster={result.media_preview || social?.media_preview_url}
                        sourceUrl={social?.post_url || result.raw_video_url}
                        directVideoUrl={result.raw_video_url || social?.raw_video_url}
                        seekable
                      />
                    );
                  }

                  // An uploaded video plays from the browser's own copy of the file, which a reload
                  // or a saved result does not keep: its frame thumbnail, and why there is no player
                  const uploadedVideoGone = Boolean(result.is_video && !social);
                  const notKept = (
                    <p role="status" className="flex items-start gap-1.5 text-left text-[11px] leading-relaxed text-[#5C554E] dark:text-neutral-300">
                      <Film className="w-3.5 h-3.5 shrink-0 mt-0.5 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                      <span>{UPLOADED_VIDEO_NOT_KEPT}</span>
                    </p>
                  );

                  if (result.media_preview) {
                    return (
                      <div className="space-y-2 w-full">
                        <img
                          src={result.media_full_url || result.media_preview}
                          alt={uploadedVideoGone ? "A frame of the uploaded video" : "Ingested Evidence"}
                          className="w-full max-h-48 rounded-lg object-contain bg-neutral-900 border border-[#E6E1DA] dark:border-neutral-800"
                          referrerPolicy="no-referrer"
                        />
                        {uploadedVideoGone && notKept}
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
                      <div className="space-y-2 w-full">
                        <div className="w-full h-32 rounded-lg bg-neutral-900 flex flex-col items-center justify-center text-neutral-300 text-xs gap-2">
                          <Film className="w-6 h-6 text-sky-400" />
                          <span className="font-mono text-[11px]">No video preview available</span>
                        </div>
                        {uploadedVideoGone && notKept}
                      </div>
                    );
                  }

                  return (
                    <div className="w-full h-32 rounded-lg bg-[#F4F1EC] dark:bg-neutral-800 flex flex-col items-center justify-center text-[#5C554E] dark:text-neutral-300 text-xs gap-2">
                      {result.is_audio ? <Mic className="w-6 h-6 text-violet-500" /> : <ImageIcon className="w-6 h-6 text-[#3E664C] dark:text-emerald-400" />}
                      <span className="font-mono text-[11px]">{result.is_audio ? (uploadPlayer ? "Audio file: it plays above its transcript, under Claims in detail" : "Audio file: the server does not send it back") : "No preview available"}</span>
                    </div>
                  );
                })()}
              </div>

              <div className="md:col-span-7 space-y-3 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[#7D756D] dark:text-neutral-400 font-medium">Platform / Origin:</span>
                  <span className="px-2 py-0.5 rounded bg-[#F4F1EC] dark:bg-neutral-800 border border-[#E6E1DA] dark:border-[#2C2824] text-[#2D2A26] dark:text-[#EDE8E1] font-semibold">
                    {social?.platform || (result.is_video ? "Uploaded video" : result.is_audio ? "Uploaded audio file" : "Uploaded file")}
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

                {social && (
                  <div className="flex items-center gap-2">
                    <span className="text-[#7D756D] dark:text-neutral-400 font-medium">Author / Handle:</span>
                    {author.name || author.handle ? (
                      <span className="font-mono text-[#2D2A26] dark:text-[#EDE8E1] font-semibold bg-[#F4F1EC] dark:bg-neutral-800/80 px-2 py-0.5 rounded">
                        {author.handle || author.name}
                        {author.name && author.handle ? ` (${author.name})` : ""}
                      </span>
                    ) : (
                      <span className="text-[#5C554E] dark:text-[#D6CEC3]">{AUTHOR_NOT_SHOWN}</span>
                    )}
                  </div>
                )}

                {result.reverse_image && (
                  <div className="pt-3 border-t border-[#E6E1DA] dark:border-[#2C2824] space-y-1.5">
                    <span className="text-[#7D756D] dark:text-neutral-400 font-medium block">Reverse image search (Google Lens, through SerpAPI)</span>
                    {result.reverse_image.searched === "video_poster" && (
                      <p className="text-[11px] leading-relaxed text-[#7D756D] dark:text-neutral-400">
                        Searched: the X video&apos;s public poster image. The video itself was not downloaded for this search.
                      </p>
                    )}
                    <p className="text-[11px] leading-relaxed text-[#2D2A26] dark:text-[#EDE8E1] break-words">
                      {lensSummary(result.reverse_image)}
                    </p>
                    <p className="text-[11px] leading-relaxed text-amber-700 dark:text-amber-400">{result.reverse_image.note}</p>
                  </div>
                )}

                {visualNotes && (
                  <div className="pt-3 border-t border-[#E6E1DA] dark:border-[#2C2824] space-y-2">
                    <span className="text-[#7D756D] dark:text-neutral-400 font-medium block">
                      {visualNotes.media === "uploaded_image" ? "What a model read in the image" : "What the search step was told about the media"}
                    </span>
                    {visualNotes.status === "made" ? (
                      <>
                        <p className="text-[11px] leading-relaxed text-[#7D756D] dark:text-neutral-400">
                          Notes by {visualNotes.model}
                          {visualNotes.provider === "OpenRouter" || visualNotes.provider === "Groq"
                            ? ` (through ${visualNotes.provider}, because Gemini wrote none: ${visualNotes.gemini_error ?? "reason not recorded"})`
                            : ""}{" "}
                          from{" "}
                          {visualNotes.media === "video_frames"
                            ? `${visualNotes.images} frame${visualNotes.images === 1 ? "" : "s"} of the video`
                            : visualNotes.media === "uploaded_image"
                            ? "the uploaded image"
                            : visualNotes.media === "video_thumbnail"
                            ? "the video's thumbnail (the video itself was not downloaded)"
                            : "the post's image"}
                          ,{" "}
                          {visualNotes.media === "uploaded_image"
                            ? imageTextNote(visualNotes.text_lines?.length ?? 0, result.video_speech)
                            : visualNotes.query_writer
                            ? `given to the query writer, ${visualNotes.query_writer}, as clues for the search.`
                            : "given to the query writer, which wrote no query, so the search used the post's own text."}{" "}
                          They list what is visible, not what happened, and no verdict rests on them.
                        </p>
                        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-[#2D2A26] dark:text-[#EDE8E1]">
                          <dt className="text-[#7D756D] dark:text-neutral-400">Subject or headline</dt>
                          <dd className="break-words">{visualNotes.subject ? <>&ldquo;{visualNotes.subject}&rdquo;</> : "None given"}</dd>
                          <dt className="text-[#7D756D] dark:text-neutral-400">Names</dt>
                          <dd className="space-y-0.5 min-w-0">
                            {(visualNotes.names ?? []).length === 0
                              ? "None listed"
                              : visualNotes.names!.map((t, i) => (
                                  <span key={i} className="block break-words">
                                    &ldquo;{t}&rdquo;
                                  </span>
                                ))}
                          </dd>
                          <dt className="text-[#7D756D] dark:text-neutral-400">Dates</dt>
                          <dd className="break-words">
                            {(visualNotes.dates ?? []).length === 0 ? "None listed" : visualNotes.dates!.map((t) => `\u201C${t}\u201D`).join(", ")}
                          </dd>
                          <dt className="text-[#7D756D] dark:text-neutral-400">Kind of place</dt>
                          <dd>{visualNotes.place || "Not given"}</dd>
                          <dt className="text-[#7D756D] dark:text-neutral-400">Other text</dt>
                          <dd className="space-y-0.5 min-w-0">
                            {(() => {
                              // Results saved before the notes had separate fields keep their one list
                              const other = visualNotes.other_text ?? (visualNotes.visible_text ?? []).map((t) => t.text);
                              return other.length === 0
                                ? "None listed"
                                : other.map((t, i) => (
                                    <span key={i} className="block break-words">
                                      &ldquo;{t}&rdquo;
                                    </span>
                                  ));
                            })()}
                          </dd>
                          <dt className="text-[#7D756D] dark:text-neutral-400">Objects</dt>
                          <dd className="break-words">{visualNotes.objects.length > 0 ? visualNotes.objects.join(", ") : "None listed"}</dd>
                        </dl>
                      </>
                    ) : (
                      <p className="text-[11px] leading-relaxed text-[#7D756D] dark:text-neutral-400">
                        {visualNotes.media === "uploaded_image"
                          ? `The image's text could not be read (${visualNotes.error ?? "reason not recorded"}), so no claims in it were checked.`
                          : "The notes step failed, so the search used the post\u2019s text alone."}
                      </p>
                    )}
                  </div>
                )}

              </div>

              {videoClaims.length > 0 && (result.video_speech?.from ?? "video") === "video" && (
                <div className="md:col-span-12">
                  <ClaimTimeline
                    claims={videoClaims}
                    videoSeconds={result.video_speech?.video_seconds ?? result.backend_vid_data?.duration_seconds ?? null}
                    whyNoSeek={whyNoSeek}
                  />
                </div>
              )}
            </div>
            </div>
          )}
        </DetailsSection>
      )}

      {hasClaimsSection && (
        <DetailsSection
          id={SECTION_IDS.claims}
          title="Claims in detail"
          summary={claimsSectionSummary}
          icon={<Layers className="w-3.5 h-3.5 text-[#3E664C] dark:text-emerald-400" />}
          {...sectionProps(SECTION_IDS.claims)}
        >
          {/* What the video says and what was on screen while it said it */}
          {/* Shown in a media check too: it says which step stopped and why no claim was checked */}
          {result.video_speech && (
            <VideoClaimsSection speech={result.video_speech} citations={citations} speakerAttribution={result.speaker_attribution} player={uploadPlayer} />
          )}

          {/* The atomic claims: in the claims' place when the video made none, else after its claims */}
          {(videoClaims.length === 0 || !atomicRepeatsCards) && atomicClaimsSection}

          {/* The submitted text with the statements the model flagged. Shown here only: the context
              card below holds the media and the post's origin, and whether the model saw the media
              is said once, in the media panel. */}
          {submittedText && !fromMediaClaims && (
            <PostTextHighlighter
              postText={submittedText}
              result={result}
              title={social ? `${social.platform || "Social Media"} Post Text Factual Audit` : "Ingested Claim Factual Audit"}
            />
          )}
        </DetailsSection>
      )}

      {!visionUnavailable && (
        <DetailsSection
          id={SECTION_IDS.findings}
          title="Findings"
          summary={isFallback ? "Why no model answered, as the server wrote it" : "The answering model's full write-up: takeaway, findings, context and what could change the verdict"}
          icon={<ClipboardList className="w-3.5 h-3.5 text-[#3E664C] dark:text-emerald-400" />}
          {...sectionProps(SECTION_IDS.findings)}
        >
          {/* 13. Takeaway */}
          {!visionUnavailable && (
          <div className="p-5 sm:p-6 rounded-2xl border border-[#C4DACB] dark:border-emerald-800/60 bg-[#F1F6F3] dark:bg-emerald-950/30 text-xs text-[#2D2A26] dark:text-[#EDE8E1] font-medium flex items-start gap-3.5 shadow-xs">
            <ClipboardList className="w-5 h-5 text-[#3E664C] dark:text-emerald-400 shrink-0 mt-0.5" />
            <div className="space-y-1.5">
              <span className={`font-semibold text-[#3E664C] dark:text-emerald-400 text-[11px] block ${adjustment && !isFallback ? "" : "uppercase tracking-wider"}`}>
                {takeawayLabel({ isFallback, changedByServer: Boolean(adjustment) })}
              </span>
              <p className="text-xs sm:text-sm text-[#2D2A26] dark:text-[#EDE8E1] leading-relaxed font-normal">
                <CitedText text={ov.takeaway} citations={citations} />
              </p>
            </div>
          </div>
          )}

          {/* INVESTIGATIVE FINDINGS BREAKDOWN */}
          {(() => {
            if (visionUnavailable) return null;
            const findings =
              result.data?.investigative_findings_breakdown ||
              ov.investigative_findings_breakdown || {
                independently_confirmed: ov.what_is_confirmed || NOT_PROVIDED,
                disputed_or_context: ov.what_is_disputed_or_needs_context || NOT_PROVIDED,
                remains_unknown: ov.what_remains_unknown || NOT_PROVIDED,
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
                    {isFallback ? "No model answered" : "As written by the answering model"}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {/* a. Independently Confirmed */}
                  <div className="p-4 rounded-xl bg-[#F4F8F5] dark:bg-[#142318] border border-[#D1E5D8] dark:border-[#1F4129] space-y-2 flex flex-col">
                    <span className="text-xs font-bold uppercase tracking-wider text-[#2D5A3A] dark:text-emerald-300 flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-[#2D5A3A] dark:text-emerald-400 shrink-0" />
                      a. Independently Confirmed:
                    </span>
                    <p className="text-xs text-[#2D2A26] dark:text-[#EDE8E1] leading-relaxed flex-1">
                      <CitedText text={findings.independently_confirmed} citations={citations} />
                    </p>
                  </div>

                  {/* b. Disputed / Context */}
                  <div className="p-4 rounded-xl bg-[#FFFBF0] dark:bg-[#261E10] border border-[#F2E0B6] dark:border-[#4D3A1B] space-y-2 flex flex-col">
                    <span className="text-xs font-bold uppercase tracking-wider text-[#8C6415] dark:text-amber-300 flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 text-[#8C6415] dark:text-amber-400 shrink-0" />
                      b. Disputed / Context:
                    </span>
                    <p className="text-xs text-[#2D2A26] dark:text-[#EDE8E1] leading-relaxed flex-1">
                      <CitedText text={findings.disputed_or_context} citations={citations} />
                    </p>
                  </div>

                  {/* c: Remains Unknown */}
                  <div className="p-4 rounded-xl bg-[#F6F8FB] dark:bg-[#141A24] border border-[#D5E1F2] dark:border-[#22334D] space-y-2 flex flex-col">
                    <span className="text-xs font-bold uppercase tracking-wider text-[#2B5480] dark:text-sky-300 flex items-center gap-1.5">
                      <HelpCircle className="w-4 h-4 text-[#2B5480] dark:text-sky-400 shrink-0" />
                      c: Remains Unknown:
                    </span>
                    <p className="text-xs text-[#2D2A26] dark:text-[#EDE8E1] leading-relaxed flex-1">
                      <CitedText text={findings.remains_unknown} citations={citations} />
                    </p>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* 5. Key Investigative Findings */}
          {keyPoints.length > 0 && !visionUnavailable && (
            <Section title="Key Investigative Findings" icon={<Key className="w-4 h-4 text-amber-500" />}>
              <ul className="space-y-2 text-xs">
                {keyPoints.map((pt, idx) => (
                  <li key={idx} className="flex items-start gap-2.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#2D2A26] dark:bg-[#EDE8E1] mt-1.5 shrink-0" />
                    <span className="leading-relaxed text-[#2D2A26] dark:text-[#EDE8E1] font-medium">
                      <CitedText text={pt} citations={citations} />
                    </span>
                  </li>
                ))}
              </ul>
            </Section>
          )}

          {/* What is missing that would change the verdict, in the model's words */}
          {!isFallback && !mediaCheck && result.data.what_could_change !== undefined && (
            <Section title="What could change this verdict" icon={<HelpCircle className="w-4 h-4 text-violet-500" />}>
              {result.data.what_could_change && result.data.what_could_change.length > 0 ? (
                <ul className="space-y-2 text-xs">
                  {result.data.what_could_change.map((line, idx) => (
                    <li key={idx} className="flex items-start gap-2.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-violet-500 mt-1.5 shrink-0" />
                      <span className="leading-relaxed text-[#2D2A26] dark:text-[#EDE8E1]">
                        <CitedText text={line} citations={citations} />
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-[#7D756D] dark:text-neutral-400">Not given by the model.</p>
              )}
              <p className="mt-2 text-[11px] leading-relaxed text-[#7D756D] dark:text-neutral-400">Written by the answering model: evidence it did not find, not a finding.</p>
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

          {/* 7. Claim vs Verdict vs Evidence Matrix (a media check has no claim and no verdict) */}
          {!mediaCheck && (
          <Section title="Claim vs Verdict vs Evidence Matrix" icon={<FileText className="w-4 h-4 text-[#7D756D]" />}>
            <div className={`grid grid-cols-1 gap-4 text-xs ${matrixVerdicts.length > 1 ? "md:grid-cols-2 xl:grid-cols-4" : "md:grid-cols-3"}`}>
              <Matrix title={fromMediaClaims ? "The Target Claim (the top claim)" : "The Target Claim"}>{matrixTarget}</Matrix>
              {matrixVerdicts.map((column) => (
                <React.Fragment key={column.title}>
                  <Matrix title={column.title}>
                    <strong className="text-[#2D2A26] dark:text-[#EDE8E1] font-semibold">{column.verdict}.</strong>{" "}
                    {column.body === "server_reason" ? adjustment?.reason : <CitedText text={ov.takeaway} citations={citations} />}
                  </Matrix>
                </React.Fragment>
              ))}
              <Matrix title="What Is Confirmed">
                <CitedText text={ov.what_is_confirmed || NOT_PROVIDED} citations={citations} />
              </Matrix>
            </div>
          </Section>
          )}

          {/* 8. Context, Limitations & Significance */}
          {cls && (cls.context || cls.limitations || cls.significance) && (
            <Section title="Context, Limitations &amp; Significance" icon={<Info className="w-4 h-4 text-amber-500" />}>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                {cls.context && (
                  <InfoBox label="Context" color="text-sky-600 dark:text-sky-400" value={<CitedText text={cls.context} citations={citations} />} />
                )}
                {cls.limitations && (
                  <InfoBox label="Limitations" color="text-amber-600 dark:text-amber-400" value={<CitedText text={cls.limitations} citations={citations} />} />
                )}
                {cls.significance && (
                  <InfoBox label="Significance" color="text-emerald-600 dark:text-emerald-400" value={<CitedText text={cls.significance} citations={citations} />} />
                )}
              </div>
            </Section>
          )}

          {/* Per-source stance, rendered only when the model returned one */}
          <SourceStanceMatrix result={result} />

          {/* 12. Chronological Event Milestones (if the model returned any) */}
          {milestones.length > 0 && (
            <Section title="Chronological Event Milestones" icon={<Clock className="w-4 h-4 text-amber-500" />}>
              <ul className="space-y-2 text-xs">
                {milestones.map((m, idx) => (
                  <li key={idx} className="flex items-start gap-2.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500 mt-1.5 shrink-0" />
                    <span className="leading-relaxed text-[#2D2A26] dark:text-[#EDE8E1]">
                      {typeof m === "string" ? m : `${m.date}${m.status ? ` (${m.status})` : ""}: ${m.milestone}`}
                    </span>
                  </li>
                ))}
              </ul>
            </Section>
          )}

        </DetailsSection>
      )}

      {hasSourcesSection && (
        <DetailsSection
          id={SECTION_IDS.sources}
          title="Sources and fact-checks"
          summary={sourcesSectionSummary}
          icon={<Link2 className="w-3.5 h-3.5 text-[#3E664C] dark:text-emerald-400" />}
          {...sectionProps(SECTION_IDS.sources)}
        >
          {/* 11. Sources: each one labelled as found by search in this request or added by the model */}
          {/* Why no web search ran, when it was skipped on purpose or the month's limit is used up */}
          {sources.length === 0 && (result.grounding?.status === "skipped_opinion" || result.grounding?.status === "limit_reached") && (
            <Section title="Sources" icon={<Link2 className="w-4 h-4 text-[#3E664C] dark:text-emerald-400" />}>
              <p className="text-xs leading-relaxed text-[#5C554E] dark:text-[#D6CEC3]">
                {result.grounding.status === "skipped_opinion"
                  ? "No web search ran: the post's text is only an opinion, and it has no video claims to check, so there was nothing to look up."
                  : "Search limit is used up this month, so no web search ran."}
              </p>
            </Section>
          )}

          {/* The dates the result holds, oldest first (skipped with fewer than two) */}
          <DateTimeline items={timeline} />

          {sources.length > 0 && (
            <div id="section-sources">
              <Section flow title="Sources" icon={<Link2 className="w-4 h-4 text-[#3E664C] dark:text-emerald-400" />}>
                <p className="text-[11px] text-[#7D756D] dark:text-[#9E9589] leading-relaxed">
                  {retrievedCount} found by search.{" "}
                  {modelAddedCount === 0
                    ? "The model added no sources of its own."
                    : `The model added ${modelAddedCount} source${modelAddedCount === 1 ? "" : "s"} of its own; ${
                        modelAddedCount === 1 ? "its link was" : "their links were"
                      } not opened or checked.`}
                </p>
                <div className="print-flow divide-y divide-[#E6E1DA] dark:divide-[#2C2824] border border-[#E6E1DA] dark:border-[#2C2824] rounded-xl bg-white dark:bg-[#1E1B18] overflow-hidden">
                  {sources.map((src, i) => {
                    const isRetrieved = src.origin === "retrieved";
                    const heading = src.title || src.publisher || src.domain || "Untitled source";
                    const snippet = cleanSnippet(src.snippet);
                    const publisher = src.publisher || src.domain;
                    // A YouTube video gets its thumbnail and a player that loads only on Play
                    const youTubeId = youTubeVideoId(src.url);
                    const host = src.domain || hostOf(src.url);
                    return (
                      <div key={i} className="p-4 space-y-2 text-xs">
                        <div className="flex items-start gap-3">
                          {src.preview_image && !youTubeId && (
                            <figure className="shrink-0 w-20 sm:w-32 space-y-0.5">
                              <img
                                src={src.preview_image}
                                alt={`Preview image of the article on ${publisher || "its site"}`}
                                loading="lazy"
                                decoding="async"
                                className="w-full max-h-28 object-cover rounded-sm border border-[#E6E1DA] dark:border-[#2C2824] bg-[#F4F1EC] dark:bg-neutral-800"
                              />
                              <figcaption className="text-[9px] leading-tight text-[#7D756D] dark:text-neutral-400 break-words">
                                Image from {publisher || "the article's page"}
                              </figcaption>
                            </figure>
                          )}
                          <div className="min-w-0 flex-1 space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2">
                              {citationBadge(src.url)}
                              {sourceTypeChip(src.source_type)}
                            </div>
                            {src.url ? (
                              <a
                                href={src.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="block font-semibold text-[13px] sm:text-sm leading-snug text-[#3E664C] dark:text-emerald-400 hover:underline break-words"
                              >
                                {heading}
                                <ExternalLink className="w-3 h-3 inline ml-1 align-[-1px]" />
                              </a>
                            ) : (
                              <span className="block font-semibold text-[13px] sm:text-sm leading-snug text-[#2D2A26] dark:text-[#EDE8E1] break-words">{heading}</span>
                            )}
                            <p className="text-[11px] text-[#5C554E] dark:text-[#D6CEC3] flex flex-wrap items-center gap-x-1.5">
                              <SiteIcon host={host} />
                              <span>{publisher || "Publisher not given"}</span>
                              <span aria-hidden="true">·</span>
                              <span>{src.date ? (/^\d{4}-\d{2}-\d{2}/.test(src.date) ? src.date.slice(0, 10) : src.date) : "Date not given"}</span>
                            </p>
                            {youTubeId && <YouTubePlayer videoId={youTubeId} title={src.title} className="max-w-sm pt-1" />}
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`text-[10px] font-mono font-semibold px-2 py-0.5 rounded border ${
                                  isRetrieved
                                    ? "bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800"
                                    : "bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800"
                                }`}
                                title={
                                  isRetrieved
                                    ? "Returned by a search or fact-check API for this request"
                                    : "Named by the model, not found by search. The link was not opened or checked."
                                }
                              >
                                {isRetrieved
                                  ? `found by ${src.retrieved_via ? retrievedViaLabel[src.retrieved_via] || src.retrieved_via : "search"}`
                                  : "added by the model, link not checked"}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-[#7D756D] font-mono">
                              {src.role && <span>Role (model): {src.role}</span>}
                              {src.relevance !== undefined && src.relevance !== null && src.relevance !== "" && (
                                <span>Relevance (model): {String(src.relevance)}</span>
                              )}
                              {src.stance && <span>Stance (model): {src.stance}</span>}
                              {!src.url && <span>No link given</span>}
                            </div>
                          </div>
                        </div>
                        {snippet && <SourceSnippet key={snippet} text={snippet} claimTexts={[submittedText, ov.scope]} />}
                      </div>
                    );
                  })}
                </div>
              </Section>
            </div>
          )}

          {/* 10. Published fact-checks from Google's Fact Check Tools API. Entries are listed exactly
              as the API returned them. Those the answering model judged to review this claim come
              first; keyword matches about other claims are listed separately. */}
          {factCheckLookup && (
            <div id="section-fact-checks" className="space-y-6">
              <Section
                title="Published fact-checks"
                flow
                icon={<BadgeCheck className="w-4 h-4 text-[#3E664C] dark:text-emerald-400" />}
              >
                {matchingFactChecks.length > 0 ? (
                  <>
                    <p className="text-[11px] text-[#7D756D] dark:text-[#9E9589] leading-relaxed">
                      {matchingFactChecks.length} published fact-check{matchingFactChecks.length === 1 ? "" : "s"} returned
                      by Google&apos;s Fact Check Tools API for this request that the answering model judged to review
                      this claim.
                    </p>
                    {renderFactCheckList(matchingFactChecks)}
                  </>
                ) : (
                  <p className="text-xs text-[#5C554E] dark:text-[#D6CEC3] leading-relaxed">
                    {factCheckLookup.status === "found" || factCheckLookup.status === "none_found"
                      ? "No published fact-check found for this claim"
                      : factCheckLookup.status === "not_configured"
                      ? "Fact Check API not configured"
                      : factCheckLookup.status === "skipped_no_claim_text" && claimLookups
                      ? `No lookup for the post as a whole, which had no text; each of the ${claimMediaNoun(result.video_speech?.from)}'s claims was looked up on its own: ${describeClaimLookups(claimLookups, claimMediaNoun(result.video_speech?.from))}, shown with each claim.`
                      : factCheckLookup.status === "skipped_no_claim_text" && unlookedClaimsText(result.video_speech?.claims, claimMediaNoun(result.video_speech?.from))
                      ? unlookedClaimsText(result.video_speech?.claims, claimMediaNoun(result.video_speech?.from))
                      : factCheckLookup.status === "skipped_no_claim_text"
                      ? "Not searched: this request had no claim text or post text to look up."
                      : factCheckLookup.status === "error"
                      ? `The Fact Check API request failed, so it is not known whether a published fact-check exists${
                          factCheckLookup.error ? ` (${factCheckLookup.error})` : ""
                        }.`
                      : "The fact-check lookup did not run for this request."}
                  </p>
                )}
              </Section>

              {otherFactChecks.length > 0 && (
                <Section
                  title="Other fact-checks found (may be about a different claim)"
                  flow
                  icon={<BadgeCheck className="w-4 h-4 text-[#7D756D]" />}
                >
                  {otherFactChecksLines(otherFactChecks, factChecksWereJudged).map((line, i) => (
                    <p key={i} className="text-[11px] text-[#7D756D] dark:text-[#9E9589] leading-relaxed">
                      {line}
                    </p>
                  ))}
                  {renderFactCheckList(otherFactChecks)}
                </Section>
              )}
            </div>
          )}
        </DetailsSection>
      )}

      {/* How this was checked: the pipeline, the model's own scores, and the file facts and sensor readings */}
      <DetailsSection
        id={SECTION_IDS.how}
        title="How this was checked"
        summary={`${howCheckedListed.charAt(0).toUpperCase()}${howCheckedListed.slice(1)}.`}
        icon={<Compass className="w-3.5 h-3.5 text-[#3E664C] dark:text-emerald-400" />}
        {...sectionProps(SECTION_IDS.how)}
      >
        {/* 2. Pipeline overview card with the node graph */}
        <div className="rounded-xl bg-white dark:bg-[#1E1B18] border border-[#E6E1DA] dark:border-[#2C2824] p-6 shadow-xs space-y-3">
          <div className="flex items-center justify-between border-b border-[#F4F1EC] dark:border-[#282420] pb-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#7D756D] dark:text-[#9E9589]">
              PIPELINE OVERVIEW
            </h3>
          </div>

          {/* Embedded node graph */}
          <VerificationNodeGraph result={result} />
        </div>

        {/* 3. Model-reported scores (4-column score cards). Not shown for a media check (the
            scores rate support for a claim, and there was none) or for an Opinion (it is not
            rated, so "Claim Support 50%" would read as a rating). */}
        {!mediaCheck && !isOpinion && (
        <div
          id="section-model-scores"
          className="rounded-xl bg-white dark:bg-[#1E1B18] border border-[#E6E1DA] dark:border-[#2C2824] p-6 shadow-xs space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#7D756D] dark:text-[#9E9589]">
              Model-Reported Scores
            </h3>
            <span className="text-[11px] text-[#7D756D] dark:text-[#9E9589]">
              {isFallback
                ? "Not scored: no model answered"
                : "The answering model's own estimates, not measurements"}
            </span>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {primaryScores.map((sc) => (
              <div
                key={sc.label}
                className="p-4 rounded-xl bg-[#FDFBF7] dark:bg-[#121110] border border-[#E6E1DA] dark:border-[#2C2824]"
              >
                <span className="text-[11px] text-[#7D756D] dark:text-[#9E9589] font-medium block">
                  {sc.label}
                </span>
                {sc.inNotice ? (
                  <p className="text-sm font-mono my-1 text-[#A8A095] dark:text-neutral-500">
                    See downgrade notice
                  </p>
                ) : typeof sc.value === "number" ? (
                  <>
                    <p className="text-2xl font-bold font-mono my-1 text-[#2D2A26] dark:text-[#EDE8E1]">
                      {sc.value}%
                    </p>
                    <div className="w-full h-1.5 bg-[#E6E1DA] dark:bg-[#2C2824] rounded-full overflow-hidden mt-2">
                      <div
                        className="h-full bg-[#3E664C] dark:bg-emerald-500 transition-all duration-300"
                        style={{ width: `${sc.value}%` }}
                      />
                    </div>
                  </>
                ) : (
                  <p className="text-sm font-mono my-1 text-[#A8A095] dark:text-neutral-500">
                    {isFallback ? "Not scored" : "Not provided"}
                  </p>
                )}
              </div>
            ))}
          </div>

          {scores.confidence_rationale && (
            <p className="text-xs text-[#5C554E] dark:text-[#D6CEC3] pt-2 border-t border-[#F4F1EC] dark:border-[#282420] leading-relaxed">
              <strong className="text-[#2D2A26] dark:text-[#EDE8E1] font-semibold">
                Confidence Rationale:
              </strong>{" "}
              <CitedText text={scores.confidence_rationale} citations={citations} />
            </p>
          )}

          {/* Shown only when the server actually sends these scores */}
          {extraScores.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 text-xs">
              {extraScores.map((m) => (
                <React.Fragment key={m.label}>
                  <Metric label={m.label} value={m.value} />
                </React.Fragment>
              ))}
            </div>
          )}
        </div>
        )}

        {/* Media panel: file facts, sensor readings, sampled frames */}
        {isMediaClaim && !mediaCheck && (
          <ForensicMediaVisualizer result={result} />
        )}

      </DetailsSection>

      {/* 14. Footer: engine and request ID */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-[#7D756D] dark:text-[#9E9589] font-mono px-2 pt-2 pb-10 print:pb-0">
        <span>Engine: {result.engine_used}</span>
        <span className="truncate">Request ID: {result.fingerprint}</span>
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

// A background point as the report shows it: its text, and its source's number and quote when it has them
type KnowMoreShown = { text: string; source: number | null; quote: string | null; quoteOnly?: boolean };

/**
 * "Know more": a button that loads the background points for this result (POST /api/know-more),
 * then the points, each with the quote from its source under it. An older result's own points
 * are shown at once, with no button.
 */
function KnowMorePanel({ resultId, given, citations }: { resultId: string | null; given: KnowMoreShown[]; citations: NonNullable<VerificationResult["citations"]> }) {
  const [state, setState] = useState<{ kind: "idle" } | { kind: "loading" } | { kind: "loaded"; points: KnowMoreShown[] } | { kind: "error"; message: string }>(
    given.length > 0 || !resultId ? { kind: "loaded", points: given } : { kind: "idle" }
  );
  const load = async () => {
    if (!resultId) return;
    setState({ kind: "loading" });
    const answer = await loadKnowMorePoints(resultId);
    setState(
      "error" in answer
        ? { kind: "error", message: answer.error }
        : { kind: "loaded", points: answer.points.map((p) => ({ text: p.text, source: p.source, quote: p.quote, quoteOnly: p.quote_only === true })) }
    );
  };
  const note = "text-[11px] leading-relaxed text-[#7D756D] dark:text-neutral-400";
  return (
    <div className="p-6 rounded-xl bg-white dark:bg-[#1E1B18] border border-[#E6E1DA] dark:border-[#2C2824] shadow-xs space-y-3">
      {(state.kind === "idle" || state.kind === "loading" || state.kind === "error") && (
        <div className="space-y-2">
          <button
            type="button"
            onClick={load}
            disabled={state.kind === "loading"}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-[#3E664C]/40 text-[#3E664C] dark:text-emerald-400 dark:border-emerald-400/40 hover:bg-[#3E664C]/5 disabled:opacity-60 disabled:cursor-wait"
          >
            {state.kind === "loading" ? <RefreshCw className="w-3 h-3 animate-spin" /> : <Info className="w-3 h-3" />}
            {state.kind === "loading" ? "Loading background points…" : state.kind === "error" ? "Try again" : "Load background points"}
          </button>
          {state.kind === "error" && (
            <p role="alert" className="text-xs leading-relaxed text-[#8A4B2A] dark:text-amber-300">
              {state.message}
            </p>
          )}
          {state.kind !== "error" && <p className={note}>Asks a model for a few points of background from this check's numbered sources. It does not change the verdict.</p>}
        </div>
      )}
      {state.kind === "loaded" && state.points.length === 0 && (
        <p className="text-xs sm:text-sm leading-relaxed text-[#2D2A26] dark:text-[#EDE8E1]">
          No background point could be backed by a word-for-word quote from the sources, so none is shown.
        </p>
      )}
      {state.kind === "loaded" && state.points.length > 0 && (
        <>
          <ul className="space-y-2.5 text-xs sm:text-sm">
            {state.points.map((point, idx) => (
              <li key={idx} className="flex items-start gap-2.5">
                <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-[#3E664C] dark:bg-emerald-400 mt-2 shrink-0" />
                <span className="leading-relaxed text-[#2D2A26] dark:text-[#EDE8E1]">
                  {/* A point that adds a word its quote does not have, or only repeats it, shows the quote alone */}
                  {point.quoteOnly && point.quote && point.source !== null ? (
                    <CitedText text={`\u201C${point.quote}\u201D [${point.source}]`} citations={citations} />
                  ) : (
                    <CitedText text={point.text} citations={citations} />
                  )}
                  {!point.quoteOnly && point.quote && point.source !== null && (
                    <span className="block mt-1 text-[11px] sm:text-xs leading-relaxed text-[#7D756D] dark:text-neutral-400">
                      <CitedText text={`Source says: \u201C${point.quote}\u201D [${point.source}]`} citations={citations} />
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>
          <p className={note}>
            Written by a model from this check's numbered sources; each point ends with the source it comes from, and its quote was found word for word in that source. A point that only repeats its quote, or adds a word the quote doesn't have, is shown as the quote, in quotation marks. Background, not evidence for the verdict.
          </p>
        </>
      )}
      {state.kind === "loaded" && resultId && <AskAboutClaim resultId={resultId} citations={citations} />}
    </div>
  );
}

// The longest question the server takes, in characters
const QUESTION_MAX_CHARS = 300;

/** The statements of an answer, each with the quote from its source under it */
function AskStatements({ statements, citations }: { statements: KnowMoreAskAnswer["statements"]; citations: NonNullable<VerificationResult["citations"]> }) {
  if (statements.length === 0) return null;
  return (
    <ul className="space-y-2">
      {statements.map((st, i) => (
        <li key={i} className="flex items-start gap-2.5">
          <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-[#3E664C] dark:bg-emerald-400 mt-2 shrink-0" />
          <span className="leading-relaxed text-[#2D2A26] dark:text-[#EDE8E1]">
            {/* A statement that adds a word neither its quote nor the question has, or only repeats its quote, shows the quote alone */}
            {st.quote_only ? (
              <CitedText text={`Source says: \u201C${st.quote}\u201D [${st.source}]`} citations={citations} />
            ) : (
              <>
                <CitedText text={st.text} citations={citations} />
                <span className="block mt-1 text-[11px] sm:text-xs leading-relaxed text-[#7D756D] dark:text-neutral-400">
                  <CitedText text={`Source says: \u201C${st.quote}\u201D [${st.source}]`} citations={citations} />
                </span>
              </>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}

/**
 * "Ask about this claim": a box under the background points for follow-up questions, answered by
 * the server from this check's numbered sources (POST /api/know-more/ask). The questions and
 * answers are kept in this page only, never stored on the server.
 */
function AskAboutClaim({ resultId, citations }: { resultId: string; citations: NonNullable<VerificationResult["citations"]> }) {
  const [question, setQuestion] = useState("");
  const [asked, setAsked] = useState<Array<{ question: string; answer: KnowMoreAskAnswer }>>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Set when the check takes no more questions (expired, or its limit reached)
  const [closed, setClosed] = useState<string | null>(null);
  const trimmed = question.trim();
  const ask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!trimmed || busy || closed) return;
    setBusy(true);
    setError(null);
    const answer = await askAboutClaim(resultId, trimmed);
    setBusy(false);
    if ("error" in answer) {
      if (answer.noMore) setClosed(answer.error);
      else setError(answer.error);
      return;
    }
    setAsked((prev) => [...prev, { question: trimmed, answer }]);
    setQuestion("");
    if (answer.questions_left === 0) setClosed("That was the last question this check allows.");
  };
  const note = "text-[11px] leading-relaxed text-[#7D756D] dark:text-neutral-400";
  return (
    <div className="pt-4 mt-1 border-t border-[#E6E1DA] dark:border-[#2C2824] space-y-3">
      <h4 className="text-xs font-semibold text-[#2D2A26] dark:text-[#EDE8E1]">Ask about this claim</h4>
      {asked.length > 0 && (
        <ol className="space-y-3">
          {asked.map((qa, idx) => (
            <li key={idx} className="space-y-1.5 text-xs sm:text-sm">
              <p className="font-medium text-[#2D2A26] dark:text-[#EDE8E1]">{qa.question}</p>
              {/* The question in the sources' language, when that is what was looked for in them */}
              {qa.answer.searched_as && <p className={note}>Searched as: {qa.answer.searched_as}</p>}
              {/* The server's text: the sources don't answer it (directly), or the question is refused */}
              {qa.answer.text && <p className="leading-relaxed text-[#5C554E] dark:text-[#D6CEC3]">{qa.answer.text}</p>}
              <AskStatements statements={qa.answer.statements.filter((st) => st.fit === "direct")} citations={citations} />
              {qa.answer.statements.some((st) => st.fit === "related") && (
                <div className="space-y-1.5 pt-1">
                  <p className="text-[11px] font-medium text-[#7D756D] dark:text-neutral-400">Related, but doesn&rsquo;t answer this directly</p>
                  <AskStatements statements={qa.answer.statements.filter((st) => st.fit === "related")} citations={citations} />
                </div>
              )}
            </li>
          ))}
        </ol>
      )}
      {closed ? (
        <p className="text-xs leading-relaxed text-[#8A4B2A] dark:text-amber-300">{closed}</p>
      ) : (
        <form onSubmit={ask} className="space-y-1.5">
          <div className="flex items-start gap-2">
            <label htmlFor={`ask-${resultId}`} className="sr-only">
              Ask about this claim
            </label>
            <textarea
              id={`ask-${resultId}`}
              value={question}
              onChange={(e) => setQuestion(e.target.value.slice(0, QUESTION_MAX_CHARS))}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  e.currentTarget.form?.requestSubmit();
                }
              }}
              maxLength={QUESTION_MAX_CHARS}
              rows={2}
              disabled={busy}
              placeholder="Who, when, where, or what led to it?"
              className="flex-1 resize-none rounded-lg border border-[#E6E1DA] dark:border-[#2C2824] bg-[#FDFBF7] dark:bg-[#121110] px-3 py-2 text-xs sm:text-sm text-[#2D2A26] dark:text-[#EDE8E1] placeholder:text-[#A59D94] focus:outline-none focus:ring-2 focus:ring-[#3E664C]/30 disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={busy || !trimmed}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-[#3E664C]/40 text-[#3E664C] dark:text-emerald-400 dark:border-emerald-400/40 hover:bg-[#3E664C]/5 disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {busy ? <RefreshCw className="w-3 h-3 animate-spin" /> : <Send className="w-3 h-3" />}
              {busy ? "Asking…" : "Ask"}
            </button>
          </div>
          <p className={`${note} text-right`}>
            {question.length}/{QUESTION_MAX_CHARS}
          </p>
          {error && (
            <p role="alert" className="text-xs leading-relaxed text-[#8A4B2A] dark:text-amber-300">
              {error}
            </p>
          )}
        </form>
      )}
      <p className={note}>Answers come only from this check's sources and don't change the verdict.</p>
    </div>
  );
}

// The report, with the one video player it shows offered to every part that jumps to a moment
// A post that could not be read, with nothing else sent, has no report: only why (see PostUnavailable)
export const VerdictReport: React.FC<VerdictReportProps> = ({ result }) =>
  result.fallback_reason === "post_unavailable" ? (
    <PostUnavailable result={result} />
  ) : (
    <VideoSeekProvider>
      {/* Keyed by the result, so another result opens with its details closed */}
      <VerdictReportBody key={result.fingerprint} result={result} />
    </VideoSeekProvider>
  );

// A section holding a long list sets flow, so in print it may run across pages
function Section({
  title,
  icon,
  flow = false,
  children,
}: {
  title: string;
  icon: React.ReactNode;
  flow?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className={`${flow ? "print-flow " : ""}p-6 rounded-xl bg-white dark:bg-[#1E1B18] border border-[#E6E1DA] dark:border-[#2C2824] shadow-xs space-y-4`}>
      <h3 className="text-xs font-semibold uppercase tracking-wider text-[#7D756D] dark:text-[#9E9589] flex items-center gap-2">
        {icon}
        {title}
      </h3>
      {children}
    </div>
  );
}

// A source's snippet: the sentences that best match the claim until "Show more", which shows
// the whole cleaned snippet. Print shows the excerpt.
const SourceSnippet: React.FC<{ text: string; claimTexts: Array<string | undefined> }> = ({ text, claimTexts }) => {
  const [expanded, setExpanded] = useState(false);
  const { excerpt } = snippetExcerpt(text, claimTexts);
  return (
    <p className="text-[#5C554E] dark:text-[#D6CEC3] leading-relaxed italic bg-[#FDFBF7] dark:bg-[#121110] p-3 rounded-lg border border-[#E6E1DA] dark:border-[#2C2824]">
      <span className="print:hidden">&ldquo;{expanded ? text : excerpt}&rdquo;</span>
      <span className="hidden print:inline">&ldquo;{excerpt}&rdquo;</span>
      {excerpt !== text && (
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="no-print ml-1.5 not-italic font-medium text-[11px] text-[#3E664C] dark:text-emerald-400 hover:underline cursor-pointer"
        >
          {expanded ? "Show less" : "Show more"}
        </button>
      )}
    </p>
  );
};

function Metric({ label, value }: { label: string; value: number }) {
  return (
    <div className="p-3 rounded-xl bg-[#FDFBF7] dark:bg-[#121110] border border-[#E6E1DA] dark:border-[#2C2824] flex items-center justify-between">
      <span className="text-[#7D756D] dark:text-[#9E9589]">{label}</span>
      <span className="font-mono font-bold text-[#2D2A26] dark:text-[#EDE8E1]">{value}%</span>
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

function InfoBox({ label, color, value }: { label: string; color: string; value: React.ReactNode }) {
  return (
    <div className="p-4 rounded-xl bg-[#FDFBF7] dark:bg-[#121110] border border-[#E6E1DA] dark:border-[#2C2824] space-y-1">
      <span className={`font-bold text-[10px] uppercase ${color}`}>{label}:</span>
      <p className="text-[#5C554E] dark:text-[#D6CEC3] leading-relaxed">{value}</p>
    </div>
  );
}
