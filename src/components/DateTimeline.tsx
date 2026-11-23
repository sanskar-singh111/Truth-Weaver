import React from "react";
import { ExternalLink } from "lucide-react";
import { TimelineItem, dayText } from "../lib/dateTimeline";

const KIND_MARK: Record<TimelineItem["kind"], string> = {
  post: "bg-[#2D2A26] dark:bg-[#EDE8E1] border-[#2D2A26] dark:border-[#EDE8E1]",
  fact_check: "bg-amber-500 dark:bg-amber-400 border-amber-700 dark:border-amber-300",
  source: "bg-white dark:bg-[#1E1B18] border-[#7D756D] dark:border-neutral-400",
};

/** The dated items of the result, oldest first: one row each, with the day and what it is */
export const DateTimeline: React.FC<{ items: TimelineItem[] }> = ({ items }) => {
  if (items.length === 0) return null;
  return (
    <div id="date-timeline" className="p-6 rounded-xl bg-white dark:bg-[#1E1B18] border border-[#E6E1DA] dark:border-[#2C2824] shadow-xs space-y-3">
      <div className="space-y-0.5">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-[#7D756D] dark:text-[#9E9589]">Timeline</h3>
        <p className="text-[11px] leading-relaxed text-[#7D756D] dark:text-neutral-400">
          Only the dates the post, the search results and the fact-check service gave. Items without a full date are left out.
        </p>
      </div>
      <ol className="relative border-l border-[#E6E1DA] dark:border-[#2C2824] ml-1.5 space-y-3">
        {items.map((item, i) => (
          <li key={i} className="relative pl-4 text-xs">
            <span aria-hidden="true" className={`absolute -left-[5px] top-1 w-2.5 h-2.5 rounded-full border ${KIND_MARK[item.kind]}`} />
            <span className="block font-mono text-[11px] text-[#7D756D] dark:text-neutral-400">{dayText(item.day)}</span>
            <span className="block text-[#2D2A26] dark:text-[#EDE8E1] font-medium">{item.label}</span>
            {item.url && (
              <a href={item.url} target="_blank" rel="noopener noreferrer" className="block text-[#3E664C] dark:text-emerald-400 hover:underline break-words">
                {item.title || item.url}
                <ExternalLink className="w-3 h-3 inline ml-1 align-[-1px]" aria-hidden="true" />
              </a>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
};
