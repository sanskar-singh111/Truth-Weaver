import React, { useState, useRef, useEffect, useCallback } from "react";
import {
  Paperclip,
  X,
  Share2,
  FileImage,
  FileVideo,
  FileText,
  Loader2,
  Globe,
  Upload,
} from "lucide-react";
import { ACCEPTED_UPLOAD_TYPES } from "../lib/uploadTypes";
import { draggedLink, megabytes, uploadProblem } from "../lib/uploadDrop";
import { isInstagramUrl } from "../lib/instagram";

interface OmniInputBarProps {
  onVerify: (data: {
    claimText: string;
    targetUrl: string;
    file: File | null;
    fastMode: boolean;
  }) => void;
  isLoading: boolean;
  // The server's upload limit in bytes (UPLOAD_MAX_MB, from /api/engine); null while it is not
  // known, and then only the server checks a file's size
  uploadMaxBytes: number | null;
  // An Instagram link was dragged in: the app shows its notice on uploading the reel instead
  onInstagramLink: () => void;
}

// Whether a drag carries something the upload area takes: files, or a link from another tab
function carriesUpload(e: DragEvent | React.DragEvent): boolean {
  const types = Array.from(e.dataTransfer?.types ?? []);
  return types.includes("Files") || types.includes("text/uri-list");
}

// The keys that paste, as this device's keyboard labels them
const PASTE_KEYS = typeof navigator !== "undefined" && /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent) ? "⌘V" : "Ctrl+V";

export const OmniInputBar: React.FC<OmniInputBarProps> = ({
  onVerify,
  isLoading,
  uploadMaxBytes,
  onInstagramLink,
}) => {
  const [inputValue, setInputValue] = useState("");
  const [attachedFile, setAttachedFile] = useState<File | null>(null);
  // Why a dropped, pasted or picked file was not taken, or a note on what was taken
  const [uploadMessage, setUploadMessage] = useState<{ text: string; tone: "error" | "note" } | null>(null);
  // A file or link is being dragged over the upload area
  const [dragging, setDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  // The upload area: the bar and the drop zone under it
  const dropAreaRef = useRef<HTMLDivElement>(null);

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

  // Takes a file from the picker, a drop or a paste, when the server would accept it
  const selectFile = useCallback(
    (file: File, note: string | null = null) => {
      const problem = uploadProblem(file, uploadMaxBytes);
      if (problem) {
        setUploadMessage({ text: problem, tone: "error" });
        return;
      }
      setAttachedFile(file);
      setUploadMessage(note ? { text: note, tone: "note" } : null);
    },
    [uploadMaxBytes]
  );

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    if (file) selectFile(file);
    // The same file can be chosen again after it was refused or removed
    e.target.value = "";
  };

  const removeAttachedFile = (e: React.MouseEvent) => {
    e.stopPropagation();
    setAttachedFile(null);
    setUploadMessage(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const openPicker = () => {
    if (!isLoading) fileInputRef.current?.click();
  };

  // Dropping on the upload area: a file is chosen as the picker would choose it; a link from
  // another tab goes into the link field (an Instagram link also shows the notice on uploading)
  const handleDragOver = (e: React.DragEvent) => {
    if (!carriesUpload(e) || isLoading) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    setDragging(true);
  };
  const handleDragLeave = (e: React.DragEvent) => {
    if (!dropAreaRef.current?.contains(e.relatedTarget as Node | null)) setDragging(false);
  };
  const handleDrop = (e: React.DragEvent) => {
    setDragging(false);
    if (!carriesUpload(e)) return;
    e.preventDefault();
    if (isLoading) return;
    const files: File[] = Array.from(e.dataTransfer.files);
    if (files.length > 0) {
      selectFile(files[0], files.length > 1 ? `Only one file is checked at a time, so the first, "${files[0].name}", was chosen.` : null);
      return;
    }
    const link = draggedLink((type) => e.dataTransfer.getData(type));
    if (!link) return;
    setInputValue((current) => (current.trim() ? `${current.trim()} ${link}` : link));
    setUploadMessage(null);
    if (isInstagramUrl(link)) onInstagramLink();
  };

  useEffect(() => {
    // A file or link dropped anywhere else on the page must not make the browser open it and
    // leave the app: the drop is refused there (the cursor shows it cannot be dropped)
    const refuseOutside = (e: DragEvent) => {
      if (!carriesUpload(e) || dropAreaRef.current?.contains(e.target as Node | null)) return;
      e.preventDefault();
      if (e.type === "dragover" && e.dataTransfer) e.dataTransfer.dropEffect = "none";
    };
    // Pasting an image (a screenshot, or an image copied from a page) chooses it; pasting text
    // works as usual
    const takePastedFile = (e: ClipboardEvent) => {
      if (isLoading) return;
      const file: File | undefined = Array.from(e.clipboardData?.files ?? [])[0];
      if (!file) return;
      e.preventDefault();
      selectFile(file);
    };
    window.addEventListener("dragover", refuseOutside);
    window.addEventListener("drop", refuseOutside);
    document.addEventListener("paste", takePastedFile);
    return () => {
      window.removeEventListener("dragover", refuseOutside);
      window.removeEventListener("drop", refuseOutside);
      document.removeEventListener("paste", takePastedFile);
    };
  }, [isLoading, selectFile]);

  const isImage = attachedFile?.type.startsWith("image/");
  const isVideo = attachedFile?.type.startsWith("video/");
  const limitText = uploadMaxBytes !== null ? ` Up to ${megabytes(uploadMaxBytes)} MB.` : "";

  return (
    <div
      ref={dropAreaRef}
      onDragEnter={handleDragOver}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="w-full max-w-3xl mx-auto space-y-2"
    >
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
        <div className="absolute -inset-1 bg-gradient-to-r from-[#C4DACB]/20 via-[#DCB585]/15 to-[#9FBEAA]/20 rounded-2xl blur-xl opacity-75 group-hover:opacity-100 transition duration-700 pointer-events-none" />

        {/* The input bar */}
        <div
          className={`relative flex items-center bg-white dark:bg-neutral-900 border rounded-xl pl-2 pr-2 py-2 sm:py-2.5 shadow-[0_10px_30px_rgba(0,0,0,0.04)] focus-within:shadow-[0_12px_36px_rgba(74,93,78,0.1)] transition-colors duration-150 ${
            dragging
              ? "border-[#3E664C] dark:border-emerald-500"
              : "border-[#E6E1DA] dark:border-neutral-800 focus-within:border-[#9FBEAA] dark:focus-within:border-emerald-800"
          }`}
        >
          {/* Attachment Paperclip Button */}
          <button
            type="button"
            onClick={openPicker}
            disabled={isLoading}
            className="shrink-0 p-2 text-[#7D756D] hover:text-[#2D2A26] dark:text-neutral-400 dark:hover:text-neutral-200 rounded-lg hover:bg-[#F4F1EC] dark:hover:bg-neutral-800 transition-colors disabled:opacity-40 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#3E664C] dark:focus-visible:outline-emerald-400"
            title="Attach an image, video or audio file"
            aria-label="Attach file"
          >
            <Paperclip className="w-4 h-4 text-[#7D756D] group-focus-within:text-[#4A443F]" />
          </button>

          {/* Compact Chip if file is attached */}
          {attachedFile && (
            <div className="shrink-0 flex items-center gap-1.5 pl-2 pr-1.5 py-1 mr-2 bg-[#F4F1EC] dark:bg-neutral-800 border border-[#E6E1DA] dark:border-neutral-700 rounded-md text-xs font-medium text-[#2D2A26] dark:text-neutral-200 max-w-[140px] sm:max-w-[200px]">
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
                className="p-0.5 rounded-sm hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-500 hover:text-neutral-800 transition-colors shrink-0 cursor-pointer"
                title="Remove attachment"
                aria-label={`Remove ${attachedFile.name}`}
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          )}

          {/* The address detected in the text */}
          {detectedDomain && (
            <div className="shrink-0 flex items-center gap-1.5 px-2 py-1 mr-2 bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 rounded-md text-xs font-mono text-sky-800 dark:text-sky-300">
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
            aria-label="Claim text or link"
            className="flex-1 bg-transparent border-none outline-none px-2 text-xs sm:text-sm text-[#2D2A26] dark:text-neutral-100 placeholder:text-[#A8A095] dark:placeholder:text-neutral-500 font-sans min-w-0"
          />

          {/* Verify button, inside the bar */}
          <button
            type="submit"
            disabled={isLoading || (!inputValue.trim() && !attachedFile)}
            className="shrink-0 flex items-center gap-1.5 px-4 sm:px-5 py-2 rounded-lg bg-[#E8F2EC] hover:bg-[#DDECE2] active:bg-[#D2E6D8] border border-[#C4DACB]/80 text-[#2D2A26] text-xs font-medium tracking-tight shadow-xs transition-colors duration-150 disabled:opacity-40 disabled:pointer-events-none cursor-pointer select-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#3E664C] dark:focus-visible:outline-emerald-400"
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

      {/* The drop zone, which is also the button that opens the file picker. On a phone, where
          files are not dragged, a plain button opens the picker instead. */}
      <button
        type="button"
        id="upload-drop-zone"
        onClick={openPicker}
        disabled={isLoading}
        aria-describedby={uploadMessage ? "upload-message" : undefined}
        className={`hidden sm:flex w-full items-center justify-center gap-3 px-4 py-3 rounded-xl border-2 border-dashed text-left transition-colors duration-150 cursor-pointer disabled:opacity-50 disabled:cursor-default focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3E664C] dark:focus-visible:outline-emerald-400 ${
          dragging
            ? "border-solid border-[#3E664C] dark:border-emerald-500 bg-[#E8F2EC] dark:bg-emerald-950/40"
            : "border-[#D9D2C8] dark:border-[#3A3530] bg-white/60 dark:bg-neutral-900/60 hover:border-[#9FBEAA] dark:hover:border-emerald-800"
        }`}
      >
        <Upload className="w-5 h-5 shrink-0 text-[#3E664C] dark:text-emerald-400" aria-hidden="true" />
        <span className="text-xs text-[#2D2A26] dark:text-[#EDE8E1]">
          <span className="font-semibold">{dragging ? "Release to choose this file" : "Drop an image, video or audio file here"}</span>
          {dragging ? "" : ", or click to choose one."}
          <span className="block text-[11px] text-[#7D756D] dark:text-neutral-400">
            You can also paste an image with {PASTE_KEYS}, or drop a link from another tab.{limitText}
          </span>
        </span>
      </button>
      <button
        type="button"
        onClick={openPicker}
        disabled={isLoading}
        aria-describedby={uploadMessage ? "upload-message" : undefined}
        className="sm:hidden w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg border border-[#D9D2C8] dark:border-[#3A3530] bg-white dark:bg-neutral-900 text-xs font-medium text-[#2D2A26] dark:text-[#EDE8E1] cursor-pointer disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3E664C] dark:focus-visible:outline-emerald-400"
      >
        <Upload className="w-4 h-4 text-[#3E664C] dark:text-emerald-400" aria-hidden="true" />
        Choose an image, video or audio file
      </button>
      {uploadMaxBytes !== null && <p className="sm:hidden text-center text-[11px] text-[#7D756D] dark:text-neutral-400">Up to {megabytes(uploadMaxBytes)} MB.</p>}

      {uploadMessage && (
        <p
          id="upload-message"
          role={uploadMessage.tone === "error" ? "alert" : "status"}
          className={`text-center text-xs leading-relaxed ${
            uploadMessage.tone === "error" ? "text-rose-700 dark:text-rose-400 font-medium" : "text-[#5C554E] dark:text-[#D6CEC3]"
          }`}
        >
          {uploadMessage.text}
        </p>
      )}

      <p className="text-center text-[11px] text-[#7D756D] dark:text-neutral-400">
        Uploaded files are sent to Google Gemini, Sightengine and, if Gemini is unavailable, OpenRouter for analysis;
        an uploaded image that neither can read is sent to Groq to read its text.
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
