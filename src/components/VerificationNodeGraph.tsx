import React, { useState } from "react";
import { VerificationResult } from "../types/verification";
import { InteractiveNodeInspector, NodeId, PIPELINE_NODE_ORDER, pipelineNodeDetails } from "./InteractiveNodeInspector";
import { Info, Network } from "lucide-react";

interface VerificationNodeGraphProps {
  result: VerificationResult;
}

export const VerificationNodeGraph: React.FC<VerificationNodeGraphProps> = ({ result }) => {
  const [selectedNode, setSelectedNode] = useState<NodeId | null>("claim_core");
  const claimId = result.fingerprint ? `W${result.fingerprint.slice(0, 4).toUpperCase()}` : "";
  const sourcesCount = result.sources?.length ?? 0;
  const printDetails = pipelineNodeDetails(result);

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
            What Went Into This Result
          </span>
        </div>
        <div className="no-print flex items-center gap-1 text-[11px] text-[#7D756D] dark:text-neutral-400">
          <Info className="w-3 h-3" />
          <span>Click a node for details</span>
        </div>
      </div>

      {/* Three clusters: what was retrieved, the claim and the model that answered, and the media checks */}
      <div className="no-print relative w-full overflow-hidden rounded-xl bg-gradient-to-b from-[#FDFBF7]/90 via-white/60 to-[#F4F1EC]/40 dark:from-[#1E1B18] dark:via-[#181614] dark:to-[#121110] border border-[#E6E1DA] dark:border-[#2C2824] p-4 sm:p-6 shadow-xs">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-center justify-items-center">
          
          {/* Cluster 1: Left - Evidence Retrieval (live web search and listed sources) */}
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
                onClick={() => handleNodeClick("web_search")}
                className="relative z-10 w-11 h-11 rounded-full bg-gradient-to-br from-[#F5EADA] via-[#DCB585] to-[#AC7A36] shadow-[0_0_20px_rgba(220,181,133,0.55)] flex items-center justify-center cursor-pointer hover:scale-110 active:scale-95 transition-transform"
                title="Live web search"
              >
                <div className="w-4 h-4 rounded-full bg-white/40 blur-[1px]" />
              </button>

              {/* Satellite Node 1: Live web search (Diamond) */}
              <button
                type="button"
                onClick={() => handleNodeClick("web_search")}
                className={`absolute top-6 left-6 p-1.5 rounded-full cursor-pointer transition-transform hover:scale-125 ${
                  selectedNode === "web_search" ? "ring-2 ring-[#9FBEAA] ring-offset-2 dark:ring-offset-neutral-900" : ""
                }`}
                title="Live web search"
              >
                <div className="w-4.5 h-4.5 rotate-45 rounded-xs bg-[#9FBEAA] shadow-[0_0_10px_rgba(159,190,170,0.6)]" />
              </button>

              {/* Satellite Node 2: Top Diamond Gold */}
              <button
                type="button"
                onClick={() => handleNodeClick("web_search")}
                className="absolute top-4 left-1/2 -translate-x-1/2 p-1 cursor-pointer transition-transform hover:scale-125"
                title="Live web search"
              >
                <div className="w-3 h-3 rotate-45 bg-[#DCB585] opacity-80" />
              </button>

              {/* Satellite Node 3: Glowing Blue Orb */}
              <button
                type="button"
                onClick={() => handleNodeClick("sources")}
                className="absolute top-8 right-8 p-1 cursor-pointer transition-transform hover:scale-125"
                title="Sources"
              >
                <div className="w-5 h-5 rounded-full bg-gradient-to-tr from-sky-400 to-sky-200 shadow-[0_0_12px_rgba(56,189,248,0.5)]" />
              </button>

              {/* Satellite Node 4: Sources */}
              <button
                type="button"
                onClick={() => handleNodeClick("sources")}
                className={`absolute bottom-8 right-8 p-1.5 rounded-full cursor-pointer transition-transform hover:scale-125 ${
                  selectedNode === "sources" ? "ring-2 ring-[#6F987D] ring-offset-2 dark:ring-offset-neutral-900" : ""
                }`}
                title="Sources"
              >
                <div className="w-3.5 h-3.5 rounded-full bg-[#6F987D] shadow-[0_0_8px_rgba(111,152,125,0.4)]" />
              </button>

              {/* Satellite Node 5: Gold Diamond Bottom Left */}
              <button
                type="button"
                onClick={() => handleNodeClick("web_search")}
                className="absolute bottom-8 left-8 p-1 cursor-pointer transition-transform hover:scale-125"
                title="Live web search"
              >
                <div className="w-3 h-3 rotate-45 bg-[#C89552] opacity-70" />
              </button>

              {/* Direct Node Labels */}
              <button
                type="button"
                onClick={() => handleNodeClick("web_search")}
                className="absolute -bottom-1 left-2 text-[10px] font-sans font-medium text-[#7D756D] hover:text-[#2D2A26] dark:text-[#9E9589] dark:hover:text-white transition-colors cursor-pointer"
              >
                Web Search
              </button>
              <button
                type="button"
                onClick={() => handleNodeClick("sources")}
                className="absolute -bottom-1 right-2 text-[10px] font-sans font-medium text-[#7D756D] hover:text-[#2D2A26] dark:text-[#9E9589] dark:hover:text-white transition-colors cursor-pointer"
              >
                {sourcesCount} {sourcesCount === 1 ? "Source" : "Sources"}
              </button>
            </div>

            <p className="mt-2 text-xs font-sans font-medium text-[#7D756D] dark:text-[#9E9589] tracking-tight">
              Search &amp; Sources
            </p>
          </div>

          {/* Cluster 2: Center - the claim, the model that answered, and the scores it reported */}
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
                title="Claim and verdict"
              >
                <div className="w-5 h-5 rounded-full bg-white/50 blur-[1px]" />
              </button>

              {/* Label below core orb */}
              <button
                type="button"
                onClick={() => handleNodeClick("claim_core")}
                className="absolute top-[138px] sm:top-[156px] text-center cursor-pointer group-hover:underline"
              >
                <span className="text-[11px] font-mono font-semibold text-[#2D2A26] dark:text-[#EDE8E1] tracking-tight block">
                  {claimId ? `Claim #${claimId}` : "Claim"}
                </span>
              </button>

              {/* Satellite: Answering model (Emerald Diamond) */}
              <button
                type="button"
                onClick={() => handleNodeClick("answering_model")}
                className={`absolute top-6 left-8 flex flex-col items-center cursor-pointer transition-transform hover:scale-110 ${
                  selectedNode === "answering_model" ? "ring-2 ring-[#6F987D] rounded-lg p-1" : ""
                }`}
                title="The model that answered"
              >
                <div className="w-5 h-5 rotate-45 rounded-xs bg-[#6F987D] shadow-[0_0_12px_rgba(111,152,125,0.6)]" />
                <span className="mt-1.5 text-[9px] font-sans text-[#7D756D] dark:text-[#9E9589] whitespace-nowrap">
                  Answering Model
                </span>
              </button>

              {/* Satellite: Model-reported scores (Glowing Blue Orb) */}
              <button
                type="button"
                onClick={() => handleNodeClick("model_scores")}
                className={`absolute top-7 right-7 flex flex-col items-center cursor-pointer transition-transform hover:scale-110 ${
                  selectedNode === "model_scores" ? "ring-2 ring-sky-400 rounded-lg p-1" : ""
                }`}
                title="Scores reported by the model"
              >
                <div className="w-6 h-6 rounded-full bg-gradient-to-tr from-sky-500 via-sky-400 to-sky-200 shadow-[0_0_16px_rgba(56,189,248,0.6)]" />
                <span className="mt-1 text-[9px] font-sans text-[#7D756D] dark:text-[#9E9589] whitespace-nowrap">
                  Model Scores
                </span>
              </button>
            </div>

            <p className="mt-2 text-xs font-sans font-medium text-[#2D2A26] dark:text-[#EDE8E1] tracking-tight">
              Claim &amp; Verdict
            </p>
          </div>

          {/* Cluster 3: Right - Media Checks (sensor readings and file provenance) */}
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
                onClick={() => handleNodeClick("media_sensors")}
                className="relative z-10 w-11 h-11 rounded-full bg-gradient-to-br from-[#F5EADA] via-[#DCB585] to-[#AC7A36] shadow-[0_0_20px_rgba(220,181,133,0.55)] flex items-center justify-center cursor-pointer hover:scale-110 active:scale-95 transition-transform"
                title="Media sensors"
              >
                <div className="w-4 h-4 rounded-full bg-white/40 blur-[1px]" />
              </button>

              {/* Satellite Node 1: Green diamond */}
              <button
                type="button"
                onClick={() => handleNodeClick("media_sensors")}
                className={`absolute top-7 left-7 p-1 cursor-pointer transition-transform hover:scale-125 ${
                  selectedNode === "media_sensors" ? "ring-2 ring-[#9FBEAA] rounded-full" : ""
                }`}
                title="Media sensors (Sightengine & Resemble AI)"
              >
                <div className="w-4.5 h-4.5 rotate-45 rounded-xs bg-[#9FBEAA] shadow-[0_0_10px_rgba(159,190,170,0.5)]" />
              </button>

              {/* Satellite Node 2: Blue Orb */}
              <button
                type="button"
                onClick={() => handleNodeClick("file_provenance")}
                className={`absolute top-7 right-7 p-1 cursor-pointer transition-transform hover:scale-125 ${
                  selectedNode === "file_provenance" ? "ring-2 ring-sky-400 rounded-full" : ""
                }`}
                title="File provenance"
              >
                <div className="w-5 h-5 rounded-full bg-gradient-to-tr from-sky-400 to-sky-200 shadow-[0_0_12px_rgba(56,189,248,0.5)]" />
              </button>

              {/* Satellite Node 3: Tiny Gold Satellite */}
              <button
                type="button"
                onClick={() => handleNodeClick("file_provenance")}
                className="absolute bottom-7 right-7 p-1 cursor-pointer"
                title="File provenance"
              >
                <div className="w-3 h-3 rounded-full bg-[#DCB585] opacity-70" />
              </button>

              <button
                type="button"
                onClick={() => handleNodeClick("media_sensors")}
                className="absolute -bottom-1 left-4 text-[10px] font-sans font-medium text-[#7D756D] hover:text-[#2D2A26] dark:text-[#9E9589] dark:hover:text-white transition-colors cursor-pointer"
              >
                Media Sensors
              </button>
              <button
                type="button"
                onClick={() => handleNodeClick("file_provenance")}
                className="absolute -bottom-1 right-4 text-[10px] font-sans font-medium text-[#7D756D] hover:text-[#2D2A26] dark:text-[#9E9589] dark:hover:text-white transition-colors cursor-pointer"
              >
                File Provenance
              </button>
            </div>

            <p className="mt-2 text-xs font-sans font-medium text-[#7D756D] dark:text-[#9E9589] tracking-tight">
              Media Checks
            </p>
          </div>

        </div>

        {/* Inline detail drawer for the selected node */}
        <InteractiveNodeInspector
          selectedNode={selectedNode}
          onClose={() => setSelectedNode(null)}
          result={result}
        />
      </div>

      {/* Printed in place of the graph: each node and the values it shows */}
      <dl className="hidden print:block rounded-xl border border-[#E6E1DA] divide-y divide-[#F4F1EC] px-4 text-xs">
        {PIPELINE_NODE_ORDER.map((id) => {
          const node = printDetails[id];
          return (
            <div key={id} className="py-2 grid grid-cols-[11rem_1fr] gap-3">
              <dt className="font-semibold text-[#2D2A26]">
                {node.title}
                <span className="block font-mono text-[10px] font-medium text-[#7D756D]">{node.statusBadge}</span>
              </dt>
              <dd className="text-[#4A443F] leading-relaxed">
                {node.telemetry.length > 0
                  ? node.telemetry.map((t) => `${t.label}: ${t.value}`).join("; ")
                  : node.description}
              </dd>
            </div>
          );
        })}
      </dl>
    </div>
  );
};
