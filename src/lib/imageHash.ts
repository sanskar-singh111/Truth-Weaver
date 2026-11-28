// A difference hash (dHash) of an uploaded image, made in the browser and kept only in this
// browser's history: the image is drawn on a canvas, reduced to 9 x 8 grey cells, and each bit
// says whether a cell is brighter than the one to its right. Resizing and recompressing an image
// barely change it; an edit changes a few bits; a different picture changes about half.
// It is used only to point to a very similar earlier upload, never to reuse its result.

import { VerificationResult } from "../types/verification";
import { checkedOnText, uploadedFileSha256 } from "./pastChecks";
import { verdictDisplayLabel } from "./mediaFacts";

// The largest number of differing bits (of 64) at which two uploads count as a very similar image.
// Calibrated in a browser on copies of five real photos, screenshots and video frames: resized,
// recompressed, PNG, brighter or grey copies came out at 0-5; a box or a caption bar drawn on, or
// a patch of another photo pasted in, at 2-9; a crop of 3-5% a side at 4-17; a mirror image at
// 23-30. 141 pairs of different pictures came out at 20-42, and two frames of one scene at 11.
export const NEAR_IMAGE_MAX_DISTANCE = 10;
// A hash with this few, or this many, bits set comes from a nearly flat image (a blank or
// single-colour picture), which matches other flat images however different they are
const MIN_SET_BITS = 4;

const COLS = 9;
const ROWS = 8;
// The canvas the image is first drawn on: 16 x 16 pixels per cell, averaged down to one
const CELL = 16;

/** The 64-bit dHash, as 16 hex digits, of 72 grey values given row by row, 9 to a row */
export function dHashFromGrey(grey: ArrayLike<number>): string {
  if (grey.length !== COLS * ROWS) throw new Error(`dHash needs ${COLS * ROWS} grey values, got ${grey.length}`);
  let hex = "";
  let nibble = 0;
  let bits = 0;
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS - 1; col++) {
      nibble = (nibble << 1) | (grey[row * COLS + col] > grey[row * COLS + col + 1] ? 1 : 0);
      if (++bits === 4) {
        hex += nibble.toString(16);
        nibble = 0;
        bits = 0;
      }
    }
  }
  return hex;
}

/** How many bits two 16-hex-digit hashes differ by, or null when either is not one */
export function hashDistance(a: string | null | undefined, b: string | null | undefined): number | null {
  if (!a || !b || !/^[0-9a-f]{16}$/.test(a) || !/^[0-9a-f]{16}$/.test(b)) return null;
  let distance = 0;
  for (let i = 0; i < 16; i++) {
    let x = parseInt(a[i], 16) ^ parseInt(b[i], 16);
    while (x) {
      distance += x & 1;
      x >>= 1;
    }
  }
  return distance;
}

/** Whether a hash has too few or too many bits set to tell images apart (a nearly flat image) */
export function isFlatHash(hash: string): boolean {
  const set = 64 - (hashDistance(hash, "0000000000000000") ?? 64);
  return set < MIN_SET_BITS || set > 64 - MIN_SET_BITS;
}

/** The 9 x 8 cell averages of an RGBA canvas of (9 * CELL) x (8 * CELL) pixels, as grey (Rec. 601) */
export function greyCells(rgba: ArrayLike<number>, cell: number = CELL): number[] {
  const width = COLS * cell;
  const out: number[] = [];
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      let sum = 0;
      for (let y = row * cell; y < (row + 1) * cell; y++) {
        for (let x = col * cell; x < (col + 1) * cell; x++) {
          const i = (y * width + x) * 4;
          sum += 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2];
        }
      }
      out.push(sum / (cell * cell));
    }
  }
  return out;
}

/**
 * The dHash of an image file, made on a canvas in this browser; null when the browser cannot
 * decode the file (HEIC in most browsers) or has no canvas. Nothing is sent anywhere.
 */
export async function imageFileDHash(file: Blob): Promise<string | null> {
  try {
    const bitmap = await createImageBitmap(file);
    const canvas = document.createElement("canvas");
    canvas.width = COLS * CELL;
    canvas.height = ROWS * CELL;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    // A transparent image is read as if on white
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    return dHashFromGrey(greyCells(ctx.getImageData(0, 0, canvas.width, canvas.height).data));
  } catch {
    return null;
  }
}

export interface NearImageMatch {
  distance: number;
  result: VerificationResult;
}

/**
 * The saved upload whose image is closest to `current`'s, within NEAR_IMAGE_MAX_DISTANCE, that is
 * not the same file (the same file is matched by its SHA-256 instead). null when there is none,
 * when `current` has no hash, or when its image is nearly flat.
 */
export function findNearImage(current: VerificationResult, history: VerificationResult[], maxDistance: number = NEAR_IMAGE_MAX_DISTANCE): NearImageMatch | null {
  const hash = current.image_dhash;
  if (!hash || isFlatHash(hash)) return null;
  const sha = uploadedFileSha256(current);
  let best: NearImageMatch | null = null;
  for (const past of history) {
    if (!past || past.fingerprint === current.fingerprint) continue;
    if (sha && uploadedFileSha256(past) === sha) continue;
    const distance = hashDistance(hash, past.image_dhash);
    if (distance === null || distance > maxDistance || (best && best.distance <= distance)) continue;
    best = { distance, result: past };
  }
  return best;
}

/** "A very similar image was checked on 2 Nov 2026 (Supported). This one may be edited: compare them." */
export function nearImageLine(match: NearImageMatch, locale?: string): string {
  const on = checkedOnText(match.result, locale);
  return `A very similar image was checked ${on ? `on ${on}` : "earlier"} (${verdictDisplayLabel(match.result)}). This one may be edited: compare them.`;
}

/** The picture a saved or new result can show of its uploaded image, or null when it kept none */
export function uploadedImageThumbnail(result: VerificationResult): string | null {
  return result.media_full_url || result.media_preview || null;
}
