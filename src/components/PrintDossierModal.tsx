import React from "react";
import { X, Printer, ExternalLink, Download, FileText, CheckCircle2, AlertTriangle, ShieldCheck, ShieldAlert, Sparkles, Hash, Clock, Globe } from "lucide-react";
import type { VerificationResult } from "../types/verification";
import { PostTextHighlighter, extractIncorrectSegments } from "./PostTextHighlighter";
import { CitedText } from "./CitedText";
import { cleanSnippet, snippetExcerpt } from "../lib/snippets";
import { unmeasuredVisualScore } from "../lib/sensorLabels";
import { countClaimLookups, describeClaimLookups, unlookedClaimsText } from "../lib/factCheckLookups";
import { AUTHOR_NOT_SHOWN, postAuthor } from "../lib/postAuthor";
import { DETECTOR_CAVEAT, NO_CAMERA_METADATA_HINT, audioFileFacts, claimMediaNoun, claimsBasisNote, hidesClaimConfidence, imageMetadataFacts, isMediaCheck, lacksCameraMetadata, sightengineUsageText } from "../lib/mediaFacts";

interface PrintDossierModalProps {
  isOpen: boolean;
  onClose: () => void;
  result: VerificationResult;
}

export const PrintDossierModal: React.FC<PrintDossierModalProps> = ({
  isOpen,
  onClose,
  result,
}) => {
  if (!isOpen) return null;

  const NOT_PROVIDED = "Not provided by the model.";
  const NOT_MEASURED = "Not measured";

  const data = result.data;
  const ov = data.overall_verdict;
  const scores = data.scores;
  const isFallback = Boolean(result.is_fallback);
  const confidenceScore = typeof scores?.overall_confidence_percent === "number" ? scores.overall_confidence_percent : null;
  // Media with no claim text: there is no verdict to print
  const mediaCheck = isMediaCheck(result);
  const verdictText = mediaCheck ? "NONE (MEDIA CHECK)" : isFallback ? "NOT CHECKED" : ov.verdict_label;
  const downgraded = Boolean(result.verdict_adjustment);
  const originalAnswerText = result.verdict_adjustment
    ? `Model's original answer: ${result.verdict_adjustment.original_verdict}${
        confidenceScore !== null ? `, with ${confidenceScore}% confidence (the model's own estimate)` : ", with no confidence score reported"
      }.`
    : "";
  const isOpinion = !mediaCheck && !isFallback && ov.verdict_label === "Opinion";
  const confidenceText = mediaCheck
    ? "no claim was submitted, so there was nothing to verify"
    : isFallback
    ? "no model answered"
    : downgraded
    ? "changed by the server's checks, see notice"
    : isOpinion
    ? "a view, not a factual claim, so it is not rated true or false"
    : ov.verdict_label === "Unverified"
    ? "not rated true or false"
    : confidenceScore !== null
    ? `${confidenceScore}% model confidence`
    : "confidence not provided";

  const sources = result.sources || [];
  // The sentences of a source's snippet that best match the claim
  const excerptOf = (snippet?: string) =>
    snippetExcerpt(cleanSnippet(snippet), [social?.original_post_content || result.submitted_claim, ov.scope]).excerpt;
  const atomic = data.atomic_claims || [];
  const social = data.social_context || result.social_context;
  // Who posted it, without any value an older server filled in (see postAuthor)
  const author = postAuthor(social);
  const authorText = author.name && author.handle ? `${author.name} (${author.handle})` : author.name || author.handle || AUTHOR_NOT_SHOWN;
  const inspection = result.media_inspection;
  const sensors = data.video_forensics;
  const vidMeta = result.backend_vid_data;
  const imgMeta = result.backend_img_data || data.image_forensics;
  const originLabel = (origin?: string) => (origin === "retrieved" ? "Found by search" : "Added by the model, link not checked");
  // Fact-checks the model judged to review this claim first, then the other keyword matches
  const factChecks = [...(result.published_fact_checks || [])].sort(
    (a, b) => Number(b.addresses_claim === true) - Number(a.addresses_claim === true)
  );
  const factCheckLookup = result.fact_check_lookup;
  const matchLabel = (fc: (typeof factChecks)[number]) =>
    fc.addresses_claim === true
      ? "Reviews this claim (model's judgement)"
      : fc.addresses_claim === false
      ? "May be about a different claim"
      : "Not matched against this claim";
  // What to print when there is no fact-check to list; null when the lookup field is absent
  // Each video claim's own Fact Check API lookup, counted (null when none was sent)
  const claimLookups = countClaimLookups(result.video_speech?.claims);
  const factCheckNote = !factCheckLookup
    ? null
    : factCheckLookup.status === "found" || factCheckLookup.status === "none_found"
    ? "No published fact-check found for this claim"
    : factCheckLookup.status === "not_configured"
    ? "Fact Check API not configured"
    : factCheckLookup.status === "skipped_no_claim_text" && claimLookups
    ? `No lookup for the post as a whole, which had no text; each of the ${claimMediaNoun(result.video_speech?.from)}'s claims was looked up on its own: ${describeClaimLookups(claimLookups, claimMediaNoun(result.video_speech?.from))}.`
    : factCheckLookup.status === "skipped_no_claim_text" && unlookedClaimsText(result.video_speech?.claims, claimMediaNoun(result.video_speech?.from))
    ? unlookedClaimsText(result.video_speech?.claims, claimMediaNoun(result.video_speech?.from))
    : factCheckLookup.status === "skipped_no_claim_text"
    ? "Not searched: this request had no claim text or post text to look up."
    : factCheckLookup.status === "error"
    ? `The Fact Check API request failed, so it is not known whether a published fact-check exists${factCheckLookup.error ? ` (${factCheckLookup.error})` : ""}.`
    : "The fact-check lookup did not run for this request.";

  const findings = data.investigative_findings_breakdown ||
    ov.investigative_findings_breakdown || {
      independently_confirmed: ov.what_is_confirmed || NOT_PROVIDED,
      disputed_or_context: ov.what_is_disputed_or_needs_context || NOT_PROVIDED,
      remains_unknown: ov.what_remains_unknown || NOT_PROVIDED,
    };
  // What the model says is missing and would change the verdict (not for a media check or a fallback)
  const couldChange = !mediaCheck && !isFallback ? data.what_could_change ?? [] : [];

  // Media facts for the report: only what the server measured or read for this request
  const percentOrUnmeasured = (v?: number | null, missing: string = NOT_MEASURED) => (typeof v === "number" ? `${v}%` : missing);
  const mediaRows: Array<{ label: string; value: string }> = [];
  if (inspection && result.is_audio) {
    // An audio file: its own facts; Sightengine checks images and video frames, never audio
    const audio = result.audio_file;
    mediaRows.push({ label: "Model access to media", value: inspection.note });
    mediaRows.push({ label: "Visual sensor status", value: "Not checked: Sightengine checks images and video frames, not an audio file" });
    mediaRows.push(
      ...audioFileFacts(audio),
      { label: "File name", value: audio?.file_name || NOT_MEASURED },
      { label: "File size", value: typeof audio?.file_size_bytes === "number" ? `${audio.file_size_bytes} bytes` : NOT_MEASURED },
      { label: "SHA-256 of file", value: audio?.sha256 || NOT_MEASURED }
    );
  } else if (inspection) {
    mediaRows.push({ label: "Model access to media", value: inspection.note });
    mediaRows.push({ label: "Visual sensor status", value: sensors?.manipulation_status || "Not checked" });
    mediaRows.push({
      label: "Sightengine AI-generated score",
      value: percentOrUnmeasured(sensors?.visual_analysis?.ai_generated_score_percent, unmeasuredVisualScore(sensors?.manipulation_status)),
    });
    mediaRows.push({
      label: "Sightengine deepfake score",
      value: percentOrUnmeasured(sensors?.visual_analysis?.deepfake_score_percent, unmeasuredVisualScore(sensors?.manipulation_status)),
    });
    if (sensors?.visual_analysis?.details) {
      mediaRows.push({
        label: sensors.visual_checked ? "Sightengine note" : "Why Sightengine did not check it",
        value: sensors.visual_analysis.details,
      });
    }
    if (sensors?.temporal_breakdown && sensors.temporal_breakdown.length > 0) {
      mediaRows.push({
        label: "Sightengine scores per sampled frame",
        value: sensors.temporal_breakdown
          .map((f) => `${f.timestamp}: AI-generated ${f.ai_generated}%, deepfake ${typeof f.deepfake === "number" ? `${f.deepfake}%` : NOT_MEASURED.toLowerCase()}`)
          .join("; "),
      });
    }
    if (sensors?.visual_checked) {
      mediaRows.push({ label: "About detector scores", value: DETECTOR_CAVEAT });
    }
    if (!result.is_video && lacksCameraMetadata(imgMeta)) {
      mediaRows.push({ label: "Camera metadata", value: NO_CAMERA_METADATA_HINT });
    }
    const usageText = sightengineUsageText(sensors);
    if (usageText) {
      mediaRows.push({ label: "Sightengine operations used", value: usageText });
    }
    if (result.is_video) {
      mediaRows.push({ label: "Voice sensor status", value: sensors?.voice_clone_likelihood || "Not checked" });
      mediaRows.push({
        label: "Resemble AI synthetic-voice score",
        value: percentOrUnmeasured(sensors?.acoustic_analysis?.synthetic_probability_percent),
      });
    }
    const fileMeta = result.is_video ? vidMeta : imgMeta;
    const fileRows: Array<{ label: string; value: string }> = [
      ...(result.is_video
        ? [
            {
              label: "Duration",
              value: typeof vidMeta?.duration_seconds === "number" ? `${vidMeta.duration_seconds}s` : NOT_MEASURED,
            },
            { label: "Resolution", value: vidMeta?.resolution || NOT_MEASURED },
            { label: "Frame rate", value: typeof vidMeta?.fps === "number" ? `${vidMeta.fps} FPS` : NOT_MEASURED },
            { label: "Codec", value: vidMeta?.codec || NOT_MEASURED },
          ]
        : imageMetadataFacts(imgMeta)),
      { label: "File name", value: fileMeta?.file_name || NOT_MEASURED },
      {
        label: "File size",
        value: typeof fileMeta?.file_size_bytes === "number" ? `${fileMeta.file_size_bytes} bytes` : NOT_MEASURED,
      },
      { label: "SHA-256 of file", value: fileMeta?.sha256 || NOT_MEASURED },
      ...(!result.is_video && imgMeta?.exif_date_check ? [{ label: imgMeta.exif_date_check.flagged ? "Dates differ" : "Dates", value: imgMeta.exif_date_check.note }] : []),
    ];
    // A linked file is not downloaded, so one line says so in place of rows that all read "Not measured"
    if (fileRows.some((row) => row.value !== NOT_MEASURED)) {
      mediaRows.push(...fileRows);
    } else {
      mediaRows.push({
        label: "File facts",
        value: `Not read: the ${result.is_video ? "video" : "image"} was linked, not uploaded.`,
      });
    }
  }

  // Text from posts and models is untrusted; escape it before it goes into the HTML document
  const esc = (v: unknown) =>
    String(v ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  // The numbered sources the model was shown; its text cites them as [n]
  const citations = result.citations || [];
  const citationUrl = new Map<number, string>();
  const citationNumberByUrl = new Map<string, number>();
  for (const c of citations) {
    citationUrl.set(c.number, c.url);
    citationNumberByUrl.set(c.url, c.number);
  }
  // When a model answered, a source without a number was found but left out of its prompt
  const modelAnswered = Boolean(result.model_evidence);
  const numberLabel = (url?: string) => {
    const n = url ? citationNumberByUrl.get(url) : undefined;
    return n === undefined ? (modelAnswered ? "[not given to the model] " : "") : `[${n}] `;
  };
  // Escaped text for the HTML document, with each cited source number turned into a link.
  // A number that matches no source stays plain text.
  const cite = (v: unknown) =>
    esc(v).replace(/\[(\d+(?:\s*,\s*\d+)*)\]/g, (_match, list: string) => {
      const parts = list.split(",").map((raw) => {
        const n = Number(raw.trim());
        const url = citationUrl.get(n);
        return url ? `<a href="${esc(url)}">${n}</a>` : String(n);
      });
      return `[${parts.join(", ")}]`;
    });
  const adjustment = result.verdict_adjustment;

  // Generate standalone, self-contained clean HTML document that can be opened in a new tab or downloaded
  const generateStandaloneHtml = () => {
    const rawClaimText = social?.original_post_content || result.submitted_claim || ov.scope || "";
    const { hasInaccuracies: printHasErrors, segments: printSegments } = extractIncorrectSegments(rawClaimText, result);
    let printedClaimHtml = esc(rawClaimText);
    if (printHasErrors && printSegments.length > 0) {
      for (const seg of printSegments) {
        if (seg.segment_text) {
          const escaped = esc(seg.segment_text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          const regex = new RegExp(escaped, "gi");
          printedClaimHtml = printedClaimHtml.replace(regex, (m) => `<mark style="background-color: #fee2e2; color: #991b1b; border-bottom: 2px solid #ef4444; font-weight: bold; padding: 1px 4px; border-radius: 2px;">${m} [FLAGGED]</mark>`);
        }
      }
    }

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Truth Weaver Report - ${esc(result.fingerprint)}</title>
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;600;700;800&family=JetBrains+Mono:wght@400;600&display=swap');
    
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: 'Plus Jakarta Sans', -apple-system, sans-serif;
      color: #1a1a1a;
      background: #ffffff;
      padding: 40px;
      line-height: 1.5;
      font-size: 13px;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      border-bottom: 2px solid #222;
      padding-bottom: 20px;
      margin-bottom: 25px;
    }
    .title {
      font-size: 22px;
      font-weight: 800;
      letter-spacing: -0.02em;
      text-transform: uppercase;
    }
    .badge {
      display: inline-block;
      padding: 6px 14px;
      font-weight: 700;
      font-size: 13px;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      border: 1px solid #000;
      margin-top: 8px;
    }
    .badge-supported { background: #e8f5e9; color: #1b5e20; border-color: #2e7d32; }
    .badge-contradicted { background: #ffebee; color: #b71c1c; border-color: #c62828; }
    .badge-misleading { background: #fff8e1; color: #e65100; border-color: #f57f17; }
    .badge-unverified { background: #eceff1; color: #37474f; border-color: #546e7a; }
    .badge-opinion { background: #eef1f4; color: #3d4650; border-color: #525d69; }
    
    .meta-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 15px;
      margin-bottom: 25px;
      padding: 15px;
      background: #f9f9f9;
      border: 1px solid #e0e0e0;
      font-family: 'JetBrains Mono', monospace;
      font-size: 11px;
    }
    .section {
      margin-bottom: 25px;
      page-break-inside: avoid;
    }
    .section-title {
      font-size: 13px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      border-bottom: 1px solid #ccc;
      padding-bottom: 5px;
      margin-bottom: 12px;
      color: #333;
    }
    .card {
      border: 1px solid #e0e0e0;
      padding: 15px;
      margin-bottom: 12px;
      background: #fff;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin-top: 8px;
    }
    th, td {
      border: 1px solid #ddd;
      padding: 8px 10px;
      text-align: left;
      font-size: 12px;
    }
    th {
      background: #f5f5f5;
      font-weight: 700;
    }
    .transcript-box {
      font-family: 'JetBrains Mono', monospace;
      font-size: 11px;
      background: #fdfdfd;
      border: 1px solid #e0e0e0;
      padding: 12px;
      white-space: pre-wrap;
      max-height: 400px;
      overflow-y: auto;
    }
    .footer {
      margin-top: 40px;
      border-top: 1px solid #ccc;
      padding-top: 15px;
      font-size: 10px;
      color: #777;
      display: flex;
      justify-content: space-between;
      font-family: 'JetBrains Mono', monospace;
    }
    @media print {
      body { padding: 15px; }
      .no-print { display: none !important; }
      .transcript-box { max-height: none; overflow: visible; }
    }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div class="title">Truth Weaver Verification Report</div>
      <div style="font-size: 12px; color: #555; margin-top: 4px;">Output of one automated verification request. Not a certificate.</div>
      <div class="badge badge-${isFallback || mediaCheck ? "unverified" : esc(ov.verdict_label.toLowerCase())}">VERDICT: ${esc(verdictText)} (${esc(confidenceText)})</div>
      ${result.verdict_basis === "video_claims" && !mediaCheck && !isFallback ? `<p>${esc(claimsBasisNote(result.video_speech?.from))}. ${result.verdict_basis_reason === "no_text" ? `No text was sent with the ${claimMediaNoun(result.video_speech?.from)}.` : "The post's own text is an opinion and is not rated."}</p>` : ""}
    </div>
    <div style="text-align: right; font-family: 'JetBrains Mono', monospace; font-size: 11px;">
      <div><strong>REQUEST ID:</strong> ${esc(result.fingerprint)}</div>
      <div><strong>PRINTED:</strong> ${new Date().toISOString().replace('T', ' ').slice(0, 19)} UTC</div>
      <div><strong>ENGINE:</strong> ${esc(result.engine_used)}</div>
    </div>
  </div>

  <div class="meta-grid">
    <div><strong>CLAIM UNDER AUDIT:</strong><br>${printedClaimHtml}${social?.content_note ? `<br><em>${esc(social.content_note)}</em>` : ""}</div>
    <div><strong>ORIGIN / SOURCE:</strong><br>${esc(social?.platform || (inspection ? "Uploaded file" : "Text entered by user"))}${social ? " — " + esc(authorText) : ""}</div>
    ${!mediaCheck && !isFallback && hidesClaimConfidence(result) ? "" : `<div><strong>MODEL CONFIDENCE:</strong><br>${mediaCheck ? "Not applicable (no claim)" : isFallback ? "Not scored (no model answered)" : downgraded ? "See the notice on the changed verdict" : confidenceScore !== null ? `${confidenceScore}% (the model's own estimate)` : "Not provided"}</div>`}
  </div>

  ${adjustment ? `
  <div class="section">
    <div class="card" style="border-color: #f57f17; background: #fff8e1;">
      <strong>Verdict changed from ${esc(adjustment.original_verdict)} to ${esc(ov.verdict_label)}.</strong> ${esc(originalAnswerText)} ${esc(adjustment.reason)}
    </div>
  </div>
  ` : ""}

  <div class="section">
    <div class="section-title">Executive Takeaway</div>
    <div class="card">
      <div style="font-size: 14px; font-weight: 700;">${cite(ov.takeaway)}</div>
    </div>
  </div>

  <div class="section">
    <div class="section-title">INVESTIGATIVE FINDINGS BREAKDOWN</div>
    <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-bottom: 15px;">
      <div style="background: #f4f8f5; border: 1px solid #d1e5d8; padding: 12px; border-radius: 6px;">
        <div style="font-size: 11px; font-weight: 800; color: #2d5a3a; text-transform: uppercase; margin-bottom: 6px;">a. Independently Confirmed:</div>
        <div style="font-size: 12px; color: #1a1a1a; line-height: 1.45;">${cite(findings.independently_confirmed)}</div>
      </div>
      <div style="background: #fffbf0; border: 1px solid #f2e0b6; padding: 12px; border-radius: 6px;">
        <div style="font-size: 11px; font-weight: 800; color: #8c6415; text-transform: uppercase; margin-bottom: 6px;">b. Disputed / Context:</div>
        <div style="font-size: 12px; color: #1a1a1a; line-height: 1.45;">${cite(findings.disputed_or_context)}</div>
      </div>
      <div style="background: #f6f8fb; border: 1px solid #d5e1f2; padding: 12px; border-radius: 6px;">
        <div style="font-size: 11px; font-weight: 800; color: #2b5480; text-transform: uppercase; margin-bottom: 6px;">c: Remains Unknown:</div>
        <div style="font-size: 12px; color: #1a1a1a; line-height: 1.45;">${cite(findings.remains_unknown)}</div>
      </div>
    </div>
  </div>

  ${couldChange.length > 0 ? `
  <div class="section">
    <div class="section-title">What could change this verdict</div>
    <ul style="margin: 0; padding-left: 18px; font-size: 12px; line-height: 1.5;">${couldChange.map((line) => `<li>${cite(line)}</li>`).join("")}</ul>
    <div style="font-size: 11px; color: #555; margin-top: 4px;">Written by the answering model: evidence it did not find, not a finding.</div>
  </div>` : ""}

  ${mediaRows.length > 0 ? `
  <div class="section">
    <div class="section-title">Media: File Facts & Sensor Readings</div>
    <table>
      <tbody>
        ${mediaRows.map(r => `
          <tr>
            <th style="width: 30%;">${esc(r.label)}</th>
            <td>${esc(r.value)}</td>
          </tr>
        `).join("")}
      </tbody>
    </table>
  </div>
  ` : ""}

  ${atomic.length > 0 ? `
  <div class="section">
    <div class="section-title">Atomic Proposition Breakdown</div>
    <table>
      <thead>
        <tr>
          <th style="width: 25%;">Specific Proposition</th>
          <th style="width: 15%;">Verdict</th>
          <th>Model's Reasoning</th>
        </tr>
      </thead>
      <tbody>
        ${atomic.map(a => `
          <tr>
            <td><strong>${esc(a.claim_text)}</strong></td>
            <td><strong>${esc(a.verdict)}</strong></td>
            <td>${cite(a.reasoning)}</td>
          </tr>
        `).join("")}
      </tbody>
    </table>
  </div>
  ` : ""}

  ${factCheckLookup ? `
  <div class="section">
    <div class="section-title">Published fact-checks${factChecks.length > 0 ? ` (${factChecks.length})` : ""}</div>
    ${factChecks.length > 0 ? `
    <table>
      <thead>
        <tr>
          <th style="width: 18%;">Publisher</th>
          <th style="width: 14%;">Rating</th>
          <th style="width: 30%;">Claim reviewed</th>
          <th>Article</th>
        </tr>
      </thead>
      <tbody>
        ${factChecks.map(fc => `
          <tr>
            <td><strong>${esc(numberLabel(fc.url))}${esc(fc.publisher || fc.publisher_site || "not stated")}</strong>${fc.review_date ? `<br>${esc(fc.review_date.slice(0, 10))}` : ""}</td>
            <td>${esc(fc.textual_rating || "not stated")}</td>
            <td>${esc(fc.claim_text || "not stated")}<br><em>${esc(matchLabel(fc))}</em></td>
            <td>${esc(fc.title || "")}<br><a href="${esc(fc.url)}">${esc(fc.url)}</a></td>
          </tr>
        `).join("")}
      </tbody>
    </table>
    <div style="font-size: 11px; color: #555; margin-top: 6px;">Returned by Google's Fact Check Tools API by keyword search; each may be about a different claim.</div>
    ` : `<div class="card">${esc(factCheckNote)}</div>`}
  </div>
  ` : ""}

  ${sources.length > 0 ? `
  <div class="section">
    <div class="section-title">Sources (${sources.length})</div>
    <table>
      <thead>
        <tr>
          <th style="width: 20%;">Publisher</th>
          <th style="width: 18%;">Domain</th>
          <th style="width: 20%;">Origin</th>
          <th>Snippet</th>
        </tr>
      </thead>
      <tbody>
        ${sources.map(s => `
          <tr>
            <td><strong>${esc(numberLabel(s.url))}${esc(s.publisher)}</strong></td>
            <td>${esc(s.domain || "")}</td>
            <td>${esc(originLabel(s.origin))}${s.source_type ? `<br>Type: ${esc(s.source_type)}` : ""}</td>
            <td>${esc(excerptOf(s.snippet))}</td>
          </tr>
        `).join("")}
      </tbody>
    </table>
  </div>
  ` : ""}

  <div class="footer">
    <div>Truth Weaver &bull; automated verification report, not a certificate</div>
    <div>Request ID: ${esc(result.fingerprint)}</div>
  </div>

</body>
</html>`;
  };

  const handleOpenInNewTab = () => {
    const html = generateStandaloneHtml();
    const blob = new Blob([html], { type: "text/html" });
    const url = URL.createObjectURL(blob);
    const win = window.open(url, "_blank");
    if (!win) return;
    // The print dialog is opened from here once the report has loaded, not by a script inside
    // the report: the page inherits the app's Content-Security-Policy, which blocks inline scripts
    const openedAt = Date.now();
    const timer = window.setInterval(() => {
      try {
        if (win.closed || Date.now() - openedAt > 15_000) return window.clearInterval(timer);
        if (win.location.href === url && win.document.readyState === "complete") {
          window.clearInterval(timer);
          window.setTimeout(() => win.print(), 400);
        }
      } catch {
        window.clearInterval(timer);
      }
    }, 100);
  };

  const handleDownloadHtml = () => {
    const html = generateStandaloneHtml();
    const blob = new Blob([html], { type: "text/html" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `TruthWeaver_Report_${result.fingerprint.slice(0, 8)}.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleDirectPrint = () => {
    try {
      window.print();
    } catch (e) {
      console.warn("Direct window.print() failed, opening new tab:", e);
      handleOpenInNewTab();
    }
  };

  return (
    <div
      id="print-dossier-modal-overlay"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/60 backdrop-blur-sm overflow-y-auto no-print"
      onClick={onClose}
    >
      <div
        id="print-dossier-modal-container"
        className="relative w-full max-w-4xl bg-white dark:bg-[#1A1816] rounded-2xl border border-[#E6E1DA] dark:border-[#2C2824] shadow-2xl overflow-hidden my-auto flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Top Bar */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E6E1DA] dark:border-[#2C2824] bg-[#FDFBF7] dark:bg-[#141211]">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 flex items-center justify-center text-sky-600 dark:text-sky-400">
              <Printer className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-[#2D2A26] dark:text-[#EDE8E1]">
                Print &amp; Export Report
              </h3>
              <p className="text-xs text-[#7D756D] font-mono">
                Request ID: {result.fingerprint.slice(0, 16)}...
              </p>
            </div>
          </div>
          <button
            type="button"
            id="btn-close-print-modal"
            onClick={onClose}
            className="p-2 rounded-lg text-[#7D756D] hover:bg-[#F4F1EC] dark:hover:bg-[#24211E] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Quick Action Toolbar */}
        <div className="px-6 py-3 bg-[#F4F1EC] dark:bg-[#1E1B18] border-b border-[#E6E1DA] dark:border-[#2C2824] flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-[#5C554E] dark:text-[#A8A095] flex items-center gap-1.5 font-medium">
            <Sparkles className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            Select output format for clean browser printing, PDF generation, or offline records:
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              id="btn-trigger-browser-print"
              onClick={handleDirectPrint}
              className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-sky-600 hover:bg-sky-700 text-white flex items-center gap-1.5 transition-colors shadow-sm cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Print Now
            </button>
            <button
              type="button"
              id="btn-open-printable-tab"
              onClick={handleOpenInNewTab}
              className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-white dark:bg-[#2C2824] hover:bg-[#FDFBF7] dark:hover:bg-[#332F2B] text-[#2D2A26] dark:text-[#EDE8E1] border border-[#E6E1DA] dark:border-[#3D3730] flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Open in New Window
            </button>
            <button
              type="button"
              id="btn-download-html-dossier"
              onClick={handleDownloadHtml}
              className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-white dark:bg-[#2C2824] hover:bg-[#FDFBF7] dark:hover:bg-[#332F2B] text-[#2D2A26] dark:text-[#EDE8E1] border border-[#E6E1DA] dark:border-[#3D3730] flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Save HTML/PDF
            </button>
          </div>
        </div>

        {/* Printable Dossier Preview Sheet */}
        <div className="flex-1 overflow-y-auto p-6 sm:p-8 space-y-6 bg-white dark:bg-[#121110] text-[#2D2A26] dark:text-[#EDE8E1] font-sans">
          {/* Official Header */}
          <div className="flex flex-col sm:flex-row sm:items-start justify-between pb-5 border-b-2 border-[#2D2A26] dark:border-[#EDE8E1] gap-4">
            <div>
              <div className="flex items-center gap-2 text-xs font-mono font-bold tracking-widest text-[#7D756D] uppercase">
                <FileText className="w-4 h-4 text-[#7D756D]" />
                TRUTH WEAVER
              </div>
              <h2 className="text-xl sm:text-2xl font-black tracking-tight mt-1 text-[#2D2A26] dark:text-[#EDE8E1]">
                VERIFICATION REPORT
              </h2>
              <div
                id="dossier-verdict-badge"
                className="inline-flex items-center gap-2 mt-2 px-3 py-1 rounded-md text-xs font-bold uppercase tracking-wider border border-[#E6E1DA] dark:border-[#332F2B] bg-[#FDFBF7] dark:bg-[#1E1B18] text-[#2D2A26] dark:text-[#EDE8E1]"
              >
                VERDICT: <span className="underline">{verdictText}</span> ({confidenceText})
              </div>
            </div>

            <div className="text-left sm:text-right font-mono text-[11px] text-[#7D756D] space-y-1">
              <div><strong className="text-[#2D2A26] dark:text-[#EDE8E1]">REQUEST ID:</strong> {result.fingerprint}</div>
              <div><strong className="text-[#2D2A26] dark:text-[#EDE8E1]">PRINTED:</strong> {new Date().toISOString().replace('T', ' ').slice(0, 19)} UTC</div>
              <div><strong className="text-[#2D2A26] dark:text-[#EDE8E1]">ENGINE:</strong> {result.engine_used}</div>
            </div>
          </div>

          {adjustment && (
            <div className="p-4 rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-950/30 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
              <strong>Verdict changed from {adjustment.original_verdict} to {ov.verdict_label}.</strong> {originalAnswerText} {adjustment.reason}
            </div>
          )}

          {/* Claim & Ingest Scope */}
          <div className="p-4 rounded-xl bg-[#FDFBF7] dark:bg-[#1A1816] border border-[#E6E1DA] dark:border-[#2C2824] space-y-2">
            <span className="text-xs font-bold uppercase tracking-wider text-[#7D756D]">
              Claim Under Review
            </span>
            <PostTextHighlighter
              postText={social?.original_post_content || result.submitted_claim || ov.scope}
              result={result}
              compact
            />
            {social && (
              <div className="text-xs text-[#7D756D] flex flex-wrap gap-4 font-mono pt-1">
                <span>Platform: {social.platform}</span>
                <span>Author: {authorText}</span>
                {social.post_url && <span>URL: {social.post_url}</span>}
              </div>
            )}
          </div>

          {/* Executive Verdict Core */}
          <div className="p-5 rounded-xl border border-[#E6E1DA] dark:border-[#2C2824] space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#7D756D]">
              Takeaway
            </h4>
            <p className="text-base font-bold text-[#2D2A26] dark:text-[#EDE8E1]">
              <CitedText text={ov.takeaway} citations={citations} />
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 text-xs">
              <div className="p-3 rounded-lg bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900/40">
                <span className="font-bold text-emerald-800 dark:text-emerald-400 block mb-1">What is Confirmed:</span>
                <p className="text-[#4A443F] dark:text-[#D6CEC3] leading-relaxed"><CitedText text={ov.what_is_confirmed} citations={citations} /></p>
              </div>
              <div className="p-3 rounded-lg bg-amber-50/50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/40">
                <span className="font-bold text-amber-800 dark:text-amber-400 block mb-1">Disputed or Context Needed:</span>
                <p className="text-[#4A443F] dark:text-[#D6CEC3] leading-relaxed"><CitedText text={ov.what_is_disputed_or_needs_context} citations={citations} /></p>
              </div>
            </div>
          </div>

          {/* INVESTIGATIVE FINDINGS BREAKDOWN */}
          <div className="p-5 rounded-xl border border-[#E6E1DA] dark:border-[#2C2824] space-y-3">
            <div className="flex items-center justify-between border-b border-[#F4F1EC] dark:border-[#282420] pb-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#7D756D]">
                INVESTIGATIVE FINDINGS BREAKDOWN
              </h4>
              <span className="text-[10px] font-mono text-[#7D756D]">
                {isFallback ? "No model answered" : "As written by the answering model"}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="p-3.5 rounded-lg bg-[#F4F8F5] dark:bg-[#142318] border border-[#D1E5D8] dark:border-[#1F4129] space-y-1.5 flex flex-col">
                <span className="font-bold text-[#2D5A3A] dark:text-emerald-300 uppercase text-[11px]">
                  a. Independently Confirmed:
                </span>
                <p className="text-[#2D2A26] dark:text-[#EDE8E1] leading-relaxed flex-1">
                  <CitedText text={findings.independently_confirmed} citations={citations} />
                </p>
              </div>
              <div className="p-3.5 rounded-lg bg-[#FFFBF0] dark:bg-[#261E10] border border-[#F2E0B6] dark:border-[#4D3A1B] space-y-1.5 flex flex-col">
                <span className="font-bold text-[#8C6415] dark:text-amber-300 uppercase text-[11px]">
                  b. Disputed / Context:
                </span>
                <p className="text-[#2D2A26] dark:text-[#EDE8E1] leading-relaxed flex-1">
                  <CitedText text={findings.disputed_or_context} citations={citations} />
                </p>
              </div>
              <div className="p-3.5 rounded-lg bg-[#F6F8FB] dark:bg-[#141A24] border border-[#D5E1F2] dark:border-[#22334D] space-y-1.5 flex flex-col">
                <span className="font-bold text-[#2B5480] dark:text-sky-300 uppercase text-[11px]">
                  c: Remains Unknown:
                </span>
                <p className="text-[#2D2A26] dark:text-[#EDE8E1] leading-relaxed flex-1">
                  <CitedText text={findings.remains_unknown} citations={citations} />
                </p>
              </div>
            </div>
          </div>

          {couldChange.length > 0 && (
            <div className="p-5 rounded-xl border border-[#E6E1DA] dark:border-[#2C2824] space-y-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#7D756D]">What could change this verdict</h4>
              <ul className="list-disc pl-5 space-y-1 text-xs text-[#2D2A26] dark:text-[#EDE8E1]">
                {couldChange.map((line, i) => (
                  <li key={i}>
                    <CitedText text={line} citations={citations} />
                  </li>
                ))}
              </ul>
              <p className="text-[11px] text-[#7D756D]">Written by the answering model: evidence it did not find, not a finding.</p>
            </div>
          )}

          {/* Media: file facts and sensor readings (only when the request involved media) */}
          {mediaRows.length > 0 && (
            <div className="p-5 rounded-xl border border-[#E6E1DA] dark:border-[#2C2824] space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#7D756D]">
                Media: File Facts &amp; Sensor Readings
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-xs">
                {mediaRows.map((row) => (
                  <div key={row.label} className="min-w-0">
                    <span className="text-[#7D756D] block text-[10px] uppercase font-semibold">{row.label}</span>
                    <span className="font-mono text-[11px] text-[#2D2A26] dark:text-[#EDE8E1] break-words">{row.value}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Atomic Propositions */}
          {atomic.length > 0 && (
            <div className="space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#7D756D]">
                Atomic Claims
              </h4>
              <div className="overflow-x-auto border border-[#E6E1DA] dark:border-[#2C2824] rounded-xl">
                <table className="w-full text-xs text-left">
                  <thead className="bg-[#F4F1EC] dark:bg-[#1E1B18] text-[#5C554E] dark:text-[#A8A095] font-semibold border-b border-[#E6E1DA] dark:border-[#2C2824]">
                    <tr>
                      <th className="p-3">Claim Proposition</th>
                      <th className="p-3">Verdict</th>
                      <th className="p-3">Model&apos;s Reasoning</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6E1DA] dark:divide-[#2C2824]">
                    {atomic.map((a, i) => (
                      <tr key={i} className="hover:bg-[#FDFBF7] dark:hover:bg-[#1E1B18]/50">
                        <td className="p-3 font-semibold text-[#2D2A26] dark:text-[#EDE8E1] align-top w-1/4">
                          {a.claim_text}
                        </td>
                        <td className="p-3 align-top w-28">
                          <span className="font-bold font-mono uppercase px-2 py-0.5 rounded text-[10px] border border-[#E6E1DA] dark:border-[#332F2B]">
                            {a.verdict}
                          </span>
                        </td>
                        <td className="p-3 text-[#4A443F] dark:text-[#D6CEC3] align-top">
                          <CitedText text={a.reasoning} citations={citations} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Published fact-checks (Google Fact Check Tools API) */}
          {factCheckLookup && (
            <div className="space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#7D756D]">
                Published fact-checks{factChecks.length > 0 ? ` (${factChecks.length})` : ""}
              </h4>
              {factChecks.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  {factChecks.map((fc, i) => (
                    <div key={i} className="p-3 rounded-lg border border-[#E6E1DA] dark:border-[#2C2824] bg-[#FDFBF7] dark:bg-[#1A1816] space-y-1">
                      <div className="flex items-center justify-between gap-2 font-semibold text-[#2D2A26] dark:text-[#EDE8E1]">
                        <span>{numberLabel(fc.url)}{fc.publisher || fc.publisher_site || "not stated"}</span>
                        <span className="text-[10px] font-mono">Rating: {fc.textual_rating || "not stated"}</span>
                      </div>
                      {fc.claim_text && (
                        <p className="text-[11px] text-[#5C554E] dark:text-[#A8A095]">Claim reviewed: {fc.claim_text}</p>
                      )}
                      <p className="text-[10px] font-mono text-[#7D756D]">{matchLabel(fc)}</p>
                      <a href={fc.url} target="_blank" rel="noopener noreferrer" className="text-[10px] font-mono text-[#3E664C] dark:text-emerald-400 break-all hover:underline">
                        {fc.url}
                      </a>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#5C554E] dark:text-[#A8A095]">{factCheckNote}</p>
              )}
            </div>
          )}

          {/* Sources */}
          {sources.length > 0 && (
            <div className="space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#7D756D]">
                Sources ({sources.length})
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                {sources.map((s, i) => (
                  <div key={i} className="p-3 rounded-lg border border-[#E6E1DA] dark:border-[#2C2824] bg-[#FDFBF7] dark:bg-[#1A1816] space-y-1">
                    <div className="flex items-center justify-between font-semibold text-[#2D2A26] dark:text-[#EDE8E1]">
                      <span>{numberLabel(s.url)}{s.publisher}</span>
                      <span className="text-[10px] text-[#7D756D] font-mono">{s.domain}</span>
                    </div>
                    <span className="text-[10px] font-mono text-[#7D756D] block">
                      {originLabel(s.origin)}
                      {s.source_type ? ` | type: ${s.source_type}` : ""}
                    </span>
                    <p className="text-[11px] text-[#5C554E] dark:text-[#A8A095]">
                      {excerptOf(s.snippet)}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
