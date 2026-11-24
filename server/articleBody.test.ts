// Tests for reading a web page's main text. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { ARTICLE_BODY_MIN_CHARS, articleBody } from "./articleBody";

const P1 = "The harbour authority said on Monday that the old ferry terminal will close for repairs from next month.";
const P2 = "Ferries will dock at the north pier instead, and the timetable stays the same, a spokesperson told reporters.";
const P3 = "Work on the terminal's roof and waiting hall is expected to take about six weeks, the authority added.";

const page = (main: string) => `<!doctype html><html><head><title>t</title><script>var p = "<p>not this</p>";</script><style>p{}</style></head><body>
<header><p>Site header text that is long enough to count as a paragraph here.</p></header>
<nav><p>Home | World | Business | Sport | Culture and more sections</p></nav>
${main}
<aside><p>Related: an older story about the ferry terminal and its long history.</p></aside>
<footer><p>All rights reserved. The publisher of this news site, its owners and partners.</p></footer>
</body></html>`;

test("the paragraphs of the <article> element are the body, without nav, header, footer, aside or scripts", () => {
  const html = page(`<article><h1>Terminal to close</h1><p>${P1}</p><figure><img src="x"><figcaption>A long caption under the photo of the terminal.</figcaption></figure><p>${P2}</p><p>${P3}</p></article>`);
  assert.equal(articleBody(html), `${P1} ${P2} ${P3}`);
});

test("cookie, share, subscribe and read-more paragraphs are left out, and so are short labels", () => {
  const html = page(
    `<article><p>${P1}</p><p class="share-tools">Share this story with your friends and family on every network.</p>` +
      `<p>We use cookies to improve your experience on this site, as described in our policy.</p><p>By Staff</p>` +
      `<p>Also read: another ferry story from the same desk this week</p><p>${P2}</p><p>${P3}</p></article>`
  );
  assert.equal(articleBody(html), `${P1} ${P2} ${P3}`);
});

test("without an <article>, the longest run of paragraphs is the body", () => {
  const teaser = "<div class=\"card\"><p>A teaser for another story that has nothing to do with this one.</p></div>";
  const html = page(`${teaser}<div class="sidebar">Most read today and other lists</div><div class="story"><p>${P1}</p>\n<p>${P2}</p>\n<div class="ad"></div><p>${P3}</p></div>`);
  assert.equal(articleBody(html), `${P1} ${P2} ${P3}`);
});

test("too little text is no body, and a long body is cut at a word", () => {
  assert.equal(articleBody(page(`<article><p>${P1}</p></article>`)), null);
  assert.ok(P1.length < ARTICLE_BODY_MIN_CHARS);
  assert.equal(articleBody(null), null);
  const long = Array.from({ length: 40 }, () => `<p>${P1}</p>`).join("");
  // Repeated paragraphs are kept once
  assert.equal(articleBody(page(`<article>${long}<p>${P2}</p><p>${P3}</p></article>`)), `${P1} ${P2} ${P3}`);
  const many = Array.from({ length: 40 }, (_v, i) => `<p>Paragraph ${i + 1}: ${P1}</p>`).join("");
  const cut = articleBody(page(`<article>${many}</article>`), 500)!;
  assert.ok(cut.length <= 501 && cut.endsWith("…"));
  assert.ok(!/\s…$/.test(cut));
});

test("Hindi paragraphs are read, and Hindi read-more lines left out", () => {
  const h1 = "बंदरगाह प्राधिकरण ने सोमवार को कहा कि पुराना फेरी टर्मिनल अगले महीने से मरम्मत के लिए बंद रहेगा।";
  const h2 = "फेरी अब उत्तरी घाट पर रुकेंगी और समय सारिणी वही रहेगी, प्रवक्ता ने संवाददाताओं को बताया।";
  const h3 = "टर्मिनल की छत और प्रतीक्षालय का काम लगभग छह सप्ताह में पूरा होने की उम्मीद है।";
  const html = page(`<article><p>${h1}</p><p>यह भी पढ़ें: फेरी से जुड़ी एक और खबर इसी सप्ताह की</p><p>${h2}</p><p>${h3}</p></article>`);
  assert.equal(articleBody(html), `${h1} ${h2} ${h3}`);
});
