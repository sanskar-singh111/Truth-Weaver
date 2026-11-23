import React, { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";

// The report's details: every part below the quick answer, in sections that start closed. One
// control opens or closes them all, and each opens on its own. A printed report opens them all
// while it prints and puts them back after, so print still holds everything.

const SECTION_ATTR = "data-report-section";

/** Which sections are open, by id, and the functions that open and close them */
export function useReportSections(ids: string[]) {
  const [open, setOpenMap] = useState<Record<string, boolean>>({});
  const setOpen = useCallback((id: string, value: boolean) => setOpenMap((prev) => (prev[id] === value ? prev : { ...prev, [id]: value })), []);
  const allOpen = ids.length > 0 && ids.every((id) => open[id]);
  const setAll = useCallback((value: boolean) => setOpenMap(Object.fromEntries(ids.map((id) => [id, value]))), [ids.join("|")]);
  return { open, setOpen, allOpen, setAll };
}

/** Opens every section while the page prints, and puts each back as it was afterwards */
export function useOpenSectionsForPrint(): void {
  useEffect(() => {
    let wasOpen: Array<[HTMLDetailsElement, boolean]> = [];
    const before = () => {
      wasOpen = [...document.querySelectorAll<HTMLDetailsElement>(`details[${SECTION_ATTR}]`)].map((d) => [d, d.open]);
      for (const [d] of wasOpen) d.open = true;
    };
    const after = () => {
      for (const [d, value] of wasOpen) d.open = value;
      wasOpen = [];
    };
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    return () => {
      window.removeEventListener("beforeprint", before);
      window.removeEventListener("afterprint", after);
    };
  }, []);
}

/** The heading above the sections, with the one control that opens or closes them all */
export const DetailsControl: React.FC<{ allOpen: boolean; onToggleAll: () => void; count: number }> = ({ allOpen, onToggleAll, count }) => (
  <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
    <div className="space-y-0.5">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-[#2D2A26] dark:text-[#EDE8E1]">Details</h3>
      <p className="text-[11px] text-[#7D756D] dark:text-neutral-400">
        {count} section{count === 1 ? "" : "s"}, closed until you open {count === 1 ? "it" : "them"}.
      </p>
    </div>
    <button
      type="button"
      onClick={onToggleAll}
      aria-expanded={allOpen}
      className="no-print inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#D9D2C8] dark:border-[#3A3530] bg-white dark:bg-[#1E1B18] text-xs font-semibold text-[#2D2A26] dark:text-[#EDE8E1] hover:border-[#3E664C] dark:hover:border-emerald-500 cursor-pointer focus:outline-2 focus:outline-offset-1 focus:outline-[#3E664C] dark:focus:outline-emerald-400"
    >
      <ChevronDown className={`w-3.5 h-3.5 transition-transform ${allOpen ? "rotate-180" : ""}`} aria-hidden="true" />
      {allOpen ? "Hide details" : "Show details"}
    </button>
  </div>
);

/** One section of the details: a title and a line on what it holds, then its content when open */
export const DetailsSection: React.FC<{
  id: string;
  title: string;
  summary?: string;
  icon?: React.ReactNode;
  open: boolean;
  onToggle: (open: boolean) => void;
  children: React.ReactNode;
}> = ({ id, title, summary, icon, open, onToggle, children }) => {
  const ref = useRef<HTMLDetailsElement>(null);
  return (
    <details
      ref={ref}
      id={id}
      {...{ [SECTION_ATTR]: "" }}
      open={open}
      onToggle={() => {
        if (ref.current) onToggle(ref.current.open);
      }}
      className="group scroll-mt-4 rounded-xl border border-[#E6E1DA] dark:border-[#2C2824] bg-[#FDFBF7] dark:bg-[#151311]"
    >
      <summary className="print-keep cursor-pointer select-none list-none [&::-webkit-details-marker]:hidden px-5 py-4 flex items-center justify-between gap-3 rounded-xl hover:bg-[#F4F1EC] dark:hover:bg-[#1E1B18] focus:outline-2 focus:outline-offset-1 focus:outline-[#3E664C] dark:focus:outline-emerald-400">
        <span className="min-w-0 flex items-start gap-2.5">
          {icon && <span className="mt-px shrink-0">{icon}</span>}
          <span className="min-w-0 space-y-0.5">
            <span className="block text-xs font-semibold uppercase tracking-wider text-[#2D2A26] dark:text-[#EDE8E1]">{title}</span>
            {summary && <span className="block text-[11px] leading-relaxed text-[#7D756D] dark:text-neutral-400">{summary}</span>}
          </span>
        </span>
        <span className="no-print shrink-0 inline-flex items-center gap-1 text-[11px] font-medium text-[#3E664C] dark:text-emerald-400">
          <span className="group-open:hidden">Show</span>
          <span className="hidden group-open:inline">Hide</span>
          <ChevronDown className="w-4 h-4 transition-transform group-open:rotate-180" aria-hidden="true" />
        </span>
      </summary>
      <div className="px-3 sm:px-5 pb-5 space-y-6">{children}</div>
    </details>
  );
};

/** Opens every closed section around `el` (and `el` itself, when it is one) so it can be seen */
export function openAround(el: Element): void {
  if (el instanceof HTMLDetailsElement) el.open = true;
  for (let d = el.parentElement?.closest("details"); d; d = d.parentElement?.closest("details")) d.open = true;
}

/** Opens a section, or the sections around an element, and brings it into view */
export function openSection(id: string, behavior: ScrollBehavior = "auto"): void {
  const el = document.getElementById(id);
  if (!el) return;
  openAround(el);
  el.scrollIntoView({ block: "start", behavior });
}
