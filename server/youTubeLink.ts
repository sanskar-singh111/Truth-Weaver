// A YouTube link is not downloaded here: its address is a web page, not a video file, so
// ffprobe and the frame cuts have nothing to read. The video's public thumbnail stands in for
// its picture (the visual notes, Sightengine and Google Lens), and the report says plainly
// that the speech was not checked.

// What the report says about a YouTube video's speech and audio
export const YOUTUBE_SPEECH_NOT_CHECKED = "YouTube videos aren't downloaded here; upload the video file to check its speech.";

const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;

/** True for a YouTube video's own public thumbnail address (https://i.ytimg.com/vi/<id>/<name>.jpg) */
export function isYouTubeThumbnailUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    const parts = parsed.pathname.split("/");
    return (
      parsed.protocol === "https:" &&
      parsed.hostname === "i.ytimg.com" &&
      (parts[1] === "vi" || parts[1] === "vi_webp") &&
      YOUTUBE_ID.test(parts[2] ?? "") &&
      /^[a-z0-9_]+\.(jpg|webp)$/i.test(parts[3] ?? "") &&
      parts.length === 4
    );
  } catch {
    return false;
  }
}

/**
 * The thumbnail to check for a YouTube video: the one YouTube's oEmbed answer gave, when it is
 * the video's own thumbnail address, else the standard one for its ID. null without an ID.
 */
export function youTubeThumbnailUrl(videoId: string | null | undefined, oembedThumbnail: string | null | undefined): string | null {
  if (!videoId || !YOUTUBE_ID.test(videoId)) return null;
  if (oembedThumbnail && isYouTubeThumbnailUrl(oembedThumbnail) && oembedThumbnail.split("/")[4] === videoId) return oembedThumbnail;
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
}
