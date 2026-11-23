import React, { useRef, useState } from "react";
import { Film, Mic } from "lucide-react";
import { seekVideoElement, useSeekTarget } from "./VideoSeek";
import { UPLOADED_AUDIO_NOT_KEPT, UPLOADED_VIDEO_NOT_KEPT } from "../lib/mediaFacts";

/**
 * An uploaded video or audio file, played from this browser's own copy of it, above its
 * transcript. It is the report's player while it can play, so a transcript line or a claim
 * moves it to that moment. A result reopened after a reload has no copy, and says so.
 */
export const UploadedMediaPlayer: React.FC<{ kind: "video" | "audio"; src?: string | null; poster?: string | null }> = ({ kind, src, poster }) => {
  const ref = useRef<HTMLVideoElement & HTMLAudioElement>(null);
  const [failed, setFailed] = useState(false);
  useSeekTarget(Boolean(src) && !failed, (seconds) => seekVideoElement(ref.current, seconds));
  const Icon = kind === "video" ? Film : Mic;
  if (!src || failed) {
    return (
      <p role="status" className="flex items-start gap-1.5 text-[11px] leading-relaxed text-[#5C554E] dark:text-neutral-300">
        <Icon className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#3E664C] dark:text-emerald-400" aria-hidden="true" />
        <span>{failed ? `This browser could not play the uploaded ${kind === "video" ? "video" : "audio file"}.` : kind === "video" ? UPLOADED_VIDEO_NOT_KEPT : UPLOADED_AUDIO_NOT_KEPT}</span>
      </p>
    );
  }
  return (
    <figure className="space-y-1">
      {kind === "video" ? (
        <video
          ref={ref}
          src={src}
          poster={poster ?? undefined}
          controls
          playsInline
          preload="metadata"
          onError={() => setFailed(true)}
          className="w-full max-h-72 sm:max-h-80 object-contain rounded-lg bg-black border border-[#E6E1DA] dark:border-[#2C2824]"
        />
      ) : (
        <audio ref={ref} src={src} controls preload="metadata" onError={() => setFailed(true)} className="w-full" />
      )}
      <figcaption className="text-[10px] leading-tight text-[#7D756D] dark:text-neutral-400">
        The uploaded {kind === "video" ? "video" : "audio file"}, played from this browser&apos;s copy. Press a line&apos;s time to play from there.
      </figcaption>
    </figure>
  );
};
