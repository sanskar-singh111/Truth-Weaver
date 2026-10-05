import React, { useState, useEffect } from "react";
import {
  X,
  Activity,
  CheckCircle2,
  XCircle,
  RefreshCw,
  Server,
  Zap,
  Cpu,
  Globe,
  Terminal,
  Copy,
  Check,
} from "lucide-react";
import { checkFastApiHealth } from "../lib/verifier";

interface BackendHealthModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const BackendHealthModal: React.FC<BackendHealthModalProps> = ({
  isOpen,
  onClose,
}) => {
  const [isChecking, setIsChecking] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean | null>(null);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);

  const runPingTest = async () => {
    setIsChecking(true);
    const start = performance.now();
    const online = await checkFastApiHealth();
    const end = performance.now();
    setIsChecking(false);
    setIsOnline(online);
    setLatencyMs(Math.round(end - start));
  };

  useEffect(() => {
    if (isOpen) {
      runPingTest();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const curlCommand = `curl -X POST "http://localhost:8000/api/verify" \\
  -F "claim_text=Emergency executive order signed freezing wire transfers" \\
  -F "fast_mode=false"`;

  const handleCopy = () => {
    navigator.clipboard.writeText(curlCommand);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="relative w-full max-w-lg bg-white dark:bg-[#1E1B18] rounded-2xl border border-[#E6E1DA] dark:border-[#2C2824] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E6E1DA] dark:border-[#2C2824]">
          <div className="flex items-center gap-2">
            <Server className="w-4 h-4 text-[#3E664C] dark:text-emerald-400" />
            <h3 className="text-sm font-serif font-semibold text-[#2D2A26] dark:text-[#EDE8E1]">
              FastAPI Engine Diagnostics &amp; Health
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md text-[#7D756D] hover:text-[#2D2A26] dark:text-neutral-400"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-5 text-xs">
          {/* Status Box */}
          <div className="p-4 rounded-xl bg-[#FDFBF7] dark:bg-[#151311] border border-[#E6E1DA] dark:border-[#2C2824] flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div
                className={`w-3.5 h-3.5 rounded-full ${
                  isOnline === null
                    ? "bg-amber-400 animate-pulse"
                    : isOnline
                    ? "bg-emerald-500 shadow-[0_0_10px_rgba(16,185,129,0.6)]"
                    : "bg-rose-500 shadow-[0_0_10px_rgba(244,63,94,0.6)]"
                }`}
              />
              <div>
                <span className="font-semibold text-[#2D2A26] dark:text-[#EDE8E1] block text-sm">
                  {isOnline === null
                    ? "Testing Backend Link..."
                    : isOnline
                    ? "FastAPI Engine Online & Responsive"
                    : "Local Engine Not Detected"}
                </span>
                <span className="text-[11px] text-[#7D756D] dark:text-neutral-400 font-mono">
                  Endpoint: http://localhost:8000/api/verify (fallback /verify)
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={runPingTest}
              disabled={isChecking}
              className="p-2 rounded-lg bg-white dark:bg-[#2C2824] border border-[#E6E1DA] dark:border-neutral-700 text-[#2D2A26] dark:text-white hover:bg-neutral-50 transition-colors disabled:opacity-50 cursor-pointer"
              title="Re-test ping latency"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isChecking ? "animate-spin" : ""}`} />
            </button>
          </div>

          {/* Diagnostics Metrics */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 font-mono text-[11px]">
            <div className="p-2.5 rounded-lg bg-white dark:bg-[#151311] border border-[#E6E1DA] dark:border-[#2C2824]">
              <span className="text-[10px] text-[#7D756D] font-sans block">Ping Latency</span>
              <span className="font-semibold text-[#2D2A26] dark:text-[#EDE8E1]">
                {latencyMs !== null ? `${latencyMs} ms` : "—"}
              </span>
            </div>

            <div className="p-2.5 rounded-lg bg-white dark:bg-[#151311] border border-[#E6E1DA] dark:border-[#2C2824]">
              <span className="text-[10px] text-[#7D756D] font-sans block">Model Pool</span>
              <span className="text-[#3E664C] dark:text-emerald-400 font-semibold">Gemini 2.5 Flash</span>
            </div>

            <div className="p-2.5 rounded-lg bg-white dark:bg-[#151311] border border-[#E6E1DA] dark:border-[#2C2824]">
              <span className="text-[10px] text-[#7D756D] font-sans block">Whisper STT</span>
              <span className="text-sky-600 dark:text-sky-400 font-semibold">Groq Audio Pool</span>
            </div>
          </div>

          {/* Quick Terminal Test */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[#7D756D] dark:text-neutral-400">
              <span className="font-semibold uppercase tracking-wider text-[10px] flex items-center gap-1.5">
                <Terminal className="w-3.5 h-3.5" /> Direct Curl Test
              </span>
              <button
                type="button"
                onClick={handleCopy}
                className="flex items-center gap-1 text-[11px] hover:text-[#2D2A26] dark:hover:text-white transition-colors cursor-pointer"
              >
                {copied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                <span>{copied ? "Copied" : "Copy"}</span>
              </button>
            </div>
            <pre className="p-3 rounded-xl bg-[#1A1815] text-[#EDE8E1] text-[10.5px] font-mono overflow-x-auto border border-white/10 leading-relaxed">
              {curlCommand}
            </pre>
          </div>

          {/* Help note */}
          <p className="text-[11px] text-[#7D756D] dark:text-neutral-400 leading-relaxed">
            When running your local FastAPI server (<code className="font-mono text-[#2D2A26] dark:text-neutral-200">uvicorn main:app --port 8000</code>), ensure <code className="font-mono text-[#2D2A26] dark:text-neutral-200">CORSMiddleware</code> permits requests from your current origin.
          </p>
        </div>
      </div>
    </div>
  );
};
