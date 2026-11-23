import React from "react";
import { openSection } from "./ReportDetails";
import { X, ArrowRight } from "lucide-react";
import { VerificationResult } from "../types/verification";
import { OPINION_NOTE, claimMediaNoun, hidesClaimConfidence, isOpinionResult } from "../lib/mediaFacts";
import { unmeasuredVisualScore } from "../lib/sensorLabels";
import { countClaimLookups, describeClaimLookups } from "../lib/factCheckLookups";

export type NodeId =
  | "claim_core"
  | "answering_model"
  | "model_scores"
  | "web_search"
  | "sources"
  | "media_sensors"
  | "file_provenance";

interface NodeInspectorProps {
  selectedNode: NodeId | null;
  onClose: () => void;
  result: VerificationResult;
}

const NEUTRAL_BADGE = "text-neutral-700 dark:text-neutral-300 bg-neutral-100 dark:bg-neutral-800 border-neutral-300";
const GREEN_BADGE = "text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300";
const BLUE_BADGE = "text-sky-700 dark:text-sky-400 bg-sky-50 dark:bg-sky-950/40 border-sky-300";

// How a C2PA field reads. The server currently never checks C2PA, so this is "Not checked"
// unless a future server sends a real value; a value such as "Not Embedded" is not a manifest.
function describeC2pa(value?: string | null): { state: "not_checked" | "absent" | "present"; text: string } {
  if (!value || !value.trim()) return { state: "not_checked", text: "Not checked" };
  if (/^\s*(not|no|none|absent|missing)\b|not (embedded|found|present|detected)|no manifest|stripped/i.test(value)) {
    return { state: "absent", text: value };
  }
  return { state: "present", text: value };
}

export interface PipelineNodeDetails {
  title: string;
  statusBadge: string;
  statusColor: string;
  description: string;
  telemetry: Array<{ label: string; value: string }>;
  footnote?: string;
  targetSectionId?: string;
}

// The order the nodes are listed in when the graph is printed as text
export const PIPELINE_NODE_ORDER: NodeId[] = [
  "web_search",
  "sources",
  "claim_core",
  "answering_model",
  "model_scores",
  "media_sensors",
  "file_provenance",
];

/**
 * What each node of the pipeline graph shows. Every value comes from the result
 * returned for this request; anything the server did not measure or receive is
 * labelled "Not measured" / "Not provided" / "Not checked".
 */
export function pipelineNodeDetails(result: VerificationResult): Record<NodeId, PipelineNodeDetails> {
  const claimId = result.fingerprint ? `W${result.fingerprint.slice(0, 4).toUpperCase()}` : "";
  const scores = result.data.scores;
  const ov = result.data.overall_verdict;
  const isFallback = Boolean(result.is_fallback);
  const mediaCheck = Boolean(result.media_check_only);

  const sources = result.sources || [];
  const retrievedCount = sources.filter((s) => s.origin === "retrieved").length;
  // Sources the model named that were not among the search results
  const modelAddedCount = sources.filter((s) => s.origin === "model-cited").length;
  const providers = result.grounding?.providers || [];
  // Web search results only; published fact-checks are counted separately
  const searchResultCount = result.grounding?.retrieved_count ?? 0;
  const searchStatus = result.grounding?.status;
  const factCheckStatus = result.fact_check_lookup?.status;
  const factCheckCount = result.published_fact_checks?.length ?? 0;
  // What the answering model's prompt actually contained (may be fewer than were retrieved)
  const given = result.model_evidence;
  // With no claim text there is no overall lookup, but each video claim can have had its own
  const claimLookups = countClaimLookups(result.video_speech?.claims);
  const claimCount = result.video_speech?.claims.length ?? 0;
  const factChecksGiven =
    factCheckStatus === "skipped_no_claim_text" && claimLookups
      ? describeClaimLookups(claimLookups, claimMediaNoun(result.video_speech?.from))
      : factCheckStatus === "found"
      ? String(factCheckCount)
      : factCheckStatus === "none_found"
      ? "0 (none found)"
      : factCheckStatus === "not_configured"
      ? "None (API not configured)"
      : factCheckStatus === "skipped_no_claim_text" && claimCount > 0
      ? `None (none of the ${claimMediaNoun(result.video_speech?.from)}'s ${claimCount} claim${claimCount === 1 ? "" : "s"} was looked up)`
      : factCheckStatus === "skipped_no_claim_text"
      ? "None (no claim text)"
      : factCheckStatus === "error"
      ? "None (lookup failed)"
      : "None";

  const inspection = result.media_inspection;
  const hasMedia = Boolean(inspection);
  const sensors = result.data.video_forensics;
  const anySensorMeasured = Boolean(sensors?.visual_checked || sensors?.acoustic_checked);
  const fileMeta = result.is_audio ? result.audio_file : result.is_video ? result.backend_vid_data : result.backend_img_data || result.data.image_forensics;
  const imageMeta = result.backend_img_data || result.data.image_forensics;
  const c2pa = describeC2pa(imageMeta?.content_credentials_c2pa);

  const percent = (value?: number | null, missing = "Not provided") =>
    typeof value === "number" ? `${value}%` : missing;
  const scoreValues = [
    scores.claim_support_percent,
    scores.evidence_quality_percent,
    scores.source_independence_percent,
    scores.overall_confidence_percent,
  ];
  const anyScoreProvided = scoreValues.some((v) => typeof v === "number");
  // The model's scores are not shown for an Opinion, and the claim card has no confidence
  // field for an Opinion or an Unverified verdict
  const isOpinion = isOpinionResult(result);
  const showClaimConfidence = !hidesClaimConfidence(result);

  const modelMediaInput = !inspection
    ? "No media in this request"
    : inspection.model_input === "uploaded_file"
    ? `The uploaded ${inspection.media_kind === "audio" ? "audio file" : inspection.media_kind}`
    : inspection.model_input === "sampled_frame"
    ? (inspection.frames_sent ?? 1) === 1
      ? "One sampled video frame"
      : `${inspection.frames_sent} sampled video frames`
    : inspection.model_input === "post_image"
    ? "The post's first image"
    : "None (media not sent to the model)";

  return {
    claim_core: {
      title: claimId ? `Claim #${claimId}` : "Claim",
      statusBadge: mediaCheck ? "MEDIA CHECK" : isFallback ? "NOT CHECKED" : ov.verdict_label.toUpperCase(),
      statusColor: isFallback || mediaCheck || ov.verdict_label === "Opinion"
        ? NEUTRAL_BADGE
        : ov.verdict_label === "Supported"
        ? GREEN_BADGE
        : ov.verdict_label === "Contradicted"
        ? "text-rose-700 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 border-rose-300"
        : "text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 border-amber-300",
      description: mediaCheck
        ? "No claim was submitted with this media, so there was nothing to verify and there is no verdict."
        : isFallback
        ? "No model answered this request, so there is no verdict to show."
        : ov.verdict_label === "Opinion"
        ? `The claim and the verdict the answering model returned for it. ${OPINION_NOTE}`
        : "The claim and the verdict the answering model returned for it.",
      telemetry: [
        { label: "Request ID", value: result.fingerprint ? result.fingerprint.slice(0, 16) + "..." : "Not provided" },
        { label: "Verdict", value: mediaCheck ? "None (media check, no claim)" : isFallback ? "Not checked" : ov.verdict_label },
        ...(showClaimConfidence
          ? [
              {
                label: "Confidence (model)",
                value: result.verdict_adjustment ? "See downgrade notice" : percent(scores.overall_confidence_percent),
              },
            ]
          : []),
        { label: "Claim", value: ov.scope },
      ],
      footnote: `Total request time: ${result.duration_seconds}s`,
      targetSectionId: "verdict-dossier",
    },
    answering_model: {
      title: "Answering Model",
      statusBadge: isFallback ? "NO MODEL ANSWERED" : "ANSWERED",
      statusColor: isFallback ? NEUTRAL_BADGE : GREEN_BADGE,
      description: isFallback
        ? "Every model tier was unavailable or failed, so the server returned its fallback response."
        : "The model tier that produced this verdict, and what it was given to work with.",
      telemetry: [
        { label: "Engine", value: result.engine_used },
        {
          label: "Search results given",
          value: given ? `${given.search_results} of ${searchResultCount}` : isFallback ? "None (no model answered)" : String(searchResultCount),
        },
        {
          label: "Fact-checks given",
          value:
            given && factCheckStatus === "found"
              ? `${given.fact_checks} of ${factCheckCount}`
              : given && factCheckStatus === "skipped_no_claim_text" && claimLookups
              ? `${given.fact_checks} (${describeClaimLookups(claimLookups, claimMediaNoun(result.video_speech?.from))})`
              : isFallback
              ? "None (no model answered)"
              : factChecksGiven,
        },
        { label: "Media given", value: modelMediaInput },
      ],
      footnote: `Total request time: ${result.duration_seconds}s`,
    },
    model_scores: isOpinion
      ? {
          title: "Model-Reported Scores",
          statusBadge: "NOT SHOWN",
          statusColor: NEUTRAL_BADGE,
          description: `${OPINION_NOTE} The model's scores are not shown for it.`,
          telemetry: [],
        }
      : {
          title: "Model-Reported Scores",
          statusBadge: anyScoreProvided ? "MODEL ESTIMATES" : "NOT PROVIDED",
          statusColor: anyScoreProvided ? BLUE_BADGE : NEUTRAL_BADGE,
          description:
            "Scores the answering model assigned to its own verdict. They are the model's estimates, not measurements.",
          telemetry: [
            { label: "Claim Support", value: percent(scores.claim_support_percent) },
            { label: "Evidence Quality", value: percent(scores.evidence_quality_percent) },
            { label: "Source Independence", value: percent(scores.source_independence_percent) },
            {
              label: "Overall Confidence",
              value: result.verdict_adjustment ? "See downgrade notice" : percent(scores.overall_confidence_percent),
            },
          ],
          targetSectionId: "section-model-scores",
        },
    web_search: {
      title: "Live Web Search",
      statusBadge:
        searchResultCount > 0
          ? `${searchResultCount} RETRIEVED`
          : searchStatus === "skipped_no_claim_text"
          ? "NOT SEARCHED"
          : searchStatus === "not_configured"
          ? "NOT CONFIGURED"
          : searchStatus === "limit_reached"
          ? "LIMIT USED UP"
          : searchStatus === "skipped_opinion"
          ? "NOT SEARCHED"
          : "NOTHING RETRIEVED",
      statusColor: searchResultCount > 0 ? BLUE_BADGE : NEUTRAL_BADGE,
      description:
        searchResultCount > 0
          ? "Search results fetched for this request and passed to the model as context."
          : searchStatus === "skipped_no_claim_text"
          ? "No web search was run: this request had no claim text or post text to search for."
          : searchStatus === "not_configured"
          ? "No web search was run: no Tavily or SerpAPI key is configured."
          : searchStatus === "no_results"
          ? "The web search ran but returned nothing (or failed)."
          : searchStatus === "limit_reached"
          ? "Search limit is used up this month: Tavily and SerpAPI have no searches left, so nothing was searched."
          : searchStatus === "skipped_opinion"
          ? "No web search ran: the post's text is only an opinion, and it has no video claims to check."
          : "No search results were retrieved for this request.",
      telemetry: [
        { label: "Results retrieved", value: String(searchResultCount) },
        { label: "Provider", value: providers.length > 0 ? providers.join(", ") : "None" },
        { label: "Published fact-checks", value: factChecksGiven },
      ],
      targetSectionId: "section-sources",
    },
    sources: {
      title: "Sources",
      statusBadge: `${sources.length} LISTED`,
      statusColor: sources.length > 0 ? BLUE_BADGE : NEUTRAL_BADGE,
      description:
        "Sources found by search came back from a search or fact-check API in this request. Sources added by the model were named by the model on its own; their links were not opened or checked.",
      telemetry: [
        { label: "Found by search", value: String(retrievedCount) },
        { label: "Added by the model (links not checked)", value: String(modelAddedCount) },
        ...(isOpinion ? [] : [{ label: "Claim Support (model)", value: percent(scores.claim_support_percent) }]),
      ],
      targetSectionId: "section-sources",
    },
    media_sensors: {
      title: "Media Sensors (Sightengine & Resemble AI)",
      statusBadge: !hasMedia ? "N/A (NO MEDIA)" : anySensorMeasured ? "MEASURED" : "NOT CHECKED",
      statusColor: hasMedia && anySensorMeasured ? GREEN_BADGE : NEUTRAL_BADGE,
      description:
        "AI-generation and deepfake scores from Sightengine and a synthetic-voice score from Resemble AI. They run only when configured. Sightengine checks uploaded files and linked media; Resemble AI only checks media reachable by URL. Detectors make mistakes: a high score is a signal, not proof.",
      telemetry: [
        { label: "Visual status", value: sensors?.manipulation_status || "Not checked" },
        {
          label: "AI-generated score",
          value: percent(sensors?.visual_analysis?.ai_generated_score_percent, unmeasuredVisualScore(sensors?.manipulation_status)),
        },
        {
          label: "Deepfake score",
          value: percent(sensors?.visual_analysis?.deepfake_score_percent, unmeasuredVisualScore(sensors?.manipulation_status)),
        },
        { label: "Voice status", value: sensors?.voice_clone_likelihood || "Not checked" },
      ],
      targetSectionId: hasMedia ? "section-media-visualizer" : undefined,
    },
    file_provenance: {
      title: "File Provenance",
      statusBadge: !hasMedia
        ? "N/A (NO MEDIA)"
        : c2pa.state === "present"
        ? "MANIFEST DETECTED"
        : c2pa.state === "absent"
        ? "NO MANIFEST"
        : fileMeta?.sha256
        ? "SHA-256 COMPUTED"
        : "NOT CHECKED",
      statusColor: hasMedia && (c2pa.state === "present" || fileMeta?.sha256) ? GREEN_BADGE : NEUTRAL_BADGE,
      description:
        "For an uploaded file the server computes its size and SHA-256, and for an image reads its EXIF camera, date and GPS-presence tags. It does not read C2PA content credentials.",
      telemetry: [
        { label: "SHA-256 of file", value: fileMeta?.sha256 ? fileMeta.sha256.slice(0, 16) + "..." : "Not computed" },
        { label: "C2PA credentials", value: c2pa.text },
        { label: "EXIF metadata", value: result.is_audio ? "Not read (an audio file)" : imageMeta?.exif_data || "Not checked" },
      ],
      targetSectionId: hasMedia ? "section-media-visualizer" : undefined,
    },
  };
}

/** Detail drawer for the selected node of the pipeline graph */
export const InteractiveNodeInspector: React.FC<NodeInspectorProps> = ({
  selectedNode,
  onClose,
  result,
}) => {
  if (!selectedNode) return null;

  const activeInfo = pipelineNodeDetails(result)[selectedNode];

  const handleScrollToSection = () => {
    // The section may sit in a closed part of the report's details, which is opened first
    if (activeInfo.targetSectionId) openSection(activeInfo.targetSectionId, "smooth");
  };

  return (
    <div className="mt-4 p-4 rounded-xl bg-[#FDFBF7] dark:bg-[#151311] border border-[#C4DACB] dark:border-emerald-900/60 shadow-xs animate-in fade-in duration-200">
      <div className="flex items-start justify-between gap-3 border-b border-[#E6E1DA] dark:border-[#2C2824] pb-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <h4 className="text-xs font-semibold text-[#2D2A26] dark:text-[#EDE8E1]">
            {activeInfo.title}
          </h4>
          <span
            className={`text-[10px] font-mono font-medium px-2 py-0.5 rounded border ${activeInfo.statusColor}`}
          >
            {activeInfo.statusBadge}
          </span>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="text-[#7D756D] hover:text-[#2D2A26] dark:text-neutral-400 dark:hover:text-neutral-200 p-1 rounded-md hover:bg-[#E6E1DA]/40 transition-colors"
          title="Close inspector"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="pt-2.5 space-y-3 text-xs">
        <p className="text-[#5C554E] dark:text-[#D6CEC3] leading-relaxed">
          {activeInfo.description}
        </p>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-[11px]">
          {activeInfo.telemetry.map((t, idx) => (
            <div
              key={idx}
              className="p-2 rounded-lg bg-white dark:bg-[#1E1B18] border border-[#E6E1DA] dark:border-[#2C2824]"
            >
              <span className="text-[10px] text-[#7D756D] dark:text-neutral-400 font-sans block">
                {t.label}
              </span>
              <span className="text-[#2D2A26] dark:text-[#EDE8E1] font-medium truncate block" title={t.value}>
                {t.value}
              </span>
            </div>
          ))}
        </div>

        {(activeInfo.footnote || activeInfo.targetSectionId) && (
          <div className="flex items-center justify-between pt-1 text-[11px] font-mono text-[#7D756D] dark:text-neutral-400">
            <span>{activeInfo.footnote}</span>
            {activeInfo.targetSectionId && (
              <button
                type="button"
                onClick={handleScrollToSection}
                className="text-[#3E664C] dark:text-emerald-400 font-sans font-medium flex items-center gap-1 hover:underline cursor-pointer"
              >
                Jump to Section <ArrowRight className="w-3 h-3" />
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
