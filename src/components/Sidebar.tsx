import React, { useState, useRef, useEffect } from "react";
import {
  X,
  Database,
  ListPlus,
  Globe,
  Clock,
  Play,
  CheckCircle2,
  AlertCircle,
  Search,
  Trash2,
  ArrowUpRight,
  Upload,
  FileSpreadsheet,
  Loader2,
  Cpu,
  KeyRound,
  ShieldCheck,
  RefreshCw,
  TrendingUp,
} from "lucide-react";
import { VerificationResult, VerdictType } from "../types/verification";
import { getEngineHealth, EngineHealthInfo } from "../lib/verifier";
import { TrendAnalysisCenter } from "./TrendAnalysisCenter";

export type SidebarTab = "batch" | "reputation" | "trends" | "archive" | "engine";

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
  activeTab: SidebarTab;
  onChangeTab: (tab: SidebarTab) => void;
  history: VerificationResult[];
  onSelectResult: (res: VerificationResult) => void;
  onClearHistory: () => void;
  onRunBatchItem: (claimText: string, targetUrl: string) => Promise<void>;
  isProcessingBatch?: boolean;
  onVerifySampleClaim?: (claimText: string) => void;
}

// Reputable domain registry dataset for Evidence Graph & Reputation Intelligence
const REPUTATION_REGISTRY = [
  {
    domain: "reuters.com",
    name: "Reuters Fact Check",
    type: "Wire Service / Fact-Checker",
    trustScore: 98,
    status: "Verified High-Trust",
    trackRecord: "IFCN Signatory. Primary wire source with strict multi-source verification.",
    clusterTags: ["International", "State Elections", "Crisis Monitoring"],
  },
  {
    domain: "apnews.com",
    name: "Associated Press AP Verify",
    type: "Wire Service / Fact-Checker",
    trustScore: 97,
    status: "Verified High-Trust",
    trackRecord: "IFCN Signatory. Original reporting with strict cryptographic provenance protocols.",
    clusterTags: ["Elections", "Breaking News", "Conflict Zones"],
  },
  {
    domain: "altnews.in",
    name: "Alt News India",
    type: "Independent OSINT Fact-Checker",
    trustScore: 94,
    status: "Verified Independent",
    trackRecord: "Pioneering Indian fact-checking organization specializing in communal misinformation and video geolocation.",
    clusterTags: ["Subcontinent Misinformation", "Video Forensics", "Religious Claims"],
  },
  {
    domain: "boomlive.in",
    name: "BOOM Live",
    type: "Independent Fact-Checker",
    trustScore: 93,
    status: "Verified Independent",
    trackRecord: "IFCN Accredited. Rigorous reverse-image search and ground reporting corroboration.",
    clusterTags: ["Viral Rumors", "Health Claims", "Doctored Footage"],
  },
  {
    domain: "pib.gov.in",
    name: "PIB Fact Check (Government of India)",
    type: "Official Government Press Bureau",
    trustScore: 88,
    status: "Official Record",
    trackRecord: "Official releases and policy refutations. High utility for administrative notifications.",
    clusterTags: ["Government Schemes", "Official Gazette", "Statutory Orders"],
  },
  {
    domain: "snopes.com",
    name: "Snopes Media Group",
    type: "Urban Legend & Rumor Fact-Checker",
    trustScore: 91,
    status: "Verified Independent",
    trackRecord: "Oldest online fact-checking site, extensive repository of recurring urban legends and meme variants.",
    clusterTags: ["Urban Legends", "Satire Misinterpretation", "AI Images"],
  },
  {
    domain: "bbc.com/news",
    name: "BBC Verify",
    type: "Public Broadcaster / OSINT Team",
    trustScore: 96,
    status: "Verified High-Trust",
    trackRecord: "Dedicated open source intelligence team utilizing satellite imagery, shadows, and metadata analysis.",
    clusterTags: ["Satellite Geolocation", "War Crimes Investigation", "Deepfake Audio"],
  },
];

export const Sidebar: React.FC<SidebarProps> = ({
  isOpen,
  onClose,
  activeTab,
  onChangeTab,
  history,
  onSelectResult,
  onClearHistory,
  onRunBatchItem,
  isProcessingBatch = false,
  onVerifySampleClaim,
}) => {
  // Batch verification state
  const [batchItems, setBatchItems] = useState<
    Array<{ id: string; text: string; url: string; status: "pending" | "processing" | "completed" | "error" }>
  >([
    {
      id: "b-1",
      text: "Reports that authorities demolished an illegal structure in Saharanpur following court orders.",
      url: "https://twitter.com/news/status/17890123",
      status: "pending",
    },
    {
      id: "b-2",
      text: "Claim that UNESCO declared a new international heritage zone in Rajasthan this week.",
      url: "",
      status: "pending",
    },
  ]);
  const [newBatchText, setNewBatchText] = useState("");
  const [newBatchUrl, setNewBatchUrl] = useState("");
  const [batchProgressIndex, setBatchProgressIndex] = useState<number | null>(null);
  const csvFileInputRef = useRef<HTMLInputElement>(null);

  // Reputation search
  const [repQuery, setRepQuery] = useState("");

  // History search & filter
  const [historySearch, setHistorySearch] = useState("");
  const [historyVerdictFilter, setHistoryVerdictFilter] = useState("All");

  // Engine health info state
  const [engineHealth, setEngineHealth] = useState<EngineHealthInfo | null>(null);
  const [isLoadingHealth, setIsLoadingHealth] = useState(false);

  const refreshHealth = async () => {
    setIsLoadingHealth(true);
    const h = await getEngineHealth();
    setEngineHealth(h);
    setIsLoadingHealth(false);
  };

  useEffect(() => {
    if (isOpen) {
      refreshHealth();
    }
  }, [isOpen, activeTab]);

  // CSV File Parser
  const handleCsvUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result as string;
      if (!text) return;

      const lines = text.split(/\r\n|\n/).map((l) => l.trim()).filter(Boolean);
      const parsedItems: Array<{ id: string; text: string; url: string; status: "pending" }> = [];

      lines.forEach((line, idx) => {
        // Skip header if matches common CSV headers
        if (idx === 0 && /^(claim|text|statement|assertion|url)/i.test(line)) {
          return;
        }

        // Check if line is CSV format (comma separated or quotes)
        let claimVal = line;
        let urlVal = "";

        if (line.includes(",")) {
          const parts = line.split(/,(.*)/s);
          claimVal = parts[0]?.replace(/^["']|["']$/g, "").trim() || "";
          urlVal = parts[1]?.replace(/^["']|["']$/g, "").trim() || "";
        }

        if (claimVal) {
          parsedItems.push({
            id: `csv-${Date.now()}-${idx}`,
            text: claimVal,
            url: urlVal,
            status: "pending",
          });
        }
      });

      if (parsedItems.length > 0) {
        setBatchItems((prev) => [...prev, ...parsedItems]);
      }
    };
    reader.readAsText(file);
    if (csvFileInputRef.current) {
      csvFileInputRef.current.value = "";
    }
  };

  const handleAddBatchItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBatchText.trim()) return;
    setBatchItems((prev) => [
      ...prev,
      {
        id: `b-${Date.now()}`,
        text: newBatchText.trim(),
        url: newBatchUrl.trim(),
        status: "pending",
      },
    ]);
    setNewBatchText("");
    setNewBatchUrl("");
  };

  const handleExecuteBatchQueue = async () => {
    for (let i = 0; i < batchItems.length; i++) {
      if (batchItems[i].status === "completed") continue;

      setBatchProgressIndex(i);
      setBatchItems((prev) =>
        prev.map((item, idx) => (idx === i ? { ...item, status: "processing" } : item))
      );

      try {
        await onRunBatchItem(batchItems[i].text, batchItems[i].url);
        setBatchItems((prev) =>
          prev.map((item, idx) => (idx === i ? { ...item, status: "completed" } : item))
        );
      } catch {
        setBatchItems((prev) =>
          prev.map((item, idx) => (idx === i ? { ...item, status: "error" } : item))
        );
      }
    }
    setBatchProgressIndex(null);
  };

  // DEFENSIVE FILTERING: Guaranteed crash-proof even if fingerprint or overall_verdict is missing
  const filteredHistory = (history || []).filter((item) => {
    if (!item) return false;
    const scope = item.data?.overall_verdict?.scope?.toLowerCase() || "";
    const label = item.data?.overall_verdict?.verdict_label || "Unverified";
    const fp = (item.fingerprint || "unrecorded").toLowerCase();
    const query = historySearch.toLowerCase().trim();

    const matchesQuery =
      !query ||
      scope.includes(query) ||
      fp.includes(query);

    const matchesVerdict = historyVerdictFilter === "All" || label === historyVerdictFilter;
    return matchesQuery && matchesVerdict;
  });

  const filteredRegistry = REPUTATION_REGISTRY.filter((r) => {
    if (!repQuery.trim()) return true;
    const q = repQuery.toLowerCase();
    return (
      r.domain.toLowerCase().includes(q) ||
      r.name.toLowerCase().includes(q) ||
      r.trackRecord.toLowerCase().includes(q) ||
      r.clusterTags.some((t) => t.toLowerCase().includes(q))
    );
  });

  const getVerdictBadge = (verdict: VerdictType | string) => {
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
    <>
      {/* Backdrop overlay */}
      <div
        className={`fixed inset-0 bg-black/40 backdrop-blur-xs z-40 transition-opacity duration-300 ${
          isOpen ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
        }`}
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Hidden CSV File Input */}
      <input
        type="file"
        ref={csvFileInputRef}
        onChange={handleCsvUpload}
        accept=".csv,.txt"
        className="hidden"
      />

      {/* Sliding Drawer Panel */}
      <aside
        className={`fixed top-0 left-0 bottom-0 ${
          activeTab === "trends"
            ? "w-full sm:w-[580px] md:w-[680px] lg:w-[740px]"
            : "w-full sm:w-96 md:w-[440px]"
        } bg-[#FDFBF7] dark:bg-[#1E1B18] border-r border-[#E6E1DA] dark:border-[#2C2824] z-50 flex flex-col shadow-2xl transition-all duration-300 ease-in-out ${
          isOpen ? "translate-x-0" : "-translate-x-full"
        }`}
        aria-label="OSINT Navigation Sidebar"
      >
        {/* Drawer Header */}
        <div className="p-4 border-b border-[#E6E1DA] dark:border-[#2C2824] flex items-center justify-between bg-white dark:bg-[#1E1B18]">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-[#4A5D4E] dark:text-emerald-400" />
            <h2 className="text-sm font-semibold text-[#2D2A26] dark:text-[#EDE8E1] tracking-tight">
              OSINT Workbench
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-[#7D756D] hover:text-[#2D2A26] dark:text-neutral-400 dark:hover:text-neutral-200 rounded-lg hover:bg-[#F4F1EC] dark:hover:bg-neutral-800 transition-colors cursor-pointer"
            title="Close sidebar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Navigation */}
        <div className="flex border-b border-[#E6E1DA] dark:border-[#2C2824] bg-[#F4F1EC] dark:bg-[#121110] p-1.5 gap-1 text-xs">
          <button
            type="button"
            onClick={() => onChangeTab("batch")}
            className={`flex-1 py-1.5 px-1.5 rounded-lg font-medium transition-all text-center flex items-center justify-center gap-1 cursor-pointer ${
              activeTab === "batch"
                ? "bg-white dark:bg-[#1E1B18] text-[#2D2A26] dark:text-[#EDE8E1] shadow-xs"
                : "text-[#7D756D] dark:text-neutral-400 hover:text-[#2D2A26]"
            }`}
          >
            <ListPlus className="w-3.5 h-3.5 shrink-0" />
            <span>Batch</span>
          </button>

          <button
            type="button"
            onClick={() => onChangeTab("reputation")}
            className={`flex-1 py-1.5 px-1.5 rounded-lg font-medium transition-all text-center flex items-center justify-center gap-1 cursor-pointer ${
              activeTab === "reputation"
                ? "bg-white dark:bg-[#1E1B18] text-[#2D2A26] dark:text-[#EDE8E1] shadow-xs"
                : "text-[#7D756D] dark:text-neutral-400 hover:text-[#2D2A26]"
            }`}
          >
            <Globe className="w-3.5 h-3.5 shrink-0" />
            <span>Reputation</span>
          </button>

          <button
            type="button"
            onClick={() => onChangeTab("trends")}
            className={`flex-1 py-1.5 px-1.5 rounded-lg font-medium transition-all text-center flex items-center justify-center gap-1 cursor-pointer ${
              activeTab === "trends"
                ? "bg-white dark:bg-[#1E1B18] text-[#2D2A26] dark:text-[#EDE8E1] shadow-xs"
                : "text-[#7D756D] dark:text-neutral-400 hover:text-[#2D2A26]"
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5 shrink-0 text-[#3E664C] dark:text-emerald-400" />
            <span>Trends</span>
          </button>

          <button
            type="button"
            onClick={() => onChangeTab("archive")}
            className={`flex-1 py-1.5 px-1.5 rounded-lg font-medium transition-all text-center flex items-center justify-center gap-1 cursor-pointer ${
              activeTab === "archive"
                ? "bg-white dark:bg-[#1E1B18] text-[#2D2A26] dark:text-[#EDE8E1] shadow-xs"
                : "text-[#7D756D] dark:text-neutral-400 hover:text-[#2D2A26]"
            }`}
          >
            <Clock className="w-3.5 h-3.5 shrink-0" />
            <span>Archive</span>
          </button>

          <button
            type="button"
            onClick={() => onChangeTab("engine")}
            className={`flex-1 py-1.5 px-1.5 rounded-lg font-medium transition-all text-center flex items-center justify-center gap-1 cursor-pointer ${
              activeTab === "engine"
                ? "bg-white dark:bg-[#1E1B18] text-[#2D2A26] dark:text-[#EDE8E1] shadow-xs"
                : "text-[#7D756D] dark:text-neutral-400 hover:text-[#2D2A26]"
            }`}
          >
            <Cpu className="w-3.5 h-3.5 shrink-0" />
            <span>Engine</span>
          </button>
        </div>

        {/* Tab Content Container */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* TAB 1: BATCH VERIFICATION */}
          {activeTab === "batch" && (
            <div className="space-y-4">
              <div className="p-3 bg-white dark:bg-[#1E1B18] border border-[#E6E1DA] dark:border-[#2C2824] rounded-xl text-xs space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#2D2A26] dark:text-[#EDE8E1] uppercase tracking-wider text-[10px]">
                    Sequential Batch Processor
                  </span>
                  <span className="text-[11px] font-mono text-[#7D756D] dark:text-neutral-400">
                    {batchItems.filter((b) => b.status === "completed").length}/{batchItems.length} Complete
                  </span>
                </div>
                <p className="text-[#7D756D] dark:text-neutral-400 text-[11px] leading-relaxed">
                  Queue multiple claims or upload a CSV file to execute automated sequential OSINT verifications with the FastAPI cascade.
                </p>

                {/* CSV Import Button */}
                <button
                  type="button"
                  onClick={() => csvFileInputRef.current?.click()}
                  className="w-full py-1.5 px-3 rounded-lg border border-dashed border-[#C4DACB] dark:border-emerald-800 bg-[#F1F6F3]/60 dark:bg-emerald-950/20 text-[#33533E] dark:text-emerald-300 font-medium text-xs flex items-center justify-center gap-2 hover:bg-[#E1ECE4] transition-colors cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>Import Claims from CSV / TXT</span>
                </button>

                {/* Execute Button */}
                <button
                  type="button"
                  onClick={handleExecuteBatchQueue}
                  disabled={batchItems.length === 0 || isProcessingBatch || batchProgressIndex !== null}
                  className="w-full mt-2 py-2 px-3 rounded-lg bg-[#3E664C] hover:bg-[#33533E] text-white font-medium text-xs flex items-center justify-center gap-2 disabled:opacity-40 transition-colors shadow-xs cursor-pointer"
                >
                  {batchProgressIndex !== null ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Verifying item {batchProgressIndex + 1}...</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5" />
                      <span>Execute Batch Queue</span>
                    </>
                  )}
                </button>
              </div>

              {/* Add New Batch Item Form */}
              <form
                onSubmit={handleAddBatchItem}
                className="p-3 bg-white dark:bg-[#1E1B18] border border-[#E6E1DA] dark:border-[#2C2824] rounded-xl space-y-2 text-xs"
              >
                <span className="font-semibold text-[#2D2A26] dark:text-[#EDE8E1] block text-[11px]">
                  Add Individual Claim to Queue
                </span>
                <input
                  type="text"
                  placeholder="Assertion or claim statement..."
                  value={newBatchText}
                  onChange={(e) => setNewBatchText(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-[#E6E1DA] dark:border-[#2C2824] bg-[#FDFBF7] dark:bg-[#121110] text-[#2D2A26] dark:text-[#EDE8E1] text-xs outline-none focus:border-[#9FBEAA]"
                />
                <input
                  type="url"
                  placeholder="Optional media URL (e.g. twitter, youtube)..."
                  value={newBatchUrl}
                  onChange={(e) => setNewBatchUrl(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-[#E6E1DA] dark:border-[#2C2824] bg-[#FDFBF7] dark:bg-[#121110] text-[#2D2A26] dark:text-[#EDE8E1] text-xs outline-none focus:border-[#9FBEAA]"
                />
                <button
                  type="submit"
                  disabled={!newBatchText.trim()}
                  className="w-full py-1.5 px-3 rounded-lg border border-[#C4DACB] dark:border-emerald-800 bg-[#F1F6F3] dark:bg-emerald-950/40 text-[#33533E] dark:text-emerald-300 font-medium text-xs hover:bg-[#E1ECE4] transition-colors disabled:opacity-40 cursor-pointer"
                >
                  + Add to Queue
                </button>
              </form>

              {/* Queue List */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-semibold text-[#7D756D] dark:text-neutral-400 uppercase tracking-wider">
                    Active Queue ({batchItems.length})
                  </span>
                  {batchItems.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setBatchItems([])}
                      className="text-[10px] text-neutral-500 hover:text-rose-600 transition-colors cursor-pointer"
                    >
                      Clear Queue
                    </button>
                  )}
                </div>
                <div className="space-y-2">
                  {batchItems.map((item, idx) => (
                    <div
                      key={item.id}
                      className="p-3 rounded-xl border border-[#E6E1DA] dark:border-[#2C2824] bg-white dark:bg-[#1E1B18] text-xs space-y-1.5 shadow-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[10px] text-[#7D756D] dark:text-neutral-400">
                          #{idx + 1}
                        </span>
                        {item.status === "completed" && (
                          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800 flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3" /> Done
                          </span>
                        )}
                        {item.status === "processing" && (
                          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-400 border border-sky-200 dark:border-sky-800 flex items-center gap-1 animate-pulse">
                            <Loader2 className="w-3 h-3 animate-spin" /> Verifying...
                          </span>
                        )}
                        {item.status === "pending" && (
                          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400">
                            Queued
                          </span>
                        )}
                        {item.status === "error" && (
                          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-800 flex items-center gap-1">
                            <AlertCircle className="w-3 h-3" /> Failed
                          </span>
                        )}
                      </div>
                      <p className="font-medium text-[#2D2A26] dark:text-[#EDE8E1] leading-snug">
                        {item.text}
                      </p>
                      {item.url && (
                        <span className="text-[11px] font-mono text-[#7D756D] dark:text-neutral-400 truncate block">
                          URL: {item.url}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: EVIDENCE GRAPH & REPUTATION INTELLIGENCE */}
          {activeTab === "reputation" && (
            <div className="space-y-4">
              <div className="p-3 bg-white dark:bg-[#1E1B18] border border-[#E6E1DA] dark:border-[#2C2824] rounded-xl text-xs space-y-2">
                <span className="font-semibold text-[#2D2A26] dark:text-[#EDE8E1] uppercase tracking-wider text-[10px] block">
                  Domain Trust &amp; Narrative Intelligence
                </span>
                <p className="text-[#7D756D] dark:text-neutral-400 text-[11px] leading-relaxed">
                  Cryptographically audited news agencies, fact-checkers, and registry sources cross-referenced by the Truth Weaver engine.
                </p>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#7D756D] absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Search publisher or narrative..."
                    value={repQuery}
                    onChange={(e) => setRepQuery(e.target.value)}
                    className="w-full pl-8 pr-2.5 py-1.5 rounded-lg border border-[#E6E1DA] dark:border-[#2C2824] bg-[#FDFBF7] dark:bg-[#121110] text-[#2D2A26] dark:text-[#EDE8E1] text-xs outline-none focus:border-[#9FBEAA]"
                  />
                </div>
              </div>

              <div className="space-y-2.5">
                {filteredRegistry.map((reg) => (
                  <div
                    key={reg.domain}
                    className="p-3.5 rounded-xl border border-[#E6E1DA] dark:border-[#2C2824] bg-white dark:bg-[#1E1B18] text-xs space-y-2 shadow-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h4 className="font-semibold text-[#2D2A26] dark:text-[#EDE8E1]">
                          {reg.name}
                        </h4>
                        <span className="font-mono text-[11px] text-[#3E664C] dark:text-emerald-400">
                          {reg.domain}
                        </span>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="font-mono font-bold text-sm text-[#2D2A26] dark:text-[#EDE8E1]">
                          {reg.trustScore}%
                        </span>
                        <span className="block text-[9px] uppercase tracking-wider font-semibold text-emerald-600 dark:text-emerald-400">
                          Trust Rating
                        </span>
                      </div>
                    </div>

                    <p className="text-[#7D756D] dark:text-neutral-400 text-[11px] leading-relaxed">
                      {reg.trackRecord}
                    </p>

                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {reg.clusterTags.map((tag) => (
                        <span
                          key={tag}
                          className="px-2 py-0.5 rounded bg-[#F4F1EC] dark:bg-neutral-800 text-[10px] text-[#4A443F] dark:text-neutral-300 font-medium"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 3: DISINFORMATION TREND & PROPAGATION INTELLIGENCE */}
          {activeTab === "trends" && (
            <div className="space-y-4">
              <TrendAnalysisCenter
                onVerifySampleClaim={(claimText) => {
                  onClose();
                  if (onVerifySampleClaim) {
                    onVerifySampleClaim(claimText);
                  }
                }}
              />
            </div>
          )}

          {/* TAB 4: VERIFICATION ARCHIVE (HISTORY) */}
          {activeTab === "archive" && (
            <div className="space-y-4">
              <div className="p-3 bg-white dark:bg-[#1E1B18] border border-[#E6E1DA] dark:border-[#2C2824] rounded-xl text-xs space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#2D2A26] dark:text-[#EDE8E1] uppercase tracking-wider text-[10px]">
                    Audited Dossier History
                  </span>
                  {(history || []).length > 0 && (
                    <button
                      type="button"
                      onClick={onClearHistory}
                      className="text-[11px] text-rose-600 dark:text-rose-400 hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" /> Clear History
                    </button>
                  )}
                </div>

                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#7D756D] absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Search past claims or fingerprints..."
                    value={historySearch}
                    onChange={(e) => setHistorySearch(e.target.value)}
                    className="w-full pl-8 pr-2.5 py-1.5 rounded-lg border border-[#E6E1DA] dark:border-[#2C2824] bg-[#FDFBF7] dark:bg-[#121110] text-[#2D2A26] dark:text-[#EDE8E1] text-xs outline-none focus:border-[#9FBEAA]"
                  />
                </div>

                <div className="flex flex-wrap gap-1">
                  {["All", "Supported", "Contradicted", "Misleading", "Unverified"].map((filter) => (
                    <button
                      key={filter}
                      type="button"
                      onClick={() => setHistoryVerdictFilter(filter)}
                      className={`px-2 py-0.5 rounded text-[10px] font-medium border transition-colors cursor-pointer ${
                        historyVerdictFilter === filter
                          ? "bg-[#2D2A26] text-white border-[#2D2A26] dark:bg-white dark:text-[#121110]"
                          : "bg-[#F4F1EC] dark:bg-neutral-800 text-[#7D756D] dark:text-neutral-400 border-transparent"
                      }`}
                    >
                      {filter}
                    </button>
                  ))}
                </div>
              </div>

              {filteredHistory.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#7D756D] dark:text-neutral-500">
                  <Clock className="w-8 h-8 mx-auto mb-2 opacity-40" />
                  <p>No verification records found.</p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredHistory.map((item, idx) => {
                    const ov = item.data?.overall_verdict;
                    const verdict = ov?.verdict_label || "Unverified";
                    const scope = ov?.scope || "Assertion Verification";
                    const confidence = item.data?.scores?.overall_confidence_percent ?? 50;
                    const fingerprint = item.fingerprint || "unrecorded";

                    return (
                      <div
                        key={fingerprint !== "unrecorded" ? fingerprint : `hist-${idx}`}
                        onClick={() => {
                          onSelectResult(item);
                          onClose();
                        }}
                        className="p-3.5 rounded-xl border border-[#E6E1DA] dark:border-[#2C2824] bg-white dark:bg-[#1E1B18] hover:border-[#9FBEAA] dark:hover:border-emerald-700 cursor-pointer transition-all space-y-2 shadow-xs group"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`text-[10px] font-semibold px-2 py-0.5 rounded border uppercase font-mono ${getVerdictBadge(
                              verdict
                            )}`}
                          >
                            {verdict}
                          </span>
                          <span className="text-[11px] font-mono text-[#7D756D] dark:text-neutral-400">
                            {confidence}% Conf.
                          </span>
                        </div>

                        <p className="text-xs font-medium text-[#2D2A26] dark:text-[#EDE8E1] line-clamp-2 leading-snug group-hover:text-[#3E664C] dark:group-hover:text-emerald-400 transition-colors">
                          {scope}
                        </p>

                        <div className="flex items-center justify-between text-[10px] font-mono text-[#7D756D] dark:text-neutral-500 pt-1 border-t border-[#F4F1EC] dark:border-neutral-800">
                          <span className="truncate max-w-[180px]">
                            SHA: {fingerprint.slice(0, 16)}...
                          </span>
                          <span className="flex items-center gap-1 text-[#3E664C] dark:text-emerald-400 font-sans font-medium">
                            Load Dossier <ArrowUpRight className="w-3 h-3" />
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 4: ENGINE CASCADE & KEY POOL INTELLIGENCE */}
          {activeTab === "engine" && (
            <div className="space-y-4">
              <div className="p-3 bg-white dark:bg-[#1E1B18] border border-[#E6E1DA] dark:border-[#2C2824] rounded-xl text-xs space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#2D2A26] dark:text-[#EDE8E1] uppercase tracking-wider text-[10px] block">
                    Resilient Cascade Engine
                  </span>
                  <button
                    type="button"
                    onClick={refreshHealth}
                    disabled={isLoadingHealth}
                    className="p-1 text-[#7D756D] hover:text-[#2D2A26] dark:text-neutral-400 dark:hover:text-neutral-200 rounded hover:bg-[#F4F1EC] dark:hover:bg-neutral-800 transition-colors cursor-pointer"
                    title="Refresh Key Status"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isLoadingHealth ? "animate-spin" : ""}`} />
                  </button>
                </div>
                <p className="text-[#7D756D] dark:text-neutral-400 text-[11px] leading-relaxed">
                  Truth Weaver utilizes automatic cross-account key rotation and a multi-tier model fallback sequence.
                </p>
              </div>

              {/* TIER 1: GOOGLE GEMINI */}
              <div className="p-3.5 rounded-xl border border-[#E6E1DA] dark:border-[#2C2824] bg-white dark:bg-[#1E1B18] text-xs space-y-2.5 shadow-xs">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    <h4 className="font-semibold text-[#2D2A26] dark:text-[#EDE8E1]">
                      Tier 1: Google Gemini
                    </h4>
                  </div>
                  <span className="font-mono text-[11px] px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800 font-semibold">
                    {engineHealth?.gemini_keys_available ?? 0} Keys Active
                  </span>
                </div>

                <div className="space-y-1.5 pt-1 border-t border-[#F4F1EC] dark:border-neutral-800">
                  <span className="text-[10px] uppercase font-semibold text-[#7D756D] dark:text-neutral-400 block">
                    Active Model Fallback Order
                  </span>
                  <div className="space-y-1 font-mono text-[11px]">
                    <div className="flex items-center gap-2 text-[#2D2A26] dark:text-[#EDE8E1]">
                      <span className="w-4 h-4 rounded bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-300 flex items-center justify-center text-[10px] font-bold">1</span>
                      <span className="font-semibold">gemini-3.8-flash</span>
                      <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-sans ml-auto">Primary</span>
                    </div>
                    <div className="flex items-center gap-2 text-[#4A443F] dark:text-neutral-300">
                      <span className="w-4 h-4 rounded bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 flex items-center justify-center text-[10px] font-bold">2</span>
                      <span>gemini-3.7-flash</span>
                      <span className="text-[10px] text-[#7D756D] font-sans ml-auto">Fallback 1</span>
                    </div>
                    <div className="flex items-center gap-2 text-[#4A443F] dark:text-neutral-300">
                      <span className="w-4 h-4 rounded bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 flex items-center justify-center text-[10px] font-bold">3</span>
                      <span>gemini-3.6-flash</span>
                      <span className="text-[10px] text-[#7D756D] font-sans ml-auto">Fallback 2</span>
                    </div>
                    <div className="flex items-center gap-2 text-[#7D756D] dark:text-neutral-400">
                      <span className="w-4 h-4 rounded bg-neutral-100 dark:bg-neutral-800 text-neutral-500 flex items-center justify-center text-[10px]">4</span>
                      <span>gemini-flash-latest / lite</span>
                      <span className="text-[10px] text-[#7D756D] font-sans ml-auto">Failsafe</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* TIER 2 & 3: GROQ & OPENROUTER */}
              <div className="grid grid-cols-2 gap-2">
                <div className="p-3 rounded-xl border border-[#E6E1DA] dark:border-[#2C2824] bg-white dark:bg-[#1E1B18] text-xs space-y-1.5 shadow-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#2D2A26] dark:text-[#EDE8E1]">
                      Tier 2: Groq
                    </span>
                    <span className="font-mono text-[10px] font-bold text-[#3E664C] dark:text-emerald-400">
                      {engineHealth?.groq_keys_available ?? 0} Keys
                    </span>
                  </div>
                  <p className="text-[10px] font-mono text-[#7D756D] dark:text-neutral-400">
                    qwen/qwen3.8-27b
                    <br />
                    openai/gpt-oss-20b
                  </p>
                </div>

                <div className="p-3 rounded-xl border border-[#E6E1DA] dark:border-[#2C2824] bg-white dark:bg-[#1E1B18] text-xs space-y-1.5 shadow-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#2D2A26] dark:text-[#EDE8E1]">
                      Tier 3: OpenRouter
                    </span>
                    <span className="font-mono text-[10px] font-bold text-[#3E664C] dark:text-emerald-400">
                      {engineHealth?.openrouter_keys_available ?? 0} Keys
                    </span>
                  </div>
                  <p className="text-[10px] font-mono text-[#7D756D] dark:text-neutral-400 truncate">
                    deepseek-chat
                  </p>
                </div>
              </div>

              {/* GROUNDING & SEARCH CORROBORATION */}
              <div className="p-3.5 rounded-xl border border-[#E6E1DA] dark:border-[#2C2824] bg-white dark:bg-[#1E1B18] text-xs space-y-2 shadow-xs">
                <span className="font-semibold text-[#2D2A26] dark:text-[#EDE8E1] uppercase tracking-wider text-[10px] block">
                  Live Web Grounding Engines
                </span>
                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="font-semibold text-[#2D2A26] dark:text-[#EDE8E1] block">
                        Tavily OSINT Search
                      </span>
                      <span className="text-[10px] text-[#7D756D] dark:text-neutral-400">
                        Primary contextual web crawling
                      </span>
                    </div>
                    <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-[#F4F1EC] dark:bg-neutral-800 text-[#4A443F] dark:text-neutral-300 font-semibold">
                      {engineHealth?.tavily_keys_available ?? 0} Keys
                    </span>
                  </div>

                  <div className="flex items-center justify-between pt-1 border-t border-[#F4F1EC] dark:border-neutral-800">
                    <div>
                      <span className="font-semibold text-[#2D2A26] dark:text-[#EDE8E1] block">
                        SerpAPI Google Search
                      </span>
                      <span className="text-[10px] text-[#7D756D] dark:text-neutral-400">
                        Live Google search corroboration
                      </span>
                    </div>
                    <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-[#F4F1EC] dark:bg-neutral-800 text-[#4A443F] dark:text-neutral-300 font-semibold">
                      {engineHealth?.serpapi_keys_available ?? 0} Keys
                    </span>
                  </div>
                </div>
              </div>

              {/* MULTI-KEY ROTATION NOTE */}
              <div className="p-3 rounded-xl border border-blue-100 dark:border-blue-900/40 bg-blue-50/50 dark:bg-blue-950/20 text-xs space-y-1.5">
                <div className="flex items-center gap-1.5 text-blue-900 dark:text-blue-300 font-semibold text-[11px]">
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>Adding &amp; Rotating API Keys</span>
                </div>
                <p className="text-blue-800/80 dark:text-blue-300/70 text-[11px] leading-relaxed">
                  You can provide multiple keys per provider (separated by commas or newlines) in your project environment settings. If any key hits a quota or rate-limit (429/503), the engine automatically rotates to your next healthy key.
                </p>
              </div>
            </div>
          )}
        </div>
      </aside>
    </>
  );
};
