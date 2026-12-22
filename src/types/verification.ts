export type VerdictType =
  | "Supported"
  | "Contradicted"
  | "Misleading"
  | "Unverified"
  | "Mixed"
  // A view, not a factual claim: it is not rated true or false
  | "Opinion";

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
  // The og:image of the source's page, when the server read that page: fetched by the server and
  // sent as a small JPEG data URL, so the browser loads nothing from the publisher
  preview_image?: string;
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

// EXIF tags read from an uploaded image. A null tag is absent from the file.
export interface ImageExif {
  // read: the file was parsed (tags may still be absent). error: it could not be parsed.
  status: "read" | "error";
  camera_make: string | null;
  camera_model: string | null;
  date_taken: string | null;
  // The program that wrote or last saved the file (EXIF Software); absent in older results
  software?: string | null;
  // Whether the file carries a GPS position. The coordinates themselves are never sent.
  gps_present: boolean | null;
  error?: string | null;
}

// Facts about an image, filled in only for an uploaded file: size and SHA-256 of the bytes,
// pixel dimensions, and EXIF. The server has no C2PA or perceptual-hash check, so those are null.
export interface ImageForensics {
  file_name?: string | null;
  mime_type?: string | null;
  file_size_bytes?: number | null;
  sha256?: string | null;
  dimensions?: { width: number; height: number } | string | null;
  // null when no file was uploaded, so there was nothing to read
  exif?: ImageExif | null;
  // One-line summary of `exif`
  exif_data?: string | null;
  // The EXIF date taken against a date the claim states (server/dateGap.ts); null when either is missing
  exif_date_check?: { exif_date: string; exif_day: string; stated: string; days_apart: number; flagged: boolean; note: string } | null;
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
  // When the post was published, as the platform reported it ("2026-10-16 03:59 UTC"); null or
  // absent when it was not read
  posted_at?: string | null;
  // Where posted_at was read: the platform, the page's metadata, or the date in its address
  posted_at_from?: "platform" | "page" | "url" | null;
  original_post_content?: string;
  // Set when original_post_content is the words in the URL and not text read from the page
  content_note?: string;
  post_url?: string;
  media_preview_url?: string;
  video_url?: string;
  raw_video_url?: string;
  video_thumbnail?: string;
  is_video?: boolean;
  tweet_id?: string;
  video_embed_url?: string;
}

// Sensor readings (Sightengine). A null score means it was not measured;
// the status strings then read "Not checked (...)" or "N/A - ...".
export interface VideoForensics {
  visual_checked?: boolean;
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
  visual_analysis?: {
    ai_generated_score_percent?: number | null;
    deepfake_score_percent?: number | null;
    manipulation_status?: string;
    details?: string | null;
  };
  // Sightengine calls made for this request and the operations it reported for them.
  // null where nothing was counted.
  sightengine_usage?: {
    checks: number | null;
    operations: number | null;
  };
}

export interface KeyframeItem {
  timestamp: string;
  image_url?: string;
}

// An uploaded video or audio file's metadata tags as ffprobe read them (server/mediaTags.ts).
// Shown in the file facts only: no model is given them and no verdict rests on them. null: absent.
export interface FileTags {
  creation_time: string | null;
  encoder: string | null;
  handler_name: string | null;
  make: string | null;
  model: string | null;
  // Presence only: the coordinates are never sent
  location_present: boolean;
  duration_seconds: number | null;
  video_codec: string | null;
  audio_codec: string | null;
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
  // An uploaded video's metadata tags; null when ffprobe did not read them, absent in older results
  file_tags?: FileTags | null;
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
  media_kind: "image" | "video" | "audio";
  media_source: "upload" | "url";
  model_saw_media: boolean;
  model_input: "uploaded_file" | "sampled_frame" | "post_image" | "none";
  // How many video frames the model was sent (null unless it was sent frames; absent in
  // results saved before the field existed, when it was always one)
  frames_sent?: number | null;
  answered_by: string | null;
  note: string;
}

// Notes a model wrote on what a post's image or video frames show, given to the query writer
// as clues. They describe the media, not what happened, and no verdict rests on them.
export interface VisualNotes {
  // "failed": no notes were made (see error), and the search went ahead without them
  status: "made" | "failed";
  model: string;
  // Gemini, else OpenRouter, else Groq (an uploaded image's text); absent in results saved before the fallback
  provider?: "Gemini" | "OpenRouter" | "Groq";
  // Why Gemini wrote no notes, when OpenRouter or Groq wrote them
  gemini_error?: string | null;
  // "uploaded_image": an image uploaded with no claim, whose text lines were read too
  media: "post_image" | "video_frames" | "uploaded_image" | "video_thumbnail";
  images: number;
  place: string | null;
  // A document's subject line, or a screenshot's headline
  subject?: string | null;
  // People and organisations named in the media, as written
  names?: string[];
  dates?: string[];
  other_text?: string[];
  // Results saved before the notes were split into the fields above
  visible_text?: Array<{ text: string; language: string | null; on: string | null }>;
  objects: string[];
  // Visible irregularities: a clue for the fact-checkers' sites search only, never a finding
  oddities?: string[];
  tokens: { prompt: number | null; output: number | null; thinking: number | null } | null;
  seconds: number | null;
  error: string | null;
  // The model that wrote the search query with the notes; null when no query was written
  query_writer: string | null;
  // For an uploaded image: every line of its text, with what each line is (see server/imageText.ts)
  text_lines?: Array<{ start: number; end: number; text: string; role?: string }>;
}

// Facts about an uploaded audio file: from its bytes, and its length and codec as ffprobe read
// them for the speech check (null when not read)
export interface AudioFileFacts {
  file_name: string | null;
  mime_type: string | null;
  file_size_bytes: number | null;
  sha256: string | null;
  duration_seconds: number | null;
  codec: string | null;
  // Its metadata tags; null when ffprobe did not read them, absent in older results
  file_tags?: FileTags | null;
}

// A reverse image search of an X post's image (server/reverseImage.ts). Lens's matches are
// loose and none is checked to be the same image: only their count is shown, never a date.
export interface ReverseImage {
  // "no_dated_match" only in results saved before dates were left out (it meant "found")
  status: "found" | "no_dated_match" | "no_matches" | "skipped" | "limit_reached" | "failed";
  reason: string | null;
  engine: string;
  image_url: string | null;
  // Similar images Google Lens listed (not checked to be the same image)
  matches: number;
  // The first matches' pages; absent in results saved before they were kept
  pages?: Array<{ link: string; source: string | null; title: string | null }>;
  // The picture searched; absent in results saved before it was recorded
  searched?: "post_image" | "video_poster" | "video_thumbnail";
  note: string;
}

// What a linked video says and what is on screen while it says it (server/videoSpeech.ts)
export interface VideoClaimScreen {
  headline: string | null;
  outlet: string | null;
  date: string | null;
  slide_text: string | null;
}

export interface VideoShownArticle {
  status: "found" | "not_found" | "not_searched";
  headline: string;
  outlet: string | null;
  query: string | null;
  reason: string | null;
  url: string | null;
  title: string | null;
  publisher: string | null;
  published_date: string | null;
  date_from: "search" | "page" | null;
  days_before_post: number | null;
  page_read: boolean;
  source_number: number | null;
  says_claim: "yes" | "partly" | "no" | "unclear" | null;
  older_than_presented: "yes" | "no" | "unclear" | null;
  judgment_note?: string | null;
}

export interface VideoClaim {
  id: string;
  segment: number;
  start: number;
  end: number;
  transcript_line: string;
  // The words of the line the claim comes from, exactly as the line writes them; absent in older results
  quote?: string;
  // The topic the claim was grouped under, and its group's number (group 1 holds the most important claim)
  topic?: string;
  group?: number;
  claim: string;
  query: string;
  // "fact": no tie needed; "footage": needs a source tying the video to it; "attribution":
  // needs a source tying the words to `speaker`; "fact_check": needs `speaker`'s (a
  // fact-checker's) own page showing it published the rating
  // The claim's numbers checked in code against its transcript line: "fixed" or "line" when the
  // picking model's number was not the one said
  number_check?: { status: "ok" | "fixed" | "line"; said: string[]; picked: string[] };
  // Why the claim cannot get a decisive verdict (an unclear number, name or reference); empty when none
  uncertain?: string[];
  // Where each name in the claim was found; null or absent when not checked
  names?: Array<{ name: string; from: "line" | "before" | "context" | null }> | null;
  kind?: "fact" | "footage" | "attribution" | "fact_check";
  speaker?: string | null;
  tied_by?: number | null;
  frame_seconds: number | null;
  // The frame cut at frame_seconds as a small JPEG data URL; null or absent when there is none
  frame_thumbnail?: string | null;
  screen: VideoClaimScreen | null;
  screen_note: string | null;
  shown_article: VideoShownArticle | null;
  // Its topic group's search: for the query of `lead` (the group's top claim), or for the article shown at it
  search: { status: "ran" | "skipped"; query: string; reason: string | null; results: number; added: number; lead?: string; for?: "claim" | "article"; site?: string } | null;
  // Its own Google Fact Check API lookup; null or absent when none was made
  fact_check?: { query: string; status: string; hits: number } | null;
  source_numbers: number[];
  // The numbered sources, not social media, the answering model said speak to this claim; absent in older results
  relevant_sources?: number[];
  verdict: "Supported" | "Contradicted" | "Misleading" | "Unverified" | null;
  reasoning: string | null;
  verdict_note: string | null;
}

export interface VideoSpeech {
  // What the lines and claims come from: a video's speech (also when absent, in older results),
  // an audio file's speech, or the text read in an uploaded image
  from?: "video" | "audio" | "image";
  // Set when the claims were read in a social post's own image because it shows news-like text:
  // they are rated on their own and never change the post's verdict
  news_post_image?: { signs: string[] };
  status: "done" | "skipped" | "failed" | "timed_out";
  reason: string | null;
  video_seconds: number | null;
  download: { bytes: number; seconds: number } | null;
  audio: { codec: string | null; bytes: number; copied: boolean; seconds: number } | null;
  transcript: {
    model: string;
    language: string | null;
    // The language Whisper detected first, and the one it was asked for after detecting Urdu
    detected_language?: string | null;
    asked_language?: string | null;
    script?: "Devanagari" | "Arabic" | "Latin" | "other" | null;
    // `role`: for a line read in an image, what it is (the post's text, a headline...)
    segments: Array<{ start: number; end: number; text: string; role?: string }>;
    dropped_segments: number;
    seconds: number;
  } | null;
  groq_limits: { headers: Record<string, string>; retry_after: string | null; read_at: string } | null;
  claims: VideoClaim[];
  claim_picker: string | null;
  seconds: number | null;
  budget_seconds: number;
}

// Live web search (Tavily / SerpAPI) for this request
export interface SearchGrounding {
  // ok: results came back. no_results: the search ran and returned nothing (or failed).
  // limit_reached: nothing was searched because every provider's monthly quota is used up.
  // skipped_opinion: not searched because the post's text is only an opinion with no video claims to check.
  status?: "ok" | "no_results" | "not_configured" | "skipped_no_claim_text" | "limit_reached" | "skipped_opinion" | null;
  // Every query the search was run with: one, or two when a second search was needed
  queries?: string[];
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
  // "media_fact_check_search": a fact-checker's page about a different or earlier event, found by
  // the search of fact-checkers' sites for the post's media; never a source.
  // "reverse_image_search": a fact-checker's page Google Lens matched the post's picture to, which
  // a search of its site did not return (not read), or returned without rating any media
  found_by?: string;
  // What the report says of the entry ("Found by reverse image search; not read")
  note?: string;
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
  // Each query sent to the API, with how many entries it returned
  queries?: Array<{ query: string; hits: number; error: string | null }>;
}

// One "Know more" point: its text (ending with its source number), that source's number and the
// quote from it the server found word for word in the source's text
export interface KnowMorePoint {
  text: string;
  source: number;
  quote: string;
  // true when the report shows the quote alone: the point adds a word its quote does not have, or only repeats it
  quote_only?: boolean;
}

// A statement of an answer: whether it answers the question or is only about the same matter
export interface KnowMoreAskStatement extends KnowMorePoint {
  fit: "direct" | "related";
}

// The answer to a follow-up question about a check (POST /api/know-more/ask): its statements, each
// like a "Know more" point, and a text shown before them (the sources don't answer it directly) or
// in place of them (they don't answer it at all, or the question was refused)
export interface KnowMoreAskAnswer {
  text: string | null;
  statements: KnowMoreAskStatement[];
  refused: "off_topic" | "verdict_change" | "instructions" | null;
  // The question put into the sources' language, when it was answered from that translation
  searched_as: string | null;
  // How many more questions this check allows, when the server said
  questions_left: number | null;
}

export interface VerificationResult {
  // Request ID: a hash of the claim text and time. It is not a hash of any media file.
  fingerprint: string;
  // When this browser got the result (ISO time), set by the page, not the server; absent in
  // results saved before it was kept
  checked_at?: string;
  // An uploaded image's dHash (16 hex digits), made in this browser (src/lib/imageHash.ts) and
  // kept only in its history; absent for anything else and in older results
  image_dhash?: string | null;
  status: string;
  // The claim text exactly as submitted; overall_verdict.scope is the model's paraphrase of it
  submitted_claim?: string | null;
  // true when no model answered and the server returned its non-answer
  is_fallback?: boolean;
  fallback_reason?: string | null;
  // Set when the linked post could not be read (deleted, made private, or no reader answered):
  // why. With fallback_reason "post_unavailable", nothing else was checked.
  post_unavailable?: { platform: string; url: string; reason: string } | null;
  // Set when the server changed the model's verdict to Unverified because the answer cited
  // no source other than social media
  // `unshown`: the part of the claim the rule found no source showing (the media rule sets it)
  verdict_adjustment?: { original_verdict: string; reason: string; unshown?: { claim: string; why: string } | null } | null;
  // Fact-checkers rated media matching this post's, and none names this post
  // (server/mediaFactCheck.ts); null or absent otherwise. A link's `note` says how it was found
  // ("Matched by Google Lens; Lens matches can be loose.")
  same_clip_warning?: { text: string; links: Array<{ url: string; title: string | null; publisher: string | null; rating: string; note?: string }> } | null;
  // true when the request had media but no claim text. There was nothing to verify, so the
  // result is a media check (sensor readings and file facts) and not a verdict.
  media_check_only?: boolean;
  grounding?: SearchGrounding;
  published_fact_checks?: PublishedFactCheck[];
  fact_check_lookup?: FactCheckLookup;
  // How much retrieved evidence was actually put into the answering model's prompt
  model_evidence?: { search_results: number; fact_checks: number; snippet_chars: number } | null;
  // What each [n] in the model's text refers to; empty when no model answered
  citations?: SourceCitation[];
  media_inspection?: MediaInspection | null;
  // What the query writer was told about the post's image or video before the search; null or
  // absent when no notes were asked for
  visual_notes?: VisualNotes | null;
  // Google Lens's exact matches for an X post's image (server/reverseImage.ts); null or absent when not searched
  reverse_image?: ReverseImage | null;
  // Set when the same file and text were checked within 24 hours and this is that kept result
  result_cache?: { hit: boolean; checked_at: string; expires_at: string } | null;
  // The speech and screen check of a linked video; null or absent when it was not asked for
  video_speech?: VideoSpeech | null;
  // Who the post or its video's claims say spoke the video's words, and whether a source ties
  // the words to them; null or absent when no one is named
  speaker_attribution?: { speaker: string; tied_by: number | null; tied: boolean; note: string } | null;
  // "video_claims": the post's text is only an opinion, and the verdict rates the claims made in
  // its video, not the post; absent in results saved before this field existed
  verdict_basis?: "post" | "video_claims";
  // With "video_claims": the post's text is only an opinion, or no text was sent with the video
  verdict_basis_reason?: "opinion" | "no_text" | null;
  is_video: boolean;
  // An uploaded audio file (never called an image or a video), and what was read from it
  is_audio?: boolean;
  audio_file?: AudioFileFacts | null;
  video_url?: string;
  // true when the server's video proxy is turned off: the result has no playable link for the
  // X video, and the page shows its thumbnail and a link to the post instead of a player
  video_proxy_off?: boolean;
  raw_video_url?: string;
  video_embed_url?: string;
  media_preview?: string;
  // True when the overall verdict follows the media's own claims (no text sent, or only an opinion)
  verdict_from_media_claims?: boolean;
  // True when media_preview is a thumbnail of an uploaded image whose browser keeps its own copy
  media_preview_is_thumbnail?: boolean;
  // That copy, as a blob: link in this browser only (never saved with the history)
  media_full_url?: string;
  // An uploaded audio file, played from this browser's own copy (a blob: link, never saved)
  audio_url?: string;
  engine_used: string;
  duration_seconds: number;
  data: {
    overall_verdict: OverallVerdict;
    investigative_findings_breakdown?: InvestigativeFindingsBreakdown;
    scores: VerificationScores;
    what_this_is_about?: EditorialContext | string[];
    context_limitations_significance?: ContextLimitationsSignificance;
    key_points?: string[];
    // 2 to 4 lines from the model on the missing evidence that would change the verdict; null
    // when it gave fewer, absent in older results
    what_could_change?: string[] | null;
    // Older results only: up to 5 points of background that came with the verdict answer, each
    // ending with the number of the source it comes from, with a word-for-word quote from that
    // source (or, older still, the points alone, as text)
    know_more?: Array<KnowMorePoint | string> | null;
    // The id the report sends to POST /api/know-more to load background points, while the server
    // keeps this check's sources (an hour). null or absent: no button
    know_more_id?: string | null;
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
