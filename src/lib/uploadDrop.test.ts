// Tests for what the upload area accepts. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { draggedLink, isAcceptedUpload, megabytes, uploadProblem } from "./uploadDrop";

const MB = 1024 * 1024;

test("images, videos and audio the server accepts are accepted, by type or by extension", () => {
  assert.equal(isAcceptedUpload({ name: "photo.jpg", type: "image/jpeg" }), true);
  assert.equal(isAcceptedUpload({ name: "clip.MOV", type: "video/quicktime" }), true);
  assert.equal(isAcceptedUpload({ name: "image.png", type: "image/png" }), true);
  // A HEIC photo the browser gives no type, and a video with an unusual type but a known extension
  assert.equal(isAcceptedUpload({ name: "IMG_0042.HEIC", type: "" }), true);
  assert.equal(isAcceptedUpload({ name: "reel.mp4", type: "application/octet-stream" }), true);
  assert.equal(isAcceptedUpload({ name: "voice.m4a", type: "audio/x-m4a" }), true);
});

test("other files are refused with a sentence that says what to choose", () => {
  assert.equal(isAcceptedUpload({ name: "report.pdf", type: "application/pdf" }), false);
  assert.equal(isAcceptedUpload({ name: "drawing.svg", type: "image/svg+xml" }), false);
  assert.equal(isAcceptedUpload({ name: "noextension", type: "" }), false);
  assert.match(uploadProblem({ name: "report.pdf", type: "application/pdf", size: 1000 }, 25 * MB) ?? "", /^"report\.pdf" is not a file this app can check\. Choose an image/);
});

test("a file over the server's limit is refused with both sizes, and none is checked when the limit is not known", () => {
  assert.equal(uploadProblem({ name: "long.mp4", type: "video/mp4", size: 31.24 * MB }, 25 * MB), '"long.mp4" is 31.2 MB. The server accepts files up to 25 MB.');
  assert.equal(uploadProblem({ name: "fits.mp4", type: "video/mp4", size: 25 * MB }, 25 * MB), null);
  assert.equal(uploadProblem({ name: "long.mp4", type: "video/mp4", size: 300 * MB }, null), null);
  assert.equal(megabytes(2.5 * MB), "2.5");
});

test("a link dragged from another tab is read from its URI list, else from its text when that is only a link", () => {
  const data = (values: Record<string, string>) => (type: string) => values[type] ?? "";
  assert.equal(draggedLink(data({ "text/uri-list": "# from a tab\r\nhttps://x.com/a/status/1\r\n" })), "https://x.com/a/status/1");
  assert.equal(draggedLink(data({ "text/plain": " https://www.instagram.com/reel/abc/ " })), "https://www.instagram.com/reel/abc/");
  // Text that is not only a link, and addresses that are not web addresses
  assert.equal(draggedLink(data({ "text/plain": "see https://example.org for more" })), null);
  assert.equal(draggedLink(data({ "text/uri-list": "javascript:alert(1)" })), null);
  assert.equal(draggedLink(data({ "text/plain": "file:///etc/hosts" })), null);
  assert.equal(draggedLink(data({})), null);
});
