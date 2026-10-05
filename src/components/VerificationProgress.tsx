import React, { useEffect, useState } from "react";
import { motion } from "motion/react";
import {
  Binary,
  Cpu,
  Database,
  Search,
  FileCheck,
  CheckCircle2,
  Loader2,
} from "lucide-react";

interface VerificationProgressProps {
  onComplete?: () => void;
  fastMode?: boolean;
}

const STAGES = [
  {
    id: "triage",
    name: "Input Triage & SHA-256 Fingerprinting",
    desc: "Sanitizing input assertion, computing media hash, and checking local tamper cache",
    icon: Binary,
    durationMs: 700,
  },
  {
    id: "rag",
    name: "Semantic Memory & Vector Cosine Check",
    desc: "Querying SQLite vector embeddings for near-duplicate viral claim clusters",
    icon: Database,
    durationMs: 900,
  },
  {
    id: "forensics",
    name: "Multimodal Provenance & Forensic Scan",
    desc: "Analyzing ELA compression variance, C2PA credentials, keyframes, and vocal prosody",
    icon: Cpu,
    durationMs: 1200,
  },
  {
    id: "retrieval",
    name: "Corroboration Retrieval & Entity Resolution",
    desc: "Scanning authoritative registries, fact-checking archives, and domain track records",
    icon: Search,
    durationMs: 1100,
  },
  {
    id: "synthesis",
    name: "Multi-Tier LLM Cross-Examination & Dossier Compilation",
    desc: "Generating atomic claims, confidence scores, and structured editorial evidence matrix",
    icon: FileCheck,
    durationMs: 800,
  },
];

export const VerificationProgress: React.FC<VerificationProgressProps> = ({
  onComplete,
  fastMode = false,
}) => {
  const [currentStageIdx, setCurrentStageIdx] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0.0);

  // Timer
  useEffect(() => {
    const timer = setInterval(() => {
      setElapsedSec((prev) => +(prev + 0.1).toFixed(1));
    }, 100);
    return () => clearInterval(timer);
  }, []);

  // Stage progression
  useEffect(() => {
    let timeoutId: NodeJS.Timeout;
    const stage = STAGES[currentStageIdx];
    const duration = fastMode ? Math.max(200, stage.durationMs / 3) : stage.durationMs;

    if (currentStageIdx < STAGES.length - 1) {
      timeoutId = setTimeout(() => {
        setCurrentStageIdx((prev) => prev + 1);
      }, duration);
    } else {
      timeoutId = setTimeout(() => {
        if (onComplete) onComplete();
      }, duration);
    }

    return () => clearTimeout(timeoutId);
  }, [currentStageIdx, fastMode, onComplete]);

  const progressPercent = Math.min(
    100,
    Math.round(((currentStageIdx + 0.7) / STAGES.length) * 100)
  );

  return (
    <div className="w-full max-w-4xl mx-auto rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-6 shadow-xs space-y-6">
      {/* Header bar */}
      <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-800 pb-4">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-[#4A5D4E] dark:text-emerald-400">
            <Loader2 className="w-4 h-4 animate-spin text-[#4A5D4E] dark:text-emerald-400" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
              Investigation in Progress
            </h3>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Executing multimodal forensic pipeline across verified indices
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 font-mono text-xs text-neutral-600 dark:text-neutral-400">
          <span>Elapsed:</span>
          <span className="font-semibold text-neutral-900 dark:text-neutral-100">
            {elapsedSec.toFixed(1)}s
          </span>
        </div>
      </div>

      {/* Progress Bar */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs text-neutral-500 font-mono">
          <span>PIPELINE PROGRESS</span>
          <span className="font-semibold text-neutral-900 dark:text-neutral-200">{progressPercent}%</span>
        </div>
        <div className="w-full h-1.5 bg-neutral-100 dark:bg-neutral-800 rounded-full overflow-hidden">
          <motion.div
            className="h-full bg-[#4A5D4E] dark:bg-emerald-500 rounded-full"
            initial={{ width: "5%" }}
            animate={{ width: `${progressPercent}%` }}
            transition={{ duration: 0.3 }}
          />
        </div>
      </div>

      {/* Stage list */}
      <div className="space-y-3 pt-2">
        {STAGES.map((st, idx) => {
          const isDone = idx < currentStageIdx;
          const isCurrent = idx === currentStageIdx;
          const isPending = idx > currentStageIdx;
          const Icon = st.icon;

          return (
            <div
              key={st.id}
              className={`flex items-start gap-3.5 p-3 rounded-lg border transition-all text-xs ${
                isCurrent
                  ? "bg-[#F4F1EC] dark:bg-neutral-800/60 border-[#4A5D4E]/40 dark:border-neutral-700 shadow-xs"
                  : isDone
                  ? "bg-transparent border-neutral-100 dark:border-neutral-800/60 opacity-80"
                  : "bg-transparent border-transparent opacity-40"
              }`}
            >
              <div className="mt-0.5 shrink-0">
                {isDone ? (
                  <CheckCircle2 className="w-4 h-4 text-[#4A5D4E] dark:text-emerald-400" />
                ) : isCurrent ? (
                  <Loader2 className="w-4 h-4 text-[#4A5D4E] dark:text-emerald-400 animate-spin" />
                ) : (
                  <Icon className="w-4 h-4 text-neutral-400" />
                )}
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between">
                  <span
                    className={`font-semibold ${
                      isCurrent
                        ? "text-neutral-900 dark:text-neutral-100"
                        : isDone
                        ? "text-neutral-700 dark:text-neutral-300"
                        : "text-neutral-400"
                    }`}
                  >
                    {st.name}
                  </span>
                  <span className="font-mono text-[10px] text-neutral-400 uppercase">
                    {isDone ? "Complete" : isCurrent ? "Active" : "Queued"}
                  </span>
                </div>
                <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5 leading-relaxed">
                  {st.desc}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
