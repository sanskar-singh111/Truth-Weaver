import React, { useState, useEffect } from "react";
import { Header } from "./components/Header";
import { Sidebar, SidebarTab } from "./components/Sidebar";
import { OmniInputBar } from "./components/OmniInputBar";
import { VerificationProgress } from "./components/VerificationProgress";
import { VerdictReport } from "./components/VerdictReport";
import { HistoryModal } from "./components/HistoryModal";
import { TrendAnalysisCenter } from "./components/TrendAnalysisCenter";
import { VerificationResult } from "./types/verification";
import { verifyCustomClaim } from "./lib/verifier";
import { AlertCircle, Terminal, RefreshCw, TrendingUp, ShieldCheck } from "lucide-react";

export default function App() {
  // Functional Theme Switcher with truth_weaver_theme localStorage persistence
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    if (typeof window !== "undefined") {
      const saved =
        localStorage.getItem("truth_weaver_theme") ||
        localStorage.getItem("osint_theme");
      if (saved) return saved === "dark";
      return false;
    }
    return false;
  });

  // Strict initial landing state: null on initial load, no default or mock dossiers
  const [currentResult, setCurrentResult] = useState<VerificationResult | null>(null);
  const [isInvestigating, setIsInvestigating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mainView, setMainView] = useState<"verify" | "trends">("verify");

  // Sidebar state
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>("batch");
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState(false);

  // Local storage history with crash-proof fallback
  const [history, setHistory] = useState<VerificationResult[]>(() => {
    try {
      const saved = localStorage.getItem("truth_weaver_history");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore parse errors
    }
    return [];
  });

  // Sync dark class on root document and update localStorage key truth_weaver_theme
  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add("dark");
      localStorage.setItem("truth_weaver_theme", "dark");
    } else {
      root.classList.remove("dark");
      localStorage.setItem("truth_weaver_theme", "light");
    }
  }, [darkMode]);

  // Persist history to localStorage
  useEffect(() => {
    try {
      localStorage.setItem("truth_weaver_history", JSON.stringify(history));
    } catch {
      // ignore storage quota errors
    }
  }, [history]);

  // Main verification trigger
  const handleVerify = async ({
    claimText,
    targetUrl,
    file,
    fastMode,
  }: {
    claimText: string;
    targetUrl: string;
    file: File | null;
    fastMode: boolean;
  }) => {
    setError(null);
    setIsInvestigating(true);

    try {
      const result = await verifyCustomClaim({
        claimText,
        targetUrl,
        file,
        fastMode,
      });

      setCurrentResult(result);
      setHistory((prev) => {
        const resFp = result.fingerprint || `fp-${Date.now()}`;
        return [
          result,
          ...prev.filter((p) => (p.fingerprint || "") !== resFp),
        ];
      });
      setIsInvestigating(false);
    } catch (err: unknown) {
      setIsInvestigating(false);
      const errMsg =
        err instanceof Error
          ? err.message
          : "Unable to complete verification with FastAPI backend.";
      setError(errMsg);
    }
  };

  const handleClearHistory = () => {
    setHistory([]);
    try {
      localStorage.removeItem("truth_weaver_history");
    } catch {
      // ignore
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#FDFBF7] dark:bg-[#121110] text-[#2D2A26] dark:text-[#EDE8E1] transition-colors font-sans antialiased">
      {/* Top Header: Sidebar Toggle, Plain text title, Theme Switcher, Minimalist profile badge */}
      <Header
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((prev) => !prev)}
        onToggleSidebar={() => setIsSidebarOpen(true)}
        onOpenHistory={() => {
          setIsSidebarOpen(true);
          setSidebarTab("archive");
        }}
        onOpenTrends={() => {
          setMainView("trends");
        }}
        historyCount={history.length}
      />

      {/* Collapsible Navigation Sidebar (Batch Verification, Reputation Intelligence, Trends, Archive, Engine) */}
      <Sidebar
        isOpen={isSidebarOpen}
        onClose={() => setIsSidebarOpen(false)}
        activeTab={sidebarTab}
        onChangeTab={setSidebarTab}
        history={history}
        onSelectResult={(item) => {
          setCurrentResult(item);
          setError(null);
          setMainView("verify");
        }}
        onClearHistory={handleClearHistory}
        onRunBatchItem={async (claimText, targetUrl) => {
          setMainView("verify");
          await handleVerify({ claimText, targetUrl, file: null, fastMode: false });
        }}
        onVerifySampleClaim={async (claimText) => {
          setMainView("verify");
          await handleVerify({ claimText, targetUrl: "", file: null, fastMode: false });
        }}
        isProcessingBatch={isInvestigating}
      />

      {/* Main Page Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-10 flex flex-col items-center">
        
        {/* Hero Title Bar: Left title, Center View Switcher, Right FastAPI Engine status pill */}
        <div className="w-full flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 sm:pb-8 border-b border-[#E6E1DA] dark:border-[#2C2824] mb-6">
          <div>
            <h2 className="text-xl sm:text-2xl font-medium tracking-tight text-[#2D2A26] dark:text-[#EDE8E1]">
              Truth Weaver Intelligence Platform
            </h2>
            <p className="text-xs text-[#7D756D] dark:text-neutral-400 mt-1">
              Multi-tier OSINT forensic audit, live neural consensus &amp; disinformation propagation analysis.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* View Switcher: Claim Verification vs Disinformation Trend Radar */}
            <div className="flex items-center p-1 rounded-xl bg-[#F4F1EC] dark:bg-[#1E1B18] border border-[#E6E1DA] dark:border-[#2C2824] text-xs shadow-2xs">
              <button
                type="button"
                onClick={() => setMainView("verify")}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium transition-all cursor-pointer ${
                  mainView === "verify"
                    ? "bg-white dark:bg-[#282420] text-[#2D2A26] dark:text-[#EDE8E1] shadow-xs font-semibold"
                    : "text-[#7D756D] dark:text-neutral-400 hover:text-[#2D2A26] dark:hover:text-[#EDE8E1]"
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5 text-[#3E664C] dark:text-emerald-400" />
                <span>Verification Workbench</span>
              </button>

              <button
                type="button"
                onClick={() => setMainView("trends")}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium transition-all cursor-pointer ${
                  mainView === "trends"
                    ? "bg-white dark:bg-[#282420] text-[#2D2A26] dark:text-[#EDE8E1] shadow-xs font-semibold"
                    : "text-[#7D756D] dark:text-neutral-400 hover:text-[#2D2A26] dark:hover:text-[#EDE8E1]"
                }`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                <TrendingUp className="w-3.5 h-3.5 text-[#3E664C] dark:text-emerald-400" />
                <span>Trend Radar</span>
              </button>
            </div>

            {/* Backend Engine Status Pill */}
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-full border border-[#C4DACB] dark:border-emerald-800/60 bg-[#F1F6F3] dark:bg-emerald-950/40 text-[11px] sm:text-xs text-[#33533E] dark:text-emerald-300 shadow-xs">
              <span className="w-1.5 h-1.5 rounded-full bg-[#4A7A5B] dark:bg-emerald-400 animate-pulse" />
              <span className="font-medium">FastAPI Engine Online</span>
            </div>
          </div>
        </div>

        {/* VIEW 1: TREND RADAR & DISINFORMATION INTELLIGENCE CENTER */}
        {mainView === "trends" && (
          <div className="w-full space-y-6">
            <div className="flex items-center justify-between pb-2">
              <button
                type="button"
                onClick={() => setMainView("verify")}
                className="flex items-center gap-1.5 text-xs text-[#3E664C] dark:text-emerald-400 font-semibold hover:underline cursor-pointer"
              >
                ← Back to Verification Input
              </button>
              <span className="text-[11px] text-[#7D756D] dark:text-neutral-400">
                Click &ldquo;Instant Verify&rdquo; on any active cluster to run a complete 6-tier audit
              </span>
            </div>

            <TrendAnalysisCenter
              onVerifySampleClaim={async (claimText) => {
                setMainView("verify");
                await handleVerify({ claimText, targetUrl: "", file: null, fastMode: false });
              }}
            />
          </div>
        )}

        {/* VIEW 2: CLAIM VERIFICATION WORKBENCH */}
        {mainView === "verify" && (
          <>
            {/* Unified Omni-Input Bar */}
            <div className="w-full my-2">
              <OmniInputBar
                onVerify={handleVerify}
                isLoading={isInvestigating}
              />
            </div>

            {/* Error Callout if Backend Request Fails */}
            {error && !isInvestigating && (
              <div className="w-full max-w-3xl mt-6 p-4 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 text-xs text-[#62281E] dark:text-rose-300 flex items-start gap-3 shadow-xs">
                <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                <div className="flex-1 space-y-1">
                  <div className="flex items-center justify-between">
                    <p className="font-semibold text-rose-900 dark:text-rose-200">
                      Verification Engine Notice
                    </p>
                    <button
                      type="button"
                      onClick={() => setError(null)}
                      className="text-[#A45041] hover:text-[#773125] dark:text-rose-400 dark:hover:text-rose-200 text-[11px] cursor-pointer"
                    >
                      Dismiss
                    </button>
                  </div>
                  <p className="text-[#773125] dark:text-rose-300/90 leading-relaxed font-mono text-[11px]">
                    {error}
                  </p>
                  <div className="pt-2 text-[11px] text-[#A45041] dark:text-rose-400/90 space-y-1">
                    <p>
                      To start your backend, run:
                    </p>
                    <div className="flex items-center gap-2 bg-rose-100/70 dark:bg-rose-950/60 p-2 rounded-lg font-mono text-[10px] text-rose-900 dark:text-rose-200">
                      <Terminal className="w-3 h-3 text-rose-600" />
                      <span>uvicorn api:app --host 0.0.0.0 --port 8000 --reload</span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Active Progress Indicator while Verification is in flight */}
            {isInvestigating && (
              <div className="w-full max-w-3xl mt-8">
                <VerificationProgress fastMode={false} />
              </div>
            )}

            {/* Post-Verification State:
                Verdict Hero Banner, 3-Cluster Node Graph, Metrics Grid,
                and Conditional Forensic Dossier */}
            {!isInvestigating && currentResult && (
              <div className="w-full mt-8">
                <VerdictReport result={currentResult} />
              </div>
            )}
          </>
        )}
      </main>

      {/* History Modal */}
      <HistoryModal
        isOpen={isHistoryModalOpen}
        onClose={() => setIsHistoryModalOpen(false)}
        history={history}
        onSelectResult={(item) => {
          setCurrentResult(item);
          setError(null);
        }}
        onClearHistory={handleClearHistory}
      />
    </div>
  );
}
