// Tests for the reverse image search's reading of Google Lens answers. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { isXPostImageUrl, isXVideoPosterUrl, parseMatchDate, readLensMatches, reverseImageResult, unwrapRedirect, lensPagesToKeep, LENS_PAGES_KEPT } from "./reverseImage";

const NOW = Date.UTC(2026, 9, 22);

test("only an X post's own image address is searched", () => {
  assert.equal(isXPostImageUrl("https://pbs.twimg.com/media/AbCdEf123.jpg?name=orig"), true);
  assert.equal(isXPostImageUrl("https://pbs.twimg.com/profile_images/1/a.jpg"), false);
  assert.equal(isXPostImageUrl("http://pbs.twimg.com/media/AbCdEf123.jpg"), false);
  assert.equal(isXPostImageUrl("https://example.com/media/a.jpg"), false);
  assert.equal(isXPostImageUrl("data:image/jpeg;base64,AAAA"), false);
  assert.equal(isXPostImageUrl(null), false);
});

test("a match's date: full dates exactly, relative ones approximately", () => {
  assert.deepEqual(parseMatchDate("Mar 3, 2021", NOW), { date: "2021-03-03", approximate: false });
  assert.deepEqual(parseMatchDate("3 March 2021", NOW), { date: "2021-03-03", approximate: false });
  assert.deepEqual(parseMatchDate("2021-03-03T10:00:00Z", NOW), { date: "2021-03-03", approximate: false });
  assert.deepEqual(parseMatchDate("2 years ago", NOW), { date: "2024-10-22", approximate: true });
  assert.deepEqual(parseMatchDate("a month ago", NOW), { date: "2026-09-22", approximate: true });
  assert.deepEqual(parseMatchDate("5 days ago", NOW), { date: "2026-10-17", approximate: true });
  assert.equal(parseMatchDate("last spring", NOW), null);
  assert.equal(parseMatchDate("", NOW), null);
});

test("the earliest dated exact match is the one reported", () => {
  const { matches, earliest } = readLensMatches(
    {
      exact_matches: [
        { position: 1, title: "Flood photo", link: "https://valleytimes.example/flood", source: "Valley Times" },
        { position: 2, title: "Old flood", link: "https://hillnews.example/old", source: "Hill News", date: "5 years ago" },
        { position: 3, title: "Archive", link: "https://archive.example/a", source: "Archive", date: "Jun 1, 2022" },
        { position: 4, title: "No link" },
      ],
    },
    NOW
  );
  assert.equal(matches.length, 3);
  assert.equal(earliest?.link, "https://hillnews.example/old");
  assert.equal(earliest?.approximate, true);
  assert.equal(readLensMatches({ exact_matches: [{ link: "https://a.example/x" }] }, NOW).earliest, null);
  assert.equal(readLensMatches({}, NOW).matches.length, 0);
});

test("an X video's public poster image on pbs.twimg.com is searched, nothing else of the video", () => {
  assert.ok(isXVideoPosterUrl("https://pbs.twimg.com/ext_tw_video_thumb/1234567890/pu/img/AbCdEf.jpg"));
  assert.ok(isXVideoPosterUrl("https://pbs.twimg.com/amplify_video_thumb/1234567890/img/AbCdEf.jpg?name=small"));
  assert.ok(isXVideoPosterUrl("https://pbs.twimg.com/tweet_video_thumb/AbCdEf.jpg"));
  assert.ok(isXVideoPosterUrl("https://pbs.twimg.com/media/AbCdEf.jpg"));
  // The video file, another host, plain http and other paths are not
  assert.ok(!isXVideoPosterUrl("https://video.twimg.com/ext_tw_video/1234567890/pu/vid/720x1280/AbCdEf.mp4"));
  assert.ok(!isXVideoPosterUrl("https://pbs.twimg.com.example.com/ext_tw_video_thumb/1/pu/img/a.jpg"));
  assert.ok(!isXVideoPosterUrl("http://pbs.twimg.com/ext_tw_video_thumb/1/pu/img/a.jpg"));
  assert.ok(!isXVideoPosterUrl("https://pbs.twimg.com/profile_images/1/a.jpg"));
  assert.ok(!isXVideoPosterUrl(undefined));
});

test("a result not searched keeps an empty list of matched pages", () => {
  assert.deepEqual(reverseImageResult("skipped", "why", null).pages, []);
});

test("a match's redirect link is unwrapped to the page it carries, or left out when it carries none", () => {
  assert.equal(unwrapRedirect("https://www.google.com/url?q=https://factcheck.example.org/a?b=1&sa=U"), "https://factcheck.example.org/a?b=1");
  assert.equal(unwrapRedirect("https://www.google.com/goto?url=https%3A%2F%2Fnews.example.com%2Fstory"), "https://news.example.com/story");
  assert.equal(unwrapRedirect("https://www.google.co.in/imgres?imgurl=x&imgrefurl=https://example.org/page"), "https://example.org/page");
  assert.equal(unwrapRedirect("https://l.facebook.com/l.php?u=https%3A%2F%2Fexample.net%2Fp&h=AT0"), "https://example.net/p");
  // A redirect inside a redirect
  assert.equal(unwrapRedirect("https://www.google.com/url?q=https%3A%2F%2Fl.facebook.com%2Fl.php%3Fu%3Dhttps%253A%252F%252Fexample.net%252Fp"), "https://example.net/p");
  // Google Lens's encoded targets cannot be read: left out of the site checks
  assert.equal(unwrapRedirect("https://www.google.com/goto?url=CAESaAHEIkXXazDxXzS4hsWVih4W&gsessionid=abc"), null);
  assert.equal(unwrapRedirect("https://www.google.com/search?q=airport"), null);
  // Any other link is its own page
  assert.equal(unwrapRedirect("https://www.instagram.com/reel/AbC123/"), "https://www.instagram.com/reel/AbC123/");
  assert.equal(unwrapRedirect("not a link"), null);
  assert.equal(unwrapRedirect("javascript:alert(1)"), null);
});

test("matches on a checked site are kept past the first ones, by their address only, never by the name shown", () => {
  const filler = Array.from({ length: LENS_PAGES_KEPT + 10 }, (_v, i) => ({ link: `https://www.google.com/goto?url=CAES${i}`, source: "Social" }));
  const late = [
    { link: "https://www.google.com/url?q=https://factcheck.example-checker.org/airport-clip", source: "Example Checker" },
    // Shown as a fact-checker, but its address cannot be read: not kept for its site
    { link: "https://www.google.com/goto?url=CAESopaque", source: "Example Checker" },
    { link: "https://www.othersite.com/page", source: "Other" },
  ];
  const kept = lensPagesToKeep([...filler, ...late], (page) => new URL(page).hostname.startsWith("factcheck."));
  assert.equal(kept.length, LENS_PAGES_KEPT + 1);
  assert.equal(kept[kept.length - 1].link, late[0].link);
  assert.ok(!kept.includes(late[1]));
  assert.ok(!kept.includes(late[2]));
});
