// Reading the memory settings for ffmpeg threads and HEIC decoding. The defaults are the values
// that keep a 512 MB server alive (see "Deploy on Render" in the README); a larger server can
// lift them. A value that cannot be read falls back to the default, and `warning` says so, so a
// mistyped setting shows in the startup log instead of passing unnoticed.

export interface Setting<T> {
  value: T;
  warning: string | null;
}

// FFMPEG_THREADS: decoder threads per ffmpeg process. Unset: 1. "0" leaves the count to ffmpeg,
// which follows the machine's cores, not the container's CPU share: one 4K HEVC frame took
// 640 MB with 8 threads and 203 MB with one.
export const DEFAULT_FFMPEG_THREADS = 1;
export function readFfmpegThreads(raw: string | undefined): Setting<number> {
  const text = (raw ?? "").trim();
  if (!text) return { value: DEFAULT_FFMPEG_THREADS, warning: null };
  const n = Number(text);
  if (Number.isInteger(n) && n >= 0) return { value: n, warning: null };
  return {
    value: DEFAULT_FFMPEG_THREADS,
    warning: `FFMPEG_THREADS is set to a value that is not a whole number of 0 or more; using ${DEFAULT_FFMPEG_THREADS}.`,
  };
}

// HEIC_MAX_DECODE_MEGAPIXELS: largest HEIC image decoded to JPEG, in megapixels; 0 decodes none.
// Unset: 0, since the decoder needs about 30 MB per megapixel (12 MP took 440 MB). "any" lifts
// the limit. null means no limit.
export const DEFAULT_HEIC_MAX_DECODE_MEGAPIXELS = 0;
export function readHeicMaxDecodeMegapixels(raw: string | undefined): Setting<number | null> {
  const text = (raw ?? "").trim();
  if (!text) return { value: DEFAULT_HEIC_MAX_DECODE_MEGAPIXELS, warning: null };
  if (/^any$/i.test(text)) return { value: null, warning: null };
  const n = Number(text);
  if (Number.isFinite(n) && n >= 0) return { value: n, warning: null };
  return {
    value: DEFAULT_HEIC_MAX_DECODE_MEGAPIXELS,
    warning: `HEIC_MAX_DECODE_MEGAPIXELS is set to a value that is neither a number of 0 or more nor "any"; using ${DEFAULT_HEIC_MAX_DECODE_MEGAPIXELS}.`,
  };
}
