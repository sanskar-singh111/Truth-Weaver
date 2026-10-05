import React, { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";

/**
 * Shown while a verification request is in flight. The server reports no
 * per-stage progress, so this shows only what is known: the request is
 * running, and for how long.
 */
export const VerificationProgress: React.FC = () => {
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    const startedAt = Date.now();
    const timer = setInterval(() => {
      setElapsedSec((Date.now() - startedAt) / 1000);
    }, 100);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="w-full max-w-4xl mx-auto rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-6 shadow-xs">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/40">
            <Loader2 className="w-4 h-4 animate-spin text-[#4A5D4E] dark:text-emerald-400" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
              Checking...
            </h3>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Waiting for the server to answer. The result appears here when it is ready.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 font-mono text-xs text-neutral-600 dark:text-neutral-400 shrink-0">
          <span>Elapsed:</span>
          <span className="font-semibold text-neutral-900 dark:text-neutral-100">
            {elapsedSec.toFixed(1)}s
          </span>
        </div>
      </div>
    </div>
  );
};
