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
this browser, and which services the server has keys for, as reported by `GET /api/engine`.

## How verification works

### 1. Evidence

- **Search query:** for a linked social post (X, Reddit, TikTok, YouTube), and for a typed
  claim that is long or carries hashtags, @handles, "BREAKING" or emoji, a quick model writes
  the query: the people and organisations named, spelled correctly (a hashtag gives the
  spelling), the core event, and the month and year of the post. Alert words, emoji and the
  posting account's name are left out, unless the post is the author's own statement. The
  query writer is Groq's gpt-oss-120b, then gpt-oss-20b if that fails, or Gemini's lite model
  when no Groq key is usable, with an 8-second limit per attempt (Gemini is sent its 10-second
  minimum deadline and the wait is ended here after 8); when they fail, the query is
  built from the text as before (for a
  post: its author, first full sentence, and month and year). The same call says whether the
  claim is India-related (Indian people, places, organisations, government bodies, parties or
  events; yes when unsure) and gives Hindi keywords: the anchors in Devanagari, two or three
  topic nouns and the month, with no verbs or outcome words such as "arrested" (any that come
  back are removed). For a post, the model is also given the author's profile bio and location
  when the unfurl API returns them. When a name could mean different well-known places, people
  or organisations ("Georgia": the US state or the country), it picks one from the post's other
  clues; when they leave it open, it writes a second query for the other reading, and both are
  searched at the same time. Most posts checked here come from India, so when a name could
  mean a place or organisation in India and one elsewhere ("Hyderabad": Telangana or Sindh) and
  nothing in the post settles it, the name is marked ambiguous and each reading gets a query
  with the anchor that pins it down (its city or state). In Hindi queries, organisation and
  brand names stay in English letters.
- **Visual notes:** for a social post with an image or a video, Gemini's lite model
  (gemini-3.5-flash-lite, 10-second limit, the shortest deadline Gemini accepts) is first shown the post's image or up to four
  frames cut from the video and lists only what is visible, in separate fields: a document's
  subject line or a screenshot's headline, the people and organisations named, the dates, the
  kind of place, up to five other pieces of readable text (signs, captions, letterheads), all
  copied exactly as written, and notable objects. The query writer gets the subject line and
  the names first. When Gemini writes no notes (an error, a timeout, a cooldown), the same
  images and instruction go to OpenRouter's free Gemma 4 models (gemma-4-31b-it, then
  gemma-4-26b-a4b-it) within the same time limit, and the report names the model and why
  Gemini wrote none. Groq's vision model is not used: it takes 3 images at most, at 2,048
  tokens each, more than the free plan's 8,000 tokens a minute leave beside the answer.
  The query writer gets the notes as clues for anchors and for choosing between readings of a
  name, never as facts about what happened. The model is told not to copy phone numbers, email
  addresses, street addresses, ID or account numbers or number plates, and the server removes
  email addresses and runs of six or more digits (dates kept) before the notes are logged,
  sent, saved or shown (`server/noteRedact.ts`); at most 10 text entries of 100 characters. The media checks start before the search so the
  same image or frames are used; the search waits at most 12 seconds for them. When the call
  fails, the query is written without notes. The result page shows the notes under "What the
  search step was told about the media".
- **Relevance check:** the same call gives two short lists. *Anchors* are the names that pin
  the claim down (places, organisations, people), each in English and as Hindi news writes it,
  flagged when the name is ambiguous (a common surname, a name shared by a town and a company).
  *Event words* say what happened, as actions or objects, in both scripts, neutral words
  included; event words that are also anchors, or words for people and roles (student,
  police, छात्र), are dropped in code. A search result is relevant when its title or snippet has an event word and either
  an unambiguous anchor or two different ambiguous anchors (two spellings of one anchor count
  once); without event words the anchors alone decide. Words are matched whole, without case,
  after NFC normalization ([`server/relevance.ts`](server/relevance.ts)). Without anchors, only
  the source type is checked.
- **Web search:** Tavily first. SerpAPI is also called when Tavily has no key, fails,
  returns too few results, or has not answered within a short delay; the two result lists are
  then merged. When the first search finds fewer than two sources that are not social media
  (and, when a model wrote the query, that pass the relevance check), the server searches once
  more. For a social post that is a Tavily news
  search (`topic: "news"`) limited to articles dated from five days before the post to two days
  after it. When there are still too few, or for any other claim, the next search uses the
  model's Hindi neutral query (or its Hindi keywords) for an India-related claim, otherwise the
  query with "fact check" added. The news and Hindi searches use *neutral queries*, which the
  query writer also gives in English and Hindi: the anchors plus neutral words for what
  happened, without the claimed outcome (shot, arrested, dead, गोलीबारी, फायरिंग) and without month or year words
  (any that come back are removed). The first query is unchanged.
- **Mainstream fallback:** when, after those searches, no kept result is a fact-checker, an
  official source or news, the Tavily news search runs with the neutral query (for a typed
  claim without a written query, the claim itself), unless it has already run: the news search
  runs at most once per request. It only adds: at most 2 of its results (fact-checkers,
  official sources or news, those passing the relevance check first, then by search score)
  go on top of the sources the other searches kept, up to 8 in all, and never take one of
  their slots. Its window is the days around the post, else the date the
  claim names (a day: a week on each side; a month: that month plus a week; a year: that
  year), else the last 12 months (`time_range: "year"`).
  ([`server/newsWindow.ts`](server/newsWindow.ts)) A claim in
  Devanagari is searched in Hindi (the Hindi keywords, or the claim as written) and, at the
  same time, in English (the written query, or a translation by the same quick model).
- **Published fact-checks:** Google's Fact Check Tools API (`claims:search`), up to 10
  matches, in parallel with the search.
- Duplicate articles are dropped, and each source gets a type from its domain using a fixed
  list ([`server/sourceType.ts`](server/sourceType.ts)). A fact-check desk under a news site's
  path (reuters.com/fact-check, apnews.com/hub/ap-fact-check) counts as a fact-checker; the
  rest of that site is news. "Official" is government, courts, police, parliaments, bodies such as the UN or WHO,
  and sports governing bodies (FIFA, the IOC); sports and business outlets are news;
  academic domains (.edu, .ac.in) are "other". A result of the Tavily news search whose domain
  is on no list counts as news. Social media sources are marked: they can show that a claim is circulating, but are
  never accepted as proof. Search results are numbered and given to the model in this order:
  results that pass the relevance check, then results that fail it from the first search,
  then results that fail it from the extra searches; within each group by type (fact-checkers,
  official, news, other, social media), then best search score. Without a relevance check it is
  type, then score. The list is cut to the source limit only after this ordering, so an extra
  search cannot push out an on-topic first-search result. The Fact Check API's matches follow
  ([`server/sourceOrder.ts`](server/sourceOrder.ts)).

If nothing is retrieved and no media is attached, **no model is asked**. The result is
"Unverified" with an explanation of what the search and the fact-check lookup returned.

### 2. The model cascade

| Tier | Provider | Models, in order |
| --- | --- | --- |
| 1 | Google Gemini | gemini-3.8-flash, gemini-3.7-flash, gemini-3.6-flash, gemini-3.5-flash-lite |
| 2 | Groq | qwen/qwen3.8-27b, openai/gpt-oss-120b, openai/gpt-oss-20b |
| 3 | OpenRouter (free variants) | google/gemma-4-31b-it:free, google/gemma-4-26b-a4b-it:free, nvidia/nemotron-3-super-120b-a12b:free |

The server tries each model in turn and falls through to the next when a tier has no key, a
call fails, times out or is rate-limited. Each provider has one key; a model that answers 429,
5xx or times out is put on a cooldown and skipped, and the next model is tried. Gemini gets
one retry after a 5xx other than 504; a 504 or a timeout (25 seconds per attempt, 40 with an
uploaded file) is not retried, and the model's cooldown doubles each time in a row (60 s,
120 s, ...). A Gemini 429 is read for the quota it names: a per-minute limit skips the model
for a minute, and a per-day limit for an hour before it is tried again, while the next model
answers (Google's retry delay for a daily quota can be many hours). One
verification has a total budget of 120 seconds (`VERIFY_BUDGET_MS`); a Gemini model is not
tried with less than 10 seconds of it left, since Gemini refuses a shorter deadline. The report names the tier
and model that answered. `FORCE_TIER=2` or `3` skips the earlier tiers, for testing.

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
| Sightengine AI-generated and deepfake scores | Images; videos as 2 sampled frames (ffmpeg) | Images (downloaded through the URL guard); videos as 2 sampled frames |
| Resemble AI synthetic-voice score | Not sent | Media reachable by URL |
| Sent to the answering model | Gemini gets the file; OpenRouter's vision models get images; Groq gets no media | A social post's first image goes to Gemini and OpenRouter's vision models, scaled down to at most 1536 px on its longest side; Gemini gets up to four frames sampled across a linked video; Groq gets no media. The report says what the model was given |

Detector scores are shown as signals with their caveat, never as proof. Sightengine's free
plan allows 2,000 operations a month and 500 a day; a check costs 10 per image and, at 2
frames, 20 per video. The server keeps no count of its own, since other servers on the same
account spend from the same allowance: when Sightengine answers that a limit is reached, the
report shows "Sightengine's free limit is used up" in place of the scores and Sightengine is
not called again for an hour. `SIGHTENGINE_DISABLED=true` turns it off on a server. The app does not check C2PA content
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

Every variable is described in [`.env.example`](.env.example). Give **one key per provider**:
Groq's and OpenRouter's terms forbid using several accounts to get around their limits,
Google's API terms forbid circumventing limits, and Tavily's terms give one account per
customer. Both variable names work (`GEMINI_API_KEYS` or `GEMINI_API_KEY`); if one holds
several keys separated by commas, only the first is used and a warning naming the variable
is logged at startup.

| Variable | Purpose |
| --- | --- |
| `GEMINI_API_KEYS` / `GEMINI_API_KEY` | Tier 1 |
| `GROQ_API_KEYS` / `GROQ_API_KEY` | Tier 2, and the quick model that writes search queries and translates Hindi claims |
| `OPENROUTER_API_KEYS` / `OPENROUTER_API_KEY` | Tier 3 |
| `TAVILY_API_KEYS` / `TAVILY_API_KEY` | Web search (tried first) |
| `SERPAPI_API_KEYS` / `SERPAPI_API_KEY` | Web search (fallback) |
| `GOOGLE_FACTCHECK_API_KEY` | Published fact-checks |
| `SIGHTENGINE_API_USER`, `SIGHTENGINE_API_SECRET` | AI-generated and deepfake scores |
| `SIGHTENGINE_MAX_VIDEO_FRAMES` | Frames of a video sent to Sightengine (default 2, at most 10) |
| `SIGHTENGINE_DISABLED` | `true` sends nothing to Sightengine, keys or not (evaluation and local servers) |
| `RESEMBLE_API_KEY` | Synthetic-voice score |
| `FFMPEG_PATH`, `FFPROBE_PATH` | Only when the tools are not on `PATH` |
| `UPLOAD_MAX_MB`, `FFMPEG_THREADS`, `VIDEO_FRAME_CONCURRENCY`, `HEIC_MAX_DECODE_MEGAPIXELS` | Memory settings for a small server (upload size, ffmpeg threads and processes, HEIC decoding); unset, ffmpeg uses one thread and HEIC images are not decoded, and the other two are not limited. `FFMPEG_THREADS=0` leaves the threads to ffmpeg and `HEIC_MAX_DECODE_MEGAPIXELS=any` lifts the HEIC limit, for a larger server. A value that cannot be read keeps the default and is reported in the log |
| `CLAIM_FRAME_LIMIT` | Frames cut, and the screen read, at this many of a video's most important claims (default 5, at most 15; 0 cuts none) |
| `GEMINI_CALL_TIMEOUT_MS`, `GEMINI_MEDIA_CALL_TIMEOUT_MS`, `GROQ_CALL_TIMEOUT_MS`, `OPENROUTER_CALL_TIMEOUT_MS` | Per-call timeouts (defaults 25000, 40000, 30000, 45000), each enforced by the server's own timer |
| `VISUAL_NOTES_TIMEOUT_MS` | The visual notes' Gemini call, before the time each claim frame adds (default 15000) |
| `GEMINI_LITE_RESERVE_MS` | Time of the Gemini tier kept for gemini-3.5-flash-lite (default 25000); the models before it get the rest |
| `GEMINI_JSON_SCHEMA_MODELS` | Gemini models given the verdict JSON schema (comma-separated; empty for none) |
| `LOG_MODEL_PROMPTS` | Testing switch: log each answering prompt, sources included |
| `OPENROUTER_MAX_OUTPUT_TOKENS` | Output cap for OpenRouter (default 4000) |
| `VERIFY_BUDGET_MS` | Time budget for one verification (default 120000) |
| `CHECK_DEADLINE_MS` | Overall deadline for one check (default 145000): past it the check answers "This check took too long; please try again." with no verdict, and what is still running is cancelled |
| `SPEECH_STAGE_BUDGET_MS` | Hard limit for the speech and screen check of a video, linked or uploaded (default 25000); when it runs out the verification goes on without it |
| `TAVILY_VIDEO_SEARCH_MONTHLY_LIMIT` | A video's extra Tavily searches are skipped once this month's Tavily searches reach this number (default 800) |
| `TAVILY_PLAN_MONTHLY_CREDITS` | Tavily searches the plan allows a month (unset: what Tavily's usage endpoint reports, else 1000); at it, searches go to SerpAPI |
| `LENS_MONTHLY_LIMIT` | Google Lens searches (SerpAPI's google_lens engine) of X post images this UTC month, at most (default 100), so SerpAPI's web-search fallback keeps the rest of the plan |
| `EXTRA_SEARCH_MIN_RELEVANT` | The news, second and mainstream-fallback searches run only below this many relevant non-social sources, or for a recent claim with no fact-checker source (default 3) |
| `EVAL_TAPES_ENABLED` | Lets `npm run eval -- --record` save each item's search, fact-check and page-read answers, and `--replay=<results file>` run on them with no search calls (local evaluation only) |
| `GEMINI_QUOTA_COOLDOWN_MS`, `GEMINI_MINUTE_QUOTA_COOLDOWN_MS`, `GEMINI_DAY_QUOTA_RETRY_MS`, `RATE_LIMIT_COOLDOWN_MS`, `MODEL_OVERLOAD_COOLDOWN_MS`, `GEMINI_TIMEOUT_COOLDOWN_MS` | How long a rate-limited, failing or timed-out model is skipped |
| `GROQ_TPM_LIMIT`, `GROQ_PROMPT_BUDGET_TOKENS`, `GROQ_MIN_OUTPUT_TOKENS`, `GROQ_OUTPUT_CAP_TOKENS` | Groq prompt and answer sizing for your plan: prompt and output stay within the budget less 10%, and each answer gets what is left after its prompt, at most the cap |
| `SEARCH_SNIPPET_MAX_CHARS` | Longest snippet put into a prompt (default 500) |
| `FORCE_TIER` | Testing only: skip to tier 2 or 3 |
| `VERIFY_RATE_LIMIT_PER_MINUTE`, `VERIFY_RATE_LIMIT_PER_DAY`, `VERIFY_GLOBAL_LIMIT_PER_DAY` | Rate limits (defaults 3, 10, 25) |
| `VERIFY_RATE_LIMITS_DISABLED` | Turns the limits off; local development and evaluation only |
| `TRUST_PROXY` | Number of proxy hops in front of the app (3 on Render), so limits see the real client IP |
| `ACCESS_USER`, `ACCESS_PASSWORD` | Access password for a test deployment (HTTP Basic Auth on everything but `/api/health`); off when unset |
| `STREAM_PROXY_DISABLED` | Turns the X media proxy off, to save bandwidth; results show the thumbnail and a link to the post |
| `STREAM_PROXY_TIMEOUT_MS`, `STREAM_PROXY_MAX_BYTES` | Limits of the X media proxy |
| `MEDIA_PROXY_SECRET` | Secret that signs media-proxy links |

`GET /api/health` returns `{"status": "online"}` and nothing else, for the host's health check
and uptime monitors. It is the one route served without the access password.
`GET /api/engine` is what the page's server status and Engine tab read: whether each provider,
the Fact Check API, Sightengine and Resemble AI have keys, whether ffmpeg and ffprobe were
found, and the `FORCE_TIER` switch. It never reports model lists, keys, key counts, usage or
addresses, and it asks for the access password when that is on. The service log says at
startup whether the access password and the video proxy are on and what the upload limit is,
and logs how many addresses `X-Forwarded-For` held the first time each count is seen.

## Deploy on Render

A first, password-protected test deployment on Render's free plan: one Docker web service in
Singapore on a free `onrender.com` address. Render builds the [`Dockerfile`](Dockerfile),
which builds the app inside the image, installs production dependencies only, adds ffmpeg
and runs the server as a non-root user. Nothing from `.env` goes into the image: keys and
settings are set as environment variables on Render.

### What the free plan means for this app

- **Memory, 512 MB.** Measured in this image under a 512 MB limit, with every Gemini attempt
  failing (the worst case), a 48 MP HEIC upload and a 25 MB 4K video each got the container
  killed. With the four memory settings in the checklist below, the heaviest case measured, a
  10 MB 4K video with four failed Gemini attempts, peaked at 366 MB with a full CPU and 287 MB
  at Render's CPU share; a 12 MP HEIC peaked at 166 MB and an X post with a photo at 80 MB.
  The cost: uploads over 10 MB are refused, and HEIC images are not scored by Sightengine
  (the models are still sent the file).
- **CPU, a tenth of one.** Media work is slow. The 10 MB 4K video took 94 to 133 seconds,
  and ffmpeg could not cut its frames in the 6 seconds it is given, so Sightengine reported
  the video as not checked. Videos with frequent keyframes, as most phone videos have, cut
  faster than that test file. The health check kept answering during that request (slowest
  4.5 s; Render allows 5).
- **Outbound bandwidth, 5 GB a month.** Render counts responses to browsers and the requests
  the server sends out, model APIs included. An uploaded file goes to Gemini base64-encoded
  (a third larger) on every attempt, and an upload of up to 15 MB comes back in the result as
  its preview, so a 10 MB video costs about 27 MB when the first model answers. The X video
  proxy is switched off, since one proxied video can be tens of MB. Without a payment method
  on file, Render spins the workspace's services down for the rest of the month when the
  allowance runs out.
- **Spin-down and restarts.** The service stops after 15 minutes without traffic and takes up
  to a minute to start again, and Render may restart it at any time. The filesystem does not
  survive a restart, so the server-wide daily count of verifications in `.data/` starts again
  at zero, as do the per-IP counts kept in memory.
  The daily caps hold for each run of the server, not for each day; the access password is
  what keeps others out.
- **Logs** are kept for 7 days on the Hobby workspace.

### Steps

1. Push the repository to GitHub, GitLab or Bitbucket.
2. In the Render Dashboard, choose **New → Web Service**, connect the repository and pick the
   branch.
3. **Language:** Docker. Render uses the `Dockerfile` at the root; leave the Docker command
   empty (the image starts the server itself).
4. **Region:** Singapore. **Instance type:** Free. The service name becomes
   `<name>.onrender.com`.
5. **Environment variables:** add the ones in the checklist below. Make the secrets locally,
   for example `openssl rand -base64 24` for `ACCESS_PASSWORD` and `openssl rand -hex 32` for
   `MEDIA_PROXY_SECRET`.
6. **Advanced → Health Check Path:** `/api/health`, the one path served without the password.
7. Create the service and wait for the build and the first deploy.
8. Check the deployment:
   - `https://<name>.onrender.com/api/health` shows `{"status":"online"}`.
   - `https://<name>.onrender.com/` asks for the user name and password, and once signed in,
     the sidebar's Engine tab shows the providers you gave keys as configured.
   - The service log shows `trust proxy: 3`, `Access password is on`,
     `The media proxy is off` and a `[Media]` line with the upload limit (10 MB) and the
     memory settings.
   - After you open the site, the log shows `X-Forwarded-For held 3 address(es)`. If it
     shows another number for your own visit, set `TRUST_PROXY` to that number (see below).
9. Optional: check that a forged `X-Forwarded-For` does not get around the limits. Send four
   empty requests within a minute (they count towards the per-IP and server-wide limits but
   call no API):

   ```bash
   for i in 1 2 3; do curl -s -o /dev/null -w "%{http_code}\n" -u "USER:PASSWORD" -X POST https://<name>.onrender.com/api/verify; done
   curl -s -o /dev/null -w "%{http_code}\n" -u "USER:PASSWORD" -H "X-Forwarded-For: 203.0.113.7" -X POST https://<name>.onrender.com/api/verify
   ```

   The first three answer 400 (nothing to verify) and the fourth 429. A 400 from the fourth
   means the forged address was used: check `TRUST_PROXY`.

### Environment variables to set on Render

Names only; the values go in Render's environment settings.

| Variable | Set it? | What it is for |
| --- | --- | --- |
| `ACCESS_USER` | Yes | User name for the access password (HTTP Basic Auth) |
| `ACCESS_PASSWORD` | Yes | The access password, long and random. Set both or neither: one alone stops the server at start |
| `TRUST_PROXY` | Yes, `3` | Proxy hops in front of the app, so the rate limits see each client's address (next section) |
| `STREAM_PROXY_DISABLED` | Yes, `true` | Turns the X video proxy off; results show the thumbnail and a link to the post |
| `UPLOAD_MAX_MB` | Yes, `10` | Largest upload, in MB (memory) |
| `FFMPEG_THREADS` | `1`, the default; setting it makes it explicit | Decoder threads per ffmpeg process (memory). `0` or a value that is not a whole number gives "ffmpeg's choice" in older builds |
| `VIDEO_FRAME_CONCURRENCY` | Yes, `1` | Video frames cut at the same time (memory) |
| `HEIC_MAX_DECODE_MEGAPIXELS` | `0`, the default; setting it makes it explicit | Largest HEIC decoded for Sightengine; 0 decodes none (memory). Older builds read an unset or unreadable value (such as `"0"` with quotes) as "any size" |
| `MEDIA_PROXY_SECRET` | Optional while the proxy is off | Signs media-proxy links. Needed once the proxy is turned on, or links break at every restart |
| `NODE_ENV` | Optional | The image already sets `production`. If you add it, it must be `production`: any other value makes the server load Vite, which the image does not have |
| `VERIFY_RATE_LIMIT_PER_MINUTE` | Optional | Verifications a minute per client IP (default 3) |
| `VERIFY_RATE_LIMIT_PER_DAY` | Optional | Verifications a day per client IP (default 10) |
| `VERIFY_GLOBAL_LIMIT_PER_DAY` | Optional | Verifications a day for the whole server (default 25) |
| `GEMINI_API_KEYS` or `GEMINI_API_KEY` | At least one model key | Tier 1, and the only model sent videos |
| `GROQ_API_KEYS` or `GROQ_API_KEY` | Optional | Tier 2, and the quick model that writes search queries |
| `OPENROUTER_API_KEYS` or `OPENROUTER_API_KEY` | Optional | Tier 3 |
| `TAVILY_API_KEYS` or `TAVILY_API_KEY` | At least one search key | Web search |
| `SERPAPI_API_KEYS` or `SERPAPI_API_KEY` | Optional | Web search fallback |
| `GOOGLE_FACTCHECK_API_KEY` | Optional | Published fact-checks |
| `SIGHTENGINE_API_USER`, `SIGHTENGINE_API_SECRET` | Optional | AI-generated and deepfake scores |
| `RESEMBLE_API_KEY` | Optional | Synthetic-voice score |

Do not set `PORT` (Render sets it, 10000 by default, and the server listens on it),
`VERIFY_RATE_LIMITS_DISABLED` or `FORCE_TIER` (local testing only), or `FFMPEG_PATH` and
`FFPROBE_PATH` (the image has both tools on `PATH`). The other settings in
[`.env.example`](.env.example) keep their defaults when unset.

### The client's address behind Render's proxy (`TRUST_PROXY`)

Render's own guidance is that every request passes through Cloudflare and Render's load
balancers and that the client's address is in `X-Forwarded-For`
([How Render handles DDoS attacks](https://render.com/articles/how-render-handles-ddos-attacks)).
It does not document the header's layout. Published measurements
([johnbeynon/header-test](https://github.com/johnbeynon/header-test),
[arcjet/arcjet-js#3899](https://github.com/arcjet/arcjet-js/issues/3899)) show that Render
appends to the header rather than replacing it: the app receives
`<whatever the client sent>, <client>, <Cloudflare edge>, <Render 10.x address>` from a local
proxy. `TRUST_PROXY=3` makes the limits use `<client>`, and addresses a client writes into the
header itself stay to the left, where they are ignored. `TRUST_PROXY=true` would take the
leftmost entry, which the client writes. [`server/trustProxy.test.ts`](server/trustProxy.test.ts)
runs the rate limiter behind such chains, forged entries included, and the service log says
how many entries requests carried, which is how to confirm the value after a deploy.

**With your own Cloudflare in front later.** When a custom domain is proxied through your own
Cloudflare zone (orange cloud), each request passes through Cloudflare twice. Cloudflare does
not document whether the second pass adds an address, so measure it:

1. Set the domain up as in Render's [Cloudflare guide](https://render.com/docs/configure-cloudflare-dns),
   then switch its records to Proxied.
2. Open `https://<your domain>/` and read the service log: `X-Forwarded-For held 3
   address(es)` means no change. (Each count is logged once, so a new 4 stands out.)
3. If it shows 4, first turn the `onrender.com` address off (service **Settings → Custom
   Domains → Render Subdomain: Disabled**; it then answers 404), then set `TRUST_PROXY=4`.
   While the `onrender.com` address still works, requests that use it arrive with three
   entries, and with `TRUST_PROXY=4` a client could choose its own address there.
4. Repeat the check in step 9 above on the custom domain.

## Security

- **Rate limits** on `POST /api/verify`: 3 a minute and 10 a day per client IP, and 25 a day
  for the whole server (all configurable). Days are UTC days. A request is counted before its
  body is read, and a refused one gets HTTP 429 with `Retry-After`. Behind a proxy, set
  `TRUST_PROXY` to the number of addresses the proxies add to `X-Forwarded-For` (3 on Render;
  the service log reports the count), or every visitor shares the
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
  working. `STREAM_PROXY_DISABLED=true` turns the proxy off.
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
VERIFY_RATE_LIMITS_DISABLED=true SIGHTENGINE_DISABLED=true PORT=3917 npm run dev > eval/results/server.log 2>&1   # in one terminal
EVAL_PORT=3917 npm run eval                                                             # in another
EVAL_PORT=3917 npm run eval -- --only=t01,o01 --delay=5
EVAL_PORT=3917 npm run eval -- --compare=latest
```

The evaluation server runs on its own port (3917 above; the runner uses `EVAL_PORT`, 3000 when
unset), so no other program on a common port answers its requests. Before each item the runner
checks that `GET /api/health` returns exactly `{"status":"online"}` from this server (which
names itself in an `X-Served-By` header). An item answered by another program is marked
"wrong server", retried once, and left out of the pass rates.

The evaluation server runs without Sightengine, so a run does not spend the allowance the live
site shares. The runner stops before sending anything when the server says Sightengine is on;
to include it on purpose, start the server without `SIGHTENGINE_DISABLED` and add
`--sightengine`.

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
  or up to four frames sampled across a video (by Gemini only); other links' images are not sent.
- Hindi is the only language other than English with its own handling (an English search and
  Hindi replies).
- With the default limits the whole server allows 25 verifications a day.
- History is kept only in the browser that ran the check; there are no accounts.
- Media-proxy links expire after two hours, so a video in an old saved result shows its
  thumbnail instead; with the proxy off (`STREAM_PROXY_DISABLED`), every X video does.

## Project layout

```
server.ts               Express server: unfurling, search, fact-checks, sensors, model cascade
server/                 URL guard, media relay, rate limits, client IP, access password, key redaction,
                        signed media links, tests
src/                    React app (Vite, Tailwind CSS)
  components/           Report, media panel, pipeline graph, sidebar, input bar, print and export
  pages/                Privacy policy and terms
  lib/                  API client, snippet cleaning, media facts, legal constants
eval/                   Evaluation claims and runner
public/                 Favicons
Dockerfile              Production image (Node.js LTS on Debian slim, ffmpeg, non-root)
```
