import React from "react";
import { History } from "lucide-react";
import { PAST_CHECK_CAVEAT, PastCheckMatch, pastCheckLine } from "../lib/pastChecks";

/**
 * Points to a result in this browser's history like the one just checked. It is shown above the
 * new report and changes nothing in it.
 */
export const PastCheckCard: React.FC<{ match: PastCheckMatch; onOpen: () => void }> = ({ match, onOpen }) => (
  <div
    role="note"
    className="no-print w-full max-w-3xl mx-auto mt-6 p-3.5 rounded-xl border border-[#E6E1DA] dark:border-[#2C2824] bg-[#F4F1EC] dark:bg-[#1E1B18] text-xs text-[#2D2A26] dark:text-[#EDE8E1] flex items-start gap-3 shadow-xs"
  >
    <History className="w-4 h-4 text-[#7D756D] dark:text-neutral-400 shrink-0 mt-0.5" aria-hidden="true" />
    <div className="flex-1 min-w-0 space-y-1">
      <p className="font-medium leading-snug">{pastCheckLine(match)}</p>
      <p className="text-[11px] text-[#7D756D] dark:text-neutral-400 leading-relaxed">
        {PAST_CHECK_CAVEAT} This check was run in full and its result is below.
      </p>
      <button
        type="button"
        onClick={onOpen}
        className="text-[11px] font-medium text-[#3E664C] dark:text-emerald-400 hover:underline cursor-pointer"
      >
        Open the earlier result
      </button>
    </div>
  </div>
);
