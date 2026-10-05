import React from "react";
import {
  TrendingUp,
  Activity,
  Zap,
  Bot,
  Globe,
  Clock,
  ShieldCheck,
  AlertTriangle,
  Radio,
  Share2,
  Layers,
} from "lucide-react";
import { VerificationResult, TrendPropagationData } from "../types/verification";
import { generateClaimTrendPropagation } from "../data/trendIntelligence";

interface ClaimTrendVisualizerProps {
  result: VerificationResult;
}

export const ClaimTrendVisualizer: React.FC<ClaimTrendVisualizerProps> = ({ result }) => {
  const ov = result.data.overall_verdict;
  const social = result.social_context || result.data.social_context;

  // Use embedded trend data or generate realistic forensic trajectory
  const trendData: TrendPropagationData =
    result.data.trend_propagation ||
    generateClaimTrendPropagation(
      ov.verdict_label,
      result.is_video || Boolean(result.media_preview),
      social?.platform
    );

  const isContradicted = ov.verdict_label === "Contradicted";
  const isMisleading = ov.verdict_label === "Misleading";
  const isFalse = isContradicted || isMisleading;

  return (
    <div className="rounded-xl border border-[#E6E1DA] dark:border-[#2C2824] bg-white dark:bg-[#1E1B18] p-5 shadow-xs space-y-4">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#E6E1DA] dark:border-[#2C2824] pb-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#3E664C]/10 dark:bg-emerald-500/20 text-[#3E664C] dark:text-emerald-400 flex items-center justify-center">
            <TrendingUp className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-[#2D2A26] dark:text-[#EDE8E1] flex items-center gap-2">
              Viral Propagation &amp; Trend Trajectory Analysis
              <span
                className={`text-[10px] font-bold font-mono px-2 py-0.5 rounded-full ${
                  trendData.velocity_status === "Surging"
                    ? "bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border border-rose-300"
                    : trendData.velocity_status === "Peaking"
                    ? "bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300"
                    : "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-300"
                }`}
              >
                {trendData.velocity_status.toUpperCase()}
              </span>
            </h3>
            <p className="text-xs text-[#7D756D] dark:text-neutral-400">
              Measuring cross-platform diffusion velocity, algorithmic amplification, and bot swarm activity
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs font-mono text-[#7D756D] dark:text-neutral-400">
          <span>Lifecycle:</span>
          <span className="font-semibold text-[#2D2A26] dark:text-[#EDE8E1] bg-[#F4F1EC] dark:bg-neutral-800 px-2 py-0.5 rounded">
            {trendData.lifecycle_stage}
          </span>
        </div>
      </div>

      {/* 4 Metric Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div className="p-3 rounded-lg bg-[#F8F6F1] dark:bg-[#151311] border border-[#E6E1DA] dark:border-[#2C2824] space-y-1">
          <span className="text-[10px] font-semibold text-[#7D756D] uppercase tracking-wider block">
            Virality Score
          </span>
          <div className="text-xl font-bold font-mono text-[#2D2A26] dark:text-[#EDE8E1]">
            {trendData.virality_score}/100
          </div>
          <p className="text-[10px] text-[#7D756D]">Algorithmic velocity index</p>
        </div>

        <div className="p-3 rounded-lg bg-[#F8F6F1] dark:bg-[#151311] border border-[#E6E1DA] dark:border-[#2C2824] space-y-1">
          <span className="text-[10px] font-semibold text-[#7D756D] uppercase tracking-wider block">
            Estimated Reach
          </span>
          <div className="text-xl font-bold font-mono text-[#2D2A26] dark:text-[#EDE8E1]">
            {trendData.estimated_reach}
          </div>
          <p className="text-[10px] text-[#7D756D]">Cumulative audience exposures</p>
        </div>

        <div className="p-3 rounded-lg bg-[#F8F6F1] dark:bg-[#151311] border border-[#E6E1DA] dark:border-[#2C2824] space-y-1">
          <span className="text-[10px] font-semibold text-[#7D756D] uppercase tracking-wider block">
            Bot Amplification
          </span>
          <div className="text-xl font-bold font-mono text-rose-600 dark:text-rose-400">
            {trendData.bot_amplification_ratio_percent}%
          </div>
          <p className="text-[10px] text-[#7D756D]">Non-human inauthentic shares</p>
        </div>

        <div className="p-3 rounded-lg bg-[#F8F6F1] dark:bg-[#151311] border border-[#E6E1DA] dark:border-[#2C2824] space-y-1">
          <span className="text-[10px] font-semibold text-[#7D756D] uppercase tracking-wider block">
            Contagion Risk
          </span>
          <div
            className={`text-xl font-bold font-mono ${
              trendData.cross_platform_contagion_risk === "High"
                ? "text-rose-600 dark:text-rose-400"
                : trendData.cross_platform_contagion_risk === "Moderate"
                ? "text-amber-600 dark:text-amber-400"
                : "text-emerald-600 dark:text-emerald-400"
            }`}
          >
            {trendData.cross_platform_contagion_risk}
          </div>
          <p className="text-[10px] text-[#7D756D]">Cross-network breakout potential</p>
        </div>
      </div>

      {/* Narrative Lifecycle Stage Flow */}
      <div className="p-3.5 rounded-lg bg-[#FDFBF7] dark:bg-[#151311] border border-[#E6E1DA] dark:border-[#2C2824] space-y-2.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-[#2D2A26] dark:text-[#EDE8E1]">
            Propagation Curve &amp; Intervention Timeline
          </span>
          <span className="text-[10px] font-mono text-[#7D756D]">
            Debunk Intervention: T+{trendData.hours_to_first_debunk || 3.6}h
          </span>
        </div>

        {/* Milestone Steps Bar */}
        <div className="grid grid-cols-5 gap-1.5 text-center text-[10px]">
          {[
            { label: "1. Emergence", status: "Past" },
            { label: "2. Seed Virality", status: "Past" },
            { label: "3. Peak Surge", status: "Past" },
            { label: "4. Fact-Check Debunk", status: isFalse ? "Active" : "Past" },
            { label: "5. Decay / Suppressed", status: isFalse ? "Current" : "Terminal" },
          ].map((step, idx) => (
            <div
              key={step.label}
              className={`p-1.5 rounded-md border font-medium ${
                idx === 3 && isFalse
                  ? "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 font-bold"
                  : idx === 4
                  ? "bg-[#F4F1EC] dark:bg-neutral-800 border-neutral-300 dark:border-neutral-700 text-[#2D2A26] dark:text-[#EDE8E1]"
                  : "bg-white dark:bg-[#1E1B18] border-[#E6E1DA] dark:border-[#2C2824] text-[#7D756D] dark:text-neutral-400"
              }`}
            >
              <div>{step.label}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Platform Diffusion Breakdown */}
      {trendData.platform_breakdown && trendData.platform_breakdown.length > 0 && (
        <div className="space-y-2 pt-1">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#7D756D] block">
            Estimated Platform Diffusion Breakdown:
          </span>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {trendData.platform_breakdown.map((p) => (
              <div
                key={p.platform}
                className="p-2 rounded-lg bg-[#F8F6F1] dark:bg-[#151311] border border-[#E6E1DA] dark:border-[#2C2824] text-xs flex items-center justify-between"
              >
                <span className="font-medium text-[#2D2A26] dark:text-[#EDE8E1] truncate">
                  {p.platform}
                </span>
                <span className="font-mono font-bold text-[#3E664C] dark:text-emerald-400">
                  {p.share_percent}%
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
