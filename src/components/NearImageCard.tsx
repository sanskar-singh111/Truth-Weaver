import React from "react";
import { Images } from "lucide-react";
import { NearImageMatch, nearImageLine, uploadedImageThumbnail } from "../lib/imageHash";
import { checkedOnText } from "../lib/pastChecks";

const Thumb: React.FC<{ src: string | null; label: string }> = ({ src, label }) => (
  <figure className="min-w-0 space-y-1">
    {src ? (
      <img
        src={src}
        alt={label}
        className="w-full h-32 sm:h-40 object-contain rounded-lg border border-[#E6E1DA] dark:border-[#2C2824] bg-white dark:bg-[#121110]"
      />
    ) : (
      <div className="w-full h-32 sm:h-40 rounded-lg border border-dashed border-[#E6E1DA] dark:border-[#2C2824] flex items-center justify-center text-[11px] text-[#A8A095] dark:text-neutral-500 text-center px-2">
        No picture was kept
      </div>
    )}
    <figcaption className="text-[10px] text-[#7D756D] dark:text-neutral-400 truncate">{label}</figcaption>
  </figure>
);

/**
 * Points to an earlier upload in this browser's history whose image is very like this one's but
 * is not the same file, with both pictures side by side. The earlier result is not reused.
 */
export const NearImageCard: React.FC<{ match: NearImageMatch; current: Parameters<typeof uploadedImageThumbnail>[0]; onOpen: () => void }> = ({
  match,
  current,
  onOpen,
}) => {
  const on = checkedOnText(match.result);
  return (
    <div
      role="note"
      className="no-print w-full max-w-3xl mx-auto mt-6 p-3.5 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 text-xs text-[#3F2E0E] dark:text-amber-100 flex items-start gap-3 shadow-xs"
    >
      <Images className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
      <div className="flex-1 min-w-0 space-y-2.5">
        <p className="font-medium leading-snug">{nearImageLine(match)}</p>
        <div className="grid grid-cols-2 gap-3 max-w-md">
          <Thumb src={uploadedImageThumbnail(match.result)} label={on ? `Earlier upload (${on})` : "Earlier upload"} />
          <Thumb src={uploadedImageThumbnail(current)} label="This upload" />
        </div>
        <p className="text-[11px] text-amber-900/80 dark:text-amber-200/80 leading-relaxed">
          The two files differ, and their image fingerprints (made in this browser) differ by {match.distance} of 64 bits. The earlier
          result is not used: this image was checked in full below.
        </p>
        <button
          type="button"
          onClick={onOpen}
          className="text-[11px] font-medium text-amber-800 dark:text-amber-300 hover:underline cursor-pointer"
        >
          Open the earlier result
        </button>
      </div>
    </div>
  );
};
