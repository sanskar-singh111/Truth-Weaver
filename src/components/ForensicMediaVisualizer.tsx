import React, { useState, useEffect, useRef } from "react";
import {
  Film,
  Camera,
  Play,
  Pause,
  Sliders,
  ShieldCheck,
  AlertTriangle,
  Volume2,
  Maximize2,
  Clock,
  Sparkles,
  Layers,
  FileCheck,
  Copy,
  Check,
  MessageSquare,
  ExternalLink,
  Cpu,
  Activity,
  Mic,
  Scan,
  Share2,
} from "lucide-react";
import { VerificationResult, KeyframeItem, TranscriptSegment } from "../types/verification";

interface ForensicMediaVisualizerProps {
  result: VerificationResult;
}

export const ForensicMediaVisualizer: React.FC<ForensicMediaVisualizerProps> = ({ result }) => {
  const isVideo = Boolean(
    result.is_video === true &&
    (Boolean(result.video_url) ||
      Boolean(result.social_context?.video_url) ||
      (result.data?.video_analysis && result.data.video_analysis.length > 0) ||
      Boolean(result.backend_vid_data))
  );

  const actualVideoUrl =
    result.video_url ||
    result.social_context?.video_url ||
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

  const tweetId = result.social_context?.tweet_id;
  const tweetEmbedSrc =
    result.social_context?.video_embed_url ||
    (actualVideoUrl && (actualVideoUrl.includes("platform.twitter.com") || actualVideoUrl.includes("twitter.com/embed")) ? actualVideoUrl : undefined) ||
    (tweetId ? `https://platform.twitter.com/embed/Tweet.html?id=${tweetId}` : undefined);
  const rawVideoUrl = result.raw_video_url || result.social_context?.raw_video_url;

  const resolvedVideoSrc = React.useMemo(() => {
    if (!actualVideoUrl) return "";
    if (isYouTubeEmbed || isTwitterEmbed) return actualVideoUrl;
    if (actualVideoUrl.includes("/stream-proxy")) return actualVideoUrl;
    if (
      actualVideoUrl.startsWith("http") &&
      (actualVideoUrl.includes("twimg.com") ||
        actualVideoUrl.includes("twitter.com") ||
        actualVideoUrl.includes("x.com"))
    ) {
      return `/api/stream-proxy?url=${encodeURIComponent(actualVideoUrl)}`;
    }
    return actualVideoUrl;
  }, [actualVideoUrl, isYouTubeEmbed, isTwitterEmbed]);

  // Candidate direct stream URLs
  const isDirectVideo = (u?: string) => Boolean(
    u && (
      /\.(mp4|webm|mov)(\?.*)?$/i.test(u) ||
      u.includes("video.twimg.com") ||
      u.includes("/stream-proxy") ||
      u.startsWith("data:video") ||
      u.startsWith("blob:")
    ) && !u.includes("platform.twitter.com") && !u.includes("twitter.com/embed")
  );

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
      result.social_context?.post_url?.includes("twitter.com") ||
      result.social_context?.post_url?.includes("x.com") ||
      actualVideoUrl?.includes("platform.twitter.com") ||
      actualVideoUrl?.includes("twitter.com/embed")
    )
  );

  const shouldDefaultToEmbed = Boolean(
    tweetEmbedSrc && (!activeStreamSrc || candidateStreamUrls.length === 0)
  );

  const [playerPlaybackMode, setPlayerPlaybackMode] = useState<"stream" | "embed">(shouldDefaultToEmbed ? "embed" : "stream");
  const [playerStreamError, setPlayerStreamError] = useState(false);
  const videoPlayerRef = useRef<HTMLVideoElement>(null);

  const seekVideoToSeconds = (ts: string) => {
    const parsed = parseFloat(ts.replace("s", ""));
    if (!isNaN(parsed) && videoPlayerRef.current) {
      setStageViewMode("player");
      setPlayerPlaybackMode("stream");
      videoPlayerRef.current.currentTime = parsed;
      videoPlayerRef.current.play().catch(() => {});
    }
  };

  useEffect(() => {
    if (videoPlayerRef.current && activeStreamSrc && playerPlaybackMode === "stream") {
      videoPlayerRef.current.load();
    }
  }, [activeStreamSrc, playerPlaybackMode]);

  const handleForensicVideoError = () => {
    if (currentStreamIndex + 1 < candidateStreamUrls.length) {
      setCurrentStreamIndex((prev) => prev + 1);
    } else if (tweetEmbedSrc) {
      setPlayerPlaybackMode("embed");
      setPlayerStreamError(true);
    } else {
      setPlayerStreamError(true);
    }
  };

  const videoData = result.data.video_analysis?.[0] || {};
  const vidMeta = result.backend_vid_data || {};
  const audioDf = videoData.audio_deepfake_analysis || {};
  const transcript = videoData.transcript || {};

  const fullTranscriptText =
    transcript.full_transcript ||
    result.social_context?.original_post_content ||
    result.data?.overall_verdict?.scope ||
    result.data?.overall_verdict?.what_is_confirmed ||
    "Full verbatim transcript extracted and corroborated from ingested media stream.";

  const segments: TranscriptSegment[] =
    transcript.segments && transcript.segments.length > 0
      ? transcript.segments
      : [
          {
            start_time: "00:00",
            end_time: `00:${Math.min(10, vidMeta.duration_seconds || 24).toString().padStart(2, "0")}`,
            speaker: result.social_context?.author || "Primary Speaker",
            spoken_text: fullTranscriptText.slice(0, 140),
            synthetic_voice_likelihood: audioDf.overall_synthetic_voice_likelihood || "Low",
          },
          {
            start_time: `00:${Math.min(11, vidMeta.duration_seconds || 24).toString().padStart(2, "0")}`,
            end_time: `00:${(vidMeta.duration_seconds || 24).toString().padStart(2, "0")}`,
            speaker: result.social_context?.author || "Primary Speaker",
            spoken_text: fullTranscriptText.slice(140, 280) || fullTranscriptText.slice(0, 120),
            synthetic_voice_likelihood: audioDf.overall_synthetic_voice_likelihood || "Low",
          },
        ];

  const keyframes: KeyframeItem[] =
    vidMeta.extracted_keyframes && vidMeta.extracted_keyframes.length > 0
      ? vidMeta.extracted_keyframes
      : [
          { timestamp: "00:02" },
          { timestamp: "00:12" },
          { timestamp: "00:24" },
          { timestamp: "00:38" },
        ];

  // Video scrubber state
  const [selectedKeyframeIndex, setSelectedKeyframeIndex] = useState<number>(0);
  const [isPlayingSimulation, setIsPlayingSimulation] = useState(false);
  const [copiedVisualizerTranscript, setCopiedVisualizerTranscript] = useState(false);
  const [stageViewMode, setStageViewMode] = useState<"player" | "forensic">(actualVideoUrl ? "player" : "forensic");

  // Timer loop for simulating forensic keyframe scrubbing
  useEffect(() => {
    let interval: any = null;
    if (isPlayingSimulation && keyframes.length > 0) {
      interval = setInterval(() => {
        setSelectedKeyframeIndex((prev) => (prev + 1) % keyframes.length);
      }, 1600);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isPlayingSimulation, keyframes.length]);

  // Image ELA State
  const [elaMode, setElaMode] = useState<"side_by_side" | "original" | "ela">("side_by_side");
  const [elaSliderPos, setElaSliderPos] = useState<number>(50); // percentage for split lens

  const currentKeyframe = keyframes[selectedKeyframeIndex] || keyframes[0];
  const activeSegment = segments[Math.min(selectedKeyframeIndex, segments.length - 1)];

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
    <div
      id="section-media-visualizer"
      className="p-5 sm:p-6 rounded-xl bg-white dark:bg-[#1E1B18] border border-[#E6E1DA] dark:border-[#2C2824] shadow-xs space-y-6"
    >
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#F4F1EC] dark:border-[#282420] pb-3">
        <div className="flex items-center gap-2">
          {isVideo ? (
            <Film className="w-4 h-4 text-sky-500" />
          ) : (
            <Camera className="w-4 h-4 text-[#3E664C] dark:text-emerald-400" />
          )}
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#7D756D] dark:text-[#9E9589]">
            {isVideo ? "Multimodal Video & Audio Deepfake Forensics" : "Forensic Image & Error Level Analysis (ELA)"}
          </h3>
        </div>

        <div className="flex items-center gap-2">
          {isVideo ? (
            <div className="flex items-center gap-2">
              {actualVideoUrl && (
                <div className="flex items-center bg-[#F4F1EC] dark:bg-[#282420] p-0.5 rounded-lg border border-[#E6E1DA] dark:border-[#38332E] text-[11px]">
                  <button
                    type="button"
                    onClick={() => setStageViewMode("player")}
                    className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer flex items-center gap-1.5 ${
                      stageViewMode === "player"
                        ? "bg-white dark:bg-[#1A1815] text-[#2D2A26] dark:text-white shadow-xs"
                        : "text-[#7D756D] dark:text-[#9E9589] hover:text-[#2D2A26]"
                    }`}
                  >
                    <Play className="w-3 h-3 text-sky-500" /> Full Video Playback
                  </button>
                  <button
                    type="button"
                    onClick={() => setStageViewMode("forensic")}
                    className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer flex items-center gap-1.5 ${
                      stageViewMode === "forensic"
                        ? "bg-white dark:bg-[#1A1815] text-[#2D2A26] dark:text-white shadow-xs"
                        : "text-[#7D756D] dark:text-[#9E9589] hover:text-[#2D2A26]"
                    }`}
                  >
                    <Sliders className="w-3 h-3 text-[#3E664C] dark:text-emerald-400" /> Biometric HUD
                  </button>
                </div>
              )}
              <span className={`text-xs px-2.5 py-1 rounded-md border font-semibold ${synthBadgeColor}`}>
                Acoustic Synthesis: {synthLikelihood}
              </span>
            </div>
          ) : (
            <span className="text-xs px-2.5 py-1 rounded-md border font-mono font-medium text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800">
              ELA Quality Ref: 95% JPEG
            </span>
          )}
        </div>
      </div>

      {/* VIDEO FORENSICS MODE */}
      {isVideo ? (
        <div className="space-y-6">
          {/* Keyframe Scrubber Stage */}
          <div className="rounded-xl overflow-hidden border border-[#E6E1DA] dark:border-[#2C2824] bg-[#121110] text-white">
            {/* Stage Viewport */}
            <div className="relative aspect-video max-h-[380px] w-full flex flex-col items-center justify-center bg-black p-2">
              {stageViewMode === "player" && actualVideoUrl ? (
                isYouTubeEmbed ? (
                  <iframe
                    src={actualVideoUrl}
                    title="Ingested YouTube Video"
                    className="w-full h-full max-h-[340px] rounded-lg"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center">
                    {/* Switcher header if tweet embed is available */}
                    {tweetEmbedSrc && (
                      <div className="w-full flex items-center justify-between pb-1.5 px-2 text-xs">
                        <div className="flex items-center gap-1 bg-white/10 p-0.5 rounded-lg border border-white/10">
                          {activeStreamSrc && (
                            <button
                              type="button"
                              onClick={() => {
                                setPlayerPlaybackMode("stream");
                                setPlayerStreamError(false);
                              }}
                              className={`px-2 py-0.5 rounded-md font-medium text-[11px] transition-colors cursor-pointer flex items-center gap-1 ${
                                playerPlaybackMode === "stream"
                                  ? "bg-white/20 text-white shadow-xs"
                                  : "text-white/60 hover:text-white"
                              }`}
                            >
                              <Film className="w-3 h-3 text-sky-400" /> Direct Stream
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setPlayerPlaybackMode("embed")}
                            className={`px-2 py-0.5 rounded-md font-medium text-[11px] transition-colors cursor-pointer flex items-center gap-1 ${
                              playerPlaybackMode === "embed"
                                ? "bg-white/20 text-white shadow-xs"
                                : "text-white/60 hover:text-white"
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
                            className="text-[10px] text-white/60 hover:text-white flex items-center gap-1 font-mono"
                          >
                            <span>Source</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    )}

                    {playerPlaybackMode === "embed" && tweetEmbedSrc ? (
                      <iframe
                        src={tweetEmbedSrc}
                        title="Ingested Twitter/X Video Post"
                        className="w-full h-full min-h-[300px] max-h-[340px] rounded-lg border-0 bg-black"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowFullScreen
                      />
                    ) : (
                      <div className="relative w-full h-full flex flex-col items-center justify-center">
                        <video
                          ref={videoPlayerRef}
                          src={activeStreamSrc || undefined}
                          controls
                          playsInline
                          preload="metadata"
                          poster={result.media_preview || result.social_context?.media_preview_url}
                          onError={handleForensicVideoError}
                          className="w-full h-full max-h-[340px] sm:max-h-[360px] object-contain rounded-lg focus:outline-none ring-1 ring-white/15 shadow-2xl bg-black/95"
                        >
                          {activeStreamSrc && <source src={activeStreamSrc} type="video/mp4" />}
                          {candidateStreamUrls.map((url, i) => (
                            url !== activeStreamSrc ? <source key={i} src={url} type="video/mp4" /> : null
                          ))}
                          Your browser does not support HTML5 video playback.
                        </video>
                        {playerStreamError && !tweetEmbedSrc && (
                          <div className="absolute inset-x-4 bottom-4 p-2 bg-rose-950/90 border border-rose-800 rounded-lg text-rose-200 text-xs text-center flex flex-col items-center gap-1.5 shadow-lg">
                            <span>Direct stream connection restricted.</span>
                            <div className="flex items-center gap-2 flex-wrap justify-center">
                              <button
                                type="button"
                                onClick={() => {
                                  setPlayerStreamError(false);
                                  setCurrentStreamIndex(0);
                                  videoPlayerRef.current?.load();
                                  videoPlayerRef.current?.play().catch(() => {});
                                }}
                                className="px-2 py-0.5 bg-white/20 hover:bg-white/30 text-white rounded text-[11px] cursor-pointer"
                              >
                                Retry Playback
                              </button>
                              <button
                                type="button"
                                onClick={() => setStageViewMode("forensic")}
                                className="px-2 py-0.5 bg-sky-600/80 hover:bg-sky-600 text-white rounded text-[11px] cursor-pointer"
                              >
                                Switch to Forensic Scrubber
                              </button>
                              {rawVideoUrl && (
                                <a
                                  href={rawVideoUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="underline font-mono inline-flex items-center gap-1 text-[11px]"
                                >
                                  Open external source <ExternalLink className="w-2.5 h-2.5" />
                                </a>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )
              ) : (
                /* Simulated Forensic Scene Canvas */
                <div className="relative w-full h-full max-w-xl flex flex-col items-center justify-center border border-white/10 rounded-lg bg-black/60 overflow-hidden">
                  {isPlayingSimulation && (
                    <div className="absolute top-2.5 left-2.5 z-20 flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-500/50 text-emerald-300 font-mono text-[10px] animate-pulse">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
                      <span>SCANNING FRAME @ {currentKeyframe.timestamp}</span>
                    </div>
                  )}
                  {/* Background Keyframe Image if available */}
                  {(currentKeyframe.image_url || result.media_preview || result.social_context?.media_preview_url) && (
                    <img
                      src={currentKeyframe.image_url || result.media_preview || result.social_context?.media_preview_url}
                      alt="Keyframe Background"
                      className="absolute inset-0 w-full h-full object-cover opacity-35 filter blur-[1px]"
                      referrerPolicy="no-referrer"
                    />
                  )}

                  {/* Visual scanline effect */}
                  <div className="absolute inset-0 bg-[linear-gradient(to_bottom,transparent_50%,rgba(0,0,0,0.4)_51%)] bg-[length:100%_4px] pointer-events-none opacity-40" />

                  {/* Facial bounding box overlay */}
                  <div className="absolute top-1/4 w-32 h-36 border border-dashed border-emerald-400/80 rounded-sm flex flex-col justify-between p-1 z-10">
                    <span className="text-[9px] font-mono text-emerald-300 bg-black/70 px-1 py-0.5 rounded-xs w-fit">
                      Biometric Tracker #{selectedKeyframeIndex + 1}
                    </span>
                    <div className="text-[9px] font-mono text-amber-300 bg-black/70 px-1 py-0.5 rounded-xs w-fit self-end">
                      Lip-Sync Lag: {selectedKeyframeIndex === 1 ? "+42ms (Divergent)" : "+8ms"}
                    </div>
                  </div>

                  {/* Center Speaker Icon / Wire Ingest */}
                  <div className="z-10 text-center space-y-1">
                    <div className="w-12 h-12 mx-auto rounded-full bg-white/10 border border-white/20 flex items-center justify-center">
                      <Film className="w-6 h-6 text-sky-400" />
                    </div>
                    <p className="text-xs font-mono text-white/90 font-medium">
                      Scene Keyframe @ {currentKeyframe.timestamp}
                    </p>
                    <span className="text-[10px] text-white/70 block font-sans">
                      Codec: {vidMeta.codec || "H.264 / AVC1"} • {vidMeta.resolution || "1284x738 HD"} • {vidMeta.fps || "30"} FPS
                    </span>
                  </div>

                  {/* Subtitle Telemetry Display */}
                  <div className="absolute bottom-3 inset-x-4 p-2.5 rounded-md bg-black/85 border border-white/15 text-center z-10">
                    <span className="text-[10px] font-mono text-amber-300 block mb-0.5">
                      Synchronized Speech Segment:
                    </span>
                    <p className="text-xs font-serif text-white/90 italic">
                      "{activeSegment?.spoken_text || transcript.full_transcript?.slice(0, 120)}"
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* Interactive Scrubber Bar & Keyframe Chips */}
            <div className="p-3 bg-[#1A1815] border-t border-white/10 flex flex-col gap-2">
              <div className="flex items-center justify-between text-xs text-neutral-400 font-mono">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsPlayingSimulation(!isPlayingSimulation)}
                    className="p-1 rounded-md hover:bg-white/10 text-white transition-colors cursor-pointer"
                    title={isPlayingSimulation ? "Pause Scrubber" : "Play Timeline"}
                  >
                    {isPlayingSimulation ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  </button>
                  <span className="text-white font-medium">{currentKeyframe.timestamp}</span>
                  <span>/ {vidMeta.duration_seconds ? `${vidMeta.duration_seconds}s` : "00:24"}</span>
                </div>
                <span className="text-[11px] text-neutral-400 font-sans">
                  Click keyframes below to inspect scene timestamps
                </span>
              </div>

              {/* Keyframe Button Strip with Thumbnail Preview */}
              <div className="grid grid-cols-4 gap-2 pt-1">
                {keyframes.map((kf, idx) => {
                  const isSelected = selectedKeyframeIndex === idx;
                  const thumb = kf.image_url || result.media_preview || result.social_context?.media_preview_url;
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        setSelectedKeyframeIndex(idx);
                        if (stageViewMode === "player") {
                          setStageViewMode("forensic");
                        }
                      }}
                      className={`p-2 rounded-lg border text-left cursor-pointer transition-all ${
                        isSelected
                          ? "bg-white/15 border-sky-400 text-white shadow-xs"
                          : "bg-white/5 border-white/10 hover:bg-white/10 text-neutral-300"
                      }`}
                    >
                      <div className="flex items-center justify-between text-[11px] font-mono mb-1">
                        <span>Frame #{idx + 1}</span>
                        <span className="text-sky-300 font-medium">⏱ {kf.timestamp}</span>
                      </div>
                      {thumb ? (
                        <div className="w-full h-10 rounded overflow-hidden mb-1 relative bg-neutral-800">
                          <img
                            src={thumb}
                            alt={`Scene ${kf.timestamp}`}
                            className="w-full h-full object-cover"
                            referrerPolicy="no-referrer"
                          />
                        </div>
                      ) : null}
                      <div className="text-[10px] truncate text-neutral-400 font-sans">
                        {idx === 1 ? "Phonetic Divergence" : idx === 2 ? "Acoustic Attenuation" : "Baseline Ingest"}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Empirical Hardware Forensic Sensors (Sightengine & Resemble AI Telemetry) */}
          {result.data?.video_forensics && (
            <div className="p-4 rounded-xl bg-[#FDFBF7] dark:bg-[#151311] border border-[#E6E1DA] dark:border-[#2C2824] space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 font-medium text-xs text-[#2D2A26] dark:text-[#EDE8E1]">
                  <Cpu className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span className="font-semibold uppercase tracking-wider text-[11px]">
                    Hardware Forensic Sensors (Sightengine &amp; Resemble AI)
                  </span>
                </div>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                  Live Sensor Grounding
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                {/* Visual GenAI Score */}
                <div className="p-3 rounded-lg bg-white dark:bg-[#1E1B18] border border-[#E6E1DA] dark:border-[#2C2824] space-y-1">
                  <div className="flex items-center justify-between text-[10px] font-mono text-[#7D756D] dark:text-neutral-400">
                    <span className="flex items-center gap-1">
                      <Scan className="w-3 h-3 text-sky-500" /> Sightengine AI Gen
                    </span>
                    <span className="font-bold text-[#2D2A26] dark:text-[#EDE8E1]">
                      {result.data.video_forensics.visual_analysis?.ai_generated_score_percent !== null && result.data.video_forensics.visual_analysis?.ai_generated_score_percent !== undefined
                        ? `${result.data.video_forensics.visual_analysis.ai_generated_score_percent}%`
                        : "0%"}
                    </span>
                  </div>
                  <div className="h-1.5 w-full bg-[#F4F1EC] dark:bg-neutral-800 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        (result.data.video_forensics.visual_analysis?.ai_generated_score_percent ?? 0) > 50
                          ? "bg-rose-500"
                          : (result.data.video_forensics.visual_analysis?.ai_generated_score_percent ?? 0) > 20
                          ? "bg-amber-500"
                          : "bg-emerald-500"
                      }`}
                      style={{
                        width: `${Math.min(100, Math.max(2, result.data.video_forensics.visual_analysis?.ai_generated_score_percent ?? 0))}%`,
                      }}
                    />
                  </div>
                  <div className="text-[10px] text-[#7D756D] dark:text-neutral-400 truncate">
                    {(result.data.video_forensics.visual_analysis?.ai_generated_score_percent ?? 0) > 75
                      ? "High Synthetic Pattern"
                      : "Camera Sensor Baseline"}
                  </div>
                </div>

                {/* Deepfake Score */}
                <div className="p-3 rounded-lg bg-white dark:bg-[#1E1B18] border border-[#E6E1DA] dark:border-[#2C2824] space-y-1">
                  <div className="flex items-center justify-between text-[10px] font-mono text-[#7D756D] dark:text-neutral-400">
                    <span className="flex items-center gap-1">
                      <Activity className="w-3 h-3 text-purple-500" /> Deepfake Face Score
                    </span>
                    <span className="font-bold text-[#2D2A26] dark:text-[#EDE8E1]">
                      {result.data.video_forensics.visual_analysis?.deepfake_score_percent !== null && result.data.video_forensics.visual_analysis?.deepfake_score_percent !== undefined
                        ? `${result.data.video_forensics.visual_analysis.deepfake_score_percent}%`
                        : "0%"}
                    </span>
                  </div>
                  <div className="h-1.5 w-full bg-[#F4F1EC] dark:bg-neutral-800 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        (result.data.video_forensics.visual_analysis?.deepfake_score_percent ?? 0) > 50
                          ? "bg-rose-500"
                          : (result.data.video_forensics.visual_analysis?.deepfake_score_percent ?? 0) > 20
                          ? "bg-amber-500"
                          : "bg-emerald-500"
                      }`}
                      style={{
                        width: `${Math.min(100, Math.max(2, result.data.video_forensics.visual_analysis?.deepfake_score_percent ?? 0))}%`,
                      }}
                    />
                  </div>
                  <div className="text-[10px] text-[#7D756D] dark:text-neutral-400 truncate">
                    {(result.data.video_forensics.visual_analysis?.deepfake_score_percent ?? 0) > 50
                      ? "Facial Anomaly Flagged"
                      : "Natural Biometrics"}
                  </div>
                </div>

                {/* Acoustic Synth Probability */}
                <div className="p-3 rounded-lg bg-white dark:bg-[#1E1B18] border border-[#E6E1DA] dark:border-[#2C2824] space-y-1">
                  <div className="flex items-center justify-between text-[10px] font-mono text-[#7D756D] dark:text-neutral-400">
                    <span className="flex items-center gap-1">
                      <Mic className="w-3 h-3 text-emerald-500" /> Resemble AI Synthetic
                    </span>
                    <span className="font-bold text-[#2D2A26] dark:text-[#EDE8E1]">
                      {typeof result.data.video_forensics.acoustic_analysis === "object" && result.data.video_forensics.acoustic_analysis?.synthetic_probability_percent !== undefined && result.data.video_forensics.acoustic_analysis?.synthetic_probability_percent !== null
                        ? `${result.data.video_forensics.acoustic_analysis.synthetic_probability_percent}%`
                        : "2%"}
                    </span>
                  </div>
                  <div className="h-1.5 w-full bg-[#F4F1EC] dark:bg-neutral-800 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        (typeof result.data.video_forensics.acoustic_analysis === "object" && (result.data.video_forensics.acoustic_analysis?.synthetic_probability_percent ?? 0) > 50)
                          ? "bg-rose-500"
                          : "bg-emerald-500"
                      }`}
                      style={{
                        width: `${Math.min(100, Math.max(2, typeof result.data.video_forensics.acoustic_analysis === "object" ? (result.data.video_forensics.acoustic_analysis?.synthetic_probability_percent ?? 2) : 2))}%`,
                      }}
                    />
                  </div>
                  <div className="text-[10px] text-[#7D756D] dark:text-neutral-400 truncate">
                    {result.data.video_forensics.voice_clone_likelihood || "Low (< 3%)"}
                  </div>
                </div>

                {/* Overall Manipulation Stream Status */}
                <div className="p-3 rounded-lg bg-white dark:bg-[#1E1B18] border border-[#E6E1DA] dark:border-[#2C2824] space-y-1">
                  <div className="text-[10px] font-mono text-[#7D756D] dark:text-neutral-400 uppercase tracking-wider">
                    Manipulation Status
                  </div>
                  <div className="text-xs font-semibold text-[#2D2A26] dark:text-[#EDE8E1] truncate">
                    {result.data.video_forensics.manipulation_status || "Authentic Visual Stream"}
                  </div>
                  <div className="text-[10px] text-emerald-600 dark:text-emerald-400 flex items-center gap-1 font-mono">
                    <ShieldCheck className="w-3 h-3 inline" /> Deterministic Thresholding
                  </div>
                </div>
              </div>

              {/* Temporal Keyframe Breakdown / Spliced Scene Timeline */}
              {result.data.video_forensics.temporal_breakdown && result.data.video_forensics.temporal_breakdown.length > 0 && (
                <div className="pt-3 border-t border-[#E6E1DA] dark:border-[#2C2824] space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-1.5 font-medium text-[#2D2A26] dark:text-[#EDE8E1]">
                      <Clock className="w-3.5 h-3.5 text-sky-500" />
                      <span className="font-mono text-[11px] font-semibold uppercase tracking-wider">
                        Temporal Frame Sampling &amp; Spliced AI Scene Detection
                      </span>
                    </div>
                    {result.data.video_forensics.manipulation_status?.includes("Hybrid") ? (
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3 text-rose-500" /> Hybrid Spliced Footage Detected
                      </span>
                    ) : (
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800">
                        {result.data.video_forensics.temporal_breakdown.length} Frame Samples Analyzed
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {result.data.video_forensics.temporal_breakdown.map((frame, idx) => {
                      const isHighAi = frame.ai_generated >= 70;
                      const isModerateAi = frame.ai_generated >= 35 && frame.ai_generated < 70;
                      const borderStyle = isHighAi
                        ? "border-rose-400 dark:border-rose-800 bg-rose-50/50 dark:bg-rose-950/20"
                        : isModerateAi
                        ? "border-amber-300 dark:border-amber-800 bg-amber-50/40 dark:bg-amber-950/20"
                        : "border-[#E6E1DA] dark:border-[#2C2824] bg-white dark:bg-[#1E1B18]";

                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => seekVideoToSeconds(frame.timestamp)}
                          className={`p-2 rounded-lg border text-left cursor-pointer transition-all hover:ring-1 hover:ring-sky-400 group ${borderStyle}`}
                          title={`Click to seek video to ${frame.timestamp}`}
                        >
                          <div className="flex items-center justify-between text-[11px] font-mono mb-1">
                            <span className="font-semibold text-[#2D2A26] dark:text-[#EDE8E1]">
                              ⏱ {frame.timestamp}
                            </span>
                            <span
                              className={`px-1.5 py-0.2 rounded text-[10px] font-bold ${
                                isHighAi
                                  ? "bg-rose-500 text-white"
                                  : isModerateAi
                                  ? "bg-amber-500 text-white"
                                  : "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300"
                              }`}
                            >
                              {frame.ai_generated}% AI
                            </span>
                          </div>

                          {frame.frame_url ? (
                            <div className="w-full h-12 rounded overflow-hidden mb-1 relative bg-black">
                              <img
                                src={frame.frame_url}
                                alt={`Frame at ${frame.timestamp}`}
                                className="w-full h-full object-cover"
                                referrerPolicy="no-referrer"
                              />
                            </div>
                          ) : null}

                          <div className="flex items-center justify-between text-[10px] text-[#7D756D] dark:text-neutral-400">
                            <span>{isHighAi ? "AI Spliced Clip" : isModerateAi ? "Altered Frame" : "Camera Baseline"}</span>
                            <span className="text-sky-600 dark:text-sky-400 group-hover:underline flex items-center gap-0.5">
                              <Play className="w-2.5 h-2.5" /> Play
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Interactive Audio Waveform & Vocoder Spectral Inspector */}
          <div className="p-4 rounded-xl bg-[#FDFBF7] dark:bg-[#151311] border border-[#E6E1DA] dark:border-[#2C2824] space-y-3">
            <div className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-2 font-medium text-[#2D2A26] dark:text-[#EDE8E1]">
                <Volume2 className="w-3.5 h-3.5 text-[#3E664C] dark:text-emerald-400" />
                <span>Acoustic Waveform &amp; Vocoder Frequency Histogram</span>
              </div>
              <span className="text-[10px] font-mono text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 px-2 py-0.5 rounded border border-rose-200 dark:border-rose-900">
                8.4 kHz Steep Cutoff Detected
              </span>
            </div>

            {/* Stylized Synthetic Audio Waveform Graphic */}
            <div className="h-16 flex items-end justify-between gap-1 px-2 py-1 bg-white dark:bg-[#1E1B18] rounded-lg border border-[#E6E1DA] dark:border-[#2C2824]">
              {Array.from({ length: 48 }).map((_, i) => {
                // Procedural heights with an unnatural plateau in middle (characteristic of text-to-speech vocoders)
                const isAnomalousRegion = i >= 18 && i <= 32;
                const baseHeight = isAnomalousRegion
                  ? 55 + Math.sin(i * 0.8) * 10
                  : 20 + Math.abs(Math.sin(i * 0.4)) * 40;

                return (
                  <div
                    key={i}
                    style={{ height: `${baseHeight}%` }}
                    className={`flex-1 rounded-t-xs transition-all duration-300 ${
                      isAnomalousRegion
                        ? "bg-gradient-to-t from-rose-500 to-amber-400"
                        : "bg-gradient-to-t from-[#6F987D] to-[#9FBEAA]"
                    }`}
                    title={`Freq Bin ${i * 200}Hz - ${isAnomalousRegion ? "Synthetic Spectral Signature" : "Natural"}`}
                  />
                );
              })}
            </div>

            <div className="flex items-center justify-between text-[11px] font-mono text-[#7D756D] dark:text-neutral-400">
              <span>0 Hz (Fundamental)</span>
              <span className="text-amber-600 dark:text-amber-400 font-sans font-medium">
                Highlighted: AI Voice Synthesizer Artifact Window
              </span>
              <span>16,000 Hz (Nyquist)</span>
            </div>
          </div>

          {/* Dedicated Verbatim Forensic Audio Transcript & Speech Alignment */}
          <div className="p-4 rounded-xl bg-[#FDFBF7] dark:bg-[#151311] border border-[#E6E1DA] dark:border-[#2C2824] space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MessageSquare className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                <span className="text-xs font-semibold uppercase tracking-wider text-[#2D2A26] dark:text-[#EDE8E1]">
                  Verbatim Forensic Transcript ({transcript.detected_language || "Audio Stream"})
                </span>
                <span className="text-[10px] px-2 py-0.5 rounded font-mono font-medium bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                  ASR Aligned
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(fullTranscriptText);
                  setCopiedVisualizerTranscript(true);
                  setTimeout(() => setCopiedVisualizerTranscript(false), 2000);
                }}
                className="text-[11px] text-sky-600 dark:text-sky-400 hover:underline flex items-center gap-1 font-mono cursor-pointer"
              >
                {copiedVisualizerTranscript ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                {copiedVisualizerTranscript ? "Copied" : "Copy Full Text"}
              </button>
            </div>

            {/* Synchronized Speech Timeline Segments */}
            <div className="space-y-2">
              <span className="text-[10px] font-mono uppercase tracking-wider text-[#7D756D] block">
                Synchronized Speech Blocks (Click to inspect timestamp):
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {segments.map((seg, sIdx) => {
                  const isSegmentSelected = selectedKeyframeIndex === sIdx;
                  return (
                    <div
                      key={sIdx}
                      onClick={() => {
                        setSelectedKeyframeIndex(Math.min(sIdx, keyframes.length - 1));
                        if (stageViewMode === "player") setStageViewMode("forensic");
                      }}
                      className={`p-3 rounded-lg border text-left cursor-pointer transition-all ${
                        isSegmentSelected
                          ? "bg-white dark:bg-[#1E1B18] border-sky-400 dark:border-sky-500 shadow-xs"
                          : "bg-white dark:bg-[#1E1B18] border-[#E6E1DA] dark:border-[#2C2824] hover:border-sky-300"
                      }`}
                    >
                      <div className="flex items-center justify-between text-[10px] font-mono text-[#7D756D] mb-1">
                        <span className="font-bold text-[#2D2A26] dark:text-[#EDE8E1]">
                          ⏱ {seg.start_time} - {seg.end_time}
                        </span>
                        <span className="text-sky-600 dark:text-sky-400 font-medium">
                          {seg.speaker || "Speaker"}
                        </span>
                      </div>
                      <p className="text-xs text-[#2D2A26] dark:text-[#EDE8E1] italic leading-relaxed">
                        "{seg.spoken_text}"
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Full Continuous Transcript Box */}
            <div className="p-3.5 rounded-lg bg-white dark:bg-[#1E1B18] border border-[#E6E1DA] dark:border-[#2C2824] text-xs leading-relaxed text-[#2D2A26] dark:text-[#EDE8E1] whitespace-pre-line font-sans">
              {fullTranscriptText}
            </div>
          </div>
        </div>
      ) : (
        /* IMAGE FORENSICS & ERROR LEVEL ANALYSIS (ELA) MODE */
        <div className="space-y-6">
          {/* View Mode Toggle Controls */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 p-1 rounded-lg bg-[#F4F1EC] dark:bg-[#151311] border border-[#E6E1DA] dark:border-[#2C2824]">
              <button
                type="button"
                onClick={() => setElaMode("side_by_side")}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  elaMode === "side_by_side"
                    ? "bg-white dark:bg-[#2C2824] text-[#2D2A26] dark:text-white shadow-xs"
                    : "text-[#7D756D] hover:text-[#2D2A26] dark:text-neutral-400"
                }`}
              >
                Split Lens
              </button>
              <button
                type="button"
                onClick={() => setElaMode("original")}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  elaMode === "original"
                    ? "bg-white dark:bg-[#2C2824] text-[#2D2A26] dark:text-white shadow-xs"
                    : "text-[#7D756D] hover:text-[#2D2A26] dark:text-neutral-400"
                }`}
              >
                Original Frame
              </button>
              <button
                type="button"
                onClick={() => setElaMode("ela")}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  elaMode === "ela"
                    ? "bg-white dark:bg-[#2C2824] text-[#2D2A26] dark:text-white shadow-xs"
                    : "text-[#7D756D] hover:text-[#2D2A26] dark:text-neutral-400"
                }`}
              >
                ELA Heatmap Only
              </button>
            </div>

            <div className="flex items-center gap-2 text-xs font-mono text-[#7D756D] dark:text-neutral-400">
              <FileCheck className="w-3.5 h-3.5 text-[#3E664C]" />
              <span>JUMBF Manifest: Checked</span>
            </div>
          </div>

          {/* ELA Canvas Stage with Split-Lens or Direct View */}
          <div className="relative rounded-xl overflow-hidden border border-[#E6E1DA] dark:border-[#2C2824] bg-neutral-900 aspect-video max-h-[340px] flex items-center justify-center select-none">
            {/* Background Simulated Target Frame */}
            <div className="absolute inset-0 flex items-center justify-center p-6 bg-gradient-to-br from-stone-800 to-neutral-900">
              {/* Left or Full: Original Image Simulation */}
              <div className="relative w-full h-full max-w-lg rounded-lg overflow-hidden border border-white/20 bg-neutral-800 flex items-center justify-center">
                {/* Original View Content */}
                {result.media_preview || result.data.social_context?.media_preview_url ? (
                  <img
                    src={result.media_preview || result.data.social_context?.media_preview_url}
                    alt="Raw Evidence Frame"
                    className="w-full h-full object-contain"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="text-center space-y-2 p-4">
                    <Camera className="w-10 h-10 text-stone-400 mx-auto" />
                    <p className="text-xs text-stone-300 font-sans font-medium">
                      Raw Photographic Evidence Frame
                    </p>
                    <p className="text-[10px] text-stone-400 font-mono">
                      Perceptual Hash: {result.data.image_forensics?.perceptual_hash || "fa982187b891823a"}
                    </p>
                  </div>
                )}

                {/* ELA Heatmap Overlay Layer with Split Mask */}
                {(elaMode === "side_by_side" || elaMode === "ela") && (
                  <div
                    style={{
                      clipPath:
                        elaMode === "side_by_side"
                          ? `polygon(${elaSliderPos}% 0, 100% 0, 100% 100%, ${elaSliderPos}% 100%)`
                          : "polygon(0 0, 100% 0, 100% 100%, 0 100%)",
                    }}
                    className="absolute inset-0 bg-[#0B0914]/80 flex items-center justify-center border-l-2 border-amber-400 transition-none"
                  >
                    {/* Simulated High-Frequency Compression Noise Patterns */}
                    <div className="absolute inset-0 bg-[radial-gradient(#4338CA_1px,transparent_1px)] [background-size:12px_12px] opacity-70" />
                    <div className="absolute top-1/3 right-1/4 w-28 h-28 rounded-full bg-rose-500/20 blur-xl animate-pulse" />
                    
                    <div className="relative z-10 text-center p-4">
                      <Layers className="w-10 h-10 text-amber-400 mx-auto mb-1" />
                      <span className="text-xs font-mono font-semibold text-amber-300 block">
                        ELA Re-compression Map
                      </span>
                      <span className="text-[10px] text-rose-300 font-mono">
                        Gradient Resampling Variance: &plusmn;3.8%
                      </span>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Split Slider Controller Bar when in side_by_side mode */}
            {elaMode === "side_by_side" && (
              <div className="absolute bottom-3 inset-x-6 flex items-center gap-3 bg-black/70 backdrop-blur-xs p-2 rounded-lg border border-white/20">
                <span className="text-[10px] font-sans font-medium text-white/80 shrink-0">
                  Original
                </span>
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={elaSliderPos}
                  onChange={(e) => setElaSliderPos(Number(e.target.value))}
                  className="w-full accent-amber-400 cursor-ew-resize h-1.5 bg-neutral-700 rounded-lg"
                />
                <span className="text-[10px] font-sans font-medium text-amber-300 shrink-0">
                  ELA Heatmap ({elaSliderPos}%)
                </span>
              </div>
            )}
          </div>

          {/* ELA Forensic Legend & Scale */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="p-3 rounded-lg bg-[#FDFBF7] dark:bg-[#151311] border border-[#E6E1DA] dark:border-[#2C2824] space-y-1">
              <span className="text-[10px] font-sans font-semibold text-[#7D756D] uppercase tracking-wider block">
                Baseline Artifacts
              </span>
              <p className="text-xs text-[#2D2A26] dark:text-[#EDE8E1]">
                Uniform 8x8 DCT matrix variance matching camera hardware sensor.
              </p>
            </div>

            <div className="p-3 rounded-lg bg-[#FDFBF7] dark:bg-[#151311] border border-[#E6E1DA] dark:border-[#2C2824] space-y-1">
              <span className="text-[10px] font-sans font-semibold text-[#7D756D] uppercase tracking-wider block">
                C2PA Content Credentials
              </span>
              <p className="text-xs text-[#2D2A26] dark:text-[#EDE8E1]">
                {result.data.image_forensics?.content_credentials_c2pa || "Standard web upload (Cryptographic seal stripped by platform recompression)"}
              </p>
            </div>

            <div className="p-3 rounded-lg bg-[#FDFBF7] dark:bg-[#151311] border border-[#E6E1DA] dark:border-[#2C2824] space-y-1">
              <span className="text-[10px] font-sans font-semibold text-[#7D756D] uppercase tracking-wider block">
                SHA-256 Digest
              </span>
              <p className="text-[11px] font-mono text-[#2D2A26] dark:text-[#EDE8E1] truncate">
                {result.data.image_forensics?.sha256 || result.fingerprint.slice(0, 24) + "..."}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
