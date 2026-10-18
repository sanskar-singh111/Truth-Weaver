// What a linked video says, and what is on screen while it says it: the rules that decide which
// videos are transcribed and how the audio is cut out of the file. server.ts does the calls.

// Longest video whose speech is checked, in seconds
export const SPEECH_MAX_VIDEO_SECONDS = 5 * 60;

// The audio codecs Groq's speech-to-text accepts in a container ffmpeg can copy them into
// without decoding, with that container's file extension. Any other codec is re-encoded.
const COPYABLE_AUDIO: Record<string, string> = {
  aac: "m4a",
  mp3: "mp3",
  opus: "ogg",
  vorbis: "ogg",
  flac: "flac",
};

/**
 * How the audio track is written for transcription: copied as it is when its codec fits a
 * container Groq accepts, else re-encoded to 16 kHz mono FLAC (Groq downsamples to 16 kHz mono
 * anyway, and FLAC needs no extra encoder library).
 */
export function audioOutputFor(codec: string | null | undefined): { extension: string; copy: boolean } {
  const known = COPYABLE_AUDIO[(codec ?? "").toLowerCase()];
  return known ? { extension: known, copy: true } : { extension: "flac", copy: false };
}

// The speech and screen check of one video, as the report gets it
export interface VideoSpeech {
  // "done": it ran to the end. "skipped": it did not apply (see reason). "failed": a step
  // failed. "timed_out": its time limit ran out; what was finished before is kept.
  status: "done" | "skipped" | "failed" | "timed_out";
  reason: string | null;
  // The video's length as read from the file or given by the post; null when not known
  video_seconds: number | null;
  // The one download of a linked video that the frames and the audio are read from
  download: { bytes: number; seconds: number } | null;
  audio: { codec: string | null; bytes: number; copied: boolean; seconds: number } | null;
  // How long the stage took, and its limit
  seconds: number | null;
  budget_seconds: number;
}

export function emptySpeech(status: VideoSpeech["status"], reason: string | null, budgetSeconds: number): VideoSpeech {
  return { status, reason, video_seconds: null, download: null, audio: null, seconds: null, budget_seconds: budgetSeconds };
}

export function formatClock(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

/**
 * Why a video's speech is not checked, or null when it is: a length over the limit or not
 * known, or no audio track (`hasAudio` null means it could not be read, which is not a reason).
 */
export function speechSkipReason(video: { durationSeconds: number | null; hasAudio: boolean | null }, maxSeconds: number = SPEECH_MAX_VIDEO_SECONDS): string | null {
  if (video.durationSeconds === null) return "The video's length could not be read, so its speech was not checked.";
  if (video.durationSeconds > maxSeconds) {
    return `The video is ${formatClock(video.durationSeconds)} long, over the ${formatClock(maxSeconds)} limit, so its speech was not checked.`;
  }
  if (video.hasAudio === false) return "The video has no audio track, so there is no speech to check.";
  return null;
}
