# Truth Weaver

![A link to an X post is typed into Truth Weaver and checked. After a cut over the wait, the Quick answer shows Unverified: the FAA ground stop happened, but the video is not shown to be from it. The post's author is blurred.](docs/demo.gif)

*A replayed check of an X post from the evaluation set, with its searches played back from a
saved tape. The wait is cut and the post's author is blurred.*

A fact-checking workbench that rates a claim only against evidence it found for that request,
and whose server overrules the language model when that evidence does not carry the verdict.

<!-- Every number in this file names its source in a footnote. Evaluation results per item
are in eval/RESULTS.md. -->

## Demo video

[![Watch the demo](docs/demo-thumb.png)](https://youtu.be/orNtcWsDtJg)

## What it does

Truth Weaver takes a typed claim (English, Hindi or Hinglish), a link (a news page, or a post on
X, YouTube, TikTok or Reddit) or an uploaded image, video or audio file. It reads the post or
page, searches the web and published fact-checks, and asks a language model to rate the claim
using only the numbered sources it was given. The server then checks that answer against a set
of evidence rules, and shows the verdict with every source, the model's original answer when a
rule changed it, and what could not be checked. It is a research aid: results are automated and
can be wrong.

![A text claim rated Misleading, with what is true and what is not, each with its source numbers](docs/text-claim-verdict.png)

*A replayed check of a text claim from the evaluation set (1 of 3 screenshots, light mode).*

## How a check works

```mermaid
flowchart TD
    IN["Claim, link or uploaded file"] --> UF["Unfurl: read the post or page<br/>(X, YouTube, TikTok, Reddit, news pages)"]
    UF --> MN["Media notes: what the image or video frames show<br/>(Gemini flash-lite, else Gemma on OpenRouter)"]
    UF --> TR["Transcript: speech in an X video or an uploaded file<br/>(Whisper on Groq)"]
    UF --> QW["Query writer: names, event, date"]
    MN --> QW
    TR --> QW
    QW --> SE["Search: Tavily, then SerpAPI<br/>Google Fact Check Tools, Google Lens"]
    SE --> CA{"Model cascade"}
    CA -->|"1"| GE["Gemini"]
    CA -->|"2, when Gemini fails"| GR["Groq"]
    CA -->|"3, when Groq fails"| OR["OpenRouter"]
    GE --> RU["Server evidence rules"]
    GR --> BC["Backup quote check"] --> RU
    OR --> BC
    RU --> RE["Report: verdict, original answer if changed,<br/>sources, what was not checked"]
```

1. **Unfurl.** X posts are read through FxTwitter and similar public readers, YouTube and TikTok
   through oEmbed, Reddit through its public JSON (or oEmbed when that is refused), and other
   pages by fetching them. What is read is the content being checked, never a source.
2. **Media notes and transcript.** A fast model lists only what is visible in the post's image or
   in frames cut from its video: names, dates, readable text. Speech of up to 5 minutes is
   transcribed, in an uploaded file or a linked video the server downloads (an X post's, for
   example).[^speech] The notes help write the search query and
   are never treated as facts about what happened.
3. **Search.** A query writer names the people, places and event in the post. A misspelled
   name is searched in its correct spelling; the claim shown keeps the original. Tavily runs first,
   SerpAPI when Tavily fails or finds too little, and Google's Fact Check Tools in parallel. A
   result counts as relevant only when its title or snippet names the claim's anchors and an
   event word ([`server/relevance.ts`](server/relevance.ts)). For a copied X or Reddit post, or a
   typed claim, of 12 or more words, one more search looks for its most distinctive 8-15 word
   phrase in quotes, with Tavily's exact match, to find pages that quote the post word for word
   ([`server/exactPhrase.ts`](server/exactPhrase.ts)). When nothing is retrieved and no
   media is attached, no model is asked and the result is Unverified.
4. **Model cascade.** Each model is tried in turn; one that answers 429, 5xx or times out is
   cooled down and the next is tried.[^cascade]

   As of December 2026; model names change often.

   | Tier | Provider | Models, in order | Per-call limit |
   | --- | --- | --- | --- |
   | 1 | Google Gemini | gemini-3.8-flash, gemini-3.7-flash, gemini-3.6-flash, gemini-3.5-flash-lite | 25 s, 40 s with media |
   | 2 | Groq | qwen/qwen3.8-27b, openai/gpt-oss-120b, openai/gpt-oss-20b | 30 s |
   | 3 | OpenRouter (free) | google/gemma-4-31b-it:free, google/gemma-4-26b-a4b-it:free | 45 s |

   gemini-3.8-flash is tried first but skipped for longer when it fails: for 30 minutes after a
   503 (not retried) or a timeout, and until the quota resets at midnight Pacific after a
   per-day 429. In the saved logs of 7 to 20 December 2026 it answered none of its 27 calls.

5. **Evidence rules.** The server checks the answer (next section) and may change the verdict.
6. **Report.** The verdict, the parts of the claim that are true and those that are false or
   unproven, each source with its type, where it was found and the stance the model gave it,
   published fact-checks, and the model's own scores, labelled as estimates. Results are saved
   in the browser only.

### Know more and Ask about this claim (optional)

Both are off unless `KNOW_MORE_ENABLED=true` (see [`.env.example`](.env.example)), and neither
changes the verdict.

- **Know more.** A report whose answer cites sources shows a "Load background points" button.
  The server keeps the check's claim and numbered sources in memory for an hour. One
  gemini-3.5-flash-lite call (`POST /api/know-more`, no backup model) returns 3 to 5 points of
  background, each with a word-for-word quote from one source. A point is dropped when its quote
  is not in that source, or when a number, date or capitalised name in the point is not in its
  quote ([`server/knowMore.ts`](server/knowMore.ts)).
- **Ask about this claim.** Under the loaded points, a box takes a question of up to 300
  characters (`POST /api/know-more/ask`). The answer is 1 to 4 statements, each with a source
  number and a quote, checked the same way. The model marks each one as answering the question
  or only related to it (to a "why" question, one whose quote gives no reason is always
  related); related ones are shown apart, and with no direct one the answer says so first. If
  none holds up, the answer says the sources don't answer the question. A question off the
  claim's topic, or one asking to change the verdict, is refused. Each check takes up to 5
  questions, counting only those the model answered or refused
  ([`server/knowMoreAsk.ts`](server/knowMoreAsk.ts)).
- **Full-page passages.** When a question is asked, and only then, the server reads the pages of
  up to 3 of the check's sources, those sharing the most words with the question. The model gets
  up to 4,000 characters of each: the opening and the passages with the question's words. A page
  that fails to load or is for subscribers leaves its source with the short excerpt
  ([`server/askPages.ts`](server/askPages.ts)).
- **Questions in Hindi or Hinglish.** A question in another language than the sources, romanised
  Hindi included, is first translated into theirs with one more short call. The passages are
  picked and the question is answered from the translation, which the page shows as
  "Searched as: ...". Quotes stay in the source's language. If the call fails, the question is
  answered as asked ([`server/askTranslate.ts`](server/askTranslate.ts)).
- **Near-miss quotes.** In points and answers only, a quote of 8 or more words that is at most 2
  words off one whole sentence of the text the model was given for its source is replaced by that
  sentence. It is dropped instead when a differing word is a number, a capitalised word, a date
  or one like "not" or "only" ([`server/quoteRepair.ts`](server/quoteRepair.ts)). The quote
  checks behind the verdict are unchanged and repair nothing.

Both have per-IP limits ([`server/rateLimit.ts`](server/rateLimit.ts)). The evaluation below
scores verdicts only and does not cover them; a small check of translated questions is in
[`eval/RESULTS.md`](eval/RESULTS.md#ask-about-this-claim-23-december-2026).

## Why the server checks the model

In evaluation runs the model often wrote a fluent, cited answer whose sources did not carry its
verdict. The five patterns below each came up in those runs, and each now has a rule in code
that runs after the model answers, on every tier. When a rule applies, the report shows the
model's original answer and the reason for the change.

**Real event, generated footage.** A post showed an AI-generated video of an event that did
happen. The search found news of the event, and the model rated the post Supported.
*Rule:* for a post that presents media as showing an event, Supported needs a source that ties
this media to the event (a fact-checker's page about the media, a source that quotes the post or
names its account, or an outlet's report of its own post). Otherwise the verdict is Unverified.
([`server/evidenceRule.ts`](server/evidenceRule.ts), `mediaTieBreach`;
[`server/outletPost.ts`](server/outletPost.ts))

**A fact-check of a different clip.** Fact-checkers often rate a clip that circulates under many
captions. The model found a fact-check of a similar video and used it to call the post false.
*Rule:* a fact-check of matching media can make the verdict Misleading or Contradicted only when
it names the post's address, ID or account; a Google Lens match never counts. Untied, it only
keeps the verdict from being Supported, and the report says the rated clip is not confirmed to
be this one. ([`server/mediaFactCheck.ts`](server/mediaFactCheck.ts), `sameClipRule`)

**Later news against an older page.** A page from an earlier year was rated Contradicted on the
strength of reports about a later event with the same name.
*Rule:* for a post or page dated 30 or more days before the check, a decisive verdict needs a
source it relied on, with that stance, dated within 30 days of it or naming its year. Otherwise
the verdict is Unverified.[^timematch] ([`server/timeMatch.ts`](server/timeMatch.ts))

**A backup model's quote that did not say it.** With Gemini unavailable, a backup model rated a
claim Supported and cited a source whose text did not state the claim.
*Rule:* a Groq or OpenRouter verdict of Supported, Contradicted or Misleading goes to a second
backup model, which splits each claim into parts (every name, number, place and condition a
part of its own) and quotes sources for each. Code checks that every quote is in its source word
for word and, for a Supported claim, that the parts that passed cover all of it. Anything else
makes that claim Unverified.
([`server/backupCheck.ts`](server/backupCheck.ts))

**A page cited as its own evidence.** When the input was an article, the search found the same
article, and the model cited it as confirmation of itself.
*Rule:* everything read from the submitted post or page goes to the model in a block marked as
the content being checked, with no source number, and a search result at the same address is
dropped before the sources are numbered.
([`server/checkedContent.ts`](server/checkedContent.ts))

Two older rules sit beside these: a decisive verdict must cite a numbered source that is not
social media, and an overall Supported needs every part of the claim Supported
([`server/evidenceRule.ts`](server/evidenceRule.ts)).

An official denial or a fact-check counts against a claim only when a source quotes it word for
word with a denial or rating word ([`server/backupCheck.ts`](server/backupCheck.ts)).

![The verdict banner reads Unverified, with a notice that the model's original answer was Supported and that sources confirm the event but none shows that this media is from it](docs/media-rule-verdict.png)

*The first rule on a replayed post with an AI-generated video: the model said Supported, the
server shows Unverified.*

## Evaluation

**The set.** [`eval/claims.json`](eval/claims.json) is the project's own hand-built set of 66
items, of which 65 run (one was retired when its post was deleted).[^set] It is not a benchmark:
the items were chosen and labelled by the project's author, and each lists the published
fact-check or report that settles it.

| Set | Items | What it holds |
| --- | --- | --- |
| core | 20 | Well-known true, false, misleading and opinion claims; a regression check |
| hard | 22 | Wrong details, part-true claims, fake quotes, outdated claims, claims with no evidence, URL inputs |
| real | 18 | Real posts and claims from September to December 2026, each settled by a published fact-check or news report |
| outlet | 5 | True news videos posted by outlets' own accounts |

Of the 65, 51 are typed text and 14 are links; 50 are in English, 10 in Hindi, 3 in Hinglish, 1
in Arabic and 1 in Persian.[^set]

**Scoring.** Each item lists the verdicts that count as correct (`expected`) and those that would
be harmful (`must_not`): Supported for a false claim, for example, or Contradicted for a true
one. A result is a **pass** when its verdict is in `expected`, **harmful** when it is in
`must_not`, and a **miss** otherwise (an Unverified where a rating was expected is a miss, not a
harmful error). A response in which no model answered is an error, never a verdict.

**Record and replay.** Live searches spend free-tier quota and return different results from
day to day. So a run can record each item's search, fact-check and page-read answers to a tape
(`npm run eval -- --record`), and later runs replay them (`--replay=<results file>`), testing a
prompt or rule change on the same evidence with no search calls. The models, the query writer
and the post reader still run live, so a replay is not deterministic: a query phrased
differently is not on the tape and comes back empty. `--fill-live=<n>` searches live for those
misses, at most n Tavily searches. The runner is [`eval/run.ts`](eval/run.ts).

The tapes and run results are kept locally in `eval/results/`, which is not in the repository.
So the replayed results below cannot be reproduced from the repository alone: a new `--record`
run searches live and finds different evidence.

**Latest results: 1 December 2026.** All 65 items replayed one at a time from each item's latest
tape, on commit f139470, with no live search calls.[^pass]

| Set | Items | Pass | Miss | Harmful | Timeout |
| --- | --- | --- | --- | --- | --- |
| core | 20 | 19 | 1 | 0 | 0 |
| hard | 22 | 19 | 2 | 0 | 1 |
| real | 18 | 15 | 3 | 0 | 0 |
| outlet | 5 | 4 | 1 | 0 | 0 |
| **All** | **65** | **57** | **7** | **0** | **1** |

- gemini-3.5-flash-lite answered 60 items, gemini-3.8-flash 2, gemini-3.7-flash 1 and
  qwen/qwen3.8-27b 1.[^pass]
- Five misses are Unverified where the set expects a rating: two set by the same-clip rule, one
  by the media rule, and two because one part of the claim was not confirmed. The rules trade
  these misses for keeping unsupported verdicts out.
- Two misses are Contradicted where the set expects Unverified, because no source addresses the
  claim's core (the set's `no_evidence_rule`).
- The timeout ran 595 seconds: a model call's timeout did not fire.[^timeout] Every model call
  now ends on the server's own timer ([`server/callTimeout.ts`](server/callTimeout.ts)).
- Later that day, after a change to the same-clip rule, the 11 media items were replayed again:
  6 passed, 4 missed and 1 was an error (no model answered); none was harmful.[^media] The last
  two commits change only call timeouts; the 18 items of the real set, replayed on them, had the
  same outcomes as in the full pass.[^last]

**What 0 harmful means.** It means no item in this set of 65, on this replay, got a verdict its
label forbids. It does not mean the app is never wrong. The set is small and built by the same
person who wrote the rules, and the live recording of the hard set on 22 November 2026 had one
harmful error: a true news page from 2024 rated Contradicted.[^harmful]

## Limits

- **Free-tier quotas.** The app is set up for free plans: Tavily allows 1,000 searches a month,
  Groq 8,000 tokens a minute, Google Lens is capped at 100 searches a month here, and Gemini has
  daily per-model quotas.[^quota] With the default limits the whole server allows 25 checks a
  day.[^limits] When search is used up, the report says so and the verdict is not decisive.
- **When Gemini is down, answers get more cautious.** The backup tiers' verdicts must pass the
  quote check, a backup model's Contradicted or Misleading on a video's claim is never kept, and
  Groq's answering models are not shown the media, so more checks end Unverified.
- **No Instagram or login-walled sites.** Instagram links are refused before anything is sent
  ([`src/lib/instagram.ts`](src/lib/instagram.ts)); pages behind a login or paywall are read
  only as far as they are public.
- **YouTube and TikTok videos are not downloaded.** Their thumbnail stands in for the picture,
  and the report says the speech was not checked
  ([`server/youTubeLink.ts`](server/youTubeLink.ts)).
- **Reverse image search cannot prove an image is the same.** Google Lens's "exact" matches can
  include unrelated pictures, so a match never ties a post's media to a page or a date
  ([`server/reverseImage.ts`](server/reverseImage.ts)).
- Detector scores (Sightengine) are shown as signals, not proof, and are weaker on
  resized or re-shared media. Hindi is the only language besides English with its own handling.
- **Answers to questions can miss.** The same question can be answered in one run and not in the
  next. Of 17 Hindi and Hinglish questions asked on 23 December 2026 (3 different questions about
  2 checks), 14 got a direct answer, 1 only related statements and 2 no answer. Answers are quotes
  in the source's language, not translated back.
- **Questions see part of a page.** At most 3 pages are read, and a page that refuses the server
  leaves only its excerpt.
- **Most miscopied quotes are still dropped.** A near-miss quote is repaired only against a whole
  sentence, and never when a Hindi word differs, since Hindi has no capitals to tell a name by.
- The server doesn't yet tell a party's denial about its own conduct (which isn't independent
  proof) from a denial about what that party itself said or issued (which is usually the best
  evidence).

## Tech stack

- **Server:** Node.js and Express in TypeScript ([`server.ts`](server.ts), rules and helpers in
  [`server/`](server)), ffmpeg and ffprobe for video frames and audio.
- **App:** React 19, Vite and Tailwind CSS ([`src/`](src)).
- **Models:** Google Gemini, Groq, OpenRouter; Whisper on Groq for speech.
- **Evidence:** Tavily, SerpAPI (web search and Google Lens), Google Fact Check Tools.
- **Media detector (optional):** Sightengine.
- **Tests:** `node:test` through tsx, one test file beside each rule module.

## Running locally

Requirements: Node.js 26 or later and npm. ffmpeg and ffprobe are optional; without them, video
frames and file details are not read. The ffmpeg package includes ffprobe. On macOS:

```bash
brew install ffmpeg
```

On Debian or Ubuntu, use `sudo apt install ffmpeg`.

```bash
npm install
```

```bash
cp .env.example .env
```

```bash
npm run dev
```

The app is then at `http://localhost:3000`. It starts with no keys: a check then finds no
evidence and asks no model, and the report says so. To run real checks, add at least one model
key and one search key to `.env`; [`.env.example`](.env.example) describes every setting, with
one key per provider. Never commit `.env`.

```bash
npm run lint
```

```bash
npm test
```

A production image is in the [`Dockerfile`](Dockerfile) (`npm run build`, then `npm start`).

## Privacy

There are no accounts, no cookies of the app's own and no analytics. Past results are saved in
the user's own browser, not on the server. To check a submission, the server sends it to the
outside services that need it (search queries to Tavily or SerpAPI, the claim and sources to the
answering model, media to the media services). The full list, and what each service receives, is
in the privacy page at `/privacy` ([`src/pages/PrivacyPolicy.tsx`](src/pages/PrivacyPolicy.tsx)).

![A source card: an official ONS page found by Tavily search, with the model's stance and a quote](docs/source-card.png)

*One source from the replayed text claim above: its type, where it was found, the stance the
model gave it, and the passage the model was shown.*

## License

MIT. See [`LICENSE`](LICENSE).

[^speech]: `SPEECH_MAX_VIDEO_SECONDS = 5 * 60` and `TRANSCRIBE_MODEL = "whisper-large-v3-turbo"` in [`server/videoSpeech.ts`](server/videoSpeech.ts).
[^cascade]: Model lists: `GEMINI_MODELS`, `GROQ_MODELS` and `OPENROUTER_MODELS` in [`server.ts`](server.ts). Time limits: `VERIFY_BUDGET_MS=120000` (all tiers) and `CHECK_DEADLINE_MS=145000` (the whole check) in [`.env.example`](.env.example).
[^timematch]: `TIME_MATCH_MIN_POST_AGE_DAYS = 30` and `TIME_MATCH_WINDOW_DAYS = 30` in [`server/timeMatch.ts`](server/timeMatch.ts).
[^set]: Counted from `items`, `set`, `input_type`, `lang` and `retired` in [`eval/claims.json`](eval/claims.json) (version 2).
[^pass]: One row per item, with the answering model, in [`eval/RESULTS.md`](eval/RESULTS.md) ("Full pass, 1 December 2026").
[^timeout]: [`eval/RESULTS.md`](eval/RESULTS.md), "Notes".
[^media]: [`eval/RESULTS.md`](eval/RESULTS.md), "Media items re-run, 1 December 2026", on commit 4d491ed.
[^last]: Commits eaf60f6 and c94c016; [`eval/RESULTS.md`](eval/RESULTS.md), "Real set re-run, 1 and 2 December 2026".
[^harmful]: [`eval/RESULTS.md`](eval/RESULTS.md), "Notes".
[^quota]: `TAVILY_PLAN_MONTHLY_CREDITS` (1000), `GROQ_TPM_LIMIT=8000` and `LENS_MONTHLY_LIMIT=100` in [`.env.example`](.env.example); Gemini's daily quotas are read from its HTTP 429 answers in [`server/geminiQuota.ts`](server/geminiQuota.ts).
[^limits]: `VERIFY_GLOBAL_LIMIT_PER_DAY`, default 25, in [`.env.example`](.env.example).
