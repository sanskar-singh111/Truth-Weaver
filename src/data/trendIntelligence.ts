export interface TrendTimeframeMetric {
  timeframe: "24h" | "7d" | "30d" | "90d";
  totalClaimsMonitored: number;
  viralityVelocityChange: string;
  syntheticMediaPercent: number;
  botAmplificationPercent: number;
  avgDebunkHours: number;
  totalViralExposures: string;
}

export interface DisinformationCluster {
  id: string;
  narrativeTitle: string;
  category: "AI Deepfakes" | "Conflict & Geopolitics" | "Policy & Administration" | "Financial & Scams" | "Health & Biosafety";
  status: "Accelerating" | "Peaking" | "Decaying" | "Steady";
  severity: "Critical" | "High" | "Moderate" | "Low";
  velocityChange: string;
  primaryVector: string;
  sampleClaim: string;
  estimatedImpressions: string;
  botSwarmPercent: number;
  firstDetected: string;
  debunkStatus: "Active Interventions" | "Suppressed by Primary Wire" | "Under Investigation" | "Counter-narrative Circulating";
  keyDebunkFact: string;
}

export interface PlatformVectorShare {
  platform: string;
  sharePercent: number;
  velocityIndicator: "up" | "down" | "neutral";
  riskLevel: "Critical" | "High" | "Moderate" | "Low";
  dominantModality: "Video / Audio Clones" | "Image Memes" | "Raw Text / Forwards" | "External Phishing Links";
}

export interface TrendTimelineDataPoint {
  label: string;
  misinfoVolume: number;
  interventionsVolume: number;
  syntheticVolume: number;
  botVolume: number;
}

export const TIMEFRAME_METRICS: Record<"24h" | "7d" | "30d" | "90d", TrendTimeframeMetric> = {
  "24h": {
    timeframe: "24h",
    totalClaimsMonitored: 1240,
    viralityVelocityChange: "+38.4%",
    syntheticMediaPercent: 41.2,
    botAmplificationPercent: 62.8,
    avgDebunkHours: 3.4,
    totalViralExposures: "4.8M",
  },
  "7d": {
    timeframe: "7d",
    totalClaimsMonitored: 8920,
    viralityVelocityChange: "+42.6%",
    syntheticMediaPercent: 36.5,
    botAmplificationPercent: 58.4,
    avgDebunkHours: 4.1,
    totalViralExposures: "34.2M",
  },
  "30d": {
    timeframe: "30d",
    totalClaimsMonitored: 34100,
    viralityVelocityChange: "+27.1%",
    syntheticMediaPercent: 31.8,
    botAmplificationPercent: 53.0,
    avgDebunkHours: 5.6,
    totalViralExposures: "148.5M",
  },
  "90d": {
    timeframe: "90d",
    totalClaimsMonitored: 98600,
    viralityVelocityChange: "+19.8%",
    syntheticMediaPercent: 28.4,
    botAmplificationPercent: 49.2,
    avgDebunkHours: 6.8,
    totalViralExposures: "410.2M",
  },
};

export const DISINFORMATION_CLUSTERS: DisinformationCluster[] = [
  {
    id: "cluster-ai-voice",
    narrativeTitle: "AI Voice Cloning of State Leaders & Central Bankers",
    category: "AI Deepfakes",
    status: "Accelerating",
    severity: "Critical",
    velocityChange: "+148% (72h)",
    primaryVector: "TikTok & Telegram",
    sampleClaim: "Fabricated audio statement claiming emergency liquidity freeze and bank restructuring.",
    estimatedImpressions: "8.4M",
    botSwarmPercent: 74,
    firstDetected: "48 hours ago",
    debunkStatus: "Active Interventions",
    keyDebunkFact: "Spectral acoustic variance exposes synthetic phase vocoder harmonics; verified press statements confirm normal operations.",
  },
  {
    id: "cluster-conflict-geo",
    narrativeTitle: "Doctored Aerial Drone Footage Re-contextualized with False Timestamps",
    category: "Conflict & Geopolitics",
    status: "Peaking",
    severity: "High",
    velocityChange: "+65% (48h)",
    primaryVector: "X (Twitter) & OSINT Channels",
    sampleClaim: "Video depicting strike damage claimed to have occurred this morning in regional border sector.",
    estimatedImpressions: "6.2M",
    botSwarmPercent: 61,
    firstDetected: "3 days ago",
    debunkStatus: "Suppressed by Primary Wire",
    keyDebunkFact: "Reverse image keyframes track footage to military tactical exercises conducted in October 2022.",
  },
  {
    id: "cluster-policy-gazette",
    narrativeTitle: "Fabricated Statutory Government Gazettes & Employment Notifications",
    category: "Policy & Administration",
    status: "Decaying",
    severity: "Moderate",
    velocityChange: "-42% (Post-refutation)",
    primaryVector: "WhatsApp Broadcasts & Facebook Groups",
    sampleClaim: "Purported Ministry of Finance gazette announcing retroactive luxury surcharges on digital transactions.",
    estimatedImpressions: "2.1M",
    botSwarmPercent: 33,
    firstDetected: "5 days ago",
    debunkStatus: "Suppressed by Primary Wire",
    keyDebunkFact: "PIB Fact Check and official Gazette of India database confirm document number does not exist.",
  },
  {
    id: "cluster-crypto-scam",
    narrativeTitle: "Celebrity Lip-Sync Video Ads Promoting Automated Arbitrage Bots",
    category: "Financial & Scams",
    status: "Accelerating",
    severity: "High",
    velocityChange: "+89% (7d)",
    primaryVector: "YouTube Shorts & Instagram",
    sampleClaim: "Tech CEO endorsing guaranteed 300% weekly return via offshore cryptocurrency treasury protocol.",
    estimatedImpressions: "12.6M",
    botSwarmPercent: 82,
    firstDetected: "1 week ago",
    debunkStatus: "Active Interventions",
    keyDebunkFact: "Sightengine face-warp analysis indicates Wav2Lip synthetic mouth manipulation over 2023 keynote interview.",
  },
  {
    id: "cluster-health-chemtrails",
    narrativeTitle: "Cloud Seeding Radar Anomalies Misrepresented as Atmospheric Toxicity",
    category: "Health & Biosafety",
    status: "Steady",
    severity: "Low",
    velocityChange: "+4% (30d)",
    primaryVector: "Telegram & Fringe Forums",
    sampleClaim: "Doppler radar moisture scans alleged to show clandestine chemical dispersal flights over metropolitan centers.",
    estimatedImpressions: "850K",
    botSwarmPercent: 44,
    firstDetected: "2 weeks ago",
    debunkStatus: "Counter-narrative Circulating",
    keyDebunkFact: "Meteorological agency corroborates standard high-altitude ice-crystal chaff scattering during storm front.",
  },
];

export const PLATFORM_VECTORS: PlatformVectorShare[] = [
  {
    platform: "X (Twitter)",
    sharePercent: 39,
    velocityIndicator: "up",
    riskLevel: "Critical",
    dominantModality: "Video / Audio Clones",
  },
  {
    platform: "Telegram",
    sharePercent: 26,
    velocityIndicator: "up",
    riskLevel: "High",
    dominantModality: "Raw Text / Forwards",
  },
  {
    platform: "TikTok & Reels",
    sharePercent: 18,
    velocityIndicator: "up",
    riskLevel: "Critical",
    dominantModality: "Video / Audio Clones",
  },
  {
    platform: "WhatsApp & Signal",
    sharePercent: 11,
    velocityIndicator: "down",
    riskLevel: "Moderate",
    dominantModality: "Raw Text / Forwards",
  },
  {
    platform: "Reddit & Public Forums",
    sharePercent: 6,
    velocityIndicator: "neutral",
    riskLevel: "Low",
    dominantModality: "Image Memes",
  },
];

export const TIMELINE_VELOCITY_7D: TrendTimelineDataPoint[] = [
  { label: "Mon", misinfoVolume: 620, interventionsVolume: 410, syntheticVolume: 240, botVolume: 390 },
  { label: "Tue", misinfoVolume: 780, interventionsVolume: 510, syntheticVolume: 310, botVolume: 490 },
  { label: "Wed", misinfoVolume: 940, interventionsVolume: 670, syntheticVolume: 390, botVolume: 610 },
  { label: "Thu", misinfoVolume: 1280, interventionsVolume: 840, syntheticVolume: 580, botVolume: 840 },
  { label: "Fri", misinfoVolume: 1640, interventionsVolume: 1190, syntheticVolume: 720, botVolume: 1040 },
  { label: "Sat", misinfoVolume: 1420, interventionsVolume: 1050, syntheticVolume: 630, botVolume: 890 },
  { label: "Sun", misinfoVolume: 1180, interventionsVolume: 960, syntheticVolume: 490, botVolume: 720 },
];

export const TIMELINE_VELOCITY_24H: TrendTimelineDataPoint[] = [
  { label: "00:00", misinfoVolume: 42, interventionsVolume: 28, syntheticVolume: 16, botVolume: 31 },
  { label: "04:00", misinfoVolume: 29, interventionsVolume: 20, syntheticVolume: 11, botVolume: 22 },
  { label: "08:00", misinfoVolume: 68, interventionsVolume: 45, syntheticVolume: 27, botVolume: 48 },
  { label: "12:00", misinfoVolume: 145, interventionsVolume: 110, syntheticVolume: 64, botVolume: 98 },
  { label: "16:00", misinfoVolume: 198, interventionsVolume: 162, syntheticVolume: 91, botVolume: 134 },
  { label: "20:00", misinfoVolume: 172, interventionsVolume: 148, syntheticVolume: 79, botVolume: 119 },
];

export const TIMELINE_VELOCITY_30D: TrendTimelineDataPoint[] = [
  { label: "Week 1", misinfoVolume: 6800, interventionsVolume: 4900, syntheticVolume: 2400, botVolume: 4200 },
  { label: "Week 2", misinfoVolume: 7900, interventionsVolume: 5800, syntheticVolume: 2900, botVolume: 4800 },
  { label: "Week 3", misinfoVolume: 9400, interventionsVolume: 7200, syntheticVolume: 3800, botVolume: 5900 },
  { label: "Week 4", misinfoVolume: 10800, interventionsVolume: 8600, syntheticVolume: 4400, botVolume: 6800 },
];

// Utility to generate dynamic propagation trajectory for any claim
export function generateClaimTrendPropagation(
  verdictLabel: string,
  isMedia: boolean,
  platform?: string
) {
  const isFalse = verdictLabel === "Contradicted" || verdictLabel === "Misleading";
  const primaryPlat = platform || "X (Twitter) & Telegram";

  const viralityScore = isFalse ? (isMedia ? 84 : 72) : 48;
  const estimatedReach = isFalse ? (isMedia ? "3.6M impressions" : "1.8M impressions") : "420K impressions";
  const botRatio = isFalse ? (isMedia ? 68 : 54) : 22;

  const stage = isFalse
    ? (verdictLabel === "Contradicted" ? "Post-Debunk Decay" : "Peak Virality")
    : "Suppressed";

  const velocityStatus = isFalse
    ? (verdictLabel === "Contradicted" ? "Decaying" : "Surging")
    : "Contained";

  return {
    velocity_status: velocityStatus as any,
    virality_score: viralityScore,
    estimated_reach: estimatedReach,
    bot_amplification_ratio_percent: botRatio,
    primary_vector_platform: primaryPlat,
    cross_platform_contagion_risk: isFalse ? (isMedia ? "High" : "Moderate") : "Low" as any,
    hours_to_first_debunk: isFalse ? 3.6 : 1.2,
    lifecycle_stage: stage as any,
    coordinated_bot_cluster_detected: isFalse && botRatio > 50,
    platform_breakdown: [
      { platform: "X (Twitter)", share_percent: 42, estimated_shares: "1.4M" },
      { platform: "Telegram", share_percent: 28, estimated_shares: "950K" },
      { platform: "TikTok / Reels", share_percent: 18, estimated_shares: "610K" },
      { platform: "WhatsApp & Others", share_percent: 12, estimated_shares: "410K" },
    ],
    timeline_points: [
      { time_label: "T+0h Emergence", velocity_index: 12, interventions_count: 0 },
      { time_label: "T+2h Algorithmic Spike", velocity_index: 58, interventions_count: 1 },
      { time_label: "T+4h Peak Virality", velocity_index: 94, interventions_count: 3 },
      { time_label: "T+8h Debunk Intervention", velocity_index: 68, interventions_count: 8 },
      { time_label: "T+24h Containment", velocity_index: 34, interventions_count: 14 },
    ],
  };
}
