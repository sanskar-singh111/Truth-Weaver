import React from "react";
import { Clock, ExternalLink, VideoOff } from "lucide-react";

interface ExpiredVideoPreviewProps {
  // The video's thumbnail, when the result has one
  poster?: string | null;
  // The post or video page, to watch it at its source
  sourceUrl?: string | null;
  // "expired": the result's proxied video link has expired. "proxy_off": the server's video
  // proxy is turned off (STREAM_PROXY_DISABLED), so the video is not played in the page.
  reason?: "expired" | "proxy_off";
}

// Shown in place of the video player when the video cannot be played through this server
export const ExpiredVideoPreview: React.FC<ExpiredVideoPreviewProps> = ({ poster: given, sourceUrl, reason = "expired" }) => {
  // A preview that is itself a video or a proxy link cannot be shown as a picture
  const poster = given && !given.startsWith("data:video") && !given.includes("/stream-proxy") ? given : null;
  const proxyOff = reason === "proxy_off";
  return (
  <div className="relative w-full flex flex-col items-center justify-center gap-2 bg-black rounded-lg overflow-hidden min-h-[180px]">
    {poster && (
      <img src={poster} alt="Video thumbnail" referrerPolicy="no-referrer" className="w-full max-h-72 object-contain opacity-70" />
    )}
    <div
      className={`${poster ? "absolute inset-x-3 bottom-3" : ""} px-3 py-2 rounded-lg bg-black/80 border border-white/15 text-white/85 text-xs flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-center`}
    >
      {proxyOff ? (
        <VideoOff className="w-3.5 h-3.5 text-amber-300 shrink-0" />
      ) : (
        <Clock className="w-3.5 h-3.5 text-amber-300 shrink-0" />
      )}
      <span>
        {proxyOff
          ? "Video playback is turned off on this server. Watch it on the original post."
          : "Video preview expired. Verify the post again to play it here."}
      </span>
      {sourceUrl && (
        <a href={sourceUrl} target="_blank" rel="noopener noreferrer" className="underline inline-flex items-center gap-1 font-mono text-[11px]">
          {proxyOff ? "Open post" : "Open source"} <ExternalLink className="w-3 h-3" />
        </a>
      )}
    </div>
  </div>
  );
};
