import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

// The report's one video player, as the parts that jump to a moment in it see it (the claim
// timeline, a claim's "Play this moment", a sampled frame). The player says whether it can seek
// now: a video element with a source the browser can play. The X post embed, an expired link,
// an upload reopened from the history (its file is gone) and an X video not yet played from X
// cannot, and the parts that need it then say so instead of offering a jump.
export interface SeekTarget {
  canSeek: boolean;
  seek: (seconds: number) => void;
}

interface VideoSeekContextValue {
  target: SeekTarget | null;
  setTarget: (target: SeekTarget | null) => void;
}

const VideoSeekContext = createContext<VideoSeekContextValue | null>(null);

export const VideoSeekProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [target, setTarget] = useState<SeekTarget | null>(null);
  const value = useMemo(() => ({ target, setTarget }), [target]);
  return <VideoSeekContext.Provider value={value}>{children}</VideoSeekContext.Provider>;
};

/** Whether the report's player can seek now, and a function that seeks it and starts it playing */
export function useVideoSeek(): { canSeek: boolean; seek: (seconds: number) => void } {
  const context = useContext(VideoSeekContext);
  const target = context?.target ?? null;
  const seek = useCallback((seconds: number) => target?.seek(seconds), [target]);
  return { canSeek: Boolean(target?.canSeek), seek };
}

/**
 * For the player: offers `seek` to the rest of the report while `canSeek` is true, and nothing
 * otherwise (so a preview that cannot seek never hides the player that can). The latest `seek`
 * is always the one called, so it may read the player's current state.
 */
export function useSeekTarget(canSeek: boolean, seek: (seconds: number) => void): void {
  const context = useContext(VideoSeekContext);
  const setTarget = context?.setTarget;
  const latest = useRef(seek);
  latest.current = seek;
  useEffect(() => {
    if (!setTarget || !canSeek) return;
    setTarget({ canSeek, seek: (seconds) => latest.current(seconds) });
    return () => setTarget(null);
  }, [setTarget, canSeek]);
}

/**
 * Seeks `video` to `seconds` and plays it, at once when its length is known and otherwise as
 * soon as it is (a video switched to or loaded just now), then brings it into view.
 */
export function seekVideoElement(video: HTMLMediaElement | null, seconds: number): void {
  if (!video) return;
  const go = () => {
    video.currentTime = Math.max(0, seconds);
    video.play().catch(() => {});
  };
  if (video.readyState >= 1) go();
  else video.addEventListener("loadedmetadata", go, { once: true });
  video.scrollIntoView({ block: "nearest" });
}
