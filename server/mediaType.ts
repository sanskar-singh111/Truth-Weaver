// Reads what kind of media a file really is from its first bytes, ignoring its name and the
// MIME type the browser sent. Only the image, video and audio formats this app handles are
// recognised; anything else (HTML, SVG, PDF, scripts, archives, HLS playlists) returns null.

export interface SniffedMedia {
  kind: "image" | "video" | "audio";
  mime: string;
}

const ascii = (buf: Buffer, start: number, end: number) => buf.subarray(start, end).toString("latin1");

// ISO base media files (MP4, MOV, HEIC, AVIF, M4A, 3GP) name their type in the ftyp box
function sniffFtyp(buf: Buffer): SniffedMedia | null {
  if (buf.length < 12 || ascii(buf, 4, 8) !== "ftyp") return null;
  const boxSize = Math.min(buf.readUInt32BE(0), buf.length, 256);
  const brands = [ascii(buf, 8, 12)];
  for (let at = 16; at + 4 <= boxSize; at += 4) brands.push(ascii(buf, at, at + 4));
  const has = (...names: string[]) => brands.some((b) => names.includes(b));
  if (has("avif", "avis")) return { kind: "image", mime: "image/avif" };
  if (has("heic", "heix", "heim", "heis", "hevc", "hevx")) return { kind: "image", mime: "image/heic" };
  if (has("mif1", "msf1")) return { kind: "image", mime: "image/heif" };
  if (brands[0] === "M4A " || brands[0] === "M4B ") return { kind: "audio", mime: "audio/mp4" };
  if (brands[0] === "qt  ") return { kind: "video", mime: "video/quicktime" };
  if (brands[0].startsWith("3g")) return { kind: "video", mime: "video/3gpp" };
  return { kind: "video", mime: "video/mp4" };
}

export function sniffMediaType(buf: Buffer): SniffedMedia | null {
  if (!buf || buf.length < 4) return null;
  const b = buf;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { kind: "image", mime: "image/jpeg" };
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { kind: "image", mime: "image/png" };
  }
  if (ascii(b, 0, 6) === "GIF87a" || ascii(b, 0, 6) === "GIF89a") return { kind: "image", mime: "image/gif" };
  if (ascii(b, 0, 2) === "BM" && b.length >= 26) return { kind: "image", mime: "image/bmp" };
  if ((b[0] === 0x49 && b[1] === 0x49 && b[2] === 0x2a && b[3] === 0x00) || (b[0] === 0x4d && b[1] === 0x4d && b[2] === 0x00 && b[3] === 0x2a)) {
    return { kind: "image", mime: "image/tiff" };
  }
  if (b.length >= 12 && ascii(b, 0, 4) === "RIFF") {
    const form = ascii(b, 8, 12);
    if (form === "WEBP") return { kind: "image", mime: "image/webp" };
    if (form === "AVI ") return { kind: "video", mime: "video/x-msvideo" };
    if (form === "WAVE") return { kind: "audio", mime: "audio/wav" };
    return null;
  }
  const ftyp = sniffFtyp(b);
  if (ftyp) return ftyp;
  // Matroska and WebM share the EBML header; the DocType says which
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) {
    return ascii(b, 0, 64).includes("webm") ? { kind: "video", mime: "video/webm" } : { kind: "video", mime: "video/x-matroska" };
  }
  if (ascii(b, 0, 3) === "ID3") return { kind: "audio", mime: "audio/mpeg" };
  if (b[0] === 0xff && (b[1] & 0xf6) === 0xf0) return { kind: "audio", mime: "audio/aac" }; // ADTS AAC
  if (b[0] === 0xff && (b[1] & 0xe0) === 0xe0) return { kind: "audio", mime: "audio/mpeg" }; // MPEG audio frame
  if (ascii(b, 0, 4) === "OggS") return { kind: "audio", mime: "audio/ogg" };
  if (ascii(b, 0, 4) === "fLaC") return { kind: "audio", mime: "audio/flac" };
  if (b.length >= 12 && ascii(b, 0, 4) === "FORM" && (ascii(b, 8, 12) === "AIFF" || ascii(b, 8, 12) === "AIFC")) {
    return { kind: "audio", mime: "audio/aiff" };
  }
  return null;
}
