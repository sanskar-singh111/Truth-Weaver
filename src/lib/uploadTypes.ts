// The file types the server accepts for upload (it reads each file's real type from its first
// bytes; see server/mediaType.ts). The file picker offers only these, and a dropped or pasted
// file is checked against the same lists (see src/lib/uploadDrop.ts).
export const ACCEPTED_UPLOAD_MIME_TYPES = [
  // Images
  "image/jpeg", "image/png", "image/gif", "image/webp", "image/heic", "image/heif", "image/avif", "image/bmp", "image/tiff",
  // Videos
  "video/mp4", "video/quicktime", "video/webm", "video/x-matroska", "video/x-msvideo", "video/3gpp",
  // Audio
  "audio/mpeg", "audio/wav", "audio/x-wav", "audio/mp4", "audio/x-m4a", "audio/aac", "audio/ogg", "audio/flac", "audio/aiff", "audio/x-aiff",
];

export const ACCEPTED_UPLOAD_EXTENSIONS = [
  // Images
  ".jpg", ".jpeg", ".png", ".gif", ".webp", ".heic", ".heif", ".avif", ".bmp", ".tif", ".tiff",
  // Videos
  ".mp4", ".m4v", ".mov", ".webm", ".mkv", ".avi", ".3gp",
  // Audio
  ".mp3", ".wav", ".m4a", ".aac", ".ogg", ".oga", ".flac", ".aif", ".aiff",
];

export const ACCEPTED_UPLOAD_TYPES = [...ACCEPTED_UPLOAD_MIME_TYPES, ...ACCEPTED_UPLOAD_EXTENSIONS].join(",");
