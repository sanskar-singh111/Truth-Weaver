// Tests for sources' preview images. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  SOURCE_IMAGES_MAX,
  SOURCE_IMAGE_MAX_BYTES,
  fetchSourceImage,
  imageKindOfBytes,
  imageKindOfType,
  notePageImage,
  pageImageUrl,
  withSourceImages,
  type SourceImageDeps,
} from "./sourceImages";

// A PNG's signature and IHDR chunk, enough for its size to be read
function pngHeader(width: number, height: number): Buffer {
  const ihdr = Buffer.alloc(25);
  ihdr.writeUInt32BE(13, 0);
  ihdr.write("IHDR", 4, "latin1");
  ihdr.writeUInt32BE(width, 8);
  ihdr.writeUInt32BE(height, 12);
  ihdr[16] = 8;
  ihdr[17] = 6;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), ihdr, Buffer.alloc(40)]);
}

// Deps whose fetch answers with `body` and `headers`, counting the fetches and thumbnails made
function fakeDeps(body: Buffer | null, headers: Record<string, string>, status = 200) {
  const calls = { fetch: [] as string[], thumbnail: 0 };
  const deps: SourceImageDeps = {
    fetch: async (url) => {
      calls.fetch.push(url);
      return new Response(body, { status, headers });
    },
    thumbnail: async (_image, _kind, width) => {
      calls.thumbnail++;
      return Buffer.alloc(width === 240 ? 9000 : 6000, 1);
    },
  };
  return { deps, calls };
}

test("the preview image is the page's og:image, read against the page's address", () => {
  const page = "https://news.example.org/2026/10/story.html";
  assert.equal(pageImageUrl(`<meta property="og:image" content="/img/lead.jpg?w=1200&amp;h=630">`, page), "https://news.example.org/img/lead.jpg?w=1200&h=630");
  // The secure address first, then og:image, then twitter:image, whatever the attribute order
  assert.equal(
    pageImageUrl(`<meta content="https://cdn.example.org/b.jpg" property="og:image"><meta property="og:image:secure_url" content="https://cdn.example.org/a.jpg">`, page),
    "https://cdn.example.org/a.jpg"
  );
  assert.equal(pageImageUrl(`<meta name="twitter:image" content="https://cdn.example.org/t.png">`, page), "https://cdn.example.org/t.png");
  // Not an http(s) address, or no tag at all
  assert.equal(pageImageUrl(`<meta property="og:image" content="data:image/png;base64,AAAA">`, page), null);
  assert.equal(pageImageUrl(`<meta property="og:image" content="javascript:alert(1)">`, page), null);
  assert.equal(pageImageUrl(`<title>No image</title>`, page), null);
});

test("only JPEG, PNG and WebP are accepted, by Content-Type and by signature", () => {
  assert.equal(imageKindOfType("image/jpeg; charset=binary"), "jpeg");
  assert.equal(imageKindOfType("IMAGE/PNG"), "png");
  assert.equal(imageKindOfType("image/webp"), "webp");
  assert.equal(imageKindOfType("image/svg+xml"), null);
  assert.equal(imageKindOfType("image/gif"), null);
  assert.equal(imageKindOfType(null), null);
  assert.equal(imageKindOfBytes(Buffer.from([0xff, 0xd8, 0xff, 0xe0])), "jpeg");
  assert.equal(imageKindOfBytes(pngHeader(10, 10)), "png");
  assert.equal(imageKindOfBytes(Buffer.from("RIFF\u0000\u0000\u0000\u0000WEBPVP8 ", "latin1")), "webp");
  assert.equal(imageKindOfBytes(Buffer.from("<svg xmlns=")), null);
  assert.equal(imageKindOfBytes(Buffer.from("GIF89a")), null);
});

test("an image that passes every check is resized to a small JPEG", async () => {
  const { deps, calls } = fakeDeps(pngHeader(1200, 630), { "content-type": "image/png" });
  const got = await fetchSourceImage("https://cdn.example.org/a.png", deps);
  assert.ok("jpeg" in got);
  assert.equal(got.jpeg.length, 9000);
  assert.equal(calls.thumbnail, 1);
});

test("an image is refused before ffmpeg sees it when its type, signature, size or pixels are wrong", async () => {
  const cases: Array<[string, Buffer | null, Record<string, string>, number, RegExp]> = [
    ["a page, not an image", Buffer.from("<html>"), { "content-type": "text/html" }, 200, /not JPEG, PNG or WebP/],
    ["an SVG", Buffer.from("<svg>"), { "content-type": "image/svg+xml" }, 200, /not JPEG, PNG or WebP/],
    ["a PNG sent as a JPEG", pngHeader(100, 100), { "content-type": "image/jpeg" }, 200, /signature \(png\) does not match/],
    ["HTML sent as a PNG", Buffer.from("<html><body>"), { "content-type": "image/png" }, 200, /signature \(not an image\)/],
    ["a declared size over 2 MB", pngHeader(100, 100), { "content-type": "image/png", "content-length": String(SOURCE_IMAGE_MAX_BYTES + 1) }, 200, /over the 2097152 limit/],
    ["too many pixels", pngHeader(20_000, 20_000), { "content-type": "image/png" }, 200, /400000000 pixels, over/],
    ["a missing image", null, { "content-type": "text/html" }, 404, /HTTP 404/],
  ];
  for (const [name, body, headers, status, expected] of cases) {
    const { deps, calls } = fakeDeps(body, headers, status);
    const got = await fetchSourceImage("https://cdn.example.org/x", deps);
    assert.ok("error" in got && expected.test(got.error), `${name}: ${JSON.stringify(got)}`);
    assert.equal(calls.thumbnail, 0, `${name}: ffmpeg must not run`);
  }
});

test("a fetch that fails or times out gives no image", async () => {
  const deps: SourceImageDeps = {
    fetch: async (_url, options) => {
      await new Promise((resolve, reject) => options.signal.addEventListener("abort", () => reject(options.signal.reason)));
      throw new Error("unreachable");
    },
    thumbnail: async () => Buffer.alloc(10),
    timeoutMs: 50,
  };
  const got = await fetchSourceImage("https://cdn.example.org/slow.jpg", deps);
  assert.ok("error" in got && /timed out/.test(got.error), JSON.stringify(got));
});

test("images go on the sources whose page was read, and their addresses are not sent", async () => {
  const { deps, calls } = fakeDeps(pngHeader(800, 400), { "content-type": "image/png" });
  const page = (n: number) => `<meta property="og:image" content="https://cdn.example.org/${n}.png">`;
  const result = await withSourceImages(deps, async () => {
    const sources: any[] = Array.from({ length: SOURCE_IMAGES_MAX + 2 }, (_, i) => ({ url: `https://news.example.org/${i}` }));
    // Pages read for all but the last source
    sources.slice(0, -1).forEach((s, i) => notePageImage(s, page(i)));
    // The response copies its sources, as formatVerificationResponse does
    return { sources: sources.map((s) => ({ ...s })) };
  });
  const withImage = result.sources.filter((s) => s.preview_image);
  assert.equal(withImage.length, SOURCE_IMAGES_MAX);
  assert.match(withImage[0].preview_image, /^data:image\/jpeg;base64,/);
  assert.ok(result.sources.every((s) => !("page_image_url" in s)));
  // Every read page's image was fetched once; the source with no page read has none
  assert.equal(calls.fetch.length, SOURCE_IMAGES_MAX + 1);
  assert.equal(result.sources.at(-1).preview_image, undefined);
});

test("outside a request with images, a read page notes nothing", () => {
  const source: any = { url: "https://news.example.org/a" };
  notePageImage(source, `<meta property="og:image" content="https://cdn.example.org/a.png">`);
  assert.equal(source.page_image_url, undefined);
});
