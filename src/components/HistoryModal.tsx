import React, { useState } from "react";
import { X, Search, Clock, Trash2, ArrowUpRight, ShieldCheck, ShieldAlert, AlertTriangle, HelpCircle } from "lucide-react";
import { VerificationResult, VerdictType } from "../types/verification";
import { MEDIA_CHECK_LABEL, isMediaCheck } from "../lib/mediaFacts";

interface HistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  history: VerificationResult[];
  onSelectResult: (res: VerificationResult) => void;
  onClearHistory: () => void;
}

export const HistoryModal: React.FC<HistoryModalProps> = ({
  isOpen,
  onClose,
  history,
  onSelectResult,
  onClearHistory,
}) => {
  const [searchTerm, setSearchTerm] = useState("");
  const [verdictFilter, setVerdictFilter] = useState<string>("All");

  if (!isOpen) return null;

  const filteredHistory = history.filter((item) => {
    const scope = item.data?.overall_verdict?.scope?.toLowerCase() || "";
    const label = item.data?.overall_verdict?.verdict_label || "";
    const matchesQuery = !searchTerm || scope.includes(searchTerm.toLowerCase()) || item.fingerprint.includes(searchTerm.toLowerCase());
    const matchesVerdict = verdictFilter === "All" || label === verdictFilter;
    return matchesQuery && matchesVerdict;
  });

  const getVerdictBadge = (verdict: VerdictType) => {
    switch (verdict) {
      case "Supported":
        return "text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-800";
      case "Contradicted":
        return "text-rose-700 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-800";
      case "Misleading":
      case "Mixed":
        return "text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800";
      default:
        return "text-neutral-700 dark:text-neutral-400 bg-neutral-100 dark:bg-neutral-800 border-neutral-300 dark:border-neutral-700";
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
      <div className="w-full max-w-2xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-xl overflow-hidden flex flex-col max-h-[85vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-neutral-100 dark:border-neutral-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-neutral-500" />
            <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
              Verification Dossier Archive
            </h3>
            <span className="text-xs font-mono px-2 py-0.5 rounded bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400">
              {history.length} cases
            </span>
          </div>

          <div className="flex items-center gap-2">
            {history.length > 0 && (
              <button
                type="button"
                onClick={onClearHistory}
                className="text-xs text-rose-600 hover:text-rose-700 dark:text-rose-400 flex items-center gap-1 px-2 py-1 rounded hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                title="Clear all saved history"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear Archive</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-500 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Filter bar */}
        <div className="p-4 border-b border-neutral-100 dark:border-neutral-800 space-y-3 bg-neutral-50/50 dark:bg-neutral-950/50">
          <div className="relative">
            <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search past assertions, entities, or fingerprints..."
              className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 text-xs text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-1 focus:ring-[#4A5D4E]/60 focus:border-[#4A5D4E]"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto text-[11px] pb-1">
            {["All", "Supported", "Contradicted", "Misleading", "Mixed", "Unverified", "Opinion"].map((vf) => (
              <button
                key={vf}
                type="button"
                onClick={() => setVerdictFilter(vf)}
                className={`px-2.5 py-1 rounded border whitespace-nowrap transition-colors ${
                  verdictFilter === vf
                    ? "bg-[#4A5D4E] text-[#FDFBF7] border-[#4A5D4E] font-semibold shadow-xs"
                    : "bg-white dark:bg-neutral-900 text-neutral-600 dark:text-neutral-400 border-neutral-200 dark:border-neutral-800 hover:border-neutral-300"
                }`}
              >
                {vf}
              </button>
            ))}
          </div>
        </div>

        {/* Results List */}
        <div className="p-4 overflow-y-auto divide-y divide-neutral-100 dark:divide-neutral-800 space-y-2 flex-1">
          {filteredHistory.length === 0 ? (
            <div className="py-12 text-center text-neutral-400 space-y-2">
              <Clock className="w-8 h-8 mx-auto opacity-40" />
              <p className="text-xs">No matching verification dossiers found in archive.</p>
            </div>
          ) : (
            filteredHistory.map((item) => {
              const label = item.data.overall_verdict.verdict_label;
              return (
                <div
                  key={item.fingerprint}
                  onClick={() => {
                    onSelectResult(item);
                    onClose();
                  }}
                  className="pt-2 pb-2 px-3 rounded-lg hover:bg-neutral-50 dark:hover:bg-neutral-800/60 cursor-pointer transition-colors space-y-1 group"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded border uppercase font-mono ${getVerdictBadge(
                        label
                      )}`}
                    >
                      {isMediaCheck(item) ? MEDIA_CHECK_LABEL : label}
                    </span>
                    <div className="flex items-center gap-2 text-[10px] font-mono text-neutral-400">
                      <span>{item.duration_seconds}s</span>
                      <span>•</span>
                      <span>{item.is_video ? "Video" : "Text/Img"}</span>
                      <ArrowUpRight className="w-3 h-3 text-neutral-400 group-hover:text-neutral-900 dark:group-hover:text-neutral-100 transition-colors" />
                    </div>
                  </div>

                  <p className="text-xs font-medium text-neutral-800 dark:text-neutral-200 line-clamp-2 leading-snug">
                    {item.data.overall_verdict.scope}
                  </p>

                  <div className="text-[10px] font-mono text-neutral-400 truncate">
                    SHA: {item.fingerprint}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
