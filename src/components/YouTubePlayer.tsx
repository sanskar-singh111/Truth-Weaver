import React, { useState } from "react";
import { Play } from "lucide-react";
import { youTubeNoCookieEmbed, youTubeThumbnail } from "../lib/youTube";

/**
 * A YouTube video, thumbnail first: the video's own public thumbnail (from YouTube's image host)
 * with a Play button. Nothing else loads from YouTube until Play is pressed; the player then
 * loads from youtube-nocookie.com, YouTube's privacy-enhanced embed.
 */
export const YouTubePlayer: React.FC<{ videoId: string; title?: string | null; className?: string }> = ({ videoId, title, className = "" }) => {
  const [playing, setPlaying] = useState(false);
  const name = title?.trim() || "the YouTube video";
  return (
    <figure className={`space-y-1 ${className}`}>
      <div className="relative w-full aspect-video rounded-lg overflow-hidden border border-[#E6E1DA] dark:border-[#2C2824] bg-black">
        {playing ? (
          <iframe
            src={youTubeNoCookieEmbed(videoId)}
            title={`YouTube player: ${name}`}
            className="absolute inset-0 w-full h-full border-0"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
          />
        ) : (
          <button
            type="button"
            onClick={() => setPlaying(true)}
            className="group absolute inset-0 w-full h-full cursor-pointer focus:outline-2 focus:outline-offset-2 focus:outline-[#3E664C] dark:focus:outline-emerald-400"
            aria-label={`Play ${name} (loads YouTube's player)`}
          >
            <img
              src={youTubeThumbnail(videoId)}
              alt={`Thumbnail of ${name}`}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover"
            />
            <span className="absolute inset-0 flex items-center justify-center">
              <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md bg-black/75 group-hover:bg-black/90 text-white text-xs font-semibold">
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                Play
              </span>
            </span>
          </button>
        )}
      </div>
      <figcaption className="text-[10px] leading-tight text-[#7D756D] dark:text-neutral-400">
        {playing ? "Playing from youtube-nocookie.com." : "Thumbnail from YouTube. The player loads from youtube-nocookie.com only when you press Play."}
      </figcaption>
    </figure>
  );
};
