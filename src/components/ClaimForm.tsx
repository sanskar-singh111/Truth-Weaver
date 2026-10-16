import React, { useState, useRef } from "react";
import {
  Sparkles,
  Upload,
  Link2,
  X,
  FileText,
  Video,
  Image as ImageIcon,
  Zap,
  ArrowRight,
  RotateCcw,
} from "lucide-react";
import { ACCEPTED_UPLOAD_TYPES } from "../lib/uploadTypes";
import { SAMPLE_DOSSIERS } from "../data/sampleDossiers";

interface ClaimFormProps {
  onVerify: (data: {
    claimText: string;
    targetUrl: string;
    file: File | null;
    fastMode: boolean;
  }) => void;
  onSelectSample: (key: string) => void;
  selectedSampleKey: string | null;
  isLoading: boolean;
}

export const ClaimForm: React.FC<ClaimFormProps> = ({
  onVerify,
  onSelectSample,
  selectedSampleKey,
  isLoading,
}) => {
  const [claimText, setClaimText] = useState("");
  const [targetUrl, setTargetUrl] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fastMode, setFastMode] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!claimText.trim() && !targetUrl.trim() && !selectedFile) return;
    onVerify({
      claimText: claimText.trim(),
      targetUrl: targetUrl.trim(),
      file: selectedFile,
      fastMode,
    });
  };

  const handleClear = () => {
    setClaimText("");
    setTargetUrl("");
    setSelectedFile(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    setSelectedFile(file);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0] || null;
    if (file) setSelectedFile(file);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const isFormEmpty = !claimText.trim() && !targetUrl.trim() && !selectedFile;

  return (
    <div className="w-full max-w-4xl mx-auto space-y-6">
      {/* Sample Dossiers Preset Selector */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
            Curated Forensic Case Studies
          </span>
          <span className="text-[11px] text-neutral-400 hidden sm:inline">
            Select to inspect authenticated multimodal investigations
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {Object.entries(SAMPLE_DOSSIERS).map(([key, sample]) => {
            const isSelected = selectedSampleKey === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => onSelectSample(key)}
                className={`p-3 rounded-lg border text-left transition-all duration-150 relative ${
                  isSelected
                    ? "border-[#4A5D4E] dark:border-[#6F987D] bg-[#F4F1EC] dark:bg-[#2C2824] text-neutral-900 dark:text-neutral-100 shadow-xs ring-1 ring-[#4A5D4E]/40"
                    : "border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 hover:border-neutral-400 dark:hover:border-neutral-600 text-neutral-800 dark:text-neutral-200"
                }`}
              >
                <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider opacity-75 mb-1">
                  <span className={isSelected ? "text-[#4A5D4E] dark:text-emerald-400 font-semibold" : ""}>{sample.category}</span>
                  {isSelected && <span className="w-1.5 h-1.5 rounded-full bg-[#4A5D4E] dark:bg-emerald-400" />}
                </div>
                <h4 className="text-xs font-semibold line-clamp-1">{sample.label}</h4>
                <p
                  className={`text-[11px] mt-1 line-clamp-2 leading-relaxed ${
                    isSelected ? "text-neutral-600 dark:text-neutral-300" : "text-neutral-500 dark:text-neutral-400"
                  }`}
                >
                  {sample.description}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Submission Card */}
      <form
        onSubmit={handleSubmit}
        className="p-6 rounded-xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 shadow-xs space-y-5 transition-colors"
      >
        {/* Header / instructions */}
        <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-800 pb-3">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-neutral-500" />
            <span className="text-xs font-semibold uppercase tracking-wider text-neutral-700 dark:text-neutral-300">
              Submit Target Claim or Assertion
            </span>
          </div>
          {!isFormEmpty && (
            <button
              type="button"
              onClick={handleClear}
              className="text-[11px] text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 flex items-center gap-1 transition-colors"
            >
              <RotateCcw className="w-3 h-3" />
              Reset fields
            </button>
          )}
        </div>

        {/* Claim Textarea */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label
              htmlFor="claim-input"
              className="text-xs font-medium text-neutral-700 dark:text-neutral-300"
            >
              Claim, Headline, or Social Post Copy
            </label>
            <span className="text-[11px] font-mono text-neutral-400">
              {claimText.length} characters
            </span>
          </div>
          <textarea
            id="claim-input"
            value={claimText}
            onChange={(e) => setClaimText(e.target.value)}
            placeholder="Paste raw claim text, transcribed speech, or viral headline to examine..."
            rows={3}
            className="w-full p-3.5 rounded-lg bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 text-sm text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 focus:outline-none focus:ring-1 focus:ring-[#4A5D4E]/60 focus:border-[#4A5D4E] dark:focus:ring-[#6F987D] resize-none font-sans transition-colors"
          />
        </div>

        {/* URL & File Upload Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Target URL */}
          <div className="space-y-1.5">
            <label
              htmlFor="url-input"
              className="text-xs font-medium text-neutral-700 dark:text-neutral-300 flex items-center gap-1.5"
            >
              <Link2 className="w-3.5 h-3.5 text-neutral-500" />
              Media or Source URL
            </label>
            <input
              id="url-input"
              type="url"
              value={targetUrl}
              onChange={(e) => setTargetUrl(e.target.value)}
              placeholder="https://x.com/..., youtube.com/..., or article link"
              className="w-full px-3.5 py-2.5 rounded-lg bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 text-sm text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 focus:outline-none focus:ring-1 focus:ring-[#4A5D4E]/60 focus:border-[#4A5D4E] dark:focus:ring-[#6F987D] transition-colors"
            />
          </div>

          {/* File Upload Drop Area */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-neutral-700 dark:text-neutral-300 flex items-center gap-1.5">
              <Upload className="w-3.5 h-3.5 text-neutral-500" />
              Image or Video Evidence File
            </label>
            <div
              onDrop={handleDrop}
              onDragOver={handleDragOver}
              onClick={() => fileInputRef.current?.click()}
              className={`p-2.5 rounded-lg border border-dashed cursor-pointer flex items-center justify-between transition-colors ${
                selectedFile
                  ? "bg-neutral-100 dark:bg-neutral-800/80 border-neutral-400 dark:border-neutral-600"
                  : "bg-neutral-50 dark:bg-neutral-950 border-neutral-200 dark:border-neutral-800 hover:border-neutral-400 dark:hover:border-neutral-600"
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept={ACCEPTED_UPLOAD_TYPES}
                onChange={handleFileChange}
                className="hidden"
              />
              <div className="flex items-center gap-2 text-xs truncate">
                {selectedFile ? (
                  selectedFile.type.startsWith("video") ? (
                    <Video className="w-4 h-4 text-sky-500 shrink-0" />
                  ) : (
                    <ImageIcon className="w-4 h-4 text-emerald-500 shrink-0" />
                  )
                ) : (
                  <Upload className="w-4 h-4 text-neutral-400 shrink-0" />
                )}
                <span className="truncate text-neutral-700 dark:text-neutral-300 font-medium">
                  {selectedFile
                    ? `${selectedFile.name} (${(selectedFile.size / 1024).toFixed(0)} KB)`
                    : "Drag file here or browse disk"}
                </span>
              </div>
              {selectedFile ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedFile(null);
                    if (fileInputRef.current) fileInputRef.current.value = "";
                  }}
                  className="p-1 rounded hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-500"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              ) : (
                <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded bg-neutral-200 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400">
                  PNG, JPG, MP4
                </span>
              )}
            </div>
            <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
              Uploaded files are sent to Google Gemini, Sightengine and, if Gemini is unavailable, OpenRouter for analysis.
            </p>
          </div>
        </div>

        {/* Footer actions & Triage mode */}
        <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-neutral-100 dark:border-neutral-800">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setFastMode(!fastMode)}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                fastMode
                  ? "bg-amber-100/70 dark:bg-amber-950/50 text-amber-900 dark:text-amber-300 border border-amber-300/80 dark:border-amber-800"
                  : "bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 border border-transparent"
              }`}
            >
              <Zap className="w-3 h-3" />
              <span>Fast Triage (~15ms)</span>
            </button>
            <span className="text-[11px] text-neutral-400 hidden md:inline">
              Evaluates against pre-filter index prior to multi-tier cascade
            </span>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="submit"
              disabled={isLoading || isFormEmpty}
              className="w-full sm:w-auto flex items-center justify-center gap-2 px-6 py-2.5 rounded-lg bg-[#4A5D4E] hover:bg-[#3C4D3F] text-[#FDFBF7] text-xs font-semibold disabled:opacity-40 transition-all shadow-xs cursor-pointer disabled:cursor-not-allowed"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{isLoading ? "Investigating..." : "Verify Claim"}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
