import { AudioFileFacts, FileTags, ImageForensics, VerificationResult, VideoForensics } from "../types/verification";

export const NOT_MEASURED = "Not measured";
// The file was read and does not hold this tag
export const NOT_IN_FILE = "Not in file";
const NOT_READ = "Could not be read";

// Shown wherever a Sightengine score is shown
export const DETECTOR_CAVEAT =
  "Automated detectors make mistakes. A high score is a signal, not proof, and a low score does not show the media is authentic.";

// Shown beside the Sightengine scores of an image whose file carries no camera make or model
export const NO_CAMERA_METADATA_HINT =
  "No camera metadata found. This image may have been resized, edited or re-shared, and AI detectors are less reliable on such images and on photos of screens.";

// True only when the file's EXIF was actually read and holds neither a camera make nor a
// model. A linked image (nothing read) or a file that could not be parsed gives false.
export function lacksCameraMetadata(meta?: ImageForensics | null): boolean {
  const exif = meta?.exif;
  return Boolean(exif && exif.status === "read" && !exif.camera_make && !exif.camera_model);
}

/**
 * Dimensions and EXIF rows for an image, from what the server read out of the uploaded file.
 * A linked image was never downloaded, so every row is "Not measured".
 */
export function imageMetadataFacts(meta?: ImageForensics | null): Array<{ label: string; value: string }> {
  const exif = meta?.exif;
  const tag = (value?: string | null) => (!exif ? NOT_MEASURED : exif.status === "error" ? NOT_READ : value || NOT_IN_FILE);
  const dims = meta?.dimensions;
  return [
    {
      label: "Dimensions",
      value: dims ? (typeof dims === "string" ? dims : `${dims.width} x ${dims.height} px`) : NOT_MEASURED,
    },
    { label: "Camera make (EXIF)", value: tag(exif?.camera_make) },
    { label: "Camera model (EXIF)", value: tag(exif?.camera_model) },
    { label: "Date taken (EXIF)", value: tag(exif?.date_taken) },
    // Absent in results saved before the server read it
    { label: "Software (EXIF)", value: exif && exif.status === "read" && exif.software === undefined ? NOT_MEASURED : tag(exif?.software) },
    // Presence only: the server never sends the coordinates
    { label: "GPS (EXIF)", value: tag(exif?.gps_present ? "GPS location present" : null) },
  ];
}

/** What the result's media is called: "audio file", "video" or "image" */
export function uploadKindNoun(result: Pick<VerificationResult, "is_audio" | "is_video">): string {
  return result.is_audio ? "audio file" : result.is_video ? "video" : "image";
}

/** An uploaded audio file's facts, each "Not measured" when it was not read */
export function audioFileFacts(audio?: AudioFileFacts | null): Array<{ label: string; value: string }> {
  return [
    { label: "Duration", value: typeof audio?.duration_seconds === "number" ? `${audio.duration_seconds}s` : NOT_MEASURED },
    { label: "Audio codec", value: audio?.codec || NOT_MEASURED },
  ];
}

// Shown under an uploaded video's or audio file's metadata tags
export const FILE_TAGS_NOTE =
  "Metadata can be changed or removed, and files downloaded from social media usually lose it. It is not proof either way.";

/**
 * An uploaded video's or audio file's metadata tags as ffprobe read them, each "Not in file" when
 * the file has none; an empty list when they were not read (no upload, no ffprobe, older result).
 * The location is shown as present or not, never as coordinates.
 */
export function fileTagFacts(tags?: FileTags | null): Array<{ label: string; value: string }> {
  if (!tags) return [];
  const codecs = [tags.video_codec && `video ${tags.video_codec}`, tags.audio_codec && `audio ${tags.audio_codec}`].filter(Boolean).join(", ");
  return [
    { label: "Created (tag)", value: tags.creation_time || NOT_IN_FILE },
    { label: "Encoder (tag)", value: tags.encoder || NOT_IN_FILE },
    { label: "Handler (tag)", value: tags.handler_name || NOT_IN_FILE },
    { label: "Make (tag)", value: tags.make || NOT_IN_FILE },
    { label: "Model (tag)", value: tags.model || NOT_IN_FILE },
    { label: "Location (tag)", value: tags.location_present ? "Location present" : NOT_IN_FILE },
    { label: "Duration", value: typeof tags.duration_seconds === "number" ? `${tags.duration_seconds}s` : NOT_IN_FILE },
    { label: "Codecs", value: codecs || NOT_IN_FILE },
  ];
}

// A request with media and no claim text: the result is sensor readings, not a verdict
export const MEDIA_CHECK_LABEL = "Media check";
export function isMediaCheck(result?: Pick<VerificationResult, "media_check_only"> | null): boolean {
  return Boolean(result?.media_check_only);
}

// What to show where a verdict would go: "Media check" when there was no claim to verify,
// "Not checked" when no model answered, otherwise the verdict itself
// The label of a result whose linked post could not be read
export const POST_NOT_READ_LABEL = "Post not read";

export function verdictDisplayLabel(result: VerificationResult): string {
  if (isMediaCheck(result)) return MEDIA_CHECK_LABEL;
  if (result.is_fallback && result.fallback_reason === "post_unavailable") return POST_NOT_READ_LABEL;
  if (result.is_fallback) return "Not checked";
  return result.data?.overall_verdict?.verdict_label || "Unverified";
}

// Shown wherever an Opinion verdict is shown
export const OPINION_NOTE = "This is a view, not a factual claim, so it is not rated true or false.";

/**
 * The badge and line over a submitted text with nothing highlighted. Only a Supported verdict
 * means the text was found accurate, and a media check (a file sent with no claim) rated
 * nothing, so it never says what the text was "rated".
 */
export function noFlagText(result: Pick<VerificationResult, "is_fallback" | "media_check_only" | "data">): { badge: string; summary: string } {
  if (result.is_fallback) return { badge: "Not checked", summary: "No model checked this text, so nothing is highlighted." };
  if (isMediaCheck(result)) return { badge: MEDIA_CHECK_LABEL, summary: "No claim was sent with the file, so nothing was rated and nothing is highlighted." };
  const label = result.data?.overall_verdict?.verdict_label;
  if (label === "Supported") return { badge: "Accurate", summary: "Rated Supported. No statement was flagged as false." };
  if (label === "Opinion") return { badge: "Opinion", summary: `${OPINION_NOTE} Nothing is highlighted.` };
  return { badge: "No specific false statement identified", summary: `Rated ${label || "Unverified"} overall. No specific statement was flagged as false, so nothing is highlighted.` };
}

// Verdicts that the model's confidence score is not shown beside. Next to "Opinion" or
// "Unverified" a percentage reads as how true the claim is, which is exactly what was not
// rated. The score itself is still listed with the model's other scores.
const NO_HEADLINE_CONFIDENCE = ["Opinion", "Unverified"];

// The model's confidence as shown beside the verdict, or null when it is not shown there:
// no model answered, there was no claim, the server changed the verdict (the score was for
// the model's original answer), or the verdict is one of NO_HEADLINE_CONFIDENCE.
export function headlineConfidence(result: VerificationResult): number | null {
  if (result.is_fallback || isMediaCheck(result) || result.verdict_adjustment) return null;
  if (NO_HEADLINE_CONFIDENCE.includes(result.data?.overall_verdict?.verdict_label)) return null;
  const confidence = result.data?.scores?.overall_confidence_percent;
  return typeof confidence === "number" ? confidence : null;
}

// An Opinion verdict returned by a model. The model's scores are not shown for it at all:
// "Claim Support 50%" beside an opinion reads as a rating of the opinion.
export function isOpinionResult(result: VerificationResult): boolean {
  return !result.is_fallback && !isMediaCheck(result) && result.data?.overall_verdict?.verdict_label === "Opinion";
}

// Whether the claim card leaves out its confidence field: for Opinion and Unverified, the
// same verdicts the headline shows no confidence beside. A downgraded verdict keeps the
// field, which then points to the downgrade notice.
export function hidesClaimConfidence(result: VerificationResult): boolean {
  return !result.verdict_adjustment && NO_HEADLINE_CONFIDENCE.includes(result.data?.overall_verdict?.verdict_label);
}

// "40 (4 checks)", or null when no Sightengine call was counted for this request
export function sightengineUsageText(sensors?: VideoForensics | null): string | null {
  const usage = sensors?.sightengine_usage;
  if (!usage || typeof usage.checks !== "number" || usage.checks === 0) return null;
  const calls = `${usage.checks} check${usage.checks === 1 ? "" : "s"}`;
  return typeof usage.operations === "number" ? `${usage.operations} (${calls})` : `Not reported by Sightengine (${calls})`;
}

/** What the claims were found in (VideoSpeech "from"): "video", "audio file" or "image" */
export function claimMediaNoun(from: "video" | "audio" | "image" | null | undefined): string {
  return from === "audio" ? "audio file" : from === "image" ? "image" : "video";
}

// What a line read in an uploaded image is (server/imageText.ts names the same roles)
const IMAGE_TEXT_ROLE_LABEL: Record<string, string> = {
  post_author: "post's author",
  post_text: "post's text",
  post_date: "post's date",
  fact_check_publisher: "fact-checker",
  fact_check_claim: "claim the fact-check rates",
  fact_check_rating: "fact-check rating",
  headline: "headline",
  outlet: "outlet or site",
  date: "date",
  caption: "caption",
  other: "other text",
};

/** A line read in an image, named by its role: "post's text" */
export function imageLineRole(role: string | undefined): string {
  return IMAGE_TEXT_ROLE_LABEL[role ?? "other"] ?? IMAGE_TEXT_ROLE_LABEL.other;
}

/** The line under the verdict when it rates the claims made in the media, not the post itself */
export function claimsBasisNote(from: "video" | "audio" | "image" | null | undefined): string {
  return `Rated on the claims made in the ${claimMediaNoun(from)}`;
}

// Shown where an uploaded video's player was: it plays from this browser's own copy of the file,
// which the server does not send back and a reload or a saved result does not keep
export const UPLOADED_VIDEO_NOT_KEPT = "The uploaded video is not kept: it plays only until the page is reloaded. To play it again, upload the file again.";
export const UPLOADED_AUDIO_NOT_KEPT = "The uploaded audio file is not kept: it plays only until the page is reloaded. To play it again, upload the file again.";

/**
 * The end of the sentence on an uploaded image's notes, after "Notes by <model> from the
 * uploaded image, ": how many lines of text were read, and whether the claims below were
 * picked from them. It never says claims were picked when none were.
 */
export function imageTextNote(lines: number, speech?: { claims: unknown[]; claim_picker: string | null } | null): string {
  if (lines === 0) return "and no text could be read in it.";
  const text = `with ${lines} line${lines === 1 ? "" : "s"} of its text`;
  if (!speech || speech.claims.length === 0) return `${text}. No claims were picked from it: the reason is under \u201CClaims made in the image\u201D.`;
  if (!speech.claim_picker) return `${text}. No model picked claims from it: only who says what in it is checked below.`;
  return `${text}, which the claims below were picked from.`;
}
