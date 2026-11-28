import React, { useState, useEffect, useCallback, useRef } from "react";
import { Header } from "./components/Header";
import { SiteFooter } from "./components/SiteFooter";
import { Sidebar, SidebarTab } from "./components/Sidebar";
import { OmniInputBar } from "./components/OmniInputBar";
import { VerificationProgress } from "./components/VerificationProgress";
import { VerdictReport } from "./components/VerdictReport";
import { PastCheckCard } from "./components/PastCheckCard";
import { PastCheckMatch, findPastCheck } from "./lib/pastChecks";
import { NearImageCard } from "./components/NearImageCard";
import { NearImageMatch, findNearImage, imageFileDHash } from "./lib/imageHash";
import { VerificationResult } from "./types/verification";
import { verifyCustomClaim, getEngineInfo, EngineInfo, HISTORY_STORAGE_KEY } from "./lib/verifier";
import { AlertCircle, Smartphone, Terminal } from "lucide-react";
import { useDarkMode } from "./lib/theme";
import { INSTAGRAM_NOTICE, INSTAGRAM_PHONE_STEPS, firstInstagramUrl, isInstagramUrl, withoutInstagramUrls } from "./lib/instagram";

// Result of the last GET /api/engine. "checking" until the first response comes back.
type ServerStatus =
  | { state: "checking" }
  | { state: "unreachable" }
  | { state: "online"; health: EngineInfo };

const HEALTH_POLL_MS = 30_000;

export default function App() {
  // Light or dark theme, kept in local storage (truth_weaver_theme)
  const [darkMode, toggleDarkMode] = useDarkMode();

  // Strict initial landing state: null on initial load, no default or mock dossiers
  const [currentResult, setCurrentResult] = useState<VerificationResult | null>(null);
  const [isInvestigating, setIsInvestigating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Shown instead of a request when an Instagram link is sent without a file (see src/lib/instagram.ts)
  const [instagramNotice, setInstagramNotice] = useState(false);
  const [serverStatus, setServerStatus] = useState<ServerStatus>({ state: "checking" });

  // Sidebar state
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>("batch");

  // Local storage history with crash-proof fallback
  const [history, setHistory] = useState<VerificationResult[]>(() => {
    try {
      const saved = localStorage.getItem(HISTORY_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore parse errors
    }
    return [];
  });

  // The history as it is now, for comparing a new result with (a batch run keeps one handleVerify)
  const historyRef = useRef(history);
  historyRef.current = history;

  // A saved result like the one just checked (src/lib/pastChecks.ts), for that new result only
  const [pastCheck, setPastCheck] = useState<{ forFingerprint: string; match: PastCheckMatch } | null>(null);
  // A saved upload whose image is very like the new one's but is another file (src/lib/imageHash.ts)
  const [nearImage, setNearImage] = useState<{ forFingerprint: string; match: NearImageMatch } | null>(null);

  // Persist history to localStorage. A video played, or an image shown, from this browser's copy of an uploaded file
  // (a blob: link) does not outlive the page, so it is not saved.
  useEffect(() => {
    try {
      const saved = history.map((r) => ({
        ...r,
        video_url: r.video_url?.startsWith("blob:") ? undefined : r.video_url,
        media_full_url: r.media_full_url?.startsWith("blob:") ? undefined : r.media_full_url,
        audio_url: r.audio_url?.startsWith("blob:") ? undefined : r.audio_url,
      }));
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(saved));
    } catch {
      // ignore storage quota errors
    }
  }, [history]);

  // Ask the server for its real status: on load, on an interval, and after each verification
  const refreshServerStatus = useCallback(async () => {
    const health = await getEngineInfo();
    setServerStatus(health ? { state: "online", health } : { state: "unreachable" });
  }, []);

  useEffect(() => {
    refreshServerStatus();
    const timer = setInterval(refreshServerStatus, HEALTH_POLL_MS);
    return () => clearInterval(timer);
  }, [refreshServerStatus]);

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
    setInstagramNotice(false);
    // Instagram is never fetched: without a file nothing is sent, and the steps to upload the
    // reel are shown; with one, the link is left out and the file is checked
    if (isInstagramUrl(targetUrl) || firstInstagramUrl(claimText)) {
      if (!file) {
        setInstagramNotice(true);
        return;
      }
      if (isInstagramUrl(targetUrl)) targetUrl = "";
      claimText = withoutInstagramUrls(claimText);
    }
    setIsInvestigating(true);
    // An uploaded image's fingerprint, made in this browser while the server checks it
    const imageHashWork = file && file.type.startsWith("image/") ? imageFileDHash(file) : Promise.resolve(null);

    try {
      const result = await verifyCustomClaim({
        claimText,
        targetUrl,
        file,
        fastMode,
      });
      // The server does not send an uploaded video back: it is played from the file itself
      if (file && file.type.startsWith("video/") && result.is_video && !result.video_url) {
        result.video_url = URL.createObjectURL(file);
      }
      // Nor an audio file: it plays above its transcript from the file itself
      if (file && file.type.startsWith("audio/") && result.is_audio && !result.audio_url) {
        result.audio_url = URL.createObjectURL(file);
      }
      // An uploaded image came back as a thumbnail: it is shown from the file itself
      if (file && file.type.startsWith("image/") && result.media_preview_is_thumbnail) {
        result.media_full_url = URL.createObjectURL(file);
      }

      // When this browser got it, for "You checked something similar on <date>" later
      result.checked_at = new Date().toISOString();
      // Compared with the history before it is added; the new result is shown in full either way
      const match = findPastCheck(result, historyRef.current);
      setPastCheck(match ? { forFingerprint: result.fingerprint, match } : null);
      // Kept with the result in this browser's history only; never sent to the server
      const imageHash = await imageHashWork;
      if (imageHash && !result.is_video && !result.is_audio) result.image_dhash = imageHash;
      const near = findNearImage(result, historyRef.current);
      setNearImage(near ? { forFingerprint: result.fingerprint, match: near } : null);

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
          : "Unable to complete verification with the server.";
      setError(errMsg);
    }
    refreshServerStatus();
  };

  const handleClearHistory = () => {
    setHistory([]);
    try {
      localStorage.removeItem(HISTORY_STORAGE_KEY);
    } catch {
      // ignore
    }
  };

  // Server status pill, driven by the last /api/engine response
  const providers = serverStatus.state === "online" ? serverStatus.health.providers : undefined;
  const hasModelKey = Boolean(providers?.gemini || providers?.groq || providers?.openrouter);
  const statusPill =
    serverStatus.state === "checking"
      ? {
          label: "Checking server...",
          pill: "border-[#E6E1DA] dark:border-[#2C2824] bg-[#F4F1EC] dark:bg-[#1E1B18] text-[#7D756D] dark:text-neutral-400",
          dot: "bg-neutral-400 animate-pulse",
        }
      : serverStatus.state === "unreachable"
      ? {
          label: "Server unreachable",
          pill: "border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300",
          dot: "bg-rose-500",
        }
      : !hasModelKey
      ? {
          label: "Server online, no model API keys",
          pill: "border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300",
          dot: "bg-amber-500",
        }
      : {
          label: "Server online",
          pill: "border-[#C4DACB] dark:border-emerald-800/60 bg-[#F1F6F3] dark:bg-emerald-950/40 text-[#33533E] dark:text-emerald-300",
          dot: "bg-[#4A7A5B] dark:bg-emerald-400",
        };

  return (
    <div className="min-h-screen flex flex-col bg-[#FDFBF7] dark:bg-[#121110] text-[#2D2A26] dark:text-[#EDE8E1] transition-colors font-sans antialiased">
      {/* Top Header: Sidebar Toggle, Plain text title, Theme Switcher, Minimalist profile badge */}
      <Header
        darkMode={darkMode}
        onToggleDarkMode={toggleDarkMode}
        onToggleSidebar={() => setIsSidebarOpen(true)}
        onOpenHistory={() => {
          setIsSidebarOpen(true);
          setSidebarTab("archive");
        }}
        historyCount={history.length}
      />

      {/* Collapsible Navigation Sidebar (Batch Verification, Reference Outlets, Archive, Engine) */}
      <Sidebar
        isOpen={isSidebarOpen}
        onClose={() => setIsSidebarOpen(false)}
        activeTab={sidebarTab}
        onChangeTab={setSidebarTab}
        history={history}
        onSelectResult={(item) => {
          setCurrentResult(item);
          setError(null);
        }}
        onClearHistory={handleClearHistory}
        onRunBatchItem={async (claimText, targetUrl) => {
          await handleVerify({ claimText, targetUrl, file: null, fastMode: false });
        }}
        isProcessingBatch={isInvestigating}
      />

      {/* Main Page Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-10 flex flex-col items-center">
        
        {/* Hero Title Bar: Left title, Right server status pill (real result of GET /api/engine) */}
        <div className="w-full flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 sm:pb-8 border-b border-[#E6E1DA] dark:border-[#2C2824] mb-6">
          <div>
            <h2 className="text-xl sm:text-2xl font-medium tracking-tight text-[#2D2A26] dark:text-[#EDE8E1]">
              Truth Weaver Verification Workbench
            </h2>
            <p className="text-xs text-[#7D756D] dark:text-neutral-400 mt-1">
              Checks a claim, link, or uploaded file with a cascade of language models, optional live web search, and optional media sensors.
            </p>
          </div>

          <button
            type="button"
            onClick={refreshServerStatus}
            title="Result of GET /api/engine. Click to check again."
            className={`no-print flex items-center gap-2 px-3 py-1.5 rounded-full border text-[11px] sm:text-xs shadow-xs cursor-pointer self-start sm:self-auto ${statusPill.pill}`}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${statusPill.dot}`} />
            <span className="font-medium">{statusPill.label}</span>
          </button>
        </div>

        {/* CLAIM VERIFICATION WORKBENCH */}
        <>
            {/* Unified Omni-Input Bar */}
            <div className="no-print w-full my-2">
              <OmniInputBar
                onVerify={handleVerify}
                isLoading={isInvestigating}
                uploadMaxBytes={
                  serverStatus.state === "online" && typeof serverStatus.health.upload_max_mb === "number"
                    ? serverStatus.health.upload_max_mb * 1024 * 1024
                    : null
                }
                onInstagramLink={() => setInstagramNotice(true)}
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
                  {serverStatus.state === "unreachable" && (
                    <div className="pt-2 text-[11px] text-[#A45041] dark:text-rose-400/90 space-y-1">
                      <p>
                        The server is not answering. To start it, run:
                      </p>
                      <div className="flex items-center gap-2 bg-rose-100/70 dark:bg-rose-950/60 p-2 rounded-lg font-mono text-[10px] text-rose-900 dark:text-rose-200">
                        <Terminal className="w-3 h-3 text-rose-600" />
                        <span>npm run dev</span>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* An Instagram link: nothing was sent; how to upload the reel instead */}
            {instagramNotice && !isInvestigating && (
              <div
                role="status"
                className="w-full max-w-3xl mt-6 p-4 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 text-xs text-[#5A4318] dark:text-amber-200 flex items-start gap-3 shadow-xs"
              >
                <Smartphone className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="flex-1 space-y-2 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-semibold text-sm text-[#3F2E0E] dark:text-amber-100 leading-snug">{INSTAGRAM_NOTICE}</p>
                    <button
                      type="button"
                      onClick={() => setInstagramNotice(false)}
                      className="text-amber-800 hover:text-amber-950 dark:text-amber-400 dark:hover:text-amber-200 text-[11px] cursor-pointer shrink-0"
                    >
                      Dismiss
                    </button>
                  </div>
                  <ol className="list-decimal pl-4 space-y-1 leading-relaxed">
                    {INSTAGRAM_PHONE_STEPS.map((step) => (
                      <li key={step}>{step}</li>
                    ))}
                  </ol>
                  <p className="text-[11px] text-amber-800/80 dark:text-amber-300/80">Nothing was sent to Instagram or checked.</p>
                </div>
              </div>
            )}

            {/* Active Progress Indicator while Verification is in flight */}
            {isInvestigating && (
              <div className="w-full max-w-3xl mt-8">
                <VerificationProgress />
              </div>
            )}

            {/* Post-Verification State: the verdict report for the current result */}
            {!isInvestigating && currentResult && pastCheck && pastCheck.forFingerprint === currentResult.fingerprint && (
              <PastCheckCard
                match={pastCheck.match}
                onOpen={() => {
                  setCurrentResult(pastCheck.match.result);
                  setError(null);
                }}
              />
            )}
            {!isInvestigating && currentResult && nearImage && nearImage.forFingerprint === currentResult.fingerprint && (
              <NearImageCard
                match={nearImage.match}
                current={currentResult}
                onOpen={() => {
                  setCurrentResult(nearImage.match.result);
                  setError(null);
                }}
              />
            )}
            {!isInvestigating && currentResult && (
              <div className="w-full mt-8">
                <VerdictReport result={currentResult} />
              </div>
            )}
        </>
      </main>

      <SiteFooter />
    </div>
  );
}
