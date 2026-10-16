// The file types the server accepts for upload (it reads each file's real type from its first
// bytes; see server/mediaType.ts). The file picker offers only these.
export const ACCEPTED_UPLOAD_TYPES = [
  // Images
  "image/jpeg", "image/png", "image/gif", "image/webp", "image/heic", "image/heif", "image/avif", "image/bmp", "image/tiff",
  ".jpg", ".jpeg", ".png", ".gif", ".webp", ".heic", ".heif", ".avif", ".bmp", ".tif", ".tiff",
  // Videos
  "video/mp4", "video/quicktime", "video/webm", "video/x-matroska", "video/x-msvideo", "video/3gpp",
  ".mp4", ".m4v", ".mov", ".webm", ".mkv", ".avi", ".3gp",
  // Audio
  "audio/mpeg", "audio/wav", "audio/x-wav", "audio/mp4", "audio/x-m4a", "audio/aac", "audio/ogg", "audio/flac", "audio/aiff", "audio/x-aiff",
  ".mp3", ".wav", ".m4a", ".aac", ".ogg", ".oga", ".flac", ".aif", ".aiff",
].join(",");
