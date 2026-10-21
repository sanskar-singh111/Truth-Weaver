// Where and how frames are cut from a video file: the frames at a video's claims, and the
// frames sampled across it (see cutFramesFromFile in server.ts).
//
// On a server with a tenth of a CPU the cost is the CPU time, not the wall time. Measured on
// an 84 s 720x1280 H.264 phone video with one ffmpeg thread, 8 frames: cut in the middle of
// their lines, 1.11 CPU-s as 8 runs and 1.26 as one run (each frame decodes from the keyframe
// before it); cut at keyframes, 0.38 as 8 runs and 0.21 as one run. So a frame is cut at a
// keyframe inside its span (a claim's line, a slice of the video) when there is one, and the
// frames go into as few ffmpeg runs as memory allows.

import type { Setting } from "./memorySettings";
import { VIDEO_CLAIMS_MAX } from "./videoSpeech";

// CLAIM_FRAME_LIMIT: frames are cut, and the screen read, at this many of a video's most
// important claims. Unset: 5. 0 cuts none.
export const DEFAULT_CLAIM_FRAME_LIMIT = 5;
export function readClaimFrameLimit(raw: string | undefined): Setting<number> {
  const text = (raw ?? "").trim();
  if (!text) return { value: DEFAULT_CLAIM_FRAME_LIMIT, warning: null };
  const n = Number(text);
  if (Number.isInteger(n) && n >= 0 && n <= VIDEO_CLAIMS_MAX) return { value: n, warning: null };
  return {
    value: DEFAULT_CLAIM_FRAME_LIMIT,
    warning: `CLAIM_FRAME_LIMIT is set to a value that is not a whole number from 0 to ${VIDEO_CLAIMS_MAX}; using ${DEFAULT_CLAIM_FRAME_LIMIT}.`,
  };
}

// The video's keyframe times (seconds, in order) and frame size, from ffprobe's compact listing
// of the first video stream and its packets (-show_entries stream=width,height:packet=pts_time,flags)
export interface VideoLayout {
  keyframes: number[];
  width: number | null;
  height: number | null;
}
export function readVideoLayout(compact: string): VideoLayout {
  const keyframes: number[] = [];
  let width: number | null = null;
  let height: number | null = null;
  for (const line of compact.split("\n")) {
    if (line.startsWith("packet|")) {
      const pts = Number(/\|pts_time=([^|]*)/.exec(line)?.[1]);
      if (/\|flags=K/.test(line) && Number.isFinite(pts) && pts >= 0) keyframes.push(pts);
    } else if (line.startsWith("stream|")) {
      const w = Number(/\|width=(\d+)/.exec(line)?.[1]);
      const h = Number(/\|height=(\d+)/.exec(line)?.[1]);
      if (w > 0 && h > 0) [width, height] = [w, h];
    }
  }
  return { keyframes: [...new Set(keyframes)].sort((a, b) => a - b), width, height };
}

/**
 * Where to cut a frame for a span of the video (a claim's transcript line, or one slice of the
 * video): the keyframe inside it nearest its middle, else the middle itself, kept inside the video (a frame cannot be cut at or
 * past its end), to a tenth of a second. `keyframe` is the keyframe's exact time, to seek to,
 * or null when the frame is cut at the middle.
 */
export function frameTimeIn(
  claim: { start: number; end: number },
  videoSeconds: number | null,
  keyframes: number[] = []
): { seconds: number; keyframe: number | null } {
  const middle = (claim.start + claim.end) / 2;
  const last = videoSeconds !== null ? Math.max(0, videoSeconds - 0.5) : Infinity;
  let keyframe: number | null = null;
  for (const k of keyframes) {
    if (k < claim.start || k > claim.end || k > last) continue;
    if (keyframe === null || Math.abs(k - middle) < Math.abs(keyframe - middle)) keyframe = k;
  }
  const at = keyframe ?? Math.min(Math.max(0, middle), last === Infinity ? middle : last);
  return { seconds: Number(at.toFixed(1)), keyframe };
}

// Most decoded pixels one ffmpeg run may hold at once, in megapixels. Each input of a run keeps
// its own decoder: one run's peak memory, one ffmpeg thread, was 40 MB for one 720x1280 input
// and 133 MB for eight; 39 MB for one 1920x1080 input and 130 MB for five; 102 MB for one
// 3840x2160 input and 387 MB for five. 10 keeps a run near 135 MB.
export const FRAME_RUN_MEGAPIXELS = 10;

// How many frames one ffmpeg run cuts for a video of this size: one when the size is unknown
export function framesPerRun(width: number | null, height: number | null): number {
  if (!width || !height) return 1;
  return Math.max(1, Math.floor(FRAME_RUN_MEGAPIXELS / ((width * height) / 1_000_000)));
}

// `items` in runs of at most `size`, in order
export function inRuns<T>(items: T[], size: number): T[][] {
  const runs: T[][] = [];
  for (let i = 0; i < items.length; i += Math.max(1, size)) runs.push(items.slice(i, i + Math.max(1, size)));
  return runs;
}

/**
 * The arguments of one ffmpeg run that cuts one JPEG per cut, each from its own input of the
 * same file (only errors are written, so a failure's message is ffmpeg's own): an input seeks straight to its time, and one at a keyframe takes the first frame
 * it decodes there (a hair past the keyframe, so rounding never seeks to the one before).
 */
export function frameRunArgs(
  file: string,
  cuts: Array<{ seconds: number; keyframe: number | null; out: string }>,
  inputArgs: string[],
  threadArgs: string[]
): string[] {
  const inputs = cuts.flatMap((cut) => [
    ...inputArgs,
    ...(cut.keyframe !== null ? ["-noaccurate_seek", "-ss", (cut.keyframe + 0.001).toFixed(3)] : ["-ss", String(cut.seconds)]),
    ...threadArgs,
    "-i", file,
  ]);
  const outputs = cuts.flatMap((cut, i) => ["-map", `${i}:v:0`, "-frames:v", "1", "-q:v", "2", "-y", cut.out]);
  return ["-v", "error", ...inputs, ...outputs];
}

// A whole JPEG: big enough to show something, and ending with its end marker (a run stopped
// at the time limit can leave a file half written)
export function isWholeJpeg(buffer: Buffer | null): buffer is Buffer {
  return Boolean(buffer && buffer.length > 1000 && buffer[buffer.length - 2] === 0xff && buffer[buffer.length - 1] === 0xd9);
}

/**
 * The spans a video's sampled frames are cut in: `count` equal slices of it, one frame each
 * (see frameTimeIn), so each frame stays in its own part of the video.
 */
export function videoSlices(durationSeconds: number, count: number): Array<{ start: number; end: number }> {
  return Array.from({ length: Math.max(0, count) }, (_, i) => ({ start: (durationSeconds * i) / count, end: (durationSeconds * (i + 1)) / count }));
}
