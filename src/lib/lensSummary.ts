// The report's line on a reverse image search (server/reverseImage.ts). Google Lens's "exact"
// matches are loose (an unrelated picture can come back) and none is checked to be the same
// image, so the report gives only their count, never a match's date.

import type { ReverseImage } from "../types/verification";

export const NOT_CHECKED_SAME = "Not checked to be the same image.";

/** The line the report shows: how many similar images Lens found, or why there was no search */
export function lensSummary(lens: ReverseImage): string {
  // "no_dated_match" is how results saved before dates were left out said "found"
  if (lens.status === "found" || lens.status === "no_dated_match") {
    if (lens.matches > 0) return `${lens.matches} similar image${lens.matches === 1 ? "" : "s"} found by Google Lens. ${NOT_CHECKED_SAME}`;
    return "No similar image was found by Google Lens.";
  }
  if (lens.status === "no_matches") return "No similar image was found by Google Lens.";
  return `Not searched: ${lens.reason ?? "reason not recorded"}`;
}
