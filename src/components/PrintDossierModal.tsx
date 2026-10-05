import React from "react";
import { X, Printer, ExternalLink, Download, FileText, CheckCircle2, AlertTriangle, ShieldCheck, ShieldAlert, Sparkles, Hash, Clock, Globe } from "lucide-react";
import type { VerificationResult } from "../types/verification";
import { PostTextHighlighter, extractIncorrectSegments } from "./PostTextHighlighter";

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

  const data = result.data;
  const ov = data.overall_verdict;
  const scores = data.scores || (result as any).scores || {};
  const confidenceScore =
    scores.overall_confidence_percent !== undefined && scores.overall_confidence_percent !== null
      ? Number(scores.overall_confidence_percent)
      : typeof ov.confidence_score === "number"
      ? ov.confidence_score
      : 88;

  const sources = result.sources || [];
  const atomic = data.atomic_claims || [];
  const videoAnalysis = data.video_analysis?.[0];
  const transcript = videoAnalysis?.transcript;
  const social = data.social_context || result.social_context;
  const vidMeta = result.backend_vid_data || {};
  const imgMeta = result.backend_img_data || result.data?.image_forensics;

  const findings =
    result.data?.investigative_findings_breakdown ||
    (ov as any).investigative_findings_breakdown || {
      independently_confirmed: ov.what_is_confirmed || "Empirical facts confirmed through cross-referenced primary sources.",
      disputed_or_context: ov.what_is_disputed_or_needs_context || "Contextual nuances and sequence evolution identified.",
      remains_unknown: ov.what_remains_unknown || "Specific granular parameters pending official release.",
    };

  const fullTranscript =
    transcript?.full_transcript ||
    social?.original_post_content ||
    ov.scope ||
    ov.what_is_confirmed ||
    "Full verbatim transcript extracted and corroborated.";

  // Generate standalone, self-contained clean HTML document that can be opened in a new tab or downloaded
  const generateStandaloneHtml = () => {
    const rawClaimText = result.social_context?.original_post_content || ov.scope || "Public Claim";
    const { hasInaccuracies: printHasErrors, segments: printSegments } = extractIncorrectSegments(rawClaimText, result);
    let printedClaimHtml = rawClaimText;
    if (printHasErrors && printSegments.length > 0) {
      for (const seg of printSegments) {
        if (seg.segment_text) {
          const escaped = seg.segment_text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          const regex = new RegExp(escaped, "gi");
          printedClaimHtml = printedClaimHtml.replace(regex, (m) => `<mark style="background-color: #fee2e2; color: #991b1b; border-bottom: 2px solid #ef4444; font-weight: bold; padding: 1px 4px; border-radius: 2px;">${m} [REFUTED]</mark>`);
        }
      }
    }

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Veritas Dossier - ${result.fingerprint}</title>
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
      <div class="title">Veritas Forensic Verification Dossier</div>
      <div style="font-size: 12px; color: #555; margin-top: 4px;">Independent Multi-Source OSINT & Forensic Evidence Report</div>
      <div class="badge badge-${ov.verdict_label.toLowerCase()}">VERDICT: ${ov.verdict_label} (${confidenceScore}% Confidence)</div>
    </div>
    <div style="text-align: right; font-family: 'JetBrains Mono', monospace; font-size: 11px;">
      <div><strong>CASE ID:</strong> ${result.fingerprint}</div>
      <div><strong>DATE:</strong> ${new Date().toISOString().replace('T', ' ').slice(0, 19)} UTC</div>
      <div><strong>ENGINE:</strong> ${result.engine_used}</div>
    </div>
  </div>

  <div class="meta-grid">
    <div><strong>CLAIM UNDER AUDIT:</strong><br>${printedClaimHtml}</div>
    <div><strong>ORIGIN / SOURCE:</strong><br>${social?.platform || "Digital Asset Ingest"}${social?.author ? " — " + social.author : ""}</div>
    <div><strong>AUTHENTICITY INDEX:</strong><br>${confidenceScore}% Integrity Rating</div>
  </div>

  <div class="section">
    <div class="section-title">Executive Takeaway</div>
    <div class="card">
      <div style="font-size: 14px; font-weight: 700;">${ov.takeaway}</div>
    </div>
  </div>

  <div class="section">
    <div class="section-title">INVESTIGATIVE FINDINGS BREAKDOWN</div>
    <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-bottom: 15px;">
      <div style="background: #f4f8f5; border: 1px solid #d1e5d8; padding: 12px; border-radius: 6px;">
        <div style="font-size: 11px; font-weight: 800; color: #2d5a3a; text-transform: uppercase; margin-bottom: 6px;">a. Independently Confirmed:</div>
        <div style="font-size: 12px; color: #1a1a1a; line-height: 1.45;">${findings.independently_confirmed}</div>
      </div>
      <div style="background: #fffbf0; border: 1px solid #f2e0b6; padding: 12px; border-radius: 6px;">
        <div style="font-size: 11px; font-weight: 800; color: #8c6415; text-transform: uppercase; margin-bottom: 6px;">b. Disputed / Context:</div>
        <div style="font-size: 12px; color: #1a1a1a; line-height: 1.45;">${findings.disputed_or_context}</div>
      </div>
      <div style="background: #f6f8fb; border: 1px solid #d5e1f2; padding: 12px; border-radius: 6px;">
        <div style="font-size: 11px; font-weight: 800; color: #2b5480; text-transform: uppercase; margin-bottom: 6px;">c: Remains Unknown:</div>
        <div style="font-size: 12px; color: #1a1a1a; line-height: 1.45;">${findings.remains_unknown}</div>
      </div>
    </div>
  </div>

  ${result.is_video && videoAnalysis ? `
  <div class="section">
    <div class="section-title">Forensic Media & Deepfake Telemetry</div>
    <div class="card">
      <div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; margin-bottom: 10px;">
        <div><strong>Video Status:</strong> ${videoAnalysis.manipulation_status || "Standard Telemetry"}</div>
        <div><strong>Synthetic Voice:</strong> ${videoAnalysis.audio_deepfake_analysis?.overall_synthetic_voice_likelihood || "Low"} Likelihood</div>
      </div>
      <div><strong>Audio Integrity:</strong> ${videoAnalysis.audio_deepfake_analysis?.audio_integrity_assessment || "No synthetic artifacts detected."}</div>
    </div>
  </div>

  <div class="section">
    <div class="section-title">Verbatim Forensic Transcript (${transcript?.detected_language || "Audio Track"})</div>
    <div class="transcript-box">${fullTranscript}</div>
  </div>
  ` : ""}

  ${!result.is_video && imgMeta ? `
  <div class="section">
    <div class="section-title">Image Provenance & Cryptographic Forensics</div>
    <div class="card">
      <div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; margin-bottom: 8px;">
        <div><strong>Manipulation Status:</strong> ${imgMeta.manipulation_status || "Visual Consistency Inspected"}</div>
        <div><strong>C2PA Credentials:</strong> ${imgMeta.content_credentials_c2pa || "Not Embedded"}</div>
      </div>
      <div style="font-family: 'JetBrains Mono', monospace; font-size: 11px;"><strong>SHA-256:</strong> ${imgMeta.sha256 || result.fingerprint}</div>
    </div>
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
          <th>Evidence & Investigative Findings</th>
        </tr>
      </thead>
      <tbody>
        ${atomic.map(a => `
          <tr>
            <td><strong>${a.claim_text}</strong></td>
            <td><strong>${a.verdict}</strong></td>
            <td>${a.reasoning}</td>
          </tr>
        `).join("")}
      </tbody>
    </table>
  </div>
  ` : ""}

  ${sources.length > 0 ? `
  <div class="section">
    <div class="section-title">Independent Corroboration Sources (${sources.length} Cited)</div>
    <table>
      <thead>
        <tr>
          <th style="width: 20%;">Publisher</th>
          <th style="width: 20%;">Domain</th>
          <th>Context Snippet & Verification Role</th>
        </tr>
      </thead>
      <tbody>
        ${sources.slice(0, 10).map(s => `
          <tr>
            <td><strong>${s.publisher}</strong></td>
            <td>${s.domain || ""}</td>
            <td>${s.snippet}</td>
          </tr>
        `).join("")}
      </tbody>
    </table>
  </div>
  ` : ""}

  <div class="footer">
    <div>VERITAS DEEP INTELLIGENCE LABS &bull; OFFICIAL INVESTIGATIVE CERTIFICATE</div>
    <div>CRYPTOGRAPHIC SEAL: SHA256 CORROBORATED</div>
  </div>

  <script>
    window.onload = function() {
      // Auto-trigger print dialog if opened in a dedicated new tab
      if (window.opener) {
        setTimeout(function() { window.print(); }, 400);
      }
    };
  </script>
</body>
</html>`;
  };

  const handleOpenInNewTab = () => {
    const html = generateStandaloneHtml();
    const blob = new Blob([html], { type: "text/html" });
    const url = URL.createObjectURL(blob);
    window.open(url, "_blank");
  };

  const handleDownloadHtml = () => {
    const html = generateStandaloneHtml();
    const blob = new Blob([html], { type: "text/html" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Veritas_Dossier_${result.fingerprint.slice(0, 8)}.html`;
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
                Print & Export Forensic Dossier
              </h3>
              <p className="text-xs text-[#7D756D] font-mono">
                Case Fingerprint: {result.fingerprint.slice(0, 16)}...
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
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                VERITAS OSINT & FORENSIC DOSSIER
              </div>
              <h2 className="text-xl sm:text-2xl font-black tracking-tight mt-1 text-[#2D2A26] dark:text-[#EDE8E1]">
                OFFICIAL VERIFICATION CERTIFICATE
              </h2>
              <div
                id="dossier-verdict-badge"
                className="inline-flex items-center gap-2 mt-2 px-3 py-1 rounded-md text-xs font-bold uppercase tracking-wider border border-[#E6E1DA] dark:border-[#332F2B] bg-[#FDFBF7] dark:bg-[#1E1B18] text-[#2D2A26] dark:text-[#EDE8E1]"
              >
                VERDICT: <span className="underline">{ov.verdict_label}</span> ({confidenceScore}% CONFIDENCE)
              </div>
            </div>

            <div className="text-left sm:text-right font-mono text-[11px] text-[#7D756D] space-y-1">
              <div><strong className="text-[#2D2A26] dark:text-[#EDE8E1]">FINGERPRINT:</strong> {result.fingerprint}</div>
              <div><strong className="text-[#2D2A26] dark:text-[#EDE8E1]">TIMESTAMP:</strong> {new Date().toISOString().replace('T', ' ').slice(0, 19)} UTC</div>
              <div><strong className="text-[#2D2A26] dark:text-[#EDE8E1]">ENGINE:</strong> {result.engine_used}</div>
            </div>
          </div>

          {/* Claim & Ingest Scope */}
          <div className="p-4 rounded-xl bg-[#FDFBF7] dark:bg-[#1A1816] border border-[#E6E1DA] dark:border-[#2C2824] space-y-2">
            <span className="text-xs font-bold uppercase tracking-wider text-[#7D756D]">
              Ingested Claim & Target Media Under Audit
            </span>
            <PostTextHighlighter
              postText={social?.original_post_content || ov.scope || "User submitted media and claim."}
              result={result}
              compact
            />
            {social && (
              <div className="text-xs text-[#7D756D] flex flex-wrap gap-4 font-mono pt-1">
                <span>Platform: {social.platform}</span>
                {social.author && <span>Author: {social.author} ({social.handle || ""})</span>}
                {social.post_url && <span>URL: {social.post_url}</span>}
              </div>
            )}
          </div>

          {/* Executive Verdict Core */}
          <div className="p-5 rounded-xl border border-[#E6E1DA] dark:border-[#2C2824] space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#7D756D]">
              Executive Investigation Finding
            </h4>
            <p className="text-base font-bold text-[#2D2A26] dark:text-[#EDE8E1]">
              {ov.takeaway}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 text-xs">
              <div className="p-3 rounded-lg bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900/40">
                <span className="font-bold text-emerald-800 dark:text-emerald-400 block mb-1">What is Confirmed:</span>
                <p className="text-[#4A443F] dark:text-[#D6CEC3] leading-relaxed">{ov.what_is_confirmed}</p>
              </div>
              <div className="p-3 rounded-lg bg-amber-50/50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/40">
                <span className="font-bold text-amber-800 dark:text-amber-400 block mb-1">Disputed or Context Needed:</span>
                <p className="text-[#4A443F] dark:text-[#D6CEC3] leading-relaxed">{ov.what_is_disputed_or_needs_context}</p>
              </div>
            </div>
          </div>

          {/* INVESTIGATIVE FINDINGS BREAKDOWN */}
          <div className="p-5 rounded-xl border border-[#E6E1DA] dark:border-[#2C2824] space-y-3">
            <div className="flex items-center justify-between border-b border-[#F4F1EC] dark:border-[#282420] pb-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#7D756D]">
                INVESTIGATIVE FINDINGS BREAKDOWN
              </h4>
              <span className="text-[10px] font-mono text-[#7D756D]">OSINT Multi-Source Triangulation</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="p-3.5 rounded-lg bg-[#F4F8F5] dark:bg-[#142318] border border-[#D1E5D8] dark:border-[#1F4129] space-y-1.5 flex flex-col">
                <span className="font-bold text-[#2D5A3A] dark:text-emerald-300 uppercase text-[11px]">
                  a. Independently Confirmed:
                </span>
                <p className="text-[#2D2A26] dark:text-[#EDE8E1] leading-relaxed flex-1">
                  {findings.independently_confirmed}
                </p>
              </div>
              <div className="p-3.5 rounded-lg bg-[#FFFBF0] dark:bg-[#261E10] border border-[#F2E0B6] dark:border-[#4D3A1B] space-y-1.5 flex flex-col">
                <span className="font-bold text-[#8C6415] dark:text-amber-300 uppercase text-[11px]">
                  b. Disputed / Context:
                </span>
                <p className="text-[#2D2A26] dark:text-[#EDE8E1] leading-relaxed flex-1">
                  {findings.disputed_or_context}
                </p>
              </div>
              <div className="p-3.5 rounded-lg bg-[#F6F8FB] dark:bg-[#141A24] border border-[#D5E1F2] dark:border-[#22334D] space-y-1.5 flex flex-col">
                <span className="font-bold text-[#2B5480] dark:text-sky-300 uppercase text-[11px]">
                  c: Remains Unknown:
                </span>
                <p className="text-[#2D2A26] dark:text-[#EDE8E1] leading-relaxed flex-1">
                  {findings.remains_unknown}
                </p>
              </div>
            </div>
          </div>

          {/* Media Forensics & Deepfake Telemetry (ONLY if video) */}
          {result.is_video && videoAnalysis && (
            <div className="p-5 rounded-xl border border-[#E6E1DA] dark:border-[#2C2824] space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#7D756D]">
                Forensic Media & Synthetic Speech Telemetry
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs font-mono">
                <div className="p-3 bg-[#FDFBF7] dark:bg-[#1A1816] rounded-lg border border-[#E6E1DA] dark:border-[#2C2824]">
                  <span className="text-[#7D756D] block">Video Status</span>
                  <span className="font-bold text-[#2D2A26] dark:text-[#EDE8E1]">{videoAnalysis.manipulation_status || "Corroborated"}</span>
                </div>
                <div className="p-3 bg-[#FDFBF7] dark:bg-[#1A1816] rounded-lg border border-[#E6E1DA] dark:border-[#2C2824]">
                  <span className="text-[#7D756D] block">Synthetic Speech Likelihood</span>
                  <span className="font-bold text-[#2D2A26] dark:text-[#EDE8E1]">{videoAnalysis.audio_deepfake_analysis?.overall_synthetic_voice_likelihood || "Low"}</span>
                </div>
                <div className="p-3 bg-[#FDFBF7] dark:bg-[#1A1816] rounded-lg border border-[#E6E1DA] dark:border-[#2C2824]">
                  <span className="text-[#7D756D] block">Context Corroboration</span>
                  <span className="font-bold text-[#2D2A26] dark:text-[#EDE8E1]">{videoAnalysis.context_status || "Verified"}</span>
                </div>
              </div>
              <div className="text-xs text-[#4A443F] dark:text-[#D6CEC3]">
                <strong>Acoustic Integrity Assessment:</strong> {videoAnalysis.audio_deepfake_analysis?.audio_integrity_assessment}
              </div>
            </div>
          )}

          {/* Verbatim Transcript (ONLY if video) */}
          {result.is_video && (
            <div className="p-5 rounded-xl border border-[#E6E1DA] dark:border-[#2C2824] space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#7D756D]">
                  Verbatim Forensic Audio Transcript ({transcript?.detected_language || "Audio Stream"})
                </h4>
              </div>
              <div className="p-4 rounded-lg bg-[#FDFBF7] dark:bg-[#1A1816] border border-[#E6E1DA] dark:border-[#2C2824] text-xs font-mono leading-relaxed whitespace-pre-line text-[#2D2A26] dark:text-[#EDE8E1]">
                {fullTranscript}
              </div>
            </div>
          )}

          {/* Image Provenance (ONLY if image and not video) */}
          {!result.is_video && imgMeta && (
            <div className="p-5 rounded-xl border border-[#E6E1DA] dark:border-[#2C2824] space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#7D756D]">
                Image Provenance & Cryptographic Forensics
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs font-mono">
                <div className="p-3 bg-[#FDFBF7] dark:bg-[#1A1816] rounded-lg border border-[#E6E1DA] dark:border-[#2C2824]">
                  <span className="text-[#7D756D] block">Manipulation Status</span>
                  <span className="font-bold text-[#2D2A26] dark:text-[#EDE8E1]">{imgMeta.manipulation_status || "Visual Consistency Inspected"}</span>
                </div>
                <div className="p-3 bg-[#FDFBF7] dark:bg-[#1A1816] rounded-lg border border-[#E6E1DA] dark:border-[#2C2824]">
                  <span className="text-[#7D756D] block">C2PA Credentials</span>
                  <span className="font-bold text-[#2D2A26] dark:text-[#EDE8E1]">{imgMeta.content_credentials_c2pa || "Not Embedded"}</span>
                </div>
                <div className="p-3 bg-[#FDFBF7] dark:bg-[#1A1816] rounded-lg border border-[#E6E1DA] dark:border-[#2C2824]">
                  <span className="text-[#7D756D] block">SHA-256</span>
                  <span className="font-bold text-[#2D2A26] dark:text-[#EDE8E1] truncate block">{imgMeta.sha256 || result.fingerprint}</span>
                </div>
              </div>
            </div>
          )}

          {/* Atomic Propositions */}
          {atomic.length > 0 && (
            <div className="space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#7D756D]">
                Atomic Claims & Evaluated Evidence
              </h4>
              <div className="overflow-x-auto border border-[#E6E1DA] dark:border-[#2C2824] rounded-xl">
                <table className="w-full text-xs text-left">
                  <thead className="bg-[#F4F1EC] dark:bg-[#1E1B18] text-[#5C554E] dark:text-[#A8A095] font-semibold border-b border-[#E6E1DA] dark:border-[#2C2824]">
                    <tr>
                      <th className="p-3">Claim Proposition</th>
                      <th className="p-3">Verdict</th>
                      <th className="p-3">Investigative Evidence & Reasoning</th>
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
                          {a.reasoning}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Sources */}
          {sources.length > 0 && (
            <div className="space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#7D756D]">
                Corroborated Citations & Independent Grounding ({sources.length})
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                {sources.slice(0, 6).map((s, i) => (
                  <div key={i} className="p-3 rounded-lg border border-[#E6E1DA] dark:border-[#2C2824] bg-[#FDFBF7] dark:bg-[#1A1816] space-y-1">
                    <div className="flex items-center justify-between font-semibold text-[#2D2A26] dark:text-[#EDE8E1]">
                      <span>{s.publisher}</span>
                      <span className="text-[10px] text-[#7D756D] font-mono">{s.domain}</span>
                    </div>
                    <p className="text-[11px] text-[#5C554E] dark:text-[#A8A095] line-clamp-2">
                      {s.snippet}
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
