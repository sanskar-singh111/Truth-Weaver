// Tests for the reverse image search's reading of Google Lens answers. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  isGoogleGotoLink,
  isXPostImageUrl,
  isXVideoPosterUrl,
  namesSite,
  parseMatchDate,
  readLensMatches,
  redirectTarget,
  redirectsToResolve,
  reverseImageResult,
  siteName,
  unwrapRedirect,
  lensPagesToKeep,
  LENS_PAGES_KEPT,
  LENS_REDIRECTS_RESOLVED_MAX,
  LENS_REDIRECT_TIMEOUT_MS,
  SAME_IMAGE_FETCH_TIMEOUT_MS,
  SAME_IMAGE_MAX_CHECKS,
  SAME_IMAGE_MAX_DISTANCE,
  dHash,
  earliestDated,
  hammingDistance,
  isSameImage,
  matchesToCheck,
} from "./reverseImage";
import { lensMatchedPage } from "./mediaFactCheck";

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

const GOTO = (n: number) => `https://www.google.com/goto?url=CAESaAHEIkXX${n}encoded&gsessionid=abc`;

test("a site's name is read from its domain, and a label or title names it with or without spaces", () => {
  assert.equal(siteName("fullfact.com"), "fullfact");
  assert.equal(siteName("www.bbc.co.uk"), "bbc");
  assert.equal(siteName("factcheck.afp.com"), "afp");
  assert.equal(siteName("factcheck.pib.gov.in"), "pib");
  assert.ok(namesSite("Full Fact", "fullfact.com"));
  assert.ok(namesSite("Fact Check: A Claim Is NOT True | Full Fact", "fullfact.com"));
  assert.ok(namesSite("AFP Fact Check", "factcheck.afp.com"));
  assert.ok(namesSite("BBC News", "bbc.co.uk"));
  // A short name must be a word of its own
  assert.ok(!namesSite("Bbcoder blog", "bbc.co.uk"));
  assert.ok(!namesSite("Yahoo", "fullfact.com"));
  assert.ok(!namesSite(null, "fullfact.com"));
});

test("only encoded Google redirect links whose label or title names a listed site are resolved, at most three, labels first", () => {
  assert.ok(isGoogleGotoLink(GOTO(1)));
  assert.ok(!isGoogleGotoLink("https://www.google.com/url?q=https://example.com/a"));
  assert.ok(!isGoogleGotoLink("https://example.com/goto?url=x"));
  const domains = ["fullfact.com", "snopes.com", "examplenews.com"];
  const matches = [
    { link: GOTO(1), source: "Instagram", title: "A reel" },
    // Readable already: not resolved
    { link: "https://www.google.com/url?q=https://snopes.com/fact-check/x", source: "Snopes", title: null },
    { link: "https://fullfact.com/online/a.html", source: "Full Fact", title: null },
    { link: GOTO(2), source: "Yahoo", title: "Fact Check: Something Is NOT Real | Full Fact" },
    { link: GOTO(3), source: "Full Fact", title: "Fact Check: Something Is NOT Real" },
    { link: GOTO(4), source: "Example News", title: "A report" },
    { link: GOTO(5), source: "Snopes", title: "A check" },
  ];
  const picked = redirectsToResolve(matches, domains);
  assert.equal(LENS_REDIRECTS_RESOLVED_MAX, 3);
  // The three labels first, in Lens's order; the title-only match would come after them
  assert.deepEqual(picked.map((p) => [p.match.link, p.named]), [
    [GOTO(3), "fullfact.com"],
    [GOTO(4), "examplenews.com"],
    [GOTO(5), "snopes.com"],
  ]);
  assert.deepEqual(redirectsToResolve(matches, domains, 5).map((p) => p.match.link), [GOTO(3), GOTO(4), GOTO(5), GOTO(2)]);
  assert.deepEqual(redirectsToResolve(matches, ["unlisted.org"]), []);
});

test("a redirect answer is read from its status and Location header only", () => {
  assert.equal(LENS_REDIRECT_TIMEOUT_MS, 3000);
  assert.deepEqual(redirectTarget(302, "https://fullfact.com/online/a.html"), { url: "https://fullfact.com/online/a.html" });
  assert.deepEqual(redirectTarget(301, "https://www.google.com/url?q=https://example.com/b"), { url: "https://example.com/b" });
  for (const [status, location] of [[200, null], [302, null], [302, "https://consent.google.com/ml?continue=x"], [302, "/relative"], [302, "javascript:alert(1)"]] as const) {
    assert.ok("why" in redirectTarget(status, location), `${status} ${location}`);
  }
});

test("a resolved address goes through the same site checks as any other; the label never counts by itself", () => {
  const fcPage = "https://fullfact.com/online/2026/01/fact-check-a-claim.html";
  const filler = Array.from({ length: LENS_PAGES_KEPT }, (_v, i) => ({ link: GOTO(100 + i), source: "Instagram", title: null }));
  const onChecked = (url: string) => url.includes("fullfact.com");
  // Unresolved: past the first ones, it is not kept, and it ties nothing
  const unresolved = [...filler, { link: GOTO(1), source: "Full Fact", title: null }];
  const keptBefore = lensPagesToKeep(unresolved, onChecked);
  assert.equal(keptBefore.length, LENS_PAGES_KEPT);
  assert.ok(!lensMatchedPage(fcPage, keptBefore.map((p) => unwrapRedirect(p.link)).filter((l): l is string => l !== null)));
  // Resolved in place: kept for its site, and matched to the fact-checker's page
  const resolved = [...filler, { link: fcPage, source: "Full Fact", title: null }];
  const keptAfter = lensPagesToKeep(resolved, onChecked);
  assert.equal(keptAfter.length, LENS_PAGES_KEPT + 1);
  assert.ok(lensMatchedPage(fcPage, keptAfter.map((p) => unwrapRedirect(p.link)).filter((l): l is string => l !== null)));
  // A resolved address on another site does not count for the named one
  const elsewhere = [...filler, { link: "https://news.example.com/copy-of-the-check", source: "Full Fact", title: null }];
  assert.ok(!lensMatchedPage(fcPage, lensPagesToKeep(elsewhere, onChecked).map((p) => unwrapRedirect(p.link)).filter((l): l is string => l !== null)));
});

// 9 x 8 grey pixels from a function of the column and row
const pixels = (f: (x: number, y: number) => number) => Uint8Array.from({ length: 72 }, (_v, i) => f(i % 9, Math.floor(i / 9)));

test("a picture's dHash has one bit per pair of neighbours in a row, and distances count the bits that differ", () => {
  // Brighter to the left everywhere: every bit set
  assert.equal(dHash(pixels((x) => 255 - x * 20)), "ffffffffffffffff");
  assert.equal(dHash(pixels((x) => x * 20)), "0000000000000000");
  assert.equal(dHash(new Uint8Array(71)), null);
  assert.equal(hammingDistance("ffffffffffffffff", "0000000000000000"), 64);
  assert.equal(hammingDistance("f0f0f0f0f0f0f0f0", "f0f0f0f0f0f0f0f1"), 1);
  // A slightly brighter copy of a picture has the same hash; another picture does not
  const picture = pixels((x, y) => ((x * 37 + y * 91) % 200) + 20);
  const brighter = picture.map((v) => Math.min(255, v + 15));
  assert.equal(hammingDistance(dHash(picture)!, dHash(brighter)!), 0);
  const other = pixels((x, y) => ((x * 53 + y * 17) % 180) + 30);
  assert.ok(hammingDistance(dHash(picture)!, dHash(other)!) > SAME_IMAGE_MAX_DISTANCE);
  assert.ok(SAME_IMAGE_MAX_DISTANCE <= 10);
  assert.ok(isSameImage(SAME_IMAGE_MAX_DISTANCE) && !isSameImage(SAME_IMAGE_MAX_DISTANCE + 1));
  // A thumbnail that could not be read is never the same image
  assert.ok(!isSameImage(null) && !isSameImage(undefined));
});

test("the matches checked are those a rule would use, then the dated ones earliest first, at most ten with a thumbnail", () => {
  assert.equal(SAME_IMAGE_MAX_CHECKS, 10);
  assert.equal(SAME_IMAGE_FETCH_TIMEOUT_MS, 3000);
  const m = (link: string, date: string | null, thumbnail: string | null = "https://img.example/t.jpg") => ({ link, date, thumbnail });
  const matches = [
    m("https://social.example/a", "2024-05-01"),
    m("https://checker.example/check", null),
    m("https://social.example/b", "2015-04-11"),
    m("https://social.example/c", "2019-01-01", null),
    m(GOTO(9), "2016-01-01"),
    m("https://social.example/d", null),
  ];
  const picked = matchesToCheck(matches, (url) => url.startsWith("https://checker.example/"));
  assert.deepEqual(picked.map((p) => p.link), ["https://checker.example/check", "https://social.example/b", GOTO(9), "https://social.example/a"]);
  const many = Array.from({ length: 15 }, (_v, i) => m(`https://social.example/${i}`, `2020-01-${String(i + 10)}`));
  assert.equal(matchesToCheck(many, () => false).length, 10);
  assert.equal(earliestDated([m("a", "2021-01-01"), m("b", "2019-06-01"), m("c", null)])?.link, "b");
  assert.equal(earliestDated([m("c", null)]), null);
});

test("a match's thumbnail is kept from Lens's answer when it is an https or image data address", () => {
  const { matches } = readLensMatches({
    exact_matches: [
      { link: "https://a.example/1", thumbnail: "https://encrypted-tbn0.example/images?q=1" },
      { link: "https://a.example/2", thumbnail: "data:image/jpeg;base64,AAAA" },
      { link: "https://a.example/3", thumbnail: "javascript:alert(1)" },
      { link: "https://a.example/4" },
    ],
  });
  assert.deepEqual(matches.map((x) => x.thumbnail), ["https://encrypted-tbn0.example/images?q=1", "data:image/jpeg;base64,AAAA", null, null]);
});
