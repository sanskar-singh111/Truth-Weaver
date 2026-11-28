// The metadata tags an uploaded video or audio file carries, as ffprobe lists them. They are
// shown in the report's file facts only: they are never given to the answering model and no
// verdict rule reads them. Tags can be changed or removed, and files saved from social media
// usually have none, so they prove nothing either way.

export interface FileTags {
  // The container's creation time, as written in the file
  creation_time: string | null;
  // The program that wrote the file ("Lavf60.16.100")
  encoder: string | null;
  // The first stream's handler name ("Core Media Video")
  handler_name: string | null;
  make: string | null;
  model: string | null;
  // Whether the file carries a location. The coordinates themselves are never sent.
  location_present: boolean;
  duration_seconds: number | null;
  video_codec: string | null;
  audio_codec: string | null;
}

const MAKE_KEYS = ["com.apple.quicktime.make", "com.android.manufacturer", "make"];
const MODEL_KEYS = ["com.apple.quicktime.model", "com.android.model", "model"];
const LOCATION_KEYS = ["com.apple.quicktime.location.iso6709", "location", "location-eng", "com.android.location"];
const MAX_TAG_CHARS = 120;

/** A tag object with lower-case keys, or an empty one */
function lowerKeys(tags: unknown): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (tags && typeof tags === "object") for (const [k, v] of Object.entries(tags)) out[k.toLowerCase()] = v;
  return out;
}

/** A tag's text: trimmed, at most MAX_TAG_CHARS, null when empty or not text */
function tagText(value: unknown): string | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const text = String(value).replace(/[\u0000-\u001f\u007f]/g, " ").trim();
  return text ? text.slice(0, MAX_TAG_CHARS) : null;
}

/**
 * The tags in ffprobe's JSON (-show_format -show_streams): the container's tags first, then each
 * stream's in order. Anything absent is null; the location is reported as present or not only.
 */
export function fileTagsFromProbe(info: any): FileTags {
  const streams: any[] = Array.isArray(info?.streams) ? info.streams : [];
  const tagSets = [lowerKeys(info?.format?.tags), ...streams.map((s) => lowerKeys(s?.tags))];
  const first = (keys: string[]): string | null => {
    for (const tags of tagSets) for (const key of keys) {
      const text = tagText(tags[key]);
      if (text) return text;
    }
    return null;
  };
  const duration = Number(info?.format?.duration);
  const video = streams.find((s) => s?.codec_type === "video" && s?.disposition?.attached_pic !== 1);
  const audio = streams.find((s) => s?.codec_type === "audio");
  return {
    creation_time: first(["creation_time", "com.apple.quicktime.creationdate", "date"]),
    encoder: first(["encoder", "com.apple.quicktime.software", "encoded_by"]),
    handler_name: first(["handler_name"]),
    make: first(MAKE_KEYS),
    model: first(MODEL_KEYS),
    location_present: first(LOCATION_KEYS) !== null,
    duration_seconds: Number.isFinite(duration) && duration > 0 ? Number(duration.toFixed(2)) : null,
    video_codec: tagText(video?.codec_name),
    audio_codec: tagText(audio?.codec_name),
  };
}
