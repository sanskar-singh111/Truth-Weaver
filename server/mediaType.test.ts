// Tests for reading an upload's real type from its first bytes. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { sniffMediaType } from "./mediaType";

const bytes = (...parts: Array<string | number[]>) =>
  Buffer.concat(parts.map((p) => (typeof p === "string" ? Buffer.from(p, "latin1") : Buffer.from(p))));
const ftyp = (brand: string, ...compat: string[]) => {
  const body = bytes("ftyp", brand, [0, 0, 0, 0], ...compat);
  const size = Buffer.alloc(4);
  size.writeUInt32BE(body.length + 4);
  return Buffer.concat([size, body, Buffer.alloc(16)]);
};

test("recognises the image, video and audio formats the app handles", () => {
  const cases: Array<[Buffer, string]> = [
    [bytes([0xff, 0xd8, 0xff, 0xe0], "rest"), "image/jpeg"],
    [bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], "rest"), "image/png"],
    [bytes("GIF89a", "rest"), "image/gif"],
    [bytes("RIFF", [0, 0, 0, 0], "WEBPVP8 "), "image/webp"],
    [bytes("BM", Array(30).fill(0)), "image/bmp"],
    [bytes([0x49, 0x49, 0x2a, 0x00], "rest"), "image/tiff"],
    [ftyp("heic", "mif1", "heic"), "image/heic"],
    [ftyp("avif", "mif1", "avif"), "image/avif"],
    [ftyp("isom", "isom", "mp42"), "video/mp4"],
    [ftyp("qt  ", "qt  "), "video/quicktime"],
    [ftyp("3gp5"), "video/3gpp"],
    [bytes([0x1a, 0x45, 0xdf, 0xa3], "....B\x82\x84webm"), "video/webm"],
    [bytes([0x1a, 0x45, 0xdf, 0xa3], "....B\x82\x88matroska"), "video/x-matroska"],
    [bytes("RIFF", [0, 0, 0, 0], "AVI LIST"), "video/x-msvideo"],
    [bytes("ID3", [4, 0, 0, 0]), "audio/mpeg"],
    [bytes("RIFF", [0, 0, 0, 0], "WAVEfmt "), "audio/wav"],
    [bytes("OggS", [0, 2]), "audio/ogg"],
    [bytes("fLaC", [0, 0]), "audio/flac"],
    [ftyp("M4A ", "M4A "), "audio/mp4"],
  ];
  for (const [buf, mime] of cases) assert.equal(sniffMediaType(buf)?.mime, mime, mime);
});

test("refuses files that are not media, whatever their name says", () => {
  for (const text of [
    "<!DOCTYPE html><html>",
    "<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>",
    "%PDF-1.7\n",
    "#EXTM3U\n#EXTINF:10,\nhttp://169.254.169.254/\n",
    "ffconcat version 1.0\nfile '/etc/passwd'\n",
    "PK\x03\x04",
    "#!/bin/sh\n",
    "",
  ]) {
    assert.equal(sniffMediaType(Buffer.from(text, "latin1")), null, text.slice(0, 20));
  }
});
