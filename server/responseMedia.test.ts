// Tests for what media a response may carry. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "child_process";
import { imageSize } from "image-size";
import {
  withThumbnailPreview,
  CLAIM_FRAME_THUMBNAIL_WIDTH,
  THUMBNAIL_WIDTH,
  VIDEO_RESPONSE_MAX_BYTES,
  capResponseMedia,
  jpegDataUrl,
  makeThumbnail,
  responseBytes,
  uploadedMediaPreview,
} from "./responseMedia";

// ffmpeg from FFMPEG_PATH or the PATH; the thumbnail tests are skipped without it
function findFfmpeg(): string | null {
  if (process.env.FFMPEG_PATH) return process.env.FFMPEG_PATH;
  try {
    return execFileSync("which", ["ffmpeg"], { encoding: "utf8" }).trim() || null;
  } catch {
    return null;
  }
}
const FFMPEG = findFfmpeg();

// A full-size 1280x720 JPEG frame made by ffmpeg's test pattern
function bigFrame(): Buffer {
  return execFileSync(FFMPEG as string, ["-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc=size=1280x720", "-frames:v", "1", "-q:v", "2", "-f", "image2", "-c:v", "mjpeg", "pipe:1"]);
}

test("a frame becomes a small JPEG thumbnail, 320 pixels wide", { skip: !FFMPEG && "ffmpeg not found" }, async () => {
  const frame = bigFrame();
  const thumbnail = await makeThumbnail(FFMPEG, frame);
  assert.ok(thumbnail, "a thumbnail was made");
  const size = imageSize(thumbnail as Buffer);
  assert.equal(size.width, THUMBNAIL_WIDTH);
  assert.equal(size.height, 180);
  assert.ok((thumbnail as Buffer).length < 60 * 1024 && (thumbnail as Buffer).length < frame.length);
});

test("a claim's frame becomes a smaller thumbnail, 160 pixels wide and at most 12 KB as a data URL", { skip: !FFMPEG && "ffmpeg not found" }, async () => {
  const thumbnail = await makeThumbnail(FFMPEG, bigFrame(), [], CLAIM_FRAME_THUMBNAIL_WIDTH);
  assert.ok(thumbnail, "a thumbnail was made");
  assert.equal(imageSize(thumbnail as Buffer).width, CLAIM_FRAME_THUMBNAIL_WIDTH);
  assert.ok(jpegDataUrl(thumbnail as Buffer).length <= 12 * 1024, `${jpegDataUrl(thumbnail as Buffer).length} characters`);
});

test("no thumbnail without ffmpeg, from nothing, or from bytes that are not an image", async () => {
  assert.equal(await makeThumbnail(null, Buffer.from("x")), null);
  assert.equal(await makeThumbnail(FFMPEG, Buffer.alloc(0)), null);
  if (FFMPEG) assert.equal(await makeThumbnail(FFMPEG, Buffer.from("not an image at all")), null);
});

test("an uploaded video is never sent back: its preview is only the frame thumbnail", () => {
  const video = Buffer.alloc(6 * 1024 * 1024, 7);
  const thumbnail = jpegDataUrl(Buffer.alloc(20 * 1024, 1));
  assert.equal(uploadedMediaPreview({ isVideo: true, buffer: video, mime: "video/mp4", videoThumbnail: thumbnail }), thumbnail);
  assert.equal(uploadedMediaPreview({ isVideo: true, buffer: video, mime: "video/mp4", videoThumbnail: null }), undefined);
  // An image is still shown from the response
  assert.match(uploadedMediaPreview({ isVideo: false, buffer: Buffer.from([1, 2, 3]), mime: "image/png" }) ?? "", /^data:image\/png;base64,/);
  // An audio file is never sent back
  assert.equal(uploadedMediaPreview({ isVideo: false, buffer: Buffer.from([1, 2, 3]), mime: "audio/mpeg" }), undefined);
});

// A response for an uploaded video, shaped like the server's, with every media field it can have
function videoResponse(preview: string | undefined, frameUrl: string | undefined, claimFrame?: string) {
  return {
    is_video: true,
    video_url: undefined as string | undefined,
    media_preview: preview,
    data: { overall_verdict: { verdict_label: "Unverified", takeaway: "x".repeat(300) } },
    visual_forensics: { temporal_breakdown: Array.from({ length: 6 }, (_, i) => ({ timestamp: `${i}s`, frame_url: frameUrl })) },
    backend_vid_data: { extracted_keyframes: Array.from({ length: 6 }, (_, i) => ({ timestamp: `${i}s`, image_url: frameUrl })) },
    video_speech: { transcript: { segments: Array.from({ length: 80 }, (_, i) => ({ start: i, end: i + 1, text: "बांध के बारे में एक लंबी पंक्ति ".repeat(6) })) },
      // As many claims as a server may cut frames at (CLAIM_FRAME_LIMIT is at most 15), each with its frame
      claims: Array.from({ length: 15 }, (_, i) => ({ id: `V${i + 1}`, claim: "c".repeat(200), reasoning: "r".repeat(400), frame_thumbnail: claimFrame })),
    },
    // The first SOURCE_IMAGES_MAX (6) with a preview image of the most size it is made to (about 30 KB)
    sources: Array.from({ length: 20 }, (_, i) => ({
      url: `https://example.org/${i}`,
      snippet: "s".repeat(500),
      ...(i < 6 && claimFrame ? { preview_image: jpegDataUrl(Buffer.alloc(30 * 1024, 5)) } : {}),
    })),
  };
}

test("a video response with a 6 MB upload, thumbnails, claim frames, source images and a long transcript is under 2 MB", { skip: !FFMPEG && "ffmpeg not found" }, async () => {
  const thumbnail = jpegDataUrl((await makeThumbnail(FFMPEG, bigFrame())) as Buffer);
  const claimFrame = jpegDataUrl((await makeThumbnail(FFMPEG, bigFrame(), [], CLAIM_FRAME_THUMBNAIL_WIDTH)) as Buffer);
  const preview = uploadedMediaPreview({ isVideo: true, buffer: Buffer.alloc(6 * 1024 * 1024, 7), mime: "video/mp4", videoThumbnail: thumbnail });
  const response = videoResponse(preview, thumbnail, claimFrame);
  assert.ok(responseBytes(response) < VIDEO_RESPONSE_MAX_BYTES, `${responseBytes(response)} bytes`);
  // Nothing for the last guard to take out
  assert.deepEqual(capResponseMedia(response), []);
  assert.ok(!JSON.stringify(response).includes("data:video"));
});

test("the last guard takes data URLs out of an oversized video response until it is under 2 MB", () => {
  const fullFrame = jpegDataUrl(Buffer.alloc(400 * 1024, 3));
  const response = videoResponse(`data:video/mp4;base64,${Buffer.alloc(3 * 1024 * 1024, 7).toString("base64")}`, fullFrame);
  (response as any).social_context = { video_url: "https://video.example.org/clip.mp4" };
  assert.ok(responseBytes(response) > VIDEO_RESPONSE_MAX_BYTES);
  const removed = capResponseMedia(response);
  assert.ok(responseBytes(response) <= VIDEO_RESPONSE_MAX_BYTES, `${responseBytes(response)} bytes`);
  // The video goes first, being the largest
  assert.match(removed[0], /^media_preview /);
  assert.equal(response.media_preview, null);
  // Links are never taken out
  assert.equal((response as any).social_context.video_url, "https://video.example.org/clip.mp4");
  // A response under the limit is left as it is
  const small = videoResponse(undefined, undefined);
  assert.deepEqual(capResponseMedia(small), []);
});

test("an uploaded image whose browser keeps its own copy gets a thumbnail preview, and the response shrinks", () => {
  const image = `data:image/png;base64,${Buffer.alloc(300_000, 7).toString("base64")}`;
  const thumbnail = `data:image/jpeg;base64,${Buffer.alloc(9_000, 3).toString("base64")}`;
  const response = { is_video: false, media_preview: image, verdict: "Unverified" };
  const { response: sent, before, after } = withThumbnailPreview(response, thumbnail);
  assert.equal(sent.media_preview, thumbnail);
  assert.equal((sent as any).media_preview_is_thumbnail, true);
  assert.ok(before > 400_000 && after < 20_000, `${before} -> ${after}`);
  // The response given is not changed
  assert.equal(response.media_preview, image);
  // No thumbnail, a video, or a preview that is not an image: unchanged
  assert.equal(withThumbnailPreview(response, null).response, response);
  const video = { is_video: true, media_preview: image };
  assert.equal(withThumbnailPreview(video, thumbnail).response, video);
  const linked = { is_video: false, media_preview: "https://example.org/a.jpg" };
  assert.equal(withThumbnailPreview(linked, thumbnail).response.media_preview, "https://example.org/a.jpg");
});
