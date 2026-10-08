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

// Scores are the answering model's own estimates. null means it did not supply one.
export interface VerificationScores {
  claim_support_percent: number | null;
  evidence_quality_percent: number | null;
  source_independence_percent: number | null;
  overall_confidence_percent: number | null;
  media_context_match_percent?: number | null;
  retrieval_coverage_percent?: number | null;
  source_relevance_percent?: number | null;
  confidence_rationale?: string;
}

export interface InvestigativeFindingsBreakdown {
  independently_confirmed: string;
  disputed_or_context: string;
  remains_unknown: string;
}

export interface OverallVerdict {
  verdict_label: VerdictType;
  confidence_score?: number | null;
  scope: string;
  what_is_confirmed: string;
  what_is_disputed_or_needs_context: string;
  what_remains_unknown: string;
  investigative_findings_breakdown?: InvestigativeFindingsBreakdown;
  takeaway: string;
}

// "retrieved": returned in this request by Tavily / SerpAPI, or a published fact-check from
// the Fact Check Tools API that the model then cited.
// "model-cited": written by the model; the link was not fetched or checked.
export type SourceOrigin = "retrieved" | "model-cited";
export type SourceStance = "supports" | "refutes" | "neutral" | "unclear";
// Assigned by the server from the source's domain, using a fixed list. Not a quality rating.
export type SourceType = "fact-checker" | "news" | "official" | "social media" | "other";

export interface SourceItem {
  id?: string;
  title?: string;
  publisher: string;
  domain?: string;
  url: string;
  snippet?: string;
  date?: string;
  role?: string;
  relevance?: string | number;
  score?: number | null;
  origin?: SourceOrigin;
  retrieved_via?: "tavily" | "serpapi" | "google_factcheck";
  // Present only when the model assigned a stance to this source
  stance?: SourceStance;
  source_type?: SourceType;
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

// Facts about an image. Only the file fields are ever filled in, and only for an uploaded
// file; the server has no EXIF, C2PA, dimension, or perceptual-hash check, so those are null.
export interface ImageForensics {
  file_name?: string | null;
  mime_type?: string | null;
  file_size_bytes?: number | null;
  sha256?: string | null;
  dimensions?: { width: number; height: number } | string | null;
  exif_data?: string | null;
  content_credentials_c2pa?: string | null;
  perceptual_hash?: string | null;
  manipulation_status?: string | null;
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

// Sensor readings (Sightengine / Resemble AI). A null score means it was not measured;
// the status strings then read "Not checked (...)" or "N/A - ...".
export interface VideoForensics {
  visual_checked?: boolean;
  acoustic_checked?: boolean;
  voice_clone_likelihood: string;
  manipulation_status: string;
  frames_analyzed?: number | null;
  peak_ai_percent?: number | null;
  detected_timestamps?: string[];
  temporal_breakdown?: Array<{
    timestamp: string;
    ai_generated: number;
    deepfake: number | null;
    frame_url?: string;
  }>;
  acoustic_analysis?: {
    synthetic_probability_percent?: number | null;
    voice_clone_likelihood?: string;
    details?: string | null;
  };
  visual_analysis?: {
    ai_generated_score_percent?: number | null;
    deepfake_score_percent?: number | null;
    manipulation_status?: string;
    details?: string | null;
  };
}

export interface KeyframeItem {
  timestamp: string;
  image_url?: string;
}

// Facts about a video: ffprobe output for an upload, or what the post's API reported.
// Anything that was not read is null.
export interface BackendVidData {
  file_name?: string | null;
  mime_type?: string | null;
  file_size_bytes?: number | null;
  sha256?: string | null;
  duration_seconds?: number | null;
  fps?: number | null;
  resolution?: string | null;
  codec?: string | null;
  has_audio?: boolean | null;
  metadata_source?: "ffprobe" | "post" | null;
  frames_analyzed?: number | null;
  extracted_keyframes?: KeyframeItem[];
}

export interface ChronologicalMilestone {
  date: string;
  milestone: string;
  status?: string;
}

// Whether the model that answered was actually given the media
export interface MediaInspection {
  media_kind: "image" | "video";
  media_source: "upload" | "url";
  model_saw_media: boolean;
  model_input: "uploaded_file" | "sampled_frame" | "none";
  answered_by: string | null;
  note: string;
}

// Live web search (Tavily / SerpAPI) for this request
export interface SearchGrounding {
  // ok: results came back. no_results: the search ran and returned nothing (or failed).
  status?: "ok" | "no_results" | "not_configured" | "skipped_no_claim_text" | null;
  retrieved_count: number;
  providers: string[];
}

// One published fact-check article, as returned by Google's Fact Check Tools API
export interface PublishedFactCheck {
  publisher: string | null;
  publisher_site: string | null;
  title: string | null;
  url: string;
  textual_rating: string | null;
  review_date: string | null;
  // The claim the publisher reviewed, which may differ from the claim submitted here
  claim_text: string | null;
  claimant: string | null;
  claim_date: string | null;
  language: string | null;
  // Whether the answering model judged this article to review the submitted claim.
  // null or missing: no model judged it.
  addresses_claim?: boolean | null;
  source_type?: SourceType;
}

// One numbered source as it was shown to the answering model. The model's text cites these
// numbers, like [2].
export interface SourceCitation {
  number: number;
  kind: "search" | "fact_check" | string;
  url: string;
  publisher: string | null;
  title: string | null;
  source_type?: SourceType;
}

// Outcome of the Fact Check Tools API lookup. Only "found" and "none_found" mean the API answered.
export interface FactCheckLookup {
  status: "found" | "none_found" | "not_configured" | "skipped_no_claim_text" | "error" | "not_run";
  query: string | null;
  error: string | null;
}

export interface VerificationResult {
  // Request ID: a hash of the claim text and time. It is not a hash of any media file.
  fingerprint: string;
  status: string;
  // The claim text exactly as submitted; overall_verdict.scope is the model's paraphrase of it
  submitted_claim?: string | null;
  // true when no model answered and the server returned its non-answer
  is_fallback?: boolean;
  fallback_reason?: string | null;
  // Set when the server changed the model's verdict to Unverified because the answer cited
  // no source other than social media
  verdict_adjustment?: { original_verdict: string; reason: string } | null;
  grounding?: SearchGrounding;
  published_fact_checks?: PublishedFactCheck[];
  fact_check_lookup?: FactCheckLookup;
  // How much retrieved evidence was actually put into the answering model's prompt
  model_evidence?: { search_results: number; fact_checks: number; snippet_chars: number } | null;
  // What each [n] in the model's text refers to; empty when no model answered
  citations?: SourceCitation[];
  media_inspection?: MediaInspection | null;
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
    image_forensics?: ImageForensics;
    video_forensics?: VideoForensics;
    social_context?: SocialContext;
    text_audit?: TextAudit;
  };
  sources: SourceItem[];
  backend_vid_data?: BackendVidData;
  backend_img_data?: ImageForensics;
  social_context?: SocialContext;
}
