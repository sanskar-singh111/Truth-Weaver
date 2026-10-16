import React, { useState, useRef } from "react";
import {
  Paperclip,
  X,
  Share2,
  Sparkles,
  FileImage,
  FileVideo,
  FileText,
  Loader2,
  Globe,
  ExternalLink,
} from "lucide-react";
import { ACCEPTED_UPLOAD_TYPES } from "../lib/uploadTypes";

interface OmniInputBarProps {
  onVerify: (data: {
    claimText: string;
    targetUrl: string;
    file: File | null;
    fastMode: boolean;
  }) => void;
  isLoading: boolean;
}

export const OmniInputBar: React.FC<OmniInputBarProps> = ({
  onVerify,
  isLoading,
}) => {
  const [inputValue, setInputValue] = useState("");
  const [attachedFile, setAttachedFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Extract detected URL for preflight preview
  const urlMatch = inputValue.match(/https?:\/\/[^\s]+/i);
  const detectedUrl = urlMatch ? urlMatch[0] : "";
  let detectedDomain = "";
  if (detectedUrl) {
    try {
      const parsed = new URL(detectedUrl);
      detectedDomain = parsed.hostname.replace(/^www\./, "");
    } catch {
      detectedDomain = "URL Link";
    }
  }

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if ((!inputValue.trim() && !attachedFile) || isLoading) return;

    onVerify({
      claimText: inputValue.trim(),
      targetUrl: detectedUrl,
      file: attachedFile,
      fastMode: false,
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    if (file) {
      setAttachedFile(file);
    }
  };

  const removeAttachedFile = (e: React.MouseEvent) => {
    e.stopPropagation();
    setAttachedFile(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const isImage = attachedFile?.type.startsWith("image/");
  const isVideo = attachedFile?.type.startsWith("video/");

  return (
    <div className="w-full max-w-3xl mx-auto space-y-2">
      {/* Hidden file input: the image, video and audio types the server accepts */}
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileSelect}
        accept={ACCEPTED_UPLOAD_TYPES}
        className="hidden"
      />

      <form onSubmit={handleSubmit} className="relative group">
        {/* Soft atmospheric backlight glow matching the reference image */}
        <div className="absolute -inset-1 bg-gradient-to-r from-[#C4DACB]/20 via-[#DCB585]/15 to-[#9FBEAA]/20 rounded-full blur-xl opacity-75 group-hover:opacity-100 transition duration-700 pointer-events-none" />

        {/* Unified Pill-Shaped Omni-Bar Container */}
        <div className="relative flex items-center bg-white dark:bg-neutral-900 border border-[#E6E1DA] dark:border-neutral-800 rounded-full pl-3 pr-2 py-2 sm:py-2.5 shadow-[0_10px_30px_rgba(0,0,0,0.04)] focus-within:shadow-[0_12px_36px_rgba(74,93,78,0.1)] focus-within:border-[#9FBEAA] dark:focus-within:border-emerald-800 transition-all duration-200">
          {/* Attachment Paperclip Button */}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isLoading}
            className="shrink-0 p-2 text-[#7D756D] hover:text-[#2D2A26] dark:text-neutral-400 dark:hover:text-neutral-200 rounded-full hover:bg-[#F4F1EC] dark:hover:bg-neutral-800 transition-colors disabled:opacity-40 cursor-pointer"
            title="Attach image, video, or forensic document"
            aria-label="Attach file"
          >
            <Paperclip className="w-4 h-4 text-[#7D756D] group-focus-within:text-[#4A443F]" />
          </button>

          {/* Compact Chip if file is attached */}
          {attachedFile && (
            <div className="shrink-0 flex items-center gap-1.5 pl-2 pr-1.5 py-1 mr-2 bg-[#F4F1EC] dark:bg-neutral-800 border border-[#E6E1DA] dark:border-neutral-700 rounded-full text-xs font-medium text-[#2D2A26] dark:text-neutral-200 max-w-[140px] sm:max-w-[200px]">
              {isImage ? (
                <FileImage className="w-3.5 h-3.5 text-[#4A5D4E] shrink-0" />
              ) : isVideo ? (
                <FileVideo className="w-3.5 h-3.5 text-sky-600 shrink-0" />
              ) : (
                <FileText className="w-3.5 h-3.5 text-[#AC7A36] shrink-0" />
              )}
              <span className="truncate text-[11px]">{attachedFile.name}</span>
              <button
                type="button"
                onClick={removeAttachedFile}
                className="p-0.5 rounded-full hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-500 hover:text-neutral-800 transition-colors shrink-0 cursor-pointer"
                title="Remove attachment"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          )}

          {/* Detected URL Pre-flight Pill */}
          {detectedDomain && (
            <div className="shrink-0 flex items-center gap-1.5 px-2.5 py-1 mr-2 bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 rounded-full text-xs font-mono text-sky-800 dark:text-sky-300">
              <Globe className="w-3 h-3 text-sky-600" />
              <span className="truncate max-w-[120px]">{detectedDomain}</span>
            </div>
          )}

          {/* Main Omni-Input */}
          <input
            type="text"
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={isLoading}
            placeholder="Enter claim, URL, or upload media for verification..."
            className="flex-1 bg-transparent border-none outline-none px-2 text-xs sm:text-sm text-[#2D2A26] dark:text-neutral-100 placeholder:text-[#A8A095] dark:placeholder:text-neutral-500 font-sans min-w-0"
          />

          {/* Right-aligned Verify Claim Button inside the pill container */}
          <button
            type="submit"
            disabled={isLoading || (!inputValue.trim() && !attachedFile)}
            className="shrink-0 flex items-center gap-1.5 px-4 sm:px-5 py-2 rounded-full bg-[#E8F2EC] hover:bg-[#DDECE2] active:bg-[#D2E6D8] border border-[#C4DACB]/80 text-[#2D2A26] text-xs font-medium tracking-tight shadow-xs transition-all duration-150 disabled:opacity-40 disabled:pointer-events-none cursor-pointer select-none"
          >
            {isLoading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#4A5D4E]" />
            ) : (
              <Share2 className="w-3.5 h-3.5 text-[#3E664C]" />
            )}
            <span className="whitespace-nowrap">Verify Claim</span>
          </button>
        </div>
      </form>

      <p className="text-center text-[11px] text-[#7D756D] dark:text-neutral-400">
        Uploaded files are sent to Google Gemini, Sightengine and, if Gemini is unavailable, OpenRouter for analysis.
      </p>
      <p id="upload-privacy-warning" className="text-center text-[11px] font-medium text-[#8C6415] dark:text-amber-300">
        Do not upload personal or sensitive images.{" "}
        <a href="/privacy" className="underline hover:no-underline">
          Why
        </a>
      </p>
    </div>
  );
};
