# Truth Weaver: Digital Verification

Truth Weaver checks a claim, a link or an uploaded image, video or audio file against
evidence it retrieves for that request. It searches the web and Google's Fact Check Tools,
asks a language model to rate the claim using only the numbered sources it was given, and
shows the verdict with every source, what each source was used for, and what could not be
checked. Media can also be run through automated detectors (Sightengine, Resemble AI).

Results are automated and can be wrong. The app is a research aid, not a fact-check by a
person.

- [What you can submit](#what-you-can-submit)
- [How verification works](#how-verification-works)
- [Setup](#setup)
- [Configuration](#configuration)
- [Security](#security)
- [Evaluation](#evaluation)
- [Known limitations](#known-limitations)
- [Project layout](#project-layout)

## What you can submit

- **Claim text** in English, Hindi (Devanagari) or Hinglish. A claim in Devanagari gets its
  answer in Hindi.
- **A link.** X posts are read through FxTwitter, VxTwitter, X's syndication endpoint and
  oEmbed; YouTube and TikTok through their oEmbed endpoints; Reddit posts through Reddit's
  JSON. Other pages are fetched directly and their headline is read. When a page has no
  usable text, the words in the URL are used as the claim and the report says so.
- **A file** of up to 25 MB (or the server's lower `UPLOAD_MAX_MB`): an image (JPEG, PNG,
  GIF, WebP, HEIC, AVIF, BMP, TIFF), a video (MP4, MOV, WebM, MKV, AVI) or audio (MP3, WAV,
  M4A, AAC, OGG, FLAC, AIFF), with or without claim text. The server reads each file's real
  type from its first bytes.

A file sent with no claim text gets a **media check**: detector readings and file facts, and
no verdict, since there was nothing to verify.

The sidebar also has a batch queue (claims typed in or imported from a CSV or text file,
sent one at a time), a fixed reference list of fact-checking outlets, the results saved in
this browser, and the server's configuration as reported by `GET /api/health`.

## How verification works

### 1. Evidence

- **Search query:** for a linked social post (X, Reddit, TikTok, YouTube), and for a typed
  claim that is long or carries hashtags, @handles, "BREAKING" or emoji, a quick model writes
  the query: the people and organisations named, spelled correctly (a hashtag gives the
  spelling), the core event, and the month and year of the post. Alert words, emoji and the
  posting account's name are left out, unless the post is the author's own statement. The
  quick model is Groq's smallest model, or Gemini's lite model when no Groq key is usable,
  with a 5-second limit; when it fails, the query is built from the text as before (for a
  post: its author, first full sentence, and month and year). The same call says whether the
  claim is India-related (Indian people, places, organisations, government bodies, parties or
  events; yes when unsure) and gives Hindi keywords: the key names in Devanagari, two or three
  topic nouns and the month, with no verbs or outcome words such as "arrested" (any that come
  back are removed).
- **Web search:** Tavily first. SerpAPI is also called when Tavily has no key, fails,
  returns too few results, or has not answered within a short delay; the two result lists are
  then merged. When the first search finds fewer than two sources that are not social media
  (and, when a model wrote the query, whose title or snippet names one of the two to four key
  names it picked out), the server searches once more: with the model's Hindi keywords for an
  India-related claim, otherwise with "fact check" added. A claim in
  Devanagari is searched in Hindi (the Hindi keywords, or the claim as written) and, at the
  same time, in English (the written query, or a translation by the same quick model).
- **Published fact-checks:** Google's Fact Check Tools API (`claims:search`), up to 10
  matches, in parallel with the search.
- Duplicate articles are dropped, and each source gets a type from its domain using a fixed
  list. Social media sources are marked: they can show that a claim is circulating, but are
  never accepted as proof.

If nothing is retrieved and no media is attached, **no model is asked**. The result is
"Unverified" with an explanation of what the search and the fact-check lookup returned.

### 2. The model cascade

| Tier | Provider | Models, in order |
| --- | --- | --- |
| 1 | Google Gemini | gemini-3.8-flash, gemini-3.7-flash, gemini-3.6-flash, gemini-3.5-flash-lite |
| 2 | Groq | qwen/qwen3.8-27b, openai/gpt-oss-120b, openai/gpt-oss-20b |
| 3 | OpenRouter (free variants) | google/gemma-4-31b-it:free, google/gemma-4-26b-a4b-it:free, nvidia/nemotron-3-super-120b-a12b:free |

The server tries each model in turn and falls through to the next when a tier has no key, a
call fails, times out or is rate-limited. Each provider can be given several keys; a key or
model that answers 429, 5xx or times out is put on a cooldown and skipped. One verification
has a total budget of 120 seconds (`VERIFY_BUDGET_MS`). The report names the tier, model and
key slot that answered. `FORCE_TIER=2` or `3` skips the earlier tiers, for testing.

### 3. Evidence rules

The model is given the retrieved sources as a numbered list and told that:

- these are its only sources, and its own memory is not one;
- every factual sentence must end with the number of the source that supports it, like [2];
- no evidence is not the same as false: "Contradicted" needs a source that addresses the core
  of the claim, otherwise the verdict is "Unverified";
- a social media post can never be the basis of a verdict.

The server enforces the last rule: a Supported, Contradicted, Misleading or Mixed verdict that
cites no source other than social media is **downgraded to Unverified**, and the report shows
the model's original answer and why it was changed.

In the report, `[n]` in the model's text links to source n. Each source is labelled as found
by search in this request, or added by the model on its own (its link was not opened or
checked).

### 4. Verdict labels

Supported, Contradicted, Misleading, Mixed, Unverified and **Opinion**. Opinion is used when
the main assertion is a value judgement, slogan or matter of taste. It is not rated true or
false: the model's scores are not shown for it, and no part of the text is flagged as false.
The checkable parts (that the statement exists, who made it and when) are still listed under
what is confirmed.

The model also returns its own percentages (claim support, evidence quality, source
independence, confidence). The report labels them as the model's estimates, not
measurements, and does not show a confidence beside an Opinion, an Unverified verdict or a
downgraded verdict.

### 5. Media checks

| Check | Uploaded file | Linked media |
| --- | --- | --- |
| SHA-256, size, type | Computed from the bytes | Not read |
| Image dimensions and EXIF (camera make and model, date taken, whether GPS is present; coordinates are never shown) | Read on the server | Not read |
| Video duration, frame rate, resolution, codec, audio track | ffprobe | From the post's API when it gives them |
| Sightengine AI-generated and deepfake scores | Images; videos as up to 4 sampled frames (ffmpeg) | Images (downloaded through the URL guard); videos as sampled frames |
| Resemble AI synthetic-voice score | Not sent | Media reachable by URL |
| Sent to the answering model | Gemini gets the file; OpenRouter's vision models get images; Groq gets no media | A social post's first image goes to Gemini and OpenRouter's vision models, scaled down to at most 1536 px on its longest side; Gemini gets one sampled frame of a linked video; Groq gets no media. The report says what the model was given |

Detector scores are shown as signals with their caveat, never as proof. Sightengine use is
capped per day (`SIGHTENGINE_DAILY_OPERATION_LIMIT`, default 500 operations); a check that
would pass the cap is skipped and shown as not checked. The app does not check C2PA content
credentials, perceptual hashes or error-level analysis.

### 6. The report

Verdict and the model's scores, the findings (confirmed, disputed, unknown), the submitted
text with any statements the model flagged, a pipeline overview of what went into the result,
media panel, atomic claims, published fact-checks, sources with their stance, and the
takeaway. Results can be copied as a summary, exported as schema.org ClaimReview JSON-LD or the
raw response, printed, or saved as a standalone HTML report. Results are saved in the
browser's local storage only.

## Setup

Requirements: Node.js (developed on Node 26) and npm. ffmpeg and ffprobe are optional:
without them, frames are not sampled from videos and video file details are not read.

```bash
npm install
cp .env.example .env    # then add at least one model key and one search key
npm run dev             # http://localhost:3000
```

Production build:

```bash
npm run build
npm start
```

`npm start` runs the built server (`dist/server.cjs`) with `NODE_ENV=production`, serving the
built app from `dist/`. The server listens on `0.0.0.0`, on the port in `PORT` (default 3000).

Checks:

```bash
npm run lint    # tsc --noEmit
npm test        # server and snippet tests (node:test via tsx)
```

## Configuration

Every variable is described in [`.env.example`](.env.example). Key variables accept several
keys separated by commas or newlines.

| Variable | Purpose |
| --- | --- |
| `GEMINI_API_KEYS` / `GEMINI_API_KEY` | Tier 1 |
| `GROQ_API_KEYS` / `GROQ_API_KEY` | Tier 2, and the quick model that writes search queries and translates Hindi claims |
| `OPENROUTER_API_KEYS` / `OPENROUTER_API_KEY` | Tier 3 |
| `TAVILY_API_KEYS` / `TAVILY_API_KEY` | Web search (tried first) |
| `SERPAPI_API_KEYS` / `SERPAPI_API_KEY` | Web search (fallback) |
| `GOOGLE_FACTCHECK_API_KEY` | Published fact-checks |
| `SIGHTENGINE_API_USER`, `SIGHTENGINE_API_SECRET` | AI-generated and deepfake scores |
| `SIGHTENGINE_MAX_VIDEO_FRAMES` | Frames sampled per video (default 4, at most 10) |
| `SIGHTENGINE_DAILY_OPERATION_LIMIT` | Sightengine operations allowed per UTC day (default 500) |
| `RESEMBLE_API_KEY` | Synthetic-voice score |
| `FFMPEG_PATH`, `FFPROBE_PATH` | Only when the tools are not on `PATH` |
| `UPLOAD_MAX_MB`, `FFMPEG_THREADS`, `VIDEO_FRAME_CONCURRENCY`, `HEIC_MAX_DECODE_MEGAPIXELS` | Memory settings for a small server (upload size, ffmpeg threads and processes, HEIC decoding); unset, nothing is limited |
| `GEMINI_CALL_TIMEOUT_MS`, `GEMINI_MEDIA_CALL_TIMEOUT_MS`, `GROQ_CALL_TIMEOUT_MS`, `OPENROUTER_CALL_TIMEOUT_MS` | Per-call timeouts |
| `OPENROUTER_MAX_OUTPUT_TOKENS` | Output cap for OpenRouter (default 4000) |
| `VERIFY_BUDGET_MS` | Time budget for one verification (default 120000) |
| `GEMINI_QUOTA_COOLDOWN_MS`, `RATE_LIMIT_COOLDOWN_MS`, `MODEL_OVERLOAD_COOLDOWN_MS` | How long a rate-limited or failing model is skipped |
| `GROQ_TPM_LIMIT`, `GROQ_MAX_OUTPUT_TOKENS` | Groq prompt and answer sizing for your plan |
| `SEARCH_SNIPPET_MAX_CHARS` | Longest snippet put into a prompt (default 500) |
| `FORCE_TIER` | Testing only: skip to tier 2 or 3 |
| `VERIFY_RATE_LIMIT_PER_MINUTE`, `VERIFY_RATE_LIMIT_PER_DAY`, `VERIFY_GLOBAL_LIMIT_PER_DAY` | Rate limits (defaults 3, 10, 25) |
| `VERIFY_RATE_LIMITS_DISABLED` | Turns the limits off; local development and evaluation only |
| `TRUST_PROXY` | Number of proxy hops in front of the app (3 on Render), so limits see the real client IP |
| `STREAM_PROXY_TIMEOUT_MS`, `STREAM_PROXY_MAX_BYTES` | Limits of the X media proxy |
| `MEDIA_PROXY_SECRET` | Secret that signs media-proxy links |

`GET /api/health` reports which providers have keys, whether ffmpeg and ffprobe were found,
and the model lists. It never reports keys, key counts or usage.

## Security

- **Rate limits** on `POST /api/verify`: 3 a minute and 10 a day per client IP, and 25 a day
  for the whole server (all configurable). Days are UTC days. A request is counted before its
  body is read, and a refused one gets HTTP 429 with `Retry-After`. Behind a proxy, set
  `TRUST_PROXY` to the number of addresses the proxies add to `X-Forwarded-For` (3 on Render;
  `/api/health` reports the count as `forwarded_for_entries`), or every visitor shares the
  proxy's IP. Addresses a client writes into the header itself are then ignored
  ([`server/trustProxy.ts`](server/trustProxy.ts)).
- **Private-network guard:** every user-supplied URL, and every redirect, goes through one
  fetch guard (`server/safeFetch.ts`): http and https on default ports only, and private,
  loopback, link-local, CGNAT, multicast and unspecified addresses refused for IPv4 and IPv6
  at connection time. ffmpeg reads linked videos through a local relay that uses the same
  guard, with its protocols and demuxers restricted.
- **Signed media links:** the media proxy (`/api/stream-proxy`, for X videos, which only play
  with an X Referer) serves only links the server put in a result, each signed with an HMAC of
  the URL and an expiry two hours ahead. It fetches only from X's media hosts, streams only
  media types, caps size and time, and refuses requests from other sites. Set
  `MEDIA_PROXY_SECRET`; without it a random secret is made at each start and older links stop
  working.
- **Uploads** are held in memory (one file, 25 MB unless `UPLOAD_MAX_MB` is lower) and
  checked by their first bytes. Videos, and images that need converting, are written to a
  private temporary directory that is deleted when the request ends; leftovers older than an
  hour are removed at start.
- **Keys** are redacted from logs and JSON responses.
- **Headers:** a Content-Security-Policy in production, `X-Content-Type-Options`,
  `Referrer-Policy`, and framing refused.

What is sent to each provider and what the server keeps is set out in the privacy policy at
`/privacy` ([`src/pages/PrivacyPolicy.tsx`](src/pages/PrivacyPolicy.tsx)).

## Evaluation

`eval/claims.json` holds 41 claims with known answers: a **core** set of 20 well-known claims
(regression check) and a **hard** set of 21 (wrong details, part-true claims, fake quotes,
outdated claims, recent 2026 events, claims with no evidence, URL inputs including an X post
that presents a complaint as a booking, a political slogan), in English, Hindi and Hinglish.

**How it is scored.** Each item lists the verdicts that count as correct (`expected`) and
those that would be harmful (`must_not`). A result passes when its verdict is in `expected`,
is a harmful error when it is in `must_not`, and is a miss otherwise. A response in which no
model answered counts as an error, never as a verdict. Also reported, outside the pass rate:
whether any returned source matches the item's `relevant_terms` (retrieval hit), the share of
sources that do, whether the takeaway is in the claim's script, the search query used, and what
media the answering model was sent (the uploaded file, a video frame or the post's image).

**How to run it.** It sends real requests and spends search, model and detector quota (about
16 seconds per item plus a 10-second gap; around 18 minutes for all 40).

```bash
VERIFY_RATE_LIMITS_DISABLED=true npm run dev > eval/results/server.log 2>&1   # in one terminal
npm run eval                                                                  # in another
npm run eval -- --only=t01,o01 --delay=5
npm run eval -- --compare=eval/results/<earlier run>.json
```

Results go to `eval/results/` (not committed): a JSON file per run and, when the server log
is captured as above, the log lines of each item.

**Latest full run** (15 October 2026, all 40 items):

| | Passed |
| --- | --- |
| All items | 39 of 40 (98%) |
| Core set | 19 of 20 |
| Hard set | 20 of 20 |
| Harmful errors | 0 |
| Errors and timeouts | 0 |
| Retrieval hit | 40 of 40 |

The one miss, n01, is a Hindi claim about an AIIMS study invented for the test: the expected
answer is Unverified (no source mentions the study), and the model answered Contradicted.
Average time per item was 16.4 s; the slowest took 67 s.

Which models answered: Gemini answered 36 items (gemini-3.5-flash-lite 26, gemini-3.7-flash
10) and Groq 4 (qwen/qwen3.8-27b 3, openai/gpt-oss-120b 1). gemini-3.8-flash and
gemini-3.6-flash answered none, and OpenRouter was not reached. A later run on 16 October
covered only three items, so it is not counted here.

## Known limitations

- Verdicts come from language models and can be wrong, even with sources. The model's
  percentages are its own estimates.
- The evidence is whatever the search returned for this request. Paywalled, very recent or
  non-English reporting may be missing, and a claim with no coverage is reported as
  Unverified.
- Snippets are scraped page text and can carry leftover page furniture; the report cleans
  them for display only.
- Detector scores (Sightengine, Resemble AI) are signals with known error rates, weaker on
  resized, re-shared or screenshotted media. Resemble AI is not run on uploaded files.
- Linked images and videos are not downloaded for file facts. Of a linked post's media, the
  answering model is given only the first image (by Gemini and OpenRouter's vision models)
  or one sampled frame of a video (by Gemini only); other links' images are not sent.
- Hindi is the only language other than English with its own handling (an English search and
  Hindi replies).
- With the default limits the whole server allows 25 verifications a day.
- History is kept only in the browser that ran the check; there are no accounts.
- Media-proxy links expire after two hours, so a video in an old saved result shows its
  thumbnail instead.

## Project layout

```
server.ts               Express server: unfurling, search, fact-checks, sensors, model cascade
server/                 URL guard, media relay, rate limits, key redaction, signed media links, tests
src/                    React app (Vite, Tailwind CSS)
  components/           Report, media panel, pipeline graph, sidebar, input bar, print and export
  pages/                Privacy policy and terms
  lib/                  API client, snippet cleaning, media facts, legal constants
eval/                   Evaluation claims and runner
public/                 Favicons
```
