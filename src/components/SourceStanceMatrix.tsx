import React from "react";
import { Table, CheckCircle2, XCircle, AlertCircle, MinusCircle, ArrowUpRight } from "lucide-react";
import { VerificationResult, SourceStance } from "../types/verification";

interface SourceStanceMatrixProps {
  result: VerificationResult;
}

const STANCE_BADGES: Record<SourceStance, { label: string; icon: React.ReactNode; className: string }> = {
  supports: {
    label: "Supports",
    icon: <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />,
    className: "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800",
  },
  refutes: {
    label: "Refutes",
    icon: <XCircle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />,
    className: "bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-800",
  },
  unclear: {
    label: "Unclear",
    icon: <AlertCircle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />,
    className: "bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800",
  },
  neutral: {
    label: "Neutral",
    icon: <MinusCircle className="w-3.5 h-3.5 text-neutral-400" />,
    className: "bg-neutral-50 dark:bg-neutral-900 text-neutral-600 dark:text-neutral-400 border-neutral-200 dark:border-neutral-800",
  },
};

/**
 * Per-source stance, shown only for sources the model explicitly gave a stance to.
 * Nothing is derived from the verdict: when the model returned no stance for any
 * source, this section does not render.
 */
export const SourceStanceMatrix: React.FC<SourceStanceMatrixProps> = ({ result }) => {
  const withStance = (result.sources || []).filter(
    (s): s is typeof s & { stance: SourceStance } => Boolean(s.stance && s.stance in STANCE_BADGES)
  );

  if (withStance.length === 0) return null;

  return (
    <div
      id="section-stance-matrix"
      className="print-flow p-5 sm:p-6 rounded-xl bg-white dark:bg-[#1E1B18] border border-[#E6E1DA] dark:border-[#2C2824] shadow-xs space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#F4F1EC] dark:border-[#282420] pb-3">
        <div className="flex items-center gap-2">
          <Table className="w-4 h-4 text-[#3E664C] dark:text-emerald-400" />
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#7D756D] dark:text-[#9E9589]">
            Source Stance (Model-Assigned)
          </h3>
        </div>
        <span className="text-[11px] text-[#7D756D] dark:text-neutral-400">
          The model&apos;s reading of each source, not an independent check
        </span>
      </div>

      <div className="divide-y divide-[#F4F1EC] dark:divide-[#282420] text-xs">
        {withStance.map((source, idx) => {
          const badge = STANCE_BADGES[source.stance];
          return (
            <div key={source.id || idx} className="py-3 flex flex-col sm:flex-row sm:items-start gap-3">
              <span
                className={`shrink-0 inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border text-[11px] font-medium self-start ${badge.className}`}
              >
                {badge.icon}
                {badge.label}
              </span>

              <div className="flex-1 min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-[#2D2A26] dark:text-[#EDE8E1]">{source.publisher}</span>
                  {source.domain && (
                    <span className="font-mono text-[10px] text-[#7D756D] dark:text-neutral-400">{source.domain}</span>
                  )}
                  <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#F4F1EC] dark:bg-neutral-800 text-[#5C554E] dark:text-neutral-300">
                    {source.origin === "retrieved" ? "retrieved" : "model-cited, link not checked"}
                  </span>
                </div>
                {source.snippet && (
                  <p className="text-[#5C554E] dark:text-[#D6CEC3] leading-relaxed italic">&ldquo;{source.snippet}&rdquo;</p>
                )}
              </div>

              {source.url && (
                <a
                  href={source.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="shrink-0 text-[#3E664C] dark:text-emerald-400 font-medium text-[11px] flex items-center gap-1 hover:underline"
                >
                  Open <ArrowUpRight className="w-3 h-3" />
                </a>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
