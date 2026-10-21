// What the upload area does with a file or link that is dropped, pasted or picked: a file must be
// one of the types the server accepts and within the server's size limit (UPLOAD_MAX_MB, which
// the server reports at /api/engine), and a dragged link fills the link field.

import { ACCEPTED_UPLOAD_EXTENSIONS, ACCEPTED_UPLOAD_MIME_TYPES } from "./uploadTypes";

const MIME_TYPES = new Set(ACCEPTED_UPLOAD_MIME_TYPES);
const EXTENSIONS = new Set(ACCEPTED_UPLOAD_EXTENSIONS);

/** A file's extension, lower-cased with its dot ("clip.MOV" -> ".mov"), or "" */
function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot).toLowerCase() : "";
}

/**
 * Whether the file is a type the server accepts: by the type the browser gives it, else by its
 * extension (browsers give some files, such as HEIC photos, no type at all)
 */
export function isAcceptedUpload(file: { name: string; type: string }): boolean {
  const type = file.type.toLowerCase();
  if (type && MIME_TYPES.has(type)) return true;
  return EXTENSIONS.has(extensionOf(file.name));
}

/** Megabytes to one decimal place, without a trailing ".0" */
export function megabytes(bytes: number): string {
  return String(Math.round((bytes / (1024 * 1024)) * 10) / 10);
}

/**
 * Why a file cannot be uploaded, as a sentence for the person who chose it, or null when it can.
 * `maxBytes` is the server's limit; null when it is not known (the server was not reached), and
 * then only the server checks the size.
 */
export function uploadProblem(file: { name: string; type: string; size: number }, maxBytes: number | null): string | null {
  if (!isAcceptedUpload(file)) {
    return `"${file.name}" is not a file this app can check. Choose an image (JPEG, PNG, WebP, HEIC and others), a video (MP4, MOV, WebM and others) or an audio file.`;
  }
  if (maxBytes !== null && file.size > maxBytes) {
    return `"${file.name}" is ${megabytes(file.size)} MB. The server accepts files up to ${megabytes(maxBytes)} MB.`;
  }
  return null;
}

/**
 * The web address a drag from another tab or app carries, or null: the first address in its
 * text/uri-list (lines starting with # are comments), else its plain text when that is one
 * http(s) address and nothing else
 */
export function draggedLink(getData: (type: string) => string): string | null {
  const isWebAddress = (value: string) => {
    try {
      const url = new URL(value);
      return url.protocol === "http:" || url.protocol === "https:";
    } catch {
      return false;
    }
  };
  const fromList = getData("text/uri-list")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line && !line.startsWith("#"));
  if (fromList && isWebAddress(fromList)) return fromList;
  const text = getData("text/plain").trim();
  return text && !/\s/.test(text) && isWebAddress(text) ? text : null;
}
