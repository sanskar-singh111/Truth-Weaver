import React, { useState, useEffect, useRef } from "react";
import {
  Film,
  Camera,
  Play,
  AlertTriangle,
  Clock,
  ExternalLink,
  Cpu,
  Activity,
  Mic,
  Scan,
  Share2,
  FileText,
  EyeOff,
  Eye,
} from "lucide-react";
import { VerificationResult } from "../types/verification";
import {
  DETECTOR_CAVEAT,
  NO_CAMERA_METADATA_HINT,
  NOT_IN_FILE,
  NOT_MEASURED,
  imageMetadataFacts,
  lacksCameraMetadata,
  sightengineUsageText,
} from "../lib/mediaFacts";
import { SIGHTENGINE_LIMIT_STATUS, SIGNAL_HIGH, SIGNAL_MEDIUM, scoreSignalLabel, unmeasuredVisualScore } from "../lib/sensorLabels";
import { isExpiredProxyLink } from "../lib/mediaLinks";
import { ExpiredVideoPreview } from "./ExpiredVideoPreview";

interface ForensicMediaVisualizerProps {
  result: VerificationResult;
}

function formatBytes(bytes?: number | null): string {
  if (typeof bytes !== "number") return NOT_MEASURED;
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Media panel for an image or video claim. It shows only what the server measured or read:
 * file facts and metadata, Sightengine / Resemble AI sensor readings, and sampled frames. A
 * value that was not measured is shown as "Not measured", never as a default.
 */
export const ForensicMediaVisualizer: React.FC<ForensicMediaVisualizerProps> = ({ result }) => {
  const isVideo = result.is_video === true;
  const inspection = result.media_inspection;
  const sensors = result.data.video_forensics;
  const vidMeta = result.backend_vid_data;
  const imgMeta = result.backend_img_data || result.data.image_forensics;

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

  const tweetId = result.social_context?.tweet_id;
  const tweetEmbedSrc =
    result.social_context?.video_embed_url ||
    (actualVideoUrl && (actualVideoUrl.includes("platform.twitter.com") || actualVideoUrl.includes("twitter.com/embed")) ? actualVideoUrl : undefined) ||
    (tweetId ? `https://platform.twitter.com/embed/Tweet.html?id=${tweetId}` : undefined);
  const rawVideoUrl = result.raw_video_url || result.social_context?.raw_video_url;

  const resolvedVideoSrc = React.useMemo(() => {
    if (!actualVideoUrl) return "";
    if (isYouTubeEmbed || isTwitterEmbed) return actualVideoUrl;
    // X videos arrive already as signed media-proxy links made by the server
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

  // A proxied link saved in the history may have expired: the thumbnail is shown instead
  const previewExpired = isExpiredProxyLink(actualVideoUrl);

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

  const shouldDefaultToEmbed = Boolean(
    tweetEmbedSrc && (!activeStreamSrc || candidateStreamUrls.length === 0)
  );

  const [playerPlaybackMode, setPlayerPlaybackMode] = useState<"stream" | "embed">(shouldDefaultToEmbed ? "embed" : "stream");
  const [playerStreamError, setPlayerStreamError] = useState(false);
  const videoPlayerRef = useRef<HTMLVideoElement>(null);

  const seekVideoToSeconds = (ts: string) => {
    const parsed = parseFloat(ts.replace("s", ""));
    if (!isNaN(parsed) && videoPlayerRef.current) {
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

  const aiScore = sensors?.visual_analysis?.ai_generated_score_percent ?? null;
  const deepfakeScore = sensors?.visual_analysis?.deepfake_score_percent ?? null;
  const voiceScore = sensors?.acoustic_analysis?.synthetic_probability_percent ?? null;
  const temporalFrames = sensors?.temporal_breakdown || [];
  const anySensorMeasured = Boolean(sensors?.visual_checked || sensors?.acoustic_checked);
  const visualChecked = Boolean(sensors?.visual_checked);
  const visualStatus = sensors?.visual_analysis?.manipulation_status || sensors?.manipulation_status;
  const visualDetails = sensors?.visual_analysis?.details;
  const acousticDetails = sensors?.acoustic_analysis?.details;
  const sightengineUsage = sightengineUsageText(sensors);
  // Under a score: what that score signals. With no score: for a checked file, that this one
  // is missing; otherwise why the sensor did not run.
  // When Sightengine's free limit is used up, that stands in for the score, and the line under the
  // scores says when Sightengine is called again, so nothing is repeated under each score
  const limitUsedUp = visualStatus === SIGHTENGINE_LIMIT_STATUS;
  const visualScoreStatus = (kind: "AI-generation" | "deepfake", score: number | null) =>
    scoreSignalLabel(kind, score) ?? (visualChecked ? "Sightengine returned no score for this" : limitUsedUp ? undefined : visualStatus);
  // Some sampled frames score high and others low
  const mixedFrames =
    temporalFrames.some((f) => f.ai_generated >= SIGNAL_HIGH) && temporalFrames.some((f) => f.ai_generated < SIGNAL_MEDIUM);

  const fileFacts: Array<{ label: string; value: string; mono?: boolean }> = isVideo
    ? [
        { label: "File name", value: vidMeta?.file_name || NOT_MEASURED },
        { label: "Type", value: vidMeta?.mime_type || NOT_MEASURED },
        { label: "Size", value: formatBytes(vidMeta?.file_size_bytes) },
        { label: "Duration", value: typeof vidMeta?.duration_seconds === "number" ? `${vidMeta.duration_seconds}s` : NOT_MEASURED },
        { label: "Frame rate", value: typeof vidMeta?.fps === "number" ? `${vidMeta.fps} FPS` : NOT_MEASURED },
        { label: "Resolution", value: vidMeta?.resolution || NOT_MEASURED },
        { label: "Codec", value: vidMeta?.codec || NOT_MEASURED },
        {
          label: "Audio track",
          value: typeof vidMeta?.has_audio === "boolean" ? (vidMeta.has_audio ? "Present" : "None") : NOT_MEASURED,
        },
        { label: "SHA-256 of file", value: vidMeta?.sha256 || NOT_MEASURED, mono: true },
      ]
    : [
        { label: "File name", value: imgMeta?.file_name || NOT_MEASURED },
        { label: "Type", value: imgMeta?.mime_type || NOT_MEASURED },
        { label: "Size", value: formatBytes(imgMeta?.file_size_bytes) },
        ...imageMetadataFacts(imgMeta),
        { label: "SHA-256 of file", value: imgMeta?.sha256 || NOT_MEASURED, mono: true },
      ];

  // A linked file is not downloaded, so every fact would read "Not measured": the grid is left
  // out and only the line saying why is shown
  const anyFileFactMeasured = fileFacts.some((fact) => fact.value !== NOT_MEASURED);

  const fileFactsSource = isVideo
    ? vidMeta?.metadata_source === "ffprobe"
      ? "Size and SHA-256 computed from the uploaded bytes; duration, frame rate, resolution, codec and audio track read with ffprobe."
      : vidMeta?.sha256
      ? "Size and SHA-256 computed from the uploaded bytes. ffprobe was not available, so the stream details were not read."
      : vidMeta?.metadata_source === "post"
      ? "Duration and resolution are as reported by the post's API. The video file itself was not downloaded or probed."
      : "The video was linked, not uploaded, so no file facts were read."
    : imgMeta?.sha256
    ? "Size and SHA-256 computed from the uploaded bytes; dimensions and EXIF tags read from the file on this server. EXIF is stored in the file and can be edited or removed. GPS coordinates are never shown, only whether the file carries a location."
    : "The image was linked, not uploaded, so no file facts were computed.";

  return (
    <div
      id="section-media-visualizer"
      className="p-5 sm:p-6 rounded-xl bg-white dark:bg-[#1E1B18] border border-[#E6E1DA] dark:border-[#2C2824] shadow-xs space-y-5"
    >
      {/* Header Bar */}
      <div className="flex items-center gap-2 border-b border-[#F4F1EC] dark:border-[#282420] pb-3">
        {isVideo ? (
          <Film className="w-4 h-4 text-sky-500" />
        ) : (
          <Camera className="w-4 h-4 text-[#3E664C] dark:text-emerald-400" />
        )}
        <h3 className="text-xs font-semibold uppercase tracking-wider text-[#7D756D] dark:text-[#9E9589]">
          {isVideo ? "Video: File Facts & Sensor Readings" : "Image: File Facts & Sensor Readings"}
        </h3>
      </div>

      {/* Did the answering model actually receive the media? */}
      {inspection && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 ${
            inspection.model_saw_media
              ? "border-[#E6E1DA] dark:border-[#2C2824] bg-[#FDFBF7] dark:bg-[#151311] text-[#2D2A26] dark:text-[#EDE8E1]"
              : "border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200"
          }`}
        >
          {inspection.model_saw_media ? (
            <Eye className="w-4 h-4 shrink-0 mt-0.5 text-[#3E664C] dark:text-emerald-400" />
          ) : (
            <EyeOff className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
          )}
          <div className="space-y-0.5">
            <span className="font-semibold block">
              {inspection.model_saw_media
                ? inspection.model_input === "sampled_frame"
                  ? (inspection.frames_sent ?? 1) === 1
                    ? "The model saw one frame of this video"
                    : `The model saw ${inspection.frames_sent} frames of this video`
                  : inspection.model_input === "post_image"
                  ? "The model received the post's image"
                  : `The model received this ${inspection.media_kind}`
                : `The model did not analyze this ${inspection.media_kind}`}
            </span>
            <p className="leading-relaxed">{inspection.note}</p>
          </div>
        </div>
      )}

      {/* The server's video proxy is off: the thumbnail and a link to the post, no player */}
      {isVideo && !actualVideoUrl && result.video_proxy_off && (
        <div className="rounded-xl overflow-hidden border border-[#E6E1DA] dark:border-[#2C2824] bg-[#121110] p-2">
          <ExpiredVideoPreview
            reason="proxy_off"
            poster={result.media_preview || result.social_context?.media_preview_url}
            sourceUrl={result.social_context?.post_url || rawVideoUrl}
            directVideoUrl={rawVideoUrl}
          />
        </div>
      )}

      {/* Video player */}
      {isVideo && actualVideoUrl && (
        <div className="rounded-xl overflow-hidden border border-[#E6E1DA] dark:border-[#2C2824] bg-[#121110] text-white">
          <div className="relative aspect-video max-h-[380px] w-full flex flex-col items-center justify-center bg-black p-2">
            {isYouTubeEmbed ? (
              <iframe
                src={actualVideoUrl}
                title="Ingested YouTube Video"
                className="w-full h-full max-h-[340px] rounded-lg"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                referrerPolicy="strict-origin-when-cross-origin"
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
                    referrerPolicy="strict-origin-when-cross-origin"
                    allowFullScreen
                  />
                ) : previewExpired ? (
                  <ExpiredVideoPreview
                    poster={result.media_preview || result.social_context?.media_preview_url}
                    sourceUrl={rawVideoUrl || result.social_context?.post_url}
                  />
                ) : (
                  <div className="relative w-full h-full flex flex-col items-center justify-center">
                    <video
                      ref={videoPlayerRef}
                      src={activeStreamSrc || undefined}
                      controls
                      playsInline
                      preload="metadata"
                      poster={
                        result.media_preview && !result.media_preview.startsWith("data:video")
                          ? result.media_preview
                          : result.social_context?.media_preview_url
                      }
                      onError={handleForensicVideoError}
                      className="w-full h-full max-h-[340px] sm:max-h-[360px] object-contain rounded-lg focus:outline-none ring-1 ring-white/15 shadow-2xl bg-black/95"
                    >
                      Your browser does not support HTML5 video playback.
                    </video>
                    {playerStreamError && !tweetEmbedSrc && (
                      <div className="absolute inset-x-4 bottom-4 p-2 bg-rose-950/90 border border-rose-800 rounded-lg text-rose-200 text-xs text-center flex flex-col items-center gap-1.5 shadow-lg">
                        <span>The browser could not play this video stream.</span>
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
            )}
          </div>
        </div>
      )}

      {/* File facts */}
      <div className="p-4 rounded-xl bg-[#FDFBF7] dark:bg-[#151311] border border-[#E6E1DA] dark:border-[#2C2824] space-y-3">
        <div className="flex items-center gap-2 text-[#2D2A26] dark:text-[#EDE8E1]">
          <FileText className="w-4 h-4 text-[#3E664C] dark:text-emerald-400" />
          <span className="font-semibold uppercase tracking-wider text-[11px]">File Facts</span>
        </div>

        {anyFileFactMeasured && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
          {fileFacts.map((fact) => (
            <div key={fact.label} className={fact.mono ? "col-span-2 md:col-span-4 min-w-0" : "min-w-0"}>
              <span className="text-[#7D756D] dark:text-neutral-400 block text-[10px]">{fact.label}</span>
              <span
                className={`block ${fact.mono ? "font-mono text-[11px] break-all" : "font-mono truncate"} ${
                  fact.value === NOT_MEASURED || fact.value === NOT_IN_FILE
                    ? "text-[#A8A095] dark:text-neutral-500"
                    : "text-[#2D2A26] dark:text-[#EDE8E1]"
                }`}
                title={fact.value}
              >
                {fact.value}
              </span>
            </div>
          ))}
        </div>
        )}

        <p className="text-[11px] text-[#7D756D] dark:text-neutral-400 leading-relaxed">{fileFactsSource}</p>
        {!isVideo && (
          <p className="text-[11px] text-[#7D756D] dark:text-neutral-400 leading-relaxed">
            Not checked by this app: C2PA content credentials, perceptual hash, error-level analysis.
          </p>
        )}
        {isVideo && (
          <p className="text-[11px] text-[#7D756D] dark:text-neutral-400 leading-relaxed">
            {result.video_speech?.transcript
              ? "Speech transcript: a machine transcript of the video's speech is under \u201CClaims made in the video\u201D. "
              : "Speech transcript: made only for a social post's linked video of up to 5 minutes, and not for this one. "}
            Not produced by this app: audio waveform analysis, lip-sync analysis, C2PA content credentials.
          </p>
        )}
      </div>

      {/* Sensor readings (Sightengine & Resemble AI) */}
      {sensors && (
        <div className="p-4 rounded-xl bg-[#FDFBF7] dark:bg-[#151311] border border-[#E6E1DA] dark:border-[#2C2824] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[#2D2A26] dark:text-[#EDE8E1]">
              <Cpu className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span className="font-semibold uppercase tracking-wider text-[11px]">
                Sensor Readings (Sightengine{isVideo ? " & Resemble AI" : ""})
              </span>
            </div>
            <span
              className={`text-[10px] font-mono px-2 py-0.5 rounded border ${
                anySensorMeasured
                  ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800"
                  : "bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700"
              }`}
            >
              {anySensorMeasured ? "Measured" : "No sensor ran"}
            </span>
          </div>

          <div className={`grid grid-cols-1 sm:grid-cols-2 ${isVideo ? "lg:grid-cols-3" : ""} gap-3 text-xs`}>
            <SensorScore
              icon={<Scan className="w-3 h-3 text-sky-500" />}
              label="Sightengine AI-generated"
              score={aiScore}
              missing={unmeasuredVisualScore(visualStatus)}
              status={visualScoreStatus("AI-generation", aiScore)}
            />
            <SensorScore
              icon={<Activity className="w-3 h-3 text-purple-500" />}
              label="Sightengine deepfake"
              score={deepfakeScore}
              missing={unmeasuredVisualScore(visualStatus)}
              status={visualScoreStatus("deepfake", deepfakeScore)}
            />
            {isVideo && (
              <SensorScore
                icon={<Mic className="w-3 h-3 text-emerald-500" />}
                label="Resemble AI synthetic voice"
                score={voiceScore}
                status={sensors.acoustic_analysis?.voice_clone_likelihood || sensors.voice_clone_likelihood}
              />
            )}
          </div>

          {/* Why Sightengine has no reading, when it has none */}
          {!visualChecked && visualDetails && (
            <p className="text-[11px] text-[#2D2A26] dark:text-[#EDE8E1] leading-relaxed">
              <span className="font-semibold">Sightengine: not checked.</span> {visualDetails}
            </p>
          )}
          {((visualChecked && visualDetails) || acousticDetails) && (
            <p className="text-[11px] font-mono text-[#7D756D] dark:text-neutral-400 leading-relaxed">
              {[visualChecked ? visualDetails : null, acousticDetails].filter(Boolean).join(" | ")}
            </p>
          )}

          {visualChecked && (
            <p className="text-[11px] text-[#2D2A26] dark:text-[#EDE8E1] leading-relaxed flex items-start gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
              <span>{DETECTOR_CAVEAT}</span>
            </p>
          )}
          {!isVideo && lacksCameraMetadata(imgMeta) && (
            <p id="no-camera-metadata-hint" className="text-[11px] text-[#2D2A26] dark:text-[#EDE8E1] leading-relaxed flex items-start gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
              <span>{NO_CAMERA_METADATA_HINT}</span>
            </p>
          )}
          {sightengineUsage && (
            <p className="text-[11px] font-mono text-[#7D756D] dark:text-neutral-400">
              Sightengine operations used for this request: {sightengineUsage}
            </p>
          )}

          {/* Sampled frames with their real per-frame scores */}
          {temporalFrames.length > 0 && (
            <div className="pt-3 border-t border-[#E6E1DA] dark:border-[#2C2824] space-y-2">
              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-1.5 font-medium text-[#2D2A26] dark:text-[#EDE8E1]">
                  <Clock className="w-3.5 h-3.5 text-sky-500" />
                  <span className="font-mono text-[11px] font-semibold uppercase tracking-wider">
                    Sampled Frames
                  </span>
                </div>
                {mixedFrames ? (
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 flex items-center gap-1">
                    <AlertTriangle className="w-3 h-3 text-rose-500" /> Mixed high and low AI scores across frames
                  </span>
                ) : (
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800">
                    {temporalFrames.length} frame{temporalFrames.length === 1 ? "" : "s"} scored
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {temporalFrames.map((frame, idx) => {
                  const isHighAi = frame.ai_generated >= SIGNAL_HIGH;
                  const isModerateAi = frame.ai_generated >= SIGNAL_MEDIUM && frame.ai_generated < SIGNAL_HIGH;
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
                      title={`Seek video to ${frame.timestamp}`}
                    >
                      <div className="flex items-center justify-between text-[11px] font-mono mb-1">
                        <span className="font-semibold text-[#2D2A26] dark:text-[#EDE8E1]">
                          {frame.timestamp}
                        </span>
                        <span
                          className={`px-1.5 py-0.2 rounded text-[10px] font-bold ${
                            isHighAi
                              ? "bg-rose-500 text-white"
                              : isModerateAi
                              ? "bg-amber-500 text-white"
                              : "bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300"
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
                        <span>
                          {typeof frame.deepfake === "number" ? `Deepfake ${frame.deepfake}%` : "Deepfake not measured"}
                        </span>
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
    </div>
  );
};

function SensorScore({
  icon,
  label,
  score,
  missing = NOT_MEASURED,
  status,
}: {
  icon: React.ReactNode;
  label: string;
  score: number | null;
  // Shown in place of a score that does not exist
  missing?: string;
  status?: string;
}) {
  const measured = typeof score === "number";
  return (
    <div className="p-3 rounded-lg bg-white dark:bg-[#1E1B18] border border-[#E6E1DA] dark:border-[#2C2824] space-y-1">
      <div className="flex items-center justify-between text-[10px] font-mono text-[#7D756D] dark:text-neutral-400">
        <span className="flex items-center gap-1">
          {icon} {label}
        </span>
        <span
          className={`font-bold ${
            measured ? "text-[#2D2A26] dark:text-[#EDE8E1]" : "text-[#A8A095] dark:text-neutral-500"
          }`}
        >
          {measured ? `${score}%` : missing}
        </span>
      </div>
      {measured && (
        <div className="h-1.5 w-full bg-[#F4F1EC] dark:bg-neutral-800 rounded-full overflow-hidden">
          <div
            className={`h-full rounded-full transition-all ${
              score >= SIGNAL_HIGH ? "bg-rose-500" : score >= SIGNAL_MEDIUM ? "bg-amber-500" : "bg-neutral-400"
            }`}
            style={{ width: `${Math.min(100, Math.max(0, score))}%` }}
          />
        </div>
      )}
      {status && <div className="text-[10px] text-[#7D756D] dark:text-neutral-400">{status}</div>}
    </div>
  );
}
