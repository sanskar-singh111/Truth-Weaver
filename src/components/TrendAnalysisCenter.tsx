import React, { useState, useMemo } from "react";
import {
  TrendingUp,
  TrendingDown,
  Activity,
  ShieldAlert,
  ShieldCheck,
  Zap,
  Bot,
  Globe,
  Clock,
  Filter,
  Download,
  Share2,
  AlertTriangle,
  Layers,
  ArrowUpRight,
  Eye,
  CheckCircle2,
  Search,
  Sparkles,
  Radio,
  FileText,
  Copy,
  Check,
} from "lucide-react";
import {
  TIMEFRAME_METRICS,
  DISINFORMATION_CLUSTERS,
  PLATFORM_VECTORS,
  TIMELINE_VELOCITY_24H,
  TIMELINE_VELOCITY_7D,
  TIMELINE_VELOCITY_30D,
  DisinformationCluster,
} from "../data/trendIntelligence";

interface TrendAnalysisCenterProps {
  onVerifySampleClaim?: (claimText: string) => void;
  onClose?: () => void;
  isModal?: boolean;
}

export const TrendAnalysisCenter: React.FC<TrendAnalysisCenterProps> = ({
  onVerifySampleClaim,
  onClose,
  isModal = false,
}) => {
  const [selectedTimeframe, setSelectedTimeframe] = useState<"24h" | "7d" | "30d" | "90d">("7d");
  const [selectedCategory, setSelectedCategory] = useState<string>("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [activeHoverPoint, setActiveHoverPoint] = useState<number | null>(null);
  const [copiedBriefing, setCopiedBriefing] = useState(false);

  const metrics = TIMEFRAME_METRICS[selectedTimeframe];

  // Pick timeline data based on selected timeframe
  const timelineData = useMemo(() => {
    switch (selectedTimeframe) {
      case "24h":
        return TIMELINE_VELOCITY_24H;
      case "30d":
      case "90d":
        return TIMELINE_VELOCITY_30D;
      case "7d":
      default:
        return TIMELINE_VELOCITY_7D;
    }
  }, [selectedTimeframe]);

  // Filter clusters
  const filteredClusters = useMemo(() => {
    return DISINFORMATION_CLUSTERS.filter((c) => {
      const matchesCategory = selectedCategory === "All" || c.category === selectedCategory;
      const q = searchQuery.toLowerCase().trim();
      const matchesQuery =
        !q ||
        c.narrativeTitle.toLowerCase().includes(q) ||
        c.sampleClaim.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q) ||
        c.primaryVector.toLowerCase().includes(q);
      return matchesCategory && matchesQuery;
    });
  }, [selectedCategory, searchQuery]);

  // Calculate SVG Chart dimensions and paths
  const chartWidth = 600;
  const chartHeight = 180;
  const paddingX = 40;
  const paddingY = 24;
  const innerWidth = chartWidth - paddingX * 2;
  const innerHeight = chartHeight - paddingY * 2;

  const maxVal = Math.max(...timelineData.map((d) => d.misinfoVolume)) * 1.15;

  const misinfoPoints = timelineData.map((d, i) => {
    const x = paddingX + (i / (timelineData.length - 1)) * innerWidth;
    const y = chartHeight - paddingY - (d.misinfoVolume / maxVal) * innerHeight;
    return { x, y, data: d };
  });

  const debunkPoints = timelineData.map((d, i) => {
    const x = paddingX + (i / (timelineData.length - 1)) * innerWidth;
    const y = chartHeight - paddingY - (d.interventionsVolume / maxVal) * innerHeight;
    return { x, y, data: d };
  });

  const makeAreaPath = (points: Array<{ x: number; y: number }>) => {
    if (points.length === 0) return "";
    let d = `M ${points[0].x} ${chartHeight - paddingY} L ${points[0].x} ${points[0].y}`;
    for (let i = 1; i < points.length; i++) {
      const prev = points[i - 1];
      const curr = points[i];
      const midX = (prev.x + curr.x) / 2;
      d += ` C ${midX} ${prev.y}, ${midX} ${curr.y}, ${curr.x} ${curr.y}`;
    }
    d += ` L ${points[points.length - 1].x} ${chartHeight - paddingY} Z`;
    return d;
  };

  const makeLinePath = (points: Array<{ x: number; y: number }>) => {
    if (points.length === 0) return "";
    let d = `M ${points[0].x} ${points[0].y}`;
    for (let i = 1; i < points.length; i++) {
      const prev = points[i - 1];
      const curr = points[i];
      const midX = (prev.x + curr.x) / 2;
      d += ` C ${midX} ${prev.y}, ${midX} ${curr.y}, ${curr.x} ${curr.y}`;
    }
    return d;
  };

  const handleExportBriefing = () => {
    const briefingText = `# Truth Weaver OSINT Disinformation Trend Briefing
Generated: ${new Date().toISOString()} | Surveillance Timeframe: ${selectedTimeframe.toUpperCase()}
Total Claims Monitored: ${metrics.totalClaimsMonitored} | Velocity Surge: ${metrics.viralityVelocityChange}
Synthetic AI Media Ratio: ${metrics.syntheticMediaPercent}% | Bot Swarm Amplification: ${metrics.botAmplificationPercent}%
Average Turnaround to Debunk: ${metrics.avgDebunkHours} hours

## Priority Disinformation Narrative Clusters
${DISINFORMATION_CLUSTERS.map(
  (c, i) =>
    `\n### ${i + 1}. [${c.severity.toUpperCase()}] ${c.narrativeTitle}
- Category: ${c.category} | Velocity: ${c.velocityChange}
- Primary Vector: ${c.primaryVector} | Est. Impressions: ${c.estimatedImpressions}
- Bot Amplification: ${c.botSwarmPercent}% | Status: ${c.status}
- Fact-Check Corroboration: ${c.keyDebunkFact}`
).join("\n")}

## Cross-Platform Vector Distribution
${PLATFORM_VECTORS.map((p) => `- ${p.platform}: ${p.sharePercent}% (Modality: ${p.dominantModality})`).join("\n")}
`;

    navigator.clipboard.writeText(briefingText);
    setCopiedBriefing(true);
    setTimeout(() => setCopiedBriefing(false), 2000);
  };

  return (
    <div className="w-full space-y-6">
      {/* Top Controls & Surveillance Status */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl bg-white dark:bg-[#1E1B18] border border-[#E6E1DA] dark:border-[#2C2824] shadow-xs">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#3E664C]/10 dark:bg-emerald-500/20 text-[#3E664C] dark:text-emerald-400 flex items-center justify-center shrink-0">
            <TrendingUp className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-[#2D2A26] dark:text-[#EDE8E1]">
                Disinformation Trend &amp; Propagation Intelligence
              </h2>
              <span className="flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                Live Radar Active
              </span>
            </div>
            <p className="text-xs text-[#7D756D] dark:text-neutral-400 mt-0.5">
              Aggregated viral trajectory, bot swarms, and synthetic AI contagion across social channels
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
          {/* Timeframe Switcher */}
          <div className="flex items-center p-1 rounded-lg bg-[#F4F1EC] dark:bg-[#151311] border border-[#E6E1DA] dark:border-[#2C2824] text-xs font-medium">
            {(["24h", "7d", "30d", "90d"] as const).map((tf) => (
              <button
                key={tf}
                type="button"
                onClick={() => setSelectedTimeframe(tf)}
                className={`px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                  selectedTimeframe === tf
                    ? "bg-white dark:bg-[#201D19] text-[#2D2A26] dark:text-[#EDE8E1] shadow-xs font-semibold"
                    : "text-[#7D756D] dark:text-neutral-400 hover:text-[#2D2A26]"
                }`}
              >
                {tf.toUpperCase()}
              </button>
            ))}
          </div>

          {/* Export Briefing Button */}
          <button
            type="button"
            onClick={handleExportBriefing}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D9D2C7] dark:border-[#38332E] hover:bg-[#F4F1EC] dark:hover:bg-[#282420] text-xs font-medium text-[#2D2A26] dark:text-[#EDE8E1] transition-colors cursor-pointer"
            title="Copy OSINT Disinformation Briefing to Clipboard"
          >
            {copiedBriefing ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span className="text-emerald-700 dark:text-emerald-400">Briefing Copied!</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5 text-[#7D756D] dark:text-neutral-400" />
                <span>Export Briefing</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* 4 Macro Trend Indicators */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {/* Metric 1: Virality Velocity */}
        <div className="p-4 rounded-xl bg-white dark:bg-[#1E1B18] border border-[#E6E1DA] dark:border-[#2C2824] shadow-xs space-y-2">
          <div className="flex items-center justify-between text-[#7D756D] dark:text-neutral-400">
            <span className="text-[11px] font-semibold uppercase tracking-wider">Virality Velocity</span>
            <Zap className="w-4 h-4 text-amber-500" />
          </div>
          <div className="flex items-baseline justify-between">
            <div className="text-2xl font-bold font-mono tracking-tight text-[#2D2A26] dark:text-[#EDE8E1]">
              {metrics.viralityVelocityChange}
            </div>
            <span className="text-[11px] font-medium text-rose-600 dark:text-rose-400 flex items-center gap-0.5">
              <TrendingUp className="w-3.5 h-3.5" />
              Surging
            </span>
          </div>
          <p className="text-[11px] text-[#7D756D] dark:text-neutral-400 leading-tight">
            {metrics.totalViralExposures} estimated audience impressions in the last {selectedTimeframe}.
          </p>
        </div>

        {/* Metric 2: Synthetic AI Media Ratio */}
        <div className="p-4 rounded-xl bg-white dark:bg-[#1E1B18] border border-[#E6E1DA] dark:border-[#2C2824] shadow-xs space-y-2">
          <div className="flex items-center justify-between text-[#7D756D] dark:text-neutral-400">
            <span className="text-[11px] font-semibold uppercase tracking-wider">Synthetic Media Surge</span>
            <Sparkles className="w-4 h-4 text-purple-500" />
          </div>
          <div className="flex items-baseline justify-between">
            <div className="text-2xl font-bold font-mono tracking-tight text-[#2D2A26] dark:text-[#EDE8E1]">
              {metrics.syntheticMediaPercent}%
            </div>
            <span className="text-[11px] font-medium text-purple-600 dark:text-purple-400">
              AI Clones &amp; Swaps
            </span>
          </div>
          <div className="w-full bg-[#E6E1DA] dark:bg-[#2C2824] h-1.5 rounded-full overflow-hidden">
            <div
              className="bg-purple-500 h-full rounded-full transition-all duration-500"
              style={{ width: `${metrics.syntheticMediaPercent}%` }}
            />
          </div>
          <p className="text-[11px] text-[#7D756D] dark:text-neutral-400 leading-tight">
            Voice-clones, face-swaps, and text-to-video deepfake vectors.
          </p>
        </div>

        {/* Metric 3: Bot Amplification Swarm */}
        <div className="p-4 rounded-xl bg-white dark:bg-[#1E1B18] border border-[#E6E1DA] dark:border-[#2C2824] shadow-xs space-y-2">
          <div className="flex items-center justify-between text-[#7D756D] dark:text-neutral-400">
            <span className="text-[11px] font-semibold uppercase tracking-wider">Coordinated Inauthenticity</span>
            <Bot className="w-4 h-4 text-rose-500" />
          </div>
          <div className="flex items-baseline justify-between">
            <div className="text-2xl font-bold font-mono tracking-tight text-[#2D2A26] dark:text-[#EDE8E1]">
              {metrics.botAmplificationPercent}%
            </div>
            <span className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
              CIB Bot Swarms
            </span>
          </div>
          <div className="w-full bg-[#E6E1DA] dark:bg-[#2C2824] h-1.5 rounded-full overflow-hidden">
            <div
              className="bg-rose-500 h-full rounded-full transition-all duration-500"
              style={{ width: `${metrics.botAmplificationPercent}%` }}
            />
          </div>
          <p className="text-[11px] text-[#7D756D] dark:text-neutral-400 leading-tight">
            Synchronized copypasta and coordinated non-human accounts.
          </p>
        </div>

        {/* Metric 4: Debunk Turnaround */}
        <div className="p-4 rounded-xl bg-white dark:bg-[#1E1B18] border border-[#E6E1DA] dark:border-[#2C2824] shadow-xs space-y-2">
          <div className="flex items-center justify-between text-[#7D756D] dark:text-neutral-400">
            <span className="text-[11px] font-semibold uppercase tracking-wider">Fact-Check Intervention</span>
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="flex items-baseline justify-between">
            <div className="text-2xl font-bold font-mono tracking-tight text-[#3E664C] dark:text-emerald-400">
              {metrics.avgDebunkHours}h
            </div>
            <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
              Avg. Interception
            </span>
          </div>
          <p className="text-[11px] text-[#7D756D] dark:text-neutral-400 leading-tight">
            {metrics.totalClaimsMonitored.toLocaleString()} claims verified with multi-source consensus.
          </p>
        </div>
      </div>

      {/* Main Interactive Chart: Misinformation Velocity vs Fact-Check Debunk Interventions */}
      <div className="p-5 rounded-xl bg-white dark:bg-[#1E1B18] border border-[#E6E1DA] dark:border-[#2C2824] shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[#2D2A26] dark:text-[#EDE8E1] flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#3E664C] dark:text-emerald-400" />
              Propagation Velocity vs. Fact-Check Debunk Interventions
            </h3>
            <p className="text-xs text-[#7D756D] dark:text-neutral-400">
              Correlating viral spread speed with verified counter-evidence publication over time
            </p>
          </div>

          <div className="flex items-center gap-4 text-xs">
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded bg-rose-500/80 inline-block" />
              <span className="text-[#5C554E] dark:text-neutral-300 font-medium">Viral Claim Surges</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded bg-emerald-500/80 inline-block" />
              <span className="text-[#5C554E] dark:text-neutral-300 font-medium">Debunk Interventions</span>
            </div>
          </div>
        </div>

        {/* SVG Responsive Velocity Graph */}
        <div className="relative w-full overflow-x-auto pt-2">
          <svg
            viewBox={`0 0 ${chartWidth} ${chartHeight}`}
            className="w-full h-48 sm:h-52 select-none"
          >
            <defs>
              <linearGradient id="roseGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#ef4444" stopOpacity="0.28" />
                <stop offset="100%" stopColor="#ef4444" stopOpacity="0.02" />
              </linearGradient>
              <linearGradient id="emeraldGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#10b981" stopOpacity="0.28" />
                <stop offset="100%" stopColor="#10b981" stopOpacity="0.02" />
              </linearGradient>
            </defs>

            {/* Horizontal Grid lines */}
            {[0.25, 0.5, 0.75, 1].map((ratio) => {
              const y = chartHeight - paddingY - ratio * innerHeight;
              return (
                <line
                  key={ratio}
                  x1={paddingX}
                  y1={y}
                  x2={chartWidth - paddingX}
                  y2={y}
                  stroke="currentColor"
                  strokeDasharray="3 3"
                  className="text-[#E6E1DA] dark:text-[#2C2824]"
                />
              );
            })}

            {/* Misinformation Area & Line */}
            <path d={makeAreaPath(misinfoPoints)} fill="url(#roseGradient)" />
            <path
              d={makeLinePath(misinfoPoints)}
              fill="none"
              stroke="#ef4444"
              strokeWidth="2.5"
              strokeLinecap="round"
            />

            {/* Debunk Area & Line */}
            <path d={makeAreaPath(debunkPoints)} fill="url(#emeraldGradient)" />
            <path
              d={makeLinePath(debunkPoints)}
              fill="none"
              stroke="#10b981"
              strokeWidth="2.5"
              strokeLinecap="round"
            />

            {/* Data point markers */}
            {misinfoPoints.map((pt, idx) => (
              <g
                key={`pt-${idx}`}
                className="cursor-pointer transition-transform"
                onMouseEnter={() => setActiveHoverPoint(idx)}
                onMouseLeave={() => setActiveHoverPoint(null)}
              >
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={activeHoverPoint === idx ? 5.5 : 3.5}
                  className="fill-rose-500 stroke-white dark:stroke-[#1E1B18] stroke-2"
                />
                <circle
                  cx={debunkPoints[idx].x}
                  cy={debunkPoints[idx].y}
                  r={activeHoverPoint === idx ? 5.5 : 3.5}
                  className="fill-emerald-500 stroke-white dark:stroke-[#1E1B18] stroke-2"
                />
                {/* X axis labels */}
                <text
                  x={pt.x}
                  y={chartHeight - 6}
                  textAnchor="middle"
                  className="text-[10px] font-mono fill-[#7D756D] dark:fill-neutral-400"
                >
                  {pt.data.label}
                </text>
              </g>
            ))}
          </svg>

          {/* Hover Popover Tooltip */}
          {activeHoverPoint !== null && (
            <div
              className="absolute pointer-events-none p-2.5 rounded-lg bg-neutral-900 text-white text-[11px] shadow-xl border border-neutral-700 z-10 -translate-x-1/2 -translate-y-full"
              style={{
                left: `${(misinfoPoints[activeHoverPoint].x / chartWidth) * 100}%`,
                top: `${misinfoPoints[activeHoverPoint].y - 10}px`,
              }}
            >
              <div className="font-bold border-b border-neutral-700 pb-1 mb-1 font-mono">
                {timelineData[activeHoverPoint].label} Surveillance Point
              </div>
              <div className="flex items-center gap-2 text-rose-400">
                <span className="w-2 h-2 rounded-full bg-rose-500" />
                <span>Viral Claims: {timelineData[activeHoverPoint].misinfoVolume}</span>
              </div>
              <div className="flex items-center gap-2 text-emerald-400">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                <span>Debunks Published: {timelineData[activeHoverPoint].interventionsVolume}</span>
              </div>
              <div className="text-[10px] text-neutral-400 pt-0.5 font-mono">
                Bot Ratio: {Math.round((timelineData[activeHoverPoint].botVolume / timelineData[activeHoverPoint].misinfoVolume) * 100)}%
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Two Column Layout: Narrative Clusters Radar + Cross-Platform Vector Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 Cols: Active Misinformation Narrative Clusters */}
        <div className="lg:col-span-2 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-[#2D2A26] dark:text-[#EDE8E1] flex items-center gap-2">
                <Radio className="w-4 h-4 text-rose-500 animate-pulse" />
                Active Disinformation Narrative Clusters
              </h3>
              <p className="text-xs text-[#7D756D] dark:text-neutral-400">
                Detected semantic clusters exhibiting synchronized virality spikes
              </p>
            </div>

            {/* Category Filter Chips */}
            <div className="flex items-center gap-1 overflow-x-auto pb-1 text-xs">
              {["All", "AI Deepfakes", "Conflict & Geopolitics", "Policy & Administration", "Financial & Scams"].map(
                (cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] whitespace-nowrap transition-all cursor-pointer ${
                      selectedCategory === cat
                        ? "bg-[#3E664C] text-white font-semibold"
                        : "bg-[#F4F1EC] dark:bg-[#201D19] text-[#7D756D] dark:text-neutral-400 hover:text-[#2D2A26]"
                    }`}
                  >
                    {cat}
                  </button>
                )
              )}
            </div>
          </div>

          {/* Narrative Cluster Cards */}
          <div className="space-y-3">
            {filteredClusters.map((cluster) => {
              const isAccelerating = cluster.status === "Accelerating";
              const isPeaking = cluster.status === "Peaking";
              const isDecaying = cluster.status === "Decaying";

              return (
                <div
                  key={cluster.id}
                  className="p-4 rounded-xl bg-white dark:bg-[#1E1B18] border border-[#E6E1DA] dark:border-[#2C2824] shadow-xs hover:border-[#3E664C]/50 dark:hover:border-emerald-500/50 transition-all space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider ${
                            cluster.severity === "Critical"
                              ? "bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border border-rose-200 dark:border-rose-900"
                              : cluster.severity === "High"
                              ? "bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-900"
                              : "bg-neutral-100 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-300"
                          }`}
                        >
                          {cluster.severity}
                        </span>

                        <span className="text-[10px] font-medium text-[#7D756D] dark:text-neutral-400">
                          {cluster.category}
                        </span>

                        <span className="text-[10px] font-mono text-[#7D756D] dark:text-neutral-400">
                          Vector: {cluster.primaryVector}
                        </span>
                      </div>

                      <h4 className="text-sm font-bold text-[#2D2A26] dark:text-[#EDE8E1] leading-snug">
                        {cluster.narrativeTitle}
                      </h4>
                    </div>

                    <div className="text-right shrink-0">
                      <span
                        className={`text-xs font-mono font-bold flex items-center justify-end gap-1 ${
                          isAccelerating
                            ? "text-rose-600 dark:text-rose-400"
                            : isPeaking
                            ? "text-amber-600 dark:text-amber-400"
                            : "text-emerald-600 dark:text-emerald-400"
                        }`}
                      >
                        {isAccelerating ? (
                          <TrendingUp className="w-3.5 h-3.5" />
                        ) : isDecaying ? (
                          <TrendingDown className="w-3.5 h-3.5" />
                        ) : (
                          <Activity className="w-3.5 h-3.5" />
                        )}
                        {cluster.velocityChange}
                      </span>
                      <span className="text-[10px] text-[#7D756D] dark:text-neutral-500 font-mono">
                        {cluster.estimatedImpressions} reach
                      </span>
                    </div>
                  </div>

                  {/* Sample Ingested Claim */}
                  <div className="p-2.5 rounded-lg bg-[#F8F6F1] dark:bg-[#151311] border border-[#E6E1DA] dark:border-[#2C2824] text-xs space-y-1">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-[#7D756D] dark:text-neutral-400 block">
                      Sample Ingested Assertion Under Surveillance:
                    </span>
                    <p className="text-xs text-[#2D2A26] dark:text-[#EDE8E1] italic">
                      &ldquo;{cluster.sampleClaim}&rdquo;
                    </p>
                  </div>

                  {/* Debunk Corroboration & Action Buttons */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
                    <div className="flex items-center gap-2 text-[11px] text-[#5C554E] dark:text-neutral-300 flex-1 min-w-0">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span className="truncate">{cluster.keyDebunkFact}</span>
                    </div>

                    {onVerifySampleClaim && (
                      <button
                        type="button"
                        onClick={() => onVerifySampleClaim(cluster.sampleClaim)}
                        className="px-3 py-1.5 rounded-lg bg-[#3E664C] hover:bg-[#32533E] text-white text-xs font-medium transition-colors shadow-xs cursor-pointer flex items-center gap-1.5 shrink-0"
                      >
                        <Search className="w-3 h-3" />
                        Instant Verify
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right 1 Col: Platform Vectors & CIB Bot Intelligence */}
        <div className="space-y-6">
          {/* Cross-Platform Vector Distribution */}
          <div className="p-4 rounded-xl bg-white dark:bg-[#1E1B18] border border-[#E6E1DA] dark:border-[#2C2824] shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#7D756D] dark:text-neutral-400 flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5 text-[#3E664C] dark:text-emerald-400" />
                Platform Propagation Vectors
              </h3>
              <span className="text-[10px] font-mono text-[#7D756D]">Market Share</span>
            </div>

            <div className="space-y-3 pt-1">
              {PLATFORM_VECTORS.map((pv) => (
                <div key={pv.platform} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#2D2A26] dark:text-[#EDE8E1]">
                      {pv.platform}
                    </span>
                    <span className="font-mono font-bold text-xs">{pv.sharePercent}%</span>
                  </div>

                  <div className="w-full bg-[#E6E1DA] dark:bg-[#2C2824] h-1.5 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        pv.riskLevel === "Critical"
                          ? "bg-rose-500"
                          : pv.riskLevel === "High"
                          ? "bg-amber-500"
                          : "bg-emerald-500"
                      }`}
                      style={{ width: `${pv.sharePercent * 2}%` }}
                    />
                  </div>

                  <div className="flex items-center justify-between text-[10px] text-[#7D756D] dark:text-neutral-400">
                    <span>Modality: {pv.dominantModality}</span>
                    <span
                      className={`font-semibold ${
                        pv.riskLevel === "Critical"
                          ? "text-rose-600 dark:text-rose-400"
                          : "text-[#7D756D]"
                      }`}
                    >
                      {pv.riskLevel} Risk
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Coordinated Inauthentic Behavior (CIB) Telemetry */}
          <div className="p-4 rounded-xl bg-white dark:bg-[#1E1B18] border border-[#E6E1DA] dark:border-[#2C2824] shadow-xs space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#7D756D] dark:text-neutral-400 flex items-center gap-1.5">
              <Bot className="w-3.5 h-3.5 text-rose-500" />
              Bot Swarm &amp; CIB Fingerprints
            </h3>

            <div className="space-y-2 text-xs">
              <div className="p-2.5 rounded-lg bg-[#F8F6F1] dark:bg-[#151311] border border-[#E6E1DA] dark:border-[#2C2824] space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#2D2A26] dark:text-[#EDE8E1]">
                    Textual Copypasta Clusters
                  </span>
                  <span className="text-[10px] font-mono font-bold text-rose-600 dark:text-rose-400">
                    94% Redundancy
                  </span>
                </div>
                <p className="text-[11px] text-[#7D756D] dark:text-neutral-400">
                  Over 1,200 posts verified using byte-for-byte identical phrasing within a 45-minute burst.
                </p>
              </div>

              <div className="p-2.5 rounded-lg bg-[#F8F6F1] dark:bg-[#151311] border border-[#E6E1DA] dark:border-[#2C2824] space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#2D2A26] dark:text-[#EDE8E1]">
                    Acoustic Voice Seed Re-use
                  </span>
                  <span className="text-[10px] font-mono font-bold text-purple-600 dark:text-purple-400">
                    Single Model Source
                  </span>
                </div>
                <p className="text-[11px] text-[#7D756D] dark:text-neutral-400">
                  All 4 viral audio clips trace back to the same ElevenLabs custom speaker embedding vector.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
