// The server's media proxy (/api/stream-proxy) serves only links it signed, and each expires
// after a few hours. A result reopened from the history may hold an expired link, or an
// unsigned one saved by an older build; neither will play.
export function isExpiredProxyLink(url?: string | null): boolean {
  if (!url || !url.includes("/stream-proxy")) return false;
  try {
    const params = new URL(url, window.location.origin).searchParams;
    const exp = Number(params.get("exp"));
    if (!params.get("sig") || !Number.isFinite(exp) || exp <= 0) return true;
    return exp * 1000 <= Date.now();
  } catch {
    return true;
  }
}

// The only host a video may be played from straight from its source (see "Play from X" in
// ExpiredVideoPreview); the production Content-Security-Policy's media-src allows the same one
export const DIRECT_VIDEO_HOST = "video.twimg.com";

/** The URL when it is an https link on DIRECT_VIDEO_HOST (an X post's MP4), else null */
export function directXVideoUrl(url?: string | null): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && parsed.hostname === DIRECT_VIDEO_HOST && !parsed.port ? parsed.toString() : null;
  } catch {
    return null;
  }
}
