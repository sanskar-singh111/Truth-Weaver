// Tests for the report's quick answer. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { AI_IMAGE_SIGNAL_MIN_PERCENT, QUICK_LIST_MAX, aiImageSignalLine, citedNumbers, firstSentence, noteWithoutLabel, quickLists, quickWhy, ruleLine, ruleWhy, takeawayLabel, verdictColumns, withoutCitations } from "./quickAnswer";

test("cited numbers are read from single and grouped brackets, each once", () => {
  assert.deepEqual(citedNumbers("A [2]. B [1, 4][2]."), [2, 1, 4]);
  assert.deepEqual(citedNumbers("No numbers here."), []);
  assert.deepEqual(citedNumbers(null), []);
});

test("citations come out of the text without leaving spaces before punctuation", () => {
  assert.equal(withoutCitations("The bridge opened in May [3]. It is open [1][2] ."), "The bridge opened in May. It is open.");
});

test("the first sentence keeps the citations after its full stop and does not end at a decimal", () => {
  assert.equal(firstSentence("Growth was 2.5 percent in the quarter. [2] Later it fell [3]."), "Growth was 2.5 percent in the quarter. [2]");
  assert.equal(firstSentence("No full stop at all [1]"), "No full stop at all [1]");
});

test("the why sentence is the takeaway's first sentence, plain, with its own numbers", () => {
  const why = quickWhy("The council approved the plan on Monday [2][5]. A second vote is due [3].", new Set([2, 3, 5]));
  assert.deepEqual(why, { text: "The council approved the plan on Monday.", numbers: [2, 5], cut: false });
});

test("when the first sentence cites nothing, the takeaway's numbers are used, and unknown numbers are dropped", () => {
  const why = quickWhy("No source confirms the figure. The report gives another one [4][9].", new Set([4]));
  assert.deepEqual(why?.numbers, [4]);
  assert.equal(why?.text, "No source confirms the figure.");
});

test("a long first sentence is cut to 25 words and marked as cut", () => {
  const words = Array.from({ length: 40 }, (_, i) => `w${i + 1}`).join(" ");
  const why = quickWhy(`${words}, and more [1].`);
  assert.equal(why?.cut, true);
  assert.equal(why?.text.split(" ").length, 25);
  assert.ok(why?.text.endsWith("w25…"));
  assert.deepEqual(why?.numbers, [1]);
});

test("there is no why sentence without a takeaway", () => {
  assert.equal(quickWhy("  "), null);
  assert.equal(quickWhy(undefined), null);
});

test("atomic claims are sorted into true and false-or-unproven; an opinion goes in neither", () => {
  const lists = quickLists({
    atomicClaims: [
      { claim_text: "The station opened", verdict: "Supported", reasoning: "Reports say so [1][3]." },
      { claim_text: "It cost twice the budget", verdict: "Contradicted", reasoning: "The audit gives another figure [2]." },
      { claim_text: "It was the city's best decision", verdict: "Opinion", reasoning: "A view." },
      { claim_text: "Ten people were hired", verdict: "Unverified", reasoning: "No source gives a number [7]." },
      { claim_text: "  ", verdict: "Supported", reasoning: "" },
    ],
    known: new Set([1, 2, 3]),
  });
  assert.deepEqual(lists?.truths.map((c) => [c.text, c.verdict, c.numbers]), [["The station opened", "Supported", [1, 3]]]);
  assert.deepEqual(
    lists?.falseOrUnproven.map((c) => [c.text, c.verdict, c.numbers]),
    [
      ["It cost twice the budget", "Contradicted", [2]],
      ["Ten people were hired", "Unverified", []],
    ]
  );
  assert.equal(lists?.views, 1);
  assert.equal(lists?.total, 4);
});

test("a video's claims are used before atomic claims, with the sources the model tied to each", () => {
  const lists = quickLists({
    videoClaims: [
      { id: "V1", claim: "The dam was opened", verdict: "Supported", reasoning: "Confirmed [4].", relevant_sources: [2, 4], frame_thumbnail: "data:image/jpeg;base64,AA", frame_seconds: 12 },
      { id: "V2", claim: "Water reached the market", verdict: null, reasoning: null },
      { id: "V3", claim: "The gates failed", verdict: "Misleading", reasoning: "They were opened on purpose [5]." },
    ],
    atomicClaims: [{ claim_text: "c1", verdict: "Supported" }],
  });
  assert.deepEqual(lists?.truths.map((c) => [c.videoId, c.numbers, c.frame]), [["V1", [2, 4], { src: "data:image/jpeg;base64,AA", seconds: 12 }]]);
  assert.equal(lists?.falseOrUnproven[0].frame, null);
  assert.deepEqual(lists?.falseOrUnproven.map((c) => [c.videoId, c.verdict, c.numbers]), [
    ["V2", null, []],
    ["V3", "Misleading", [5]],
  ]);
});

test("each list stops at its limit and counts the rest", () => {
  const atomicClaims = Array.from({ length: QUICK_LIST_MAX + 2 }, (_, i) => ({ claim_text: `claim ${i}`, verdict: "Unverified" }));
  const lists = quickLists({ atomicClaims });
  assert.equal(lists?.falseOrUnproven.length, QUICK_LIST_MAX);
  assert.equal(lists?.moreFalse, 2);
  assert.equal(lists?.moreTruths, 0);
});

test("with no claims there are no lists", () => {
  assert.equal(quickLists({ videoClaims: [], atomicClaims: [] }), null);
});

test("when a server rule changed the verdict, the why line is the rule's reason, whole", () => {
  const reason = "Sources confirm the event, but none shows that this media is from it, and this sentence runs well past twenty-five words to show it is never cut short here.";
  assert.deepEqual(ruleWhy({ original_verdict: "Supported", reason }), { text: reason, numbers: [], cut: false });
  assert.equal(ruleWhy(null), null);
  assert.equal(ruleWhy({ original_verdict: "Supported", reason: "  " }), null);
});

test("a rule that names the unshown part puts it under false or unproven with its reason", () => {
  const rule = { original_verdict: "Supported", reason: "No source ties the media to the event.", unshown: { claim: "This video is from that event", why: "not shown by any source" } };
  const lists = quickLists({
    atomicClaims: [
      { claim_text: "A march took place in the square", verdict: "Supported", reasoning: "Reported [1]." },
      { claim_text: "It was held on Sunday", verdict: "Supported", reasoning: "Reported [2]." },
    ],
    known: new Set([1, 2]),
    rule,
    verdict: "Unverified",
  });
  assert.equal(lists?.truths.length, 2);
  assert.deepEqual(
    lists?.falseOrUnproven.map((c) => [c.text, c.verdict, c.reason, c.fromRule, c.numbers]),
    [["This video is from that event", "Unverified", "not shown by any source", true, []]]
  );
});

test("a rule that names no part gives the model's original verdict and the rule's reason", () => {
  const line = ruleLine({ original_verdict: "Supported", reason: "A verdict needs a cited source that is not social media." }, "Unverified");
  assert.deepEqual([line?.text, line?.reason, line?.verdict], ['The model\'s "Supported" verdict', "A verdict needs a cited source that is not social media.", "Unverified"]);
});

test("whatever the rule, What's true never stands alone when a rule lowered the verdict", () => {
  for (const verdict of ["Unverified", "Mixed"]) {
    const lists = quickLists({ atomicClaims: [{ claim_text: "c1", verdict: "Supported" }], rule: { original_verdict: "Supported", reason: "A rule's reason." }, verdict });
    assert.ok((lists?.falseOrUnproven.length ?? 0) > 0, verdict);
  }
});

test("a rule that raised the verdict to Supported adds no line, and no rule adds none", () => {
  assert.equal(ruleLine({ original_verdict: "Unverified", reason: "The verdict follows the video's claims." }, "Supported"), null);
  const lists = quickLists({ atomicClaims: [{ claim_text: "c1", verdict: "Supported" }], verdict: "Supported" });
  assert.deepEqual(lists?.falseOrUnproven, []);
});

test("a video claim a rule left unproven shows the rule's note as its reason", () => {
  const lists = quickLists({
    videoClaims: [
      { id: "V1", claim: "The crowd was at the bridge", verdict: "Unverified", reasoning: "Reports say so [1].", verdict_note: "No source ties this footage to the bridge." },
      { id: "V2", claim: "The bridge opened in May", verdict: "Supported", reasoning: "Reported [2].", verdict_note: null },
    ],
  });
  assert.equal(lists?.falseOrUnproven[0].reason, "No source ties this footage to the bridge.");
  assert.equal(lists?.truths[0].reason, null);
});

test("when the verdict only follows the video's own claims, the listed claims show why and no rule line is added", () => {
  const lists = quickLists({
    videoClaims: [
      { id: "V1", claim: "The tower was finished in 1990", verdict: "Unverified", reasoning: "No source gives the year." },
      { id: "V2", claim: "It is the city's tallest", verdict: "Supported", reasoning: "Reported [1]." },
    ],
    rule: { original_verdict: "Mixed", reason: "The overall verdict follows the video's claims: Unverified." },
    verdict: "Unverified",
    verdictFollowsClaims: true,
  });
  assert.deepEqual(lists?.falseOrUnproven.map((c) => [c.videoId, c.fromRule]), [["V1", false]]);
});

test("a rule that names an unshown part keeps its line even when the verdict follows the claims", () => {
  const lists = quickLists({
    videoClaims: [{ id: "V1", claim: "The tower was finished in 1990", verdict: "Unverified", reasoning: "" }],
    rule: { original_verdict: "Supported", reason: "No source ties the media to the event.", unshown: { claim: "This video is from that event", why: "not shown by any source" } },
    verdict: "Unverified",
    verdictFollowsClaims: true,
  });
  assert.equal(lists?.falseOrUnproven[0].fromRule, true);
});

test("with the verdict following the claims but none of them listed as unproven, the rule line still stands", () => {
  const lists = quickLists({
    videoClaims: [{ id: "V1", claim: "c1", verdict: "Supported", reasoning: "[1]" }],
    rule: { original_verdict: "Supported", reason: "A rule's reason." },
    verdict: "Unverified",
    verdictFollowsClaims: true,
  });
  assert.equal(lists?.falseOrUnproven[0].fromRule, true);
});

test("a claim's note does not repeat the verdict word its line already shows", () => {
  assert.equal(noteWithoutLabel("Not rated: the answer had room for the top claims only.", "Not rated"), "The answer had room for the top claims only.");
  assert.equal(noteWithoutLabel("Unverified. No source ties it to the place.", "Unverified"), "No source ties it to the place.");
  assert.equal(noteWithoutLabel("No source ties it to the place.", "Unverified"), "No source ties it to the place.");
  assert.equal(noteWithoutLabel("Not rated:", "Not rated"), null);
  assert.equal(noteWithoutLabel(null, "Not rated"), null);
  const lists = quickLists({ videoClaims: [{ id: "V4", claim: "c4", verdict: null, reasoning: null, verdict_note: "Not rated: the answer had room for the top claims only." }] });
  assert.equal(lists?.falseOrUnproven[0].reason, "The answer had room for the top claims only.");
});

test("the takeaway is labelled as the model's original reading when a server rule changed the verdict", () => {
  assert.equal(takeawayLabel({ isFallback: false, changedByServer: true }), "The model's original reading, before the server's checks");
  assert.equal(takeawayLabel({ isFallback: false, changedByServer: false }), "TAKEAWAY");
  assert.equal(takeawayLabel({ isFallback: true, changedByServer: false }), "WHY THERE IS NO RESULT");
});

test("the verdict table shows the server's verdict and the model's original reading apart after a server rule changed it", () => {
  assert.deepEqual(verdictColumns({ isFallback: false, verdict: "Unverified", originalVerdict: "Supported" }), [
    { title: "Verdict", verdict: "UNVERIFIED", body: "server_reason" },
    { title: "The model's original reading", verdict: "SUPPORTED", body: "takeaway" },
  ]);
  assert.deepEqual(verdictColumns({ isFallback: false, verdict: "Misleading", originalVerdict: null }), [{ title: "The Model's Verdict", verdict: "MISLEADING", body: "takeaway" }]);
  assert.deepEqual(verdictColumns({ isFallback: true, verdict: "Unverified", originalVerdict: null }), [{ title: "The Verdict", verdict: "NOT CHECKED", body: "takeaway" }]);
});

test("an image the detector scored 90% or more AI-generated gets one line under the verdict, rounded down", () => {
  assert.equal(AI_IMAGE_SIGNAL_MIN_PERCENT, 90);
  assert.equal(
    aiImageSignalLine({ mediaKind: "image", checked: true, aiScorePercent: 97.8 }),
    "An automated detector scored the image as likely AI-generated (97%). This is a signal, not proof."
  );
  assert.equal(aiImageSignalLine({ mediaKind: "image", checked: true, aiScorePercent: 90 }), "An automated detector scored the image as likely AI-generated (90%). This is a signal, not proof.");
  assert.equal(aiImageSignalLine({ mediaKind: "image", checked: true, aiScorePercent: 99.6 })?.includes("(99%)"), true);
});

test("no line below 90%, without a measured score, or for media that is not an image", () => {
  assert.equal(aiImageSignalLine({ mediaKind: "image", checked: true, aiScorePercent: 89.9 }), null);
  assert.equal(aiImageSignalLine({ mediaKind: "image", checked: true, aiScorePercent: null }), null);
  assert.equal(aiImageSignalLine({ mediaKind: "image", checked: false, aiScorePercent: 95 }), null);
  assert.equal(aiImageSignalLine({ mediaKind: "video", checked: true, aiScorePercent: 95 }), null);
  assert.equal(aiImageSignalLine({ mediaKind: null, checked: true, aiScorePercent: 95 }), null);
});
