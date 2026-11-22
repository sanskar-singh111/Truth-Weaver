// The report's line on a reverse image search (server/reverseImage.ts). Google Lens lists images
// that look similar, so their count is never called exact matches, and a match's date is shown
// only for one the server checked to be the post's own picture.

import type { ReverseImage } from "../types/verification";

export const NONE_CHECKED_SAME = "None was checked to be the same image.";

export interface LensSummary {
  // "N similar images found by Google Lens.", or why there was no search
  count: string;
  // The earliest dated match checked to be the same image, shown with its date; null when none
  earliest: NonNullable<ReverseImage["earliest"]> | null;
  // Shown instead of a date when no match was checked to be the same image
  noSameImage: string | null;
}

export function lensSummary(lens: ReverseImage): LensSummary {
  if (lens.status !== "found" && lens.status !== "no_dated_match" && lens.status !== "no_matches") {
    return { count: `Not searched: ${lens.reason ?? "reason not recorded"}`, earliest: null, noSameImage: null };
  }
  if (lens.status === "no_matches" || lens.matches === 0) return { count: "No similar image was found by Google Lens.", earliest: null, noSameImage: null };
  const count = `${lens.matches} similar image${lens.matches === 1 ? "" : "s"} found by Google Lens.`;
  // A result saved before the check gives an earliest match no one compared with the post's picture
  const earliest = lens.earliest && lens.earliest.same_image === true ? lens.earliest : null;
  if (earliest) return { count, earliest, noSameImage: null };
  const someSame = (lens.same_image_found ?? 0) > 0;
  return { count, earliest: null, noSameImage: someSame ? "None of the matches checked to be the same image has a date." : NONE_CHECKED_SAME };
}
