export type VerdictType =
  | "Supported"
  | "Contradicted"
  | "Misleading"
  | "Unverified"
  | "Mixed";

export interface AtomicClaim {
  claim_id?: string;
  id?: string;
  claim_text: string;
  type?: string;
  importance?: string;
  checkable?: string | boolean;
  verdict: VerdictType;
  confidence?: number;
  reasoning: string;
}

export interface VerificationScores {
  claim_support_percent: number;
  evidence_quality_percent: number;
  source_independence_percent: number;
  overall_confidence_percent: number;
  media_context_match_percent?: number;
  retrieval_coverage_percent?: number;
  source_relevance_percent?: number;
  confidence_rationale?: string;
}

export interface InvestigativeFindingsBreakdown {
  independently_confirmed: string;
  disputed_or_context: string;
  remains_unknown: string;
}

export interface OverallVerdict {
  verdict_label: VerdictType;
  confidence_score?: number;
  scope: string;
  what_is_confirmed: string;
  what_is_disputed_or_needs_context: string;
  what_remains_unknown: string;
  investigative_findings_breakdown?: InvestigativeFindingsBreakdown;
  takeaway: string;
}

export interface SourceItem {
  id?: string;
  title?: string;
  publisher: string;
  domain?: string;
  url: string;
  snippet?: string;
  date?: string;
  published_at?: string;
  role?: string;
  relevance?: string | number;
  track_record?: string;
  score?: number;
  is_official_domain?: boolean;
}

export interface EntityResolution {
  input_entity: string;
  entity_type?: string;
  matched_entity: string;
  status: string;
  match_percent?: number;
  details?: string;
}

export interface EditorialContext {
  core_assertion?: string;
  parties_involved?: string;
  the_controversy?: string;
  public_context?: string;
  [key: string]: string | undefined;
}

export interface ContextLimitationsSignificance {
  context?: string;
  limitations?: string;
  significance?: string;
}

export interface ImageForensics {
  exif_data?: string | null;
  content_credentials_c2pa?: string;
  sha256?: string;
  ela_manipulation?: string | null;
  manipulation_status?: string;
  dimensions?: { width: number; height: number } | string;
  perceptual_hash?: string;
  google_vision?: {
    status: string;
    landmarks?: Array<{ name: string; score: number }>;
    logos?: Array<{ name: string; score: number }>;
    web_entities?: Array<{ description: string; score: number }>;
  };
}

export interface IncorrectTextSegment {
  segment_text: string;
  issue: string;
  verdict?: "Contradicted" | "Misleading" | string;
}

export interface TextAudit {
  has_inaccuracies: boolean;
  incorrect_segments?: IncorrectTextSegment[];
  audit_summary?: string;
}

export interface SocialContext {
  platform?: string;
  author?: string;
  handle?: string;
  original_post_content?: string;
  post_url?: string;
  media_preview_url?: string;
  video_url?: string;
  raw_video_url?: string;
  video_thumbnail?: string;
  is_video?: boolean;
  tweet_id?: string;
  video_embed_url?: string;
}

export interface SemanticMemoryMatch {
  matched: boolean;
  similarity_percent: number;
  seeded_from_date?: string;
  original_claim?: string;
}

export interface TranscriptSegment {
  start_time: string;
  end_time: string;
  speaker: string;
  spoken_text: string;
  synthetic_voice_likelihood?: "Low" | "Moderate" | "High" | "Suspicious" | string;
}

export interface VideoTranscript {
  status: string;
  detected_language?: string;
  full_transcript?: string;
  synthetic_voice_likelihood?: "Low" | "Moderate" | "High" | "Suspicious" | string;
  segments?: TranscriptSegment[];
  flags?: string[];
}

export interface AudioDeepfakeAnalysis {
  overall_synthetic_voice_likelihood?: "Low" | "Moderate" | "High" | "Suspicious" | string;
  audio_integrity_assessment?: string;
  voice_clone_indicators?: string[];
}

export interface VideoForensics {
  voice_clone_likelihood: string;
  manipulation_status: string;
  scenes_detected?: number;
  peak_ai_percent?: number | null;
  detected_timestamps?: string[];
  temporal_breakdown?: Array<{
    timestamp: string;
    ai_generated: number;
    deepfake: number;
    frame_url?: string;
  }>;
  acoustic_analysis: {
    synthetic_probability_percent?: number;
    voice_clone_likelihood?: string;
    spectral_consistency?: string;
    details?: string;
  } | string;
  visual_analysis?: {
    ai_generated_score_percent?: number | null;
    deepfake_score_percent?: number | null;
    manipulation_status?: string;
  };
}

export interface VideoAnalysisItem {
  file_name?: string;
  manipulation_status?: string;
  context_status?: string;
  video_relevance?: string;
  audio_deepfake_analysis?: AudioDeepfakeAnalysis;
  transcript?: VideoTranscript;
  video_forensics?: VideoForensics;
  voice_clone_likelihood?: string;
}

export interface KeyframeItem {
  timestamp: string;
  image_b64?: string;
  image_url?: string;
}

export interface BackendVidData {
  file_name?: string;
  mime_type?: string;
  file_size_bytes?: number;
  sha256?: string;
  duration_seconds?: number;
  fps?: number;
  resolution?: string;
  codec?: string;
  scenes_detected?: number;
  extracted_keyframes?: KeyframeItem[];
  provenance?: { content_credentials_status?: string };
}

export interface NarrativeVariant {
  fingerprint: string;
  claim_text: string;
  similarity_percent: number;
  created_date: string;
  verdict: string;
}

export interface NarrativeCluster {
  cluster_detected: boolean;
  total_variants_seen: number;
  root_claim: string;
  first_observed_date: string;
  related_variants: NarrativeVariant[];
}

export interface ChronologicalMilestone {
  date: string;
  milestone: string;
  status?: string;
}

export interface PlatformSpreadItem {
  platform: string;
  share_percent: number;
  estimated_shares?: string;
}

export interface TrendTimelinePoint {
  time_label: string;
  velocity_index: number;
  interventions_count: number;
}

export interface TrendPropagationData {
  velocity_status: "Surging" | "Peaking" | "Decaying" | "Contained" | "Steady";
  virality_score: number;
  estimated_reach: string;
  bot_amplification_ratio_percent: number;
  primary_vector_platform: string;
  cross_platform_contagion_risk: "High" | "Moderate" | "Low";
  hours_to_first_debunk?: number;
  lifecycle_stage: "Emergence" | "Peak Virality" | "Algorithmic Cascade" | "Post-Debunk Decay" | "Suppressed";
  platform_breakdown?: PlatformSpreadItem[];
  timeline_points?: TrendTimelinePoint[];
  coordinated_bot_cluster_detected?: boolean;
}

export interface VerificationResult {
  fingerprint: string;
  status: string;
  is_video: boolean;
  video_url?: string;
  raw_video_url?: string;
  video_embed_url?: string;
  media_preview?: string;
  engine_used: string;
  duration_seconds: number;
  data: {
    overall_verdict: OverallVerdict;
    investigative_findings_breakdown?: InvestigativeFindingsBreakdown;
    scores: VerificationScores;
    what_this_is_about?: EditorialContext | string[];
    context_limitations_significance?: ContextLimitationsSignificance;
    key_points?: string[];
    chronological_milestones?: ChronologicalMilestone[] | string[];
    atomic_claims?: AtomicClaim[];
    entity_resolution?: EntityResolution;
    image_forensics?: ImageForensics;
    video_analysis?: VideoAnalysisItem[];
    video_forensics?: VideoForensics;
    social_context?: SocialContext;
    semantic_memory_match?: SemanticMemoryMatch;
    narrative_cluster?: NarrativeCluster;
    text_audit?: TextAudit;
    trend_propagation?: TrendPropagationData;
  };
  sources: SourceItem[];
  backend_vid_data?: BackendVidData;
  backend_img_data?: ImageForensics;
  social_context?: SocialContext;
}

export interface BackendHealth {
  status: string;
  gemini_pool: number;
  groq_pool: number;
  openrouter_pool: number;
  tavily_configured: boolean;
  fact_check_tools_active: boolean;
  latency_ms?: number;
}
