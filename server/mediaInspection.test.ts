// Tests for the report's note on whether the model received the media. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { mediaInspectionNote, type MediaInspectionNoteInput } from "./mediaInspection";

const base: MediaInspectionNoteInput = {
  kind: "image",
  answeredBy: "Model A",
  input: "post_image",
  isUploadedMedia: false,
  frameTimes: [],
  postImageChange: null,
  postImageIsVideoThumbnail: false,
  postImagesSent: 1,
  postImagesInPost: 1,
  reverseImageSearched: true,
  youTubeSpeechNote: "Its speech is not checked.",
};

test("a post with one image that the model received is described as received, as the Media given line says", () => {
  const note = mediaInspectionNote(base);
  assert.equal(note, "Model A received the post's first image. Anything it says about the image is a model assessment, not a forensic measurement.");
  assert.doesNotMatch(note, /not sent/);
});

test("a post with several images: the images sent, then that the detector and the reverse image search checked the first only", () => {
  const note = mediaInspectionNote({ ...base, postImagesSent: 3, postImagesInPost: 3 });
  assert.match(note, /^Model A received the post's first 3 images\./);
  assert.match(note, /The automated detector and the reverse image search checked the post's first image only, not its other 2\.$/);
});

test("an uploaded file and sampled video frames that the model received are described as received", () => {
  assert.match(mediaInspectionNote({ ...base, input: "uploaded_file", isUploadedMedia: true, postImagesInPost: 0 }), /^Model A received the uploaded image\./);
  const frames = mediaInspectionNote({ ...base, kind: "video", input: "sampled_frame", frameTimes: ["0.0s", "3.0s"], postImagesInPost: 0 });
  assert.match(frames, /^Model A received 2 still frames sampled from the video, at 0\.0s, 3\.0s/);
});

test("media the model was not sent is described as not sent, and nothing says it was received", () => {
  const linked = mediaInspectionNote({ ...base, input: "none" });
  assert.match(linked, /^Model A was not sent the image from the linked post/);
  const several = mediaInspectionNote({ ...base, input: "none", postImagesInPost: 2 });
  assert.match(several, /^Model A was not sent the image from the linked post.*checked the post's first image only, not its other 1\.$/);
  assert.match(mediaInspectionNote({ ...base, input: "none", isUploadedMedia: true, postImagesInPost: 0 }), /^Model A was not sent the uploaded image/);
});

test("with no model answering, the note says so and names no model", () => {
  assert.equal(mediaInspectionNote({ ...base, answeredBy: null }), "No model answered, so the image was not analyzed.");
});
