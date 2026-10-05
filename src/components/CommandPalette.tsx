import React, { useState, useEffect } from "react";
import {
  Search,
  Command,
  FileText,
  Sparkles,
  Sun,
  Moon,
  Shield,
  Layers,
  Table,
  CheckCircle,
  Network,
  X,
  Zap,
} from "lucide-react";
import { VerificationResult } from "../types/verification";
import { SAMPLE_DOSSIERS } from "../data/sampleDossiers";

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectSample: (key: string) => void;
  onOpenExports: () => void;
  onOpenHealth: () => void;
  onToggleTheme: () => void;
  isDarkMode: boolean;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  isOpen,
  onClose,
  onSelectSample,
  onOpenExports,
  onOpenHealth,
  onToggleTheme,
  isDarkMode,
}) => {
  const [query, setQuery] = useState("");

  // Keyboard shortcut listener
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (isOpen) onClose();
        else {
          // Open
        }
      }
      if (e.key === "Escape" && isOpen) {
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const scrollToSection = (id: string) => {
    onClose();
    setTimeout(() => {
      const el = document.getElementById(id);
      if (el) {
        el.scrollIntoView({ behavior: "smooth" });
      }
    }, 100);
  };

  const sampleEntries = Object.entries(SAMPLE_DOSSIERS).map(([key, item]) => ({
    id: `sample-${key}`,
    title: item.label,
    category: "Sample Investigations",
    description: item.description,
    action: () => {
      onSelectSample(key);
      onClose();
    },
    icon: <Sparkles className="w-4 h-4 text-amber-500" />,
  }));

  const navigationEntries = [
    {
      id: "nav-node-graph",
      title: "Interactive Verification Topology & Graph",
      category: "Jump to Section",
      description: "Inspect clusters and telemetry weights",
      action: () => scrollToSection("section-node-graph"),
      icon: <Network className="w-4 h-4 text-[#3E664C]" />,
    },
    {
      id: "nav-stance-matrix",
      title: "Claim-by-Source Consensus Matrix",
      category: "Jump to Section",
      description: "Atomic claims cross-referenced with wire sources",
      action: () => scrollToSection("section-stance-matrix"),
      icon: <Table className="w-4 h-4 text-sky-500" />,
    },
    {
      id: "nav-media-forensics",
      title: "Forensic Media Visualizer (ELA / Scrubber)",
      category: "Jump to Section",
      description: "Keyframe timeline, vocoder waveform, and ELA split lens",
      action: () => scrollToSection("section-media-visualizer"),
      icon: <Layers className="w-4 h-4 text-rose-500" />,
    },
    {
      id: "nav-sources",
      title: "Primary Sources & Grounding Archive",
      category: "Jump to Section",
      description: "Authoritative links, official statements, and debunks",
      action: () => scrollToSection("section-sources"),
      icon: <FileText className="w-4 h-4 text-neutral-500" />,
    },
  ];

  const actionEntries = [
    {
      id: "action-export",
      title: "OSINT Exports & Audit Trail (ClaimReview / Certificate)",
      category: "Quick Actions",
      description: "Schema.org ClaimReview JSON-LD and forensic certificate",
      action: () => {
        onClose();
        onOpenExports();
      },
      icon: <Shield className="w-4 h-4 text-emerald-600" />,
    },
    {
      id: "action-health",
      title: "Backend Diagnostic Health & Latency Ping",
      category: "Quick Actions",
      description: "Test FastAPI server connection and model pool availability",
      action: () => {
        onClose();
        onOpenHealth();
      },
      icon: <Zap className="w-4 h-4 text-amber-500" />,
    },
    {
      id: "action-theme",
      title: isDarkMode ? "Switch to Editorial Light Canvas" : "Switch to Night Inspection Mode",
      category: "Quick Actions",
      description: "Toggle warm minimalist light / dark aesthetic palette",
      action: () => {
        onToggleTheme();
        onClose();
      },
      icon: isDarkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-neutral-600" />,
    },
  ];

  const allItems = [...sampleEntries, ...navigationEntries, ...actionEntries];
  const filteredItems = query.trim()
    ? allItems.filter(
        (item) =>
          item.title.toLowerCase().includes(query.toLowerCase()) ||
          item.description.toLowerCase().includes(query.toLowerCase()) ||
          item.category.toLowerCase().includes(query.toLowerCase())
      )
    : allItems;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-20 p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="relative w-full max-w-xl bg-white dark:bg-[#1E1B18] rounded-2xl border border-[#E6E1DA] dark:border-[#2C2824] shadow-2xl overflow-hidden">
        {/* Search Input Bar */}
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-[#E6E1DA] dark:border-[#2C2824]">
          <Search className="w-4 h-4 text-[#7D756D] dark:text-neutral-400 shrink-0" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Type a command, search dossier sections, or switch case..."
            autoFocus
            className="flex-1 bg-transparent border-none outline-none text-sm text-[#2D2A26] dark:text-[#EDE8E1] placeholder:text-[#A8A095]"
          />
          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#F4F1EC] dark:bg-neutral-800 text-[#7D756D] dark:text-neutral-400 border border-[#E6E1DA] dark:border-neutral-700">
            ESC
          </span>
        </div>

        {/* Results List */}
        <div className="max-h-[380px] overflow-y-auto p-2 space-y-1">
          {filteredItems.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#7D756D] dark:text-neutral-400">
              No matching actions or sections found for "{query}".
            </div>
          ) : (
            filteredItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={item.action}
                className="w-full flex items-center justify-between p-2.5 rounded-xl hover:bg-[#FDFBF7] dark:hover:bg-[#151311] border border-transparent hover:border-[#E6E1DA] dark:hover:border-[#2C2824] transition-all text-left cursor-pointer group"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="p-1.5 rounded-lg bg-[#F4F1EC] dark:bg-neutral-800 group-hover:bg-white dark:group-hover:bg-[#2C2824] transition-colors shrink-0">
                    {item.icon}
                  </div>
                  <div className="min-w-0">
                    <span className="text-xs font-medium text-[#2D2A26] dark:text-[#EDE8E1] block truncate">
                      {item.title}
                    </span>
                    <span className="text-[10px] text-[#7D756D] dark:text-neutral-400 block truncate">
                      {item.description}
                    </span>
                  </div>
                </div>

                <span className="text-[9px] font-mono px-2 py-0.5 rounded-md bg-[#F4F1EC] dark:bg-neutral-800 text-[#7D756D] dark:text-neutral-400 shrink-0 ml-2">
                  {item.category}
                </span>
              </button>
            ))
          )}
        </div>

        {/* Footer info */}
        <div className="px-4 py-2 bg-[#FDFBF7] dark:bg-[#151311] border-t border-[#E6E1DA] dark:border-[#2C2824] flex items-center justify-between text-[11px] text-[#7D756D] dark:text-neutral-400 font-mono">
          <span>Truth Weaver Omnibar Navigator</span>
          <span className="flex items-center gap-1">
            <Command className="w-3 h-3" /> + K anywhere
          </span>
        </div>
      </div>
    </div>
  );
};
