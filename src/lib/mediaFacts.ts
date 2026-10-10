import { ImageForensics, VerificationResult, VideoForensics } from "../types/verification";

export const NOT_MEASURED = "Not measured";
// The file was read and does not hold this tag
export const NOT_IN_FILE = "Not in file";
const NOT_READ = "Could not be read";

// Shown wherever a Sightengine score is shown
export const DETECTOR_CAVEAT =
  "Automated detectors make mistakes. A high score is a signal, not proof, and a low score does not show the media is authentic.";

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
    // Presence only: the server never sends the coordinates
    { label: "GPS (EXIF)", value: tag(exif?.gps_present ? "GPS location present" : null) },
  ];
}

// A request with media and no claim text: the result is sensor readings, not a verdict
export const MEDIA_CHECK_LABEL = "Media check";
export function isMediaCheck(result?: Pick<VerificationResult, "media_check_only"> | null): boolean {
  return Boolean(result?.media_check_only);
}

// What to show where a verdict would go: "Media check" when there was no claim to verify,
// "Not checked" when no model answered, otherwise the verdict itself
export function verdictDisplayLabel(result: VerificationResult): string {
  if (isMediaCheck(result)) return MEDIA_CHECK_LABEL;
  if (result.is_fallback) return "Not checked";
  return result.data?.overall_verdict?.verdict_label || "Unverified";
}

// "40 (4 checks)", or null when no Sightengine call was counted for this request
export function sightengineUsageText(sensors?: VideoForensics | null): string | null {
  const usage = sensors?.sightengine_usage;
  if (!usage || typeof usage.checks !== "number" || usage.checks === 0) return null;
  const calls = `${usage.checks} check${usage.checks === 1 ? "" : "s"}`;
  return typeof usage.operations === "number" ? `${usage.operations} (${calls})` : `Not reported by Sightengine (${calls})`;
}
