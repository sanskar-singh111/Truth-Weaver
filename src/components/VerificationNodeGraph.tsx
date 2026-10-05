import React, { useState } from "react";
import { VerificationResult } from "../types/verification";
import { InteractiveNodeInspector, NodeId } from "./InteractiveNodeInspector";
import { Info, Network } from "lucide-react";

interface VerificationNodeGraphProps {
  result: VerificationResult;
}

export const VerificationNodeGraph: React.FC<VerificationNodeGraphProps> = ({ result }) => {
  const [selectedNode, setSelectedNode] = useState<NodeId | null>("claim_core");
  const claimId = result.fingerprint ? `W${result.fingerprint.slice(0, 4).toUpperCase()}` : "W7890";
  const sourcesCount = result.sources?.length || 4;

  const handleNodeClick = (node: NodeId) => {
    setSelectedNode((prev) => (prev === node ? null : node));
  };

  return (
    <div className="w-full py-4 sm:py-5 select-none" id="section-node-graph">
      {/* Header with Subtitle & Hint */}
      <div className="flex items-center justify-between mb-2.5 px-1">
        <div className="flex items-center gap-2">
          <Network className="w-3.5 h-3.5 text-[#3E664C] dark:text-emerald-400" />
          <span className="text-xs font-medium text-[#2D2A26] dark:text-[#EDE8E1] tracking-tight">
            Verification Topology & Corroboration Clusters
          </span>
        </div>
        <div className="flex items-center gap-1 text-[11px] text-[#7D756D] dark:text-neutral-400">
          <Info className="w-3 h-3" />
          <span>Click any node to inspect sub-telemetry</span>
        </div>
      </div>

      {/* Visual Canvas matching the editorial reference image */}
      <div className="relative w-full overflow-hidden rounded-xl bg-gradient-to-b from-[#FDFBF7]/90 via-white/60 to-[#F4F1EC]/40 dark:from-[#1E1B18] dark:via-[#181614] dark:to-[#121110] border border-[#E6E1DA] dark:border-[#2C2824] p-4 sm:p-6 shadow-xs">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-center justify-items-center">
          
          {/* Cluster 1: Left - Evidence Ingestion & Provenance */}
          <div className="flex flex-col items-center text-center group w-full">
            <div className="relative w-44 h-44 sm:w-52 sm:h-52 flex items-center justify-center">
              {/* Radiating branches SVG */}
              <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 200 200">
                <defs>
                  <linearGradient id="lineGrad1" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#C89552" stopOpacity="0.45" />
                    <stop offset="100%" stopColor="#6F987D" stopOpacity="0.25" />
                  </linearGradient>
                </defs>
                <line x1="100" y1="100" x2="45" y2="50" stroke="url(#lineGrad1)" strokeWidth="1.2" strokeDasharray="3 3" />
                <line x1="100" y1="100" x2="100" y2="35" stroke="url(#lineGrad1)" strokeWidth="1.2" />
                <line x1="100" y1="100" x2="155" y2="55" stroke="url(#lineGrad1)" strokeWidth="1.2" />
                <line x1="100" y1="100" x2="45" y2="150" stroke="url(#lineGrad1)" strokeWidth="1.2" />
                <line x1="100" y1="100" x2="155" y2="145" stroke="url(#lineGrad1)" strokeWidth="1.2" strokeDasharray="2 2" />
                <line x1="100" y1="100" x2="100" y2="165" stroke="url(#lineGrad1)" strokeWidth="1.2" />
              </svg>

              {/* Center Golden Orb */}
              <button
                type="button"
                onClick={() => handleNodeClick("fact_check_api")}
                className="relative z-10 w-11 h-11 rounded-full bg-gradient-to-br from-[#F5EADA] via-[#DCB585] to-[#AC7A36] shadow-[0_0_20px_rgba(220,181,133,0.55)] flex items-center justify-center cursor-pointer hover:scale-110 active:scale-95 transition-transform"
                title="Inspect Ingestion Subsystem"
              >
                <div className="w-4 h-4 rounded-full bg-white/40 blur-[1px]" />
              </button>

              {/* Satellite Node 1: Fact-Check API (Diamond) */}
              <button
                type="button"
                onClick={() => handleNodeClick("fact_check_api")}
                className={`absolute top-6 left-6 p-1.5 rounded-full cursor-pointer transition-transform hover:scale-125 ${
                  selectedNode === "fact_check_api" ? "ring-2 ring-[#9FBEAA] ring-offset-2 dark:ring-offset-neutral-900" : ""
                }`}
                title="Google Fact-Check Tools API"
              >
                <div className="w-4.5 h-4.5 rotate-45 rounded-xs bg-[#9FBEAA] shadow-[0_0_10px_rgba(159,190,170,0.6)]" />
              </button>

              {/* Satellite Node 2: Top Diamond Gold */}
              <button
                type="button"
                onClick={() => handleNodeClick("fact_check_api")}
                className="absolute top-4 left-1/2 -translate-x-1/2 p-1 cursor-pointer transition-transform hover:scale-125"
                title="Indexed Archival Feeds"
              >
                <div className="w-3 h-3 rotate-45 bg-[#DCB585] opacity-80" />
              </button>

              {/* Satellite Node 3: Glowing Blue Orb */}
              <button
                type="button"
                onClick={() => handleNodeClick("c2pa_provenance")}
                className="absolute top-8 right-8 p-1 cursor-pointer transition-transform hover:scale-125"
                title="Cryptographic Hash Verification"
              >
                <div className="w-5 h-5 rounded-full bg-gradient-to-tr from-sky-400 to-sky-200 shadow-[0_0_12px_rgba(56,189,248,0.5)]" />
              </button>

              {/* Satellite Node 4: Mint C2PA */}
              <button
                type="button"
                onClick={() => handleNodeClick("c2pa_provenance")}
                className={`absolute bottom-8 right-8 p-1.5 rounded-full cursor-pointer transition-transform hover:scale-125 ${
                  selectedNode === "c2pa_provenance" ? "ring-2 ring-[#6F987D] ring-offset-2 dark:ring-offset-neutral-900" : ""
                }`}
                title="C2PA Content Credentials"
              >
                <div className="w-3.5 h-3.5 rounded-full bg-[#6F987D] shadow-[0_0_8px_rgba(111,152,125,0.4)]" />
              </button>

              {/* Satellite Node 5: Gold Diamond Bottom Left */}
              <button
                type="button"
                onClick={() => handleNodeClick("fact_check_api")}
                className="absolute bottom-8 left-8 p-1 cursor-pointer transition-transform hover:scale-125"
              >
                <div className="w-3 h-3 rotate-45 bg-[#C89552] opacity-70" />
              </button>

              {/* Direct Node Labels */}
              <button
                type="button"
                onClick={() => handleNodeClick("fact_check_api")}
                className="absolute -bottom-1 left-2 text-[10px] font-sans font-medium text-[#7D756D] hover:text-[#2D2A26] dark:text-[#9E9589] dark:hover:text-white transition-colors cursor-pointer"
              >
                Fact-Check API
              </button>
              <button
                type="button"
                onClick={() => handleNodeClick("c2pa_provenance")}
                className="absolute -bottom-1 right-2 text-[10px] font-sans font-medium text-[#7D756D] hover:text-[#2D2A26] dark:text-[#9E9589] dark:hover:text-white transition-colors cursor-pointer"
              >
                C2PA Provenance
              </button>
            </div>

            <p className="mt-2 text-xs font-sans font-medium text-[#7D756D] dark:text-[#9E9589] tracking-tight">
              Evidence Ingestion & Syndication
            </p>
          </div>

          {/* Cluster 2: Center - Truth Hub (Claim & Satellites) */}
          <div className="flex flex-col items-center text-center group w-full">
            <div className="relative w-52 h-52 sm:w-60 sm:h-60 flex items-center justify-center">
              {/* Radiating branches SVG */}
              <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 240 240">
                <defs>
                  <linearGradient id="lineGrad2" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#DCB585" stopOpacity="0.55" />
                    <stop offset="100%" stopColor="#4A7A5B" stopOpacity="0.3" />
                  </linearGradient>
                </defs>
                <line x1="120" y1="120" x2="60" y2="60" stroke="url(#lineGrad2)" strokeWidth="1.3" />
                <line x1="120" y1="120" x2="120" y2="40" stroke="url(#lineGrad2)" strokeWidth="1.3" />
                <line x1="120" y1="120" x2="180" y2="60" stroke="url(#lineGrad2)" strokeWidth="1.3" />
                <line x1="120" y1="120" x2="50" y2="170" stroke="url(#lineGrad2)" strokeWidth="1.3" strokeDasharray="3 3" />
                <line x1="120" y1="120" x2="120" y2="195" stroke="url(#lineGrad2)" strokeWidth="1.3" />
                <line x1="120" y1="120" x2="190" y2="170" stroke="url(#lineGrad2)" strokeWidth="1.3" />
              </svg>

              {/* Center Golden Core Orb with Claim Stamp */}
              <button
                type="button"
                onClick={() => handleNodeClick("claim_core")}
                className={`relative z-10 w-14 h-14 rounded-full bg-gradient-to-br from-[#FDFBF7] via-[#DCB585] to-[#AC7A36] shadow-[0_0_28px_rgba(220,181,133,0.65)] flex flex-col items-center justify-center border border-white/60 dark:border-white/30 cursor-pointer hover:scale-110 active:scale-95 transition-transform ${
                  selectedNode === "claim_core" ? "ring-4 ring-[#DCB585]/70" : ""
                }`}
                title="Inspect Central Claim Core"
              >
                <div className="w-5 h-5 rounded-full bg-white/50 blur-[1px]" />
              </button>

              {/* Label below core orb */}
              <button
                type="button"
                onClick={() => handleNodeClick("claim_core")}
                className="absolute top-[138px] text-center cursor-pointer group-hover:underline"
              >
                <span className="text-[11px] font-mono font-semibold text-[#2D2A26] dark:text-[#EDE8E1] tracking-tight block">
                  Claim #{claimId}
                </span>
                <span className="text-[9px] font-sans text-[#7D756D] dark:text-[#9E9589] block">
                  (Sept 2026)
                </span>
              </button>

              {/* Satellite: Tavily Search Graph Left (Emerald Diamond) */}
              <button
                type="button"
                onClick={() => handleNodeClick("tavily_search")}
                className={`absolute top-6 left-8 flex flex-col items-center cursor-pointer transition-transform hover:scale-110 ${
                  selectedNode === "tavily_search" ? "ring-2 ring-[#6F987D] rounded-lg p-1" : ""
                }`}
                title="Tavily Real-Time OSINT Search"
              >
                <div className="w-5 h-5 rotate-45 rounded-xs bg-[#6F987D] shadow-[0_0_12px_rgba(111,152,125,0.6)]" />
                <span className="mt-1.5 text-[9px] font-sans text-[#7D756D] dark:text-[#9E9589] whitespace-nowrap">
                  Tavily Search Graph
                </span>
              </button>

              {/* Satellite: Source Reputation db Right (Glowing Blue Orb) */}
              <button
                type="button"
                onClick={() => handleNodeClick("source_reputation")}
                className={`absolute top-7 right-7 flex flex-col items-center cursor-pointer transition-transform hover:scale-110 ${
                  selectedNode === "source_reputation" ? "ring-2 ring-sky-400 rounded-lg p-1" : ""
                }`}
                title="Source Reputation Database"
              >
                <div className="w-6 h-6 rounded-full bg-gradient-to-tr from-sky-500 via-sky-400 to-sky-200 shadow-[0_0_16px_rgba(56,189,248,0.6)]" />
                <span className="mt-1 text-[9px] font-sans text-[#7D756D] dark:text-[#9E9589] whitespace-nowrap">
                  Source Reputation db
                </span>
              </button>

              {/* Satellite: Fact Check API (Bottom Left) */}
              <button
                type="button"
                onClick={() => handleNodeClick("fact_check_api")}
                className="absolute bottom-5 left-5 flex flex-col items-center cursor-pointer hover:text-[#2D2A26] dark:hover:text-white"
              >
                <span className="text-[9px] font-sans font-medium text-[#7D756D] dark:text-[#9E9589]">
                  Fact-Check API
                </span>
              </button>

              {/* Satellite: Source Reputation (Bottom Right) */}
              <button
                type="button"
                onClick={() => handleNodeClick("source_reputation")}
                className="absolute bottom-5 right-5 flex flex-col items-center cursor-pointer hover:text-[#2D2A26] dark:hover:text-white"
              >
                <span className="text-[9px] font-sans font-medium text-[#7D756D] dark:text-[#9E9589]">
                  Independence db
                </span>
              </button>
            </div>

            <p className="mt-2 text-xs font-sans font-medium text-[#2D2A26] dark:text-[#EDE8E1] tracking-tight">
              Truth Hub (Central Orchestrator)
            </p>
          </div>

          {/* Cluster 3: Right - Multimodal Forensics & Cross-Referenced Wire Sources */}
          <div className="flex flex-col items-center text-center group w-full">
            <div className="relative w-44 h-44 sm:w-52 sm:h-52 flex items-center justify-center">
              {/* Radiating branches SVG */}
              <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 200 200">
                <defs>
                  <linearGradient id="lineGrad3" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#DCB585" stopOpacity="0.45" />
                    <stop offset="100%" stopColor="#38BDF8" stopOpacity="0.25" />
                  </linearGradient>
                </defs>
                <line x1="100" y1="100" x2="45" y2="60" stroke="url(#lineGrad3)" strokeWidth="1.2" strokeDasharray="3 3" />
                <line x1="100" y1="100" x2="100" y2="40" stroke="url(#lineGrad3)" strokeWidth="1.2" />
                <line x1="100" y1="100" x2="155" y2="65" stroke="url(#lineGrad3)" strokeWidth="1.2" />
                <line x1="100" y1="100" x2="50" y2="145" stroke="url(#lineGrad3)" strokeWidth="1.2" />
                <line x1="100" y1="100" x2="150" y2="145" stroke="url(#lineGrad3)" strokeWidth="1.2" />
              </svg>

              {/* Center Golden Orb */}
              <button
                type="button"
                onClick={() => handleNodeClick("wire_sources")}
                className="relative z-10 w-11 h-11 rounded-full bg-gradient-to-br from-[#F5EADA] via-[#DCB585] to-[#AC7A36] shadow-[0_0_20px_rgba(220,181,133,0.55)] flex items-center justify-center cursor-pointer hover:scale-110 active:scale-95 transition-transform"
                title="Cross-Referenced Wire Outlets"
              >
                <div className="w-4 h-4 rounded-full bg-white/40 blur-[1px]" />
              </button>

              {/* Satellite Node 1: Green diamond */}
              <button
                type="button"
                onClick={() => handleNodeClick("acoustic_ela")}
                className={`absolute top-7 left-7 p-1 cursor-pointer transition-transform hover:scale-125 ${
                  selectedNode === "acoustic_ela" ? "ring-2 ring-[#9FBEAA] rounded-full" : ""
                }`}
                title="Acoustic Spectral Analysis"
              >
                <div className="w-4.5 h-4.5 rotate-45 rounded-xs bg-[#9FBEAA] shadow-[0_0_10px_rgba(159,190,170,0.5)]" />
              </button>

              {/* Satellite Node 2: Blue Orb */}
              <button
                type="button"
                onClick={() => handleNodeClick("wire_sources")}
                className={`absolute top-7 right-7 p-1 cursor-pointer transition-transform hover:scale-125 ${
                  selectedNode === "wire_sources" ? "ring-2 ring-sky-400 rounded-full" : ""
                }`}
                title="Wire Corroborators"
              >
                <div className="w-5 h-5 rounded-full bg-gradient-to-tr from-sky-400 to-sky-200 shadow-[0_0_12px_rgba(56,189,248,0.5)]" />
              </button>

              {/* Satellite Node 3: Tiny Gold Satellite */}
              <button
                type="button"
                onClick={() => handleNodeClick("wire_sources")}
                className="absolute bottom-7 right-7 p-1 cursor-pointer"
              >
                <div className="w-3 h-3 rounded-full bg-[#DCB585] opacity-70" />
              </button>

              <button
                type="button"
                onClick={() => handleNodeClick("acoustic_ela")}
                className="absolute -bottom-1 left-4 text-[10px] font-sans font-medium text-[#7D756D] hover:text-[#2D2A26] dark:text-[#9E9589] dark:hover:text-white transition-colors cursor-pointer"
              >
                Acoustic ELA
              </button>
              <button
                type="button"
                onClick={() => handleNodeClick("wire_sources")}
                className="absolute -bottom-1 right-4 text-[10px] font-sans font-medium text-[#7D756D] hover:text-[#2D2A26] dark:text-[#9E9589] dark:hover:text-white transition-colors cursor-pointer"
              >
                {sourcesCount} Wire Sources
              </button>
            </div>

            <p className="mt-2 text-xs font-sans font-medium text-[#7D756D] dark:text-[#9E9589] tracking-tight">
              Cross-Examined Grounding & Consensus
            </p>
          </div>

        </div>

        {/* Inline Interactive Telemetry Inspector Drawer */}
        <InteractiveNodeInspector
          selectedNode={selectedNode}
          onClose={() => setSelectedNode(null)}
          result={result}
        />
      </div>
    </div>
  );
};
