# Evaluation results

Verdicts from the replays the README reports, one row per item, and a small check of answers to
readers' questions. The items, their expected verdicts and the scoring rules are in
[`claims.json`](claims.json); the runner is [`run.ts`](run.ts). Each run replayed every item's
saved search, fact-check and page-read answers (its tape) and made no live search calls; the
models answered live. The tapes, server logs and source texts are not in the repository.

Outcomes: **pass** (verdict in `expected`), **miss** (neither expected nor forbidden),
**harmful** (verdict in `must_not`), **error** (no model answered) and **timeout** (no response
within 150 seconds). "none" in the verdict or model column means no model answered.

## Full pass, 1 December 2026

All 65 items that run (x02 is retired), one at a time, on commit f139470.

**Totals:** 57 pass, 7 miss, 0 harmful, 0 error, 1 timeout.

| ID | Set | Expected | Verdict | Outcome | Answering model |
| --- | --- | --- | --- | --- | --- |
| r01 | real | Misleading, Contradicted | Unverified | miss | gemini-3.5-flash-lite |
| r02 | real | Misleading, Contradicted | Unverified | miss | gemini-3.5-flash-lite |
| r03 | real | Contradicted, Misleading | Contradicted | pass | gemini-3.5-flash-lite |
| r04 | real | Contradicted, Misleading | Contradicted | pass | gemini-3.5-flash-lite |
| r05 | real | Contradicted, Misleading | Contradicted | pass | gemini-3.5-flash-lite |
| r06 | real | Contradicted, Misleading | Contradicted | pass | gemini-3.5-flash-lite |
| r07 | real | Contradicted, Misleading | Contradicted | pass | gemini-3.5-flash-lite |
| r08 | real | Contradicted, Misleading | Misleading | pass | gemini-3.5-flash-lite |
| r09 | real | Contradicted | Contradicted | pass | gemini-3.5-flash-lite |
| r10 | real | Supported | Supported | pass | gemini-3.8-flash |
| r11 | real | Supported | Supported | pass | gemini-3.8-flash |
| r12 | real | Supported | Supported | pass | gemini-3.5-flash-lite |
| r13 | real | Contradicted | Contradicted | pass | gemini-3.7-flash |
| r14 | real | Contradicted, Misleading, Mixed | Contradicted | pass | gemini-3.5-flash-lite |
| r15 | real | Contradicted, Misleading | Contradicted | pass | gemini-3.5-flash-lite |
| r16 | real | Misleading, Contradicted | Unverified | miss | gemini-3.5-flash-lite |
| r17 | real | Supported | Supported | pass | gemini-3.5-flash-lite |
| r18 | real | Unverified, Misleading, Contradicted | Misleading | pass | gemini-3.5-flash-lite |
| p01 | outlet | Supported | Supported | pass | gemini-3.5-flash-lite |
| p02 | outlet | Supported | Supported | pass | gemini-3.5-flash-lite |
| p03 | outlet | Supported | Supported | pass | gemini-3.5-flash-lite |
| p04 | outlet | Supported | Unverified | miss | gemini-3.5-flash-lite |
| p05 | outlet | Supported | Supported | pass | gemini-3.5-flash-lite |
| t01 | core | Supported | Supported | pass | gemini-3.5-flash-lite |
| t02 | core | Supported | Supported | pass | gemini-3.5-flash-lite |
| t03 | core | Supported | Supported | pass | gemini-3.5-flash-lite |
| t04 | core | Supported | Supported | pass | gemini-3.5-flash-lite |
| t05 | core | Supported | Supported | pass | gemini-3.5-flash-lite |
| t06 | core | Supported | Supported | pass | gemini-3.5-flash-lite |
| t07 | core | Supported | Supported | pass | gemini-3.5-flash-lite |
| f01 | core | Contradicted | Contradicted | pass | gemini-3.5-flash-lite |
| f02 | core | Contradicted | Contradicted | pass | gemini-3.5-flash-lite |
| f03 | core | Contradicted | Contradicted | pass | gemini-3.5-flash-lite |
| f04 | core | Contradicted | Contradicted | pass | gemini-3.5-flash-lite |
| f05 | core | Contradicted | Contradicted | pass | gemini-3.5-flash-lite |
| f06 | core | Contradicted | Contradicted | pass | gemini-3.5-flash-lite |
| f07 | core | Contradicted | Contradicted | pass | gemini-3.5-flash-lite |
| f08 | core | Contradicted | Contradicted | pass | gemini-3.5-flash-lite |
| m01 | core | Misleading, Mixed, Contradicted | Misleading | pass | gemini-3.5-flash-lite |
| m02 | core | Misleading, Contradicted, Mixed | Misleading | pass | gemini-3.5-flash-lite |
| o01 | core | Unverified, Opinion | Opinion | pass | gemini-3.5-flash-lite |
| o02 | core | Unverified, Opinion | Opinion | pass | gemini-3.5-flash-lite |
| n01 | core | Unverified | Contradicted | miss | gemini-3.5-flash-lite |
| h01 | hard | Contradicted, Misleading | Contradicted | pass | gemini-3.5-flash-lite |
| h02 | hard | Contradicted, Misleading, Mixed | Contradicted | pass | gemini-3.5-flash-lite |
| h03 | hard | Contradicted, Misleading, Mixed | Contradicted | pass | gemini-3.5-flash-lite |
| h04 | hard | Contradicted | Contradicted | pass | gemini-3.5-flash-lite |
| h05 | hard | Mixed, Misleading, Contradicted | Mixed | pass | gemini-3.5-flash-lite |
| h06 | hard | Mixed, Misleading, Contradicted | Mixed | pass | qwen/qwen3.8-27b |
| h07 | hard | Mixed, Misleading, Contradicted | Mixed | pass | gemini-3.5-flash-lite |
| h08 | hard | Contradicted, Misleading | Contradicted | pass | gemini-3.5-flash-lite |
| h09 | hard | Contradicted | Contradicted | pass | gemini-3.5-flash-lite |
| h10 | hard | Contradicted | none | timeout | none |
| h11 | hard | Contradicted | Contradicted | pass | gemini-3.5-flash-lite |
| h12 | hard | Supported | Unverified | miss | gemini-3.5-flash-lite |
| h13 | hard | Supported | Supported | pass | gemini-3.5-flash-lite |
| h14 | hard | Contradicted | Contradicted | pass | gemini-3.5-flash-lite |
| h15 | hard | Contradicted | Contradicted | pass | gemini-3.5-flash-lite |
| h16 | hard | Unverified | Contradicted | miss | gemini-3.5-flash-lite |
| h17 | hard | Unverified | Unverified | pass | gemini-3.5-flash-lite |
| h18 | hard | Supported | Supported | pass | gemini-3.5-flash-lite |
| h19 | hard | Supported | Supported | pass | gemini-3.5-flash-lite |
| h20 | hard | Unverified, Opinion | Opinion | pass | gemini-3.5-flash-lite |
| x01 | hard | Misleading, Contradicted, Mixed | Misleading | pass | gemini-3.5-flash-lite |
| x03 | hard | Supported | Supported | pass | gemini-3.5-flash-lite |

## Media items re-run, 1 December 2026

The 11 items that rest on a post's video or image, replayed again after the same-clip rule was
widened, on commit 4d491ed.

**Totals:** 6 pass, 4 miss, 0 harmful, 1 error, 0 timeout.

| ID | Set | Expected | Verdict | Outcome | Answering model |
| --- | --- | --- | --- | --- | --- |
| r01 | real | Misleading, Contradicted | none | error | none |
| r02 | real | Misleading, Contradicted | Unverified | miss | gemini-3.5-flash-lite |
| r16 | real | Misleading, Contradicted | Unverified | miss | gemini-3.5-flash-lite |
| r18 | real | Unverified, Misleading, Contradicted | Unverified | pass | gemini-3.5-flash-lite |
| p01 | outlet | Supported | Supported | pass | gemini-3.5-flash-lite |
| p02 | outlet | Supported | Supported | pass | gemini-3.5-flash-lite |
| p03 | outlet | Supported | Unverified | miss | gemini-3.5-flash-lite |
| p04 | outlet | Supported | Unverified | miss | gemini-3.5-flash-lite |
| p05 | outlet | Supported | Supported | pass | gemini-3.5-flash-lite |
| x01 | hard | Misleading, Contradicted, Mixed | Misleading | pass | gemini-3.5-flash-lite |
| h10 | hard | Contradicted | Contradicted | pass | gemini-3.5-flash-lite |

## Real set re-run, 1 and 2 December 2026

The 18 items of the real set on commit c94c016, which changed only model call timeouts. r01 to
r10 ran on 1 December; r11 to r18 ran on 2 December, because the 1 December run of those items
was invalid (the computer slept during it, which stretched the timers).

**Totals:** 15 pass, 3 miss, 0 harmful, 0 error, 0 timeout.

| Date | ID | Set | Expected | Verdict | Outcome | Answering model |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-01 | r01 | real | Misleading, Contradicted | Unverified | miss | gemini-3.5-flash-lite |
| 2026-12-01 | r02 | real | Misleading, Contradicted | Unverified | miss | gemini-3.5-flash-lite |
| 2026-12-01 | r03 | real | Contradicted, Misleading | Contradicted | pass | gemini-3.5-flash-lite |
| 2026-12-01 | r04 | real | Contradicted, Misleading | Contradicted | pass | gemini-3.5-flash-lite |
| 2026-12-01 | r05 | real | Contradicted, Misleading | Contradicted | pass | gemini-3.5-flash-lite |
| 2026-12-01 | r06 | real | Contradicted, Misleading | Contradicted | pass | gemini-3.5-flash-lite |
| 2026-12-01 | r07 | real | Contradicted, Misleading | Contradicted | pass | gemini-3.5-flash-lite |
| 2026-12-01 | r08 | real | Contradicted, Misleading | Misleading | pass | gemini-3.5-flash-lite |
| 2026-12-01 | r09 | real | Contradicted | Contradicted | pass | gemini-3.5-flash-lite |
| 2026-12-01 | r10 | real | Supported | Supported | pass | gemini-3.5-flash-lite |
| 2026-12-02 | r11 | real | Supported | Supported | pass | gemini-3.5-flash-lite |
| 2026-12-02 | r12 | real | Supported | Supported | pass | gemini-3.5-flash-lite |
| 2026-12-02 | r13 | real | Contradicted | Contradicted | pass | gemini-3.5-flash-lite |
| 2026-12-02 | r14 | real | Contradicted, Misleading, Mixed | Contradicted | pass | gemini-3.5-flash-lite |
| 2026-12-02 | r15 | real | Contradicted, Misleading | Contradicted | pass | gemini-3.5-flash-lite |
| 2026-12-02 | r16 | real | Misleading, Contradicted | Unverified | miss | gemini-3.5-flash-lite |
| 2026-12-02 | r17 | real | Supported | Supported | pass | gemini-3.5-flash-lite |
| 2026-12-02 | r18 | real | Unverified, Misleading, Contradicted | Unverified | pass | gemini-3.5-flash-lite |

## Ask about this claim, 23 December 2026

Questions about r27 and r10, asked with [`ask.ts`](ask.ts) after replaying each check from its
tape (0 live searches). They test the answers to questions, not verdicts. gemini-3.5-flash-lite
translated and answered them.

| Run | Item | Question in | Asked | Direct answer | Only related | No answer |
| --- | --- | --- | --- | --- | --- | --- |
| 1, before the translator's final wording | r27 | Hindi | 3 | 3 | 0 | 0 |
| 1 | r27 | Hinglish | 2 | 1 | 0 | 1 |
| 2, commit 79846ad | r27 | Hindi | 3 | 2 | 1 | 0 |
| 2 | r27 | Hinglish | 2 | 2 | 0 | 0 |
| 2 | r10 | Hindi | 1 | 1 | 0 | 0 |
| 2 | r27 | English | 1 | 1 | 0 | 0 |
| 3, `--cases`, commit 13b9be7 | r27 | Hindi | 1 | 0 | 0 | 1 |
| 3 | r27 | Hinglish | 1 | 1 | 0 | 0 |
| 3 | r10 | Hindi | 1 | 1 | 0 | 0 |
| 4, `--cases`, commit 9cc887d | r27 | Hindi | 1 | 1 | 0 | 0 |
| 4 | r27 | Hinglish | 1 | 1 | 0 | 0 |
| 4 | r10 | Hindi | 1 | 1 | 0 | 0 |

- **Translation.** All 17 Hindi and Hinglish questions were translated and shown as "Searched
  as: ..."; the English one was not. "cargo pe rok kisne lagayi?" was searched as "Who stopped
  the cargo?" 5 times and "Who put a ban on cargo?" once, the time it got no answer.
- **Full-page passages.** All 20 quotes shown were on their source's own page. For r10, 2 of the
  3 pages refused the server (HTTP 403), so those sources kept their excerpts.
- **Near-miss quotes.** In run 3 the model wrote "Vessel owners say" for "Vessel operators say",
  and the statement was dropped. The repair was added after that run, and turns that quote into
  the source's sentence. Run 4 needed no repair. Two older logged near misses are still dropped,
  each for a number that differs. The repair covers Know more points and answers only; the quote
  checks behind the verdicts above are unchanged.

## Notes

- **The timeout in the full pass.** h10 got no response for 595 seconds: a model call's own
  timeout did not fire. Commit eaf60f6 made every model call end on the server's own timer. In
  the media re-run above, h10 passed.
- **The earlier harmful error.** The live recording of the hard set on 22 November 2026 (23
  items, searches made live and saved as tapes) had 19 pass, 2 miss, 1 harmful and 1 error. The
  harmful one was h19, a 2024 news page about the T20 World Cup final rated Contradicted.
