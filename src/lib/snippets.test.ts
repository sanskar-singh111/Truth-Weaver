import { test } from "node:test";
import assert from "node:assert/strict";
import { EXCERPT_MAX_CHARS, cleanSnippet, snippetExcerpt } from "./snippets";

test("drops repeated logo labels, a leading menu and leftover class names", () => {
  const raw =
    "ModernGhana logo ModernGhana logo ModernGhana logo Archive TV Clips News Sports body-container-line-1 " +
    "Ghana's parliament passed the bill on Tuesday after a long debate.";
  assert.equal(cleanSnippet(raw), "Ghana's parliament passed the bill on Tuesday after a long debate.");
});

test("drops bookmark and comment controls and video duration labels", () => {
  const raw =
    "Bookmark Comments Go to comments Bookmark popover Live Live Video Duration 00 minutes 31 seconds " +
    "The minister resigned on Friday.";
  assert.equal(cleanSnippet(raw), "The minister resigned on Friday.");
});

test("drops chains of share buttons", () => {
  const raw =
    "Share this via Bluesky Share this via Facebook Share this via X Share this via WhatsApp Share this via Email " +
    "Other ways to share Share this via LinkedIn Share this via Reddit Share this via Telegram Share this via Printer " +
    "Police arrested two activists in Delhi on Monday.";
  assert.equal(cleanSnippet(raw), "Police arrested two activists in Delhi on Monday.");
  assert.equal(cleanSnippet("Share on Facebook Share on X The vote was held on Friday."), "The vote was held on Friday.");
});

test("keeps a sentence about sharing", () => {
  const raw = "Users can share this via Bluesky or email, the company said.";
  assert.equal(cleanSnippet(raw), raw);
});

test("keeps ordinary hyphenated words and sentences about a logo", () => {
  const raw = "The company unveiled its new logo. The state-of-the-art plant follows covid-19 rules.";
  assert.equal(cleanSnippet(raw), raw);
});

test("the excerpt is the sentences that best match the claim, in their order", () => {
  const filler = "Officials spoke to reporters about the weather and the traffic in the capital that morning.";
  const text = [
    filler,
    filler.replace("weather", "markets"),
    "The accord was signed in Geneva on 1 September by all three states.",
    filler.replace("traffic", "schools"),
    "It was registered with the UN treaty office the same day.",
    filler.replace("capital", "region"),
  ].join(" ");
  const { excerpt, full } = snippetExcerpt(text, ["Three states signed an accord in Geneva", "accord registered with the treaty office"]);
  assert.equal(full, text);
  assert.equal(
    excerpt,
    "The accord was signed in Geneva on 1 September by all three states. … It was registered with the UN treaty office the same day."
  );
  assert.ok(excerpt.length <= EXCERPT_MAX_CHARS);
});

test("with no matching sentence the excerpt is the opening text, cut", () => {
  const sentence = "Officials spoke to reporters about the weather and the traffic in the capital that morning.";
  const text = Array(8).fill(sentence).map((s, i) => s.replace("morning", `morning ${i}`)).join(" ");
  const { excerpt } = snippetExcerpt(text, ["A claim about something else entirely"]);
  assert.ok(text.startsWith(excerpt.replace(/…$/, "")));
  assert.ok(excerpt.length < text.length);
});

test("a short snippet is shown whole", () => {
  const text = "The accord was signed in Geneva.";
  assert.deepEqual(snippetExcerpt(text, ["accord"]), { excerpt: text, full: text });
});
