import React, { useRef, useState } from "react";
import { Clock, ExternalLink, Play, VideoOff } from "lucide-react";
import { directXVideoUrl } from "../lib/mediaLinks";
import { seekVideoElement, useSeekTarget } from "./VideoSeek";

interface ExpiredVideoPreviewProps {
  // The video's thumbnail, when the result has one
  poster?: string | null;
  // The post or video page, to watch it at its source
  sourceUrl?: string | null;
  // "expired": the result's proxied video link has expired. "proxy_off": the server's video
  // proxy is turned off (STREAM_PROXY_DISABLED), so the video is not played through this server.
  reason?: "expired" | "proxy_off";
  // With the proxy off: the post's MP4 on X's video host, which can be played straight from X
  // once the viewer asks for it (see directXVideoUrl). Any other address is ignored.
  directVideoUrl?: string | null;
  // This is the report's video player: once the video plays from X, the rest of the report can
  // jump to a moment of it (see VideoSeek)
  seekable?: boolean;
}

// Shown in place of the video player when the video cannot be played through this server.
// With the proxy off and an X video, a "Play from X" button loads the MP4 from X's own servers
// in a video element: nothing is fetched from X until it is pressed, and the bytes never pass
// through this server. The page sends no referrer (see the Referrer-Policy in server.ts).
export const ExpiredVideoPreview: React.FC<ExpiredVideoPreviewProps> = ({ poster: given, sourceUrl, reason = "expired", directVideoUrl, seekable = false }) => {
  // A preview that is itself a video or a proxy link cannot be shown as a picture
  const poster = given && !given.startsWith("data:video") && !given.includes("/stream-proxy") ? given : null;
  const proxyOff = reason === "proxy_off";
  const fromX = proxyOff ? directXVideoUrl(directVideoUrl) : null;
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  // Only after the viewer pressed "Play from X": a jump never loads the video from X by itself
  useSeekTarget(seekable && Boolean(fromX) && playing && !failed, (seconds) => seekVideoElement(videoRef.current, seconds));

  const postLink = sourceUrl && (
    <a href={sourceUrl} target="_blank" rel="noopener noreferrer" className="underline inline-flex items-center gap-1 font-mono text-[11px]">
      {proxyOff ? "Open post" : "Open source"} <ExternalLink className="w-3 h-3" />
    </a>
  );

  if (fromX && playing) {
    return (
      <div className="w-full flex flex-col gap-2 bg-black rounded-lg overflow-hidden">
        {failed ? (
          <div className="min-h-[120px] px-3 py-2 text-white/85 text-xs flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-center">
            <VideoOff className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <span>The video did not load from X.</span>
            {postLink}
          </div>
        ) : (
          <>
            <video
              ref={videoRef}
              src={fromX}
              controls
              autoPlay
              playsInline
              preload="metadata"
              poster={poster ?? undefined}
              onError={() => setFailed(true)}
              className="w-full max-h-72 sm:max-h-80 object-contain mx-auto bg-black"
            >
              Your browser does not support HTML5 video playback.
            </video>
            <div className="px-3 pb-2 text-white/70 text-[11px] flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-center">
              <span>Playing from X&apos;s servers.</span>
              {postLink}
            </div>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="relative w-full flex flex-col items-center justify-center gap-2 bg-black rounded-lg overflow-hidden min-h-[180px]">
      {poster && (
        <img src={poster} alt="Video thumbnail" referrerPolicy="no-referrer" className="w-full max-h-72 object-contain opacity-70" />
      )}
      {fromX && (
        <button
          type="button"
          onClick={() => setPlaying(true)}
          className={`${poster ? "absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2" : ""} inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/95 text-[#1A1815] text-sm font-semibold shadow-lg hover:bg-white cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400`}
        >
          <Play className="w-4 h-4 fill-current" /> Play from X
        </button>
      )}
      <div
        className={`${poster ? "absolute inset-x-3 bottom-3" : ""} px-3 py-2 rounded-lg bg-black/80 border border-white/15 text-white/85 text-xs flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-center`}
      >
        {proxyOff ? <VideoOff className="w-3.5 h-3.5 text-amber-300 shrink-0" /> : <Clock className="w-3.5 h-3.5 text-amber-300 shrink-0" />}
        <span>
          {fromX
            ? "This server does not relay the video. Pressing Play loads it from X's servers."
            : proxyOff
            ? "Video playback is turned off on this server. Watch it on the original post."
            : "Video preview expired. Verify the post again to play it here."}
        </span>
        {postLink}
      </div>
    </div>
  );
};
