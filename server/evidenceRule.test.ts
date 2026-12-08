// Tests for the evidence rule. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CARD_RATED_CLAIM_REASON,
  cardRatedClaimBreach,
  matchesCardClaim,
  statesClaimDirectly,
  atomicConsistency,
  attributionTied,
  canTieMedia,
  factCheckerTied,
  reportsFactCheckRating,
  ratedClaimCore,
  sameFactChecker,
  citedSourceNumbers,
  evidenceRuleBreach,
  isOwnUpload,
  mediaTieBreach,
  mentionsMedia,
  namesAccount,
  namesSpeaker,
  falseVideoClaimBlocksSupported,
  verdictFromRankedVideoClaims,
  verdictFromVideoClaims,
  verdictRestsOnVideoClaims,
  videoClaimKind,
  videoClaimTieBreach,
} from "./evidenceRule";

const citations = [
  { number: 1, source_type: "social media" },
  { number: 2, source_type: "news" },
  { number: 3, source_type: "social media" },
];

const answer = (takeaway: string, keyPoints: string[] = []) => ({
  overall_verdict: { verdict_label: "Contradicted", takeaway },
  key_points: keyPoints,
});

test("citation numbers are read from every text field, single and grouped", () => {
  const data = {
    overall_verdict: { takeaway: "A [1] and B [2, 4]." },
    key_points: ["C [5]"],
    atomic_claims: [{ reasoning: "D [6]" }],
    text_audit: { incorrect_segments: [{ issue: "E [7]" }] },
  };
  assert.deepEqual([...citedSourceNumbers(data)].sort((a, b) => a - b), [1, 2, 4, 5, 6, 7]);
});

test("a decisive verdict resting only on what the video frames show is a breach", () => {
  const data = answer("The video's frames show a crowd on a street, not what the post claims.");
  assert.deepEqual(evidenceRuleBreach("Contradicted", data, citations), { kind: "nothing_cited" });
});

test("a decisive verdict citing only social media is a breach", () => {
  const data = answer("The frames show a crowd [1], as another post says [3].");
  assert.deepEqual(evidenceRuleBreach("Misleading", data, citations), { kind: "only_social", cited: [1, 3] });
});

test("a decisive verdict citing a news source passes, whatever the media showed", () => {
  const data = answer("The frames show a crowd; a report dates the gathering to a year earlier [2].");
  assert.equal(evidenceRuleBreach("Contradicted", data, citations), null);
});

test("with no sources given, a decisive verdict is a breach", () => {
  assert.deepEqual(evidenceRuleBreach("Supported", answer("The image shows the event."), []), { kind: "no_sources" });
});

test("Unverified and Opinion are never breaches", () => {
  const data = answer("The video's frames show a crowd.");
  assert.equal(evidenceRuleBreach("Unverified", data, citations), null);
  assert.equal(evidenceRuleBreach("Opinion", data, citations), null);
});

test("media rule: a Supported post with media needs a source that can tie the media to the event", () => {
  const tied = (n: unknown) => ({ overall_verdict: { verdict_label: "Supported" }, media_tied_by: n });
  const canTie = (n: number) => n === 2;
  assert.equal(mediaTieBreach("Supported", tied(2), true, canTie), null);
  // No source named, a source that cannot tie it, or something that is not a number
  assert.deepEqual(mediaTieBreach("Supported", tied(0), true, canTie), { kind: "media_not_tied", named: null });
  assert.deepEqual(mediaTieBreach("Supported", {}, true, canTie), { kind: "media_not_tied", named: null });
  assert.deepEqual(mediaTieBreach("Supported", tied(1), true, canTie), { kind: "media_not_tied", named: 1 });
  assert.deepEqual(mediaTieBreach("Supported", tied("x"), true, canTie), { kind: "media_not_tied", named: null });
});

test("media rule: only Supported verdicts of posts that present media are checked", () => {
  assert.equal(mediaTieBreach("Contradicted", { media_tied_by: 0 }, true, () => false), null);
  assert.equal(mediaTieBreach("Unverified", { media_tied_by: 0 }, true, () => false), null);
  assert.equal(mediaTieBreach("Supported", { media_tied_by: 0 }, false, () => false), null);
});

test("a source ties a post's media only when it is about this post, or is a fact-checker about its media", () => {
  const source = (text: string, extra: Partial<Parameters<typeof canTieMedia>[0]> = {}) =>
    canTieMedia({ text, isFactChecker: false, passesRelevance: true, namesAccount: false, ...extra });
  // Different footage of the same event: a news report with its own video does not count
  assert.equal(source("Video obtained by reporters shows smoke rising over the Lakeview market on Monday."), false);
  assert.equal(source("Photos: floodwater fills the Lakeview market", { passesRelevance: true }), false);
  // A source that names the account that posted it
  assert.equal(source("A clip shared by @riverwatch is from 2019.", { namesAccount: true }), true);
  // A fact-checker about the media, on topic
  assert.equal(source("Fact check: the viral video of the Lakeview market flood is from 2019.", { isFactChecker: true }), true);
  // A fact-checker on topic that says nothing of any image or video, or off topic
  assert.equal(source("Fact check: the Lakeview market did not flood on Monday.", { isFactChecker: true }), false);
  assert.equal(source("Fact check: a video of a parade elsewhere", { isFactChecker: true, passesRelevance: false }), false);
});

test("an account is named by its handle, with or without the @, as a whole word", () => {
  assert.equal(namesAccount("The clip was first posted by @riverwatch on Monday.", "@riverwatch"), true);
  assert.equal(namesAccount("Posted by riverwatch, the clip went viral.", "@riverwatch"), true);
  assert.equal(namesAccount("Posted by riverwatchers on Monday.", "@riverwatch"), false);
  assert.equal(namesAccount("Posted by x on Monday.", "@x"), false);
  assert.equal(namesAccount("anything", null), false);
});

test("media words in English, Hindi and Arabic, whole words only", () => {
  assert.equal(mentionsMedia("Footage of floodwater in the market"), true);
  assert.equal(mentionsMedia("बाज़ार में पानी का वीडियो सोमवार का है"), true);
  assert.equal(mentionsMedia("المقطع يظهر السوق يوم الاثنين"), true);
  assert.equal(mentionsMedia("The videographer's union met"), false);
});

test("atomic consistency: Supported only when every rated sub-claim is Supported", () => {
  const claims = (...verdicts: string[]) => verdicts.map((verdict, i) => ({ claim_id: `c${i + 1}`, verdict }));
  assert.equal(atomicConsistency("Supported", claims("Supported", "Supported")), null);
  // A true part with a false or misleading part is Mixed
  assert.deepEqual(atomicConsistency("Supported", claims("Supported", "Contradicted")), { label: "Mixed", verdicts: ["Supported", "Contradicted"] });
  assert.deepEqual(atomicConsistency("Supported", claims("Supported", "Misleading")), { label: "Mixed", verdicts: ["Supported", "Misleading"] });
  // A true part with an unchecked part, or no true part at all, is Unverified
  assert.deepEqual(atomicConsistency("Supported", claims("Supported", "Unverified")), { label: "Unverified", verdicts: ["Supported", "Unverified"] });
  assert.deepEqual(atomicConsistency("Supported", claims("Contradicted")), { label: "Unverified", verdicts: ["Contradicted"] });
  // Opinion parts and unknown labels are left out; no rated parts means nothing to check
  assert.equal(atomicConsistency("Supported", claims("Supported", "Opinion")), null);
  assert.equal(atomicConsistency("Supported", claims("Opinion", "Probably")), null);
  assert.equal(atomicConsistency("Supported", []), null);
  assert.equal(atomicConsistency("Supported", undefined), null);
  // Only an overall Supported is checked
  assert.equal(atomicConsistency("Mixed", claims("Supported", "Contradicted")), null);
  assert.equal(atomicConsistency("Contradicted", claims("Supported")), null);
});

test("an opinion post's verdict follows its video's claims", () => {
  assert.equal(verdictFromVideoClaims(["Supported", "Supported"]), "Supported");
  assert.equal(verdictFromVideoClaims(["Contradicted", "Contradicted"]), "Contradicted");
  assert.equal(verdictFromVideoClaims(["Supported", "Contradicted"]), "Mixed");
  assert.equal(verdictFromVideoClaims(["Contradicted", "Misleading"]), "Misleading");
  assert.equal(verdictFromVideoClaims(["Contradicted", "Unverified"]), "Misleading");
  assert.equal(verdictFromVideoClaims(["Supported", "Unverified"]), "Unverified");
  assert.equal(verdictFromVideoClaims(["Opinion"]), null);
  assert.equal(verdictFromVideoClaims([]), null);
});

test("a video's overall verdict comes from its 3 most important claims, and a false one elsewhere blocks Supported", () => {
  assert.equal(verdictFromRankedVideoClaims(["Supported", "Supported", "Supported", "Unverified", null]), "Supported");
  // Another claim rated false: Supported becomes Mixed
  assert.equal(verdictFromRankedVideoClaims(["Supported", "Supported", "Supported", "Unverified", "Contradicted"]), "Mixed");
  assert.equal(verdictFromRankedVideoClaims(["Supported", "Supported", "Supported", "Misleading"]), "Mixed");
  // The atomic rule on the 3: one unverified among them keeps it from Supported
  assert.equal(verdictFromRankedVideoClaims(["Supported", "Unverified", "Supported", "Supported"]), "Unverified");
  assert.equal(verdictFromRankedVideoClaims(["Contradicted", "Supported", "Supported"]), "Mixed");
  // A claim not rated is left out of the 3
  assert.equal(verdictFromRankedVideoClaims(["Supported", null, "Supported", "Contradicted"]), "Mixed");
  // Other claims change nothing but Supported
  assert.equal(verdictFromRankedVideoClaims(["Contradicted", "Contradicted", "Contradicted", "Supported"]), "Contradicted");
  // None of the 3 rated: no verdict from the video
  assert.equal(verdictFromRankedVideoClaims([null, null, null, "Contradicted"]), null);
  assert.equal(verdictFromRankedVideoClaims([]), null);
});

test("a post's own Supported claim becomes Mixed when a claim in its video is rated false", () => {
  assert.equal(falseVideoClaimBlocksSupported("Supported", ["Supported", null, "Misleading"]), "Mixed");
  assert.equal(falseVideoClaimBlocksSupported("Supported", ["Supported", "Unverified", null]), null);
  assert.equal(falseVideoClaimBlocksSupported("Unverified", ["Contradicted"]), null);
  assert.equal(falseVideoClaimBlocksSupported("Supported", []), null);
});

// The names, places and sites in these tests are made up

test("a video claim's kind: what the footage shows, what a named person said, or a fact", () => {
  assert.equal(videoClaimKind("fact", "The dam was finished in 1998.", null), "fact");
  assert.equal(videoClaimKind("footage", "Crowds gathered at the dam.", null), "footage");
  // The wording decides it whatever the model said
  assert.equal(videoClaimKind("fact", "This video shows the dam bursting last week.", null), "footage");
  assert.equal(videoClaimKind(undefined, "Water is seen in the clip pouring over the wall.", null), "footage");
  assert.equal(videoClaimKind("fact", "इस वीडियो में बांध टूटता दिख रहा है", null), "footage");
  assert.equal(videoClaimKind("attribution", "Minister Rao said the dam is safe.", "Meera Rao"), "attribution");
  // An attribution with no one named is checked as a fact claim
  assert.equal(videoClaimKind("attribution", "Someone said the dam is safe.", ""), "fact");
});

const news = (text: string) => ({ source_type: "news", can_tie_media: false, text, url: "https://valleytimes.example/story" });

test("exempt: a claim that states a fact needs no source tying the video to it", () => {
  assert.equal(videoClaimTieBreach({ kind: "fact", speaker: null, verdict: "Supported" }, null), null);
});

test("not exempt (b): a claim that says what the footage shows needs a source that ties this video to it", () => {
  const claim = { kind: "footage" as const, speaker: null, verdict: "Supported" };
  assert.match(videoClaimTieBreach(claim, null) ?? "", /no cited source ties this video/);
  assert.match(videoClaimTieBreach(claim, news("Dam bursts in the valley")) ?? "", /no cited source ties this video/);
  assert.match(videoClaimTieBreach(claim, { ...news("x"), source_type: "social media", can_tie_media: true }) ?? "", /no cited source ties/);
  assert.equal(videoClaimTieBreach(claim, { ...news("Fact check: viral clip of dam"), source_type: "fact-checker", can_tie_media: true }), null);
  // Only a Supported rating needs the tie
  assert.equal(videoClaimTieBreach({ ...claim, verdict: "Unverified" }, null), null);
});

test("not exempt (c): what a named person said needs a source tying the words to that person", () => {
  const claim = { kind: "attribution" as const, speaker: "Meera Rao", verdict: "Supported" };
  assert.match(videoClaimTieBreach(claim, null) ?? "", /no cited source ties the words to Meera Rao/);
  // A report that does not name her ties nothing to her
  assert.match(videoClaimTieBreach(claim, news("The dam is safe, officials say")) ?? "", /ties the words to Meera Rao/);
  assert.equal(videoClaimTieBreach(claim, news("Rao says the dam is safe")), null);
  // A social post ties the words only when it is her own upload
  const post = { source_type: "social media", can_tie_media: false, text: "Meera Rao on the dam", url: "https://social.example/@SomeFan/status/1" };
  assert.match(videoClaimTieBreach(claim, post) ?? "", /ties the words/);
  assert.equal(videoClaimTieBreach(claim, { ...post, url: "https://social.example/@MeeraRaoOfficial/status/1" }), null);
});

test("namesSpeaker, isOwnUpload and attributionTied match the person, not someone else", () => {
  assert.equal(namesSpeaker("Statement by Meera Rao", "Meera Rao"), true);
  assert.equal(namesSpeaker("Rao addressed reporters", "Meera Rao"), true);
  assert.equal(namesSpeaker("Meera addressed reporters", "Meera Rao"), false);
  assert.equal(isOwnUpload("https://video.example/@meerarao/v/9", "Meera Rao"), true);
  assert.equal(isOwnUpload("https://video.example/@valleynews/v/9", "Meera Rao"), false);
  assert.equal(attributionTied(null, "Meera Rao"), false);
  assert.equal(attributionTied(news("Rao: the dam is safe"), ""), false);
});

test("not exempt (a): a post whose own text presents the video as showing an event keeps the media rule", () => {
  const verdicts = ["Supported", "Supported"];
  // An opinion post: its verdict comes from the video's claims
  assert.equal(verdictRestsOnVideoClaims({ postText: "Great explainer, well made.", modelSaysOpinion: true, modelLabel: "Supported", videoVerdicts: verdicts }), true);
  assert.equal(verdictRestsOnVideoClaims({ postText: "Great explainer.", modelSaysOpinion: false, modelLabel: "Opinion", videoVerdicts: verdicts }), true);
  // The text says what the video shows: the post presents it as showing that
  assert.equal(verdictRestsOnVideoClaims({ postText: "Wow, this video shows the dam bursting!", modelSaysOpinion: true, modelLabel: "Opinion", videoVerdicts: verdicts }), false);
  // A post that makes its own claim, or a video with no rated claim
  assert.equal(verdictRestsOnVideoClaims({ postText: "The dam burst yesterday.", modelSaysOpinion: false, modelLabel: "Supported", videoVerdicts: verdicts }), false);
  assert.equal(verdictRestsOnVideoClaims({ postText: "Great explainer.", modelSaysOpinion: true, modelLabel: "Opinion", videoVerdicts: [] }), false);
});

test("a video uploaded with no text takes its verdict from its claims; with text that says what it shows, it does not", () => {
  const verdicts = ["Supported"];
  assert.equal(verdictRestsOnVideoClaims({ postText: "  ", modelSaysOpinion: false, modelLabel: "Supported", videoVerdicts: verdicts }), true);
  assert.equal(verdictRestsOnVideoClaims({ postText: "", modelSaysOpinion: false, modelLabel: "Unverified", videoVerdicts: [] }), false);
  assert.equal(verdictRestsOnVideoClaims({ postText: "This video shows the dam bursting.", modelSaysOpinion: true, modelLabel: "Opinion", videoVerdicts: verdicts }), false);
});

test("an uploaded video sent with a claim keeps the media rule; its spoken facts are exempt, footage and attribution claims are not", () => {
  // The typed claim says what the video shows: the overall verdict does not rest on the video's claims
  assert.equal(verdictRestsOnVideoClaims({ postText: "This video shows the dam bursting.", modelSaysOpinion: false, modelLabel: "Supported", videoVerdicts: ["Supported"] }), false);
  // and "Supported" then needs a source that ties the video to the event
  assert.deepEqual(mediaTieBreach("Supported", { media_tied_by: 0 }, true, () => false), { kind: "media_not_tied", named: null });
  // Within the video, a spoken fact needs no tie; a footage or attribution claim does
  assert.equal(videoClaimTieBreach({ kind: "fact", speaker: null, verdict: "Supported" }, null), null);
  assert.notEqual(videoClaimTieBreach({ kind: "footage", speaker: null, verdict: "Supported" }, null), null);
  assert.notEqual(videoClaimTieBreach({ kind: "attribution", speaker: "Meera Rao", verdict: "Supported" }, null), null);
});

test("a fact-check card's rating is tied only by the fact-checker's own page or upload", () => {
  const page = (url: string, source_type = "fact-checker") => ({ source_type, url });
  assert.equal(factCheckerTied(page("https://www.altnews.in/viral-claim-dam/"), "Alt News"), true);
  assert.equal(factCheckerTied(page("https://www.boomlive.in/fact-check/dam"), "BOOM"), true);
  assert.equal(factCheckerTied(page("https://pib.gov.in/PressReleasePage.aspx", "official"), "PIB Fact Check"), true);
  assert.equal(factCheckerTied(page("https://www.indiatoday.in/fact-check/story/dam", "news"), "India Today Fact Check"), true);
  // Another fact-checker's page, or a site whose name is only a word like "fact", is not its page
  assert.equal(factCheckerTied(page("https://www.boomlive.in/fact-check/dam"), "Alt News"), false);
  assert.equal(factCheckerTied(page("https://fact.example/dam", "other"), "Fact Crescendo"), false);
  assert.equal(factCheckerTied(page("https://hilltimes.example/story", "news"), "Valley Fact Desk"), false);
  // On social media only its own account counts
  assert.equal(factCheckerTied(page("https://x.com/AltNews/status/1", "social media"), "Alt News"), true);
  assert.equal(factCheckerTied(page("https://x.com/someone/status/1", "social media"), "Alt News"), false);
  assert.equal(factCheckerTied(null, "Alt News"), false);
});

test("a fact-check claim needs the fact-checker's own page to be Supported", () => {
  const claim = { kind: "fact_check" as const, speaker: "Alt News", verdict: "Supported" };
  assert.match(videoClaimTieBreach(claim, null) ?? "", /no cited source shows Alt News published that rating/);
  assert.match(videoClaimTieBreach(claim, news("Alt News rated the dam claim false")) ?? "", /no cited source shows/);
  assert.equal(videoClaimTieBreach(claim, { ...news("x"), source_type: "fact-checker", url: "https://www.altnews.in/dam" }), null);
  assert.equal(videoClaimKind("fact_check", "Alt News rated the dam claim False.", "Alt News"), "fact_check");
  assert.equal(videoClaimKind("fact_check", "A card rated the dam claim False.", ""), "fact");
});

test("a claim that says what an image shows is a footage claim, and its tie names the image", () => {
  assert.equal(videoClaimKind("fact", "This photo shows the dam bursting last week.", null), "footage");
  assert.equal(videoClaimKind("fact", "इस तस्वीर में बांध टूटता दिख रहा है", null), "footage");
  assert.match(videoClaimTieBreach({ kind: "footage", speaker: null, verdict: "Supported" }, null, "image") ?? "", /what the image shows, and no cited source ties this image/);
});

test("a fact-check card is tied by the fact-checker's Fact Check API entry too, never by another's", () => {
  const entry = (publisher: string, url = "https://hillpress.example/fc/1") => ({ source_type: "fact-checker", url, kind: "fact_check", publisher });
  assert.equal(sameFactChecker("HPB FACT CHECK", "HPB Fact Check"), true);
  assert.equal(sameFactChecker("Valley Facts", "ValleyFacts"), true);
  assert.equal(sameFactChecker("Valley Facts", "Ridge Facts"), false);
  assert.equal(sameFactChecker("Fact Check", "Fact Check Desk"), false);
  assert.equal(factCheckerTied(entry("HPB Fact Check"), "HPB FACT CHECK"), true);
  // Its own account, not any account with "fact" in its name
  assert.equal(factCheckerTied({ source_type: "social media", url: "https://x.com/HPBFactCheck/status/1" }, "HPB FACT CHECK"), true);
  assert.equal(factCheckerTied({ source_type: "social media", url: "https://x.com/FactCheckRidge/status/1" }, "HPB FACT CHECK"), false);
  assert.equal(factCheckerTied(entry("Ridge Facts"), "HPB FACT CHECK"), false);
  // A search result is not an API entry, whatever its publisher field says
  assert.equal(factCheckerTied({ source_type: "news", url: "https://hillpress.example/a", publisher: "HPB Fact Check" }, "HPB FACT CHECK"), false);
  const claim = { kind: "fact_check" as const, speaker: "HPB FACT CHECK", verdict: "Supported" };
  assert.equal(videoClaimTieBreach(claim, { ...entry("HPB Fact Check"), can_tie_media: false, text: "x" }), null);
  assert.match(videoClaimTieBreach(claim, null) ?? "", /the card itself can be forged/);
});

test("a news report that the fact-checker rated this same claim ties a card; one about another claim does not", () => {
  const headline = "Fake claim about the Hill Town minister opening the Ridge dam";
  const report = (text: string, source_type = "news") => ({ source_type, text, url: "https://valleytimes.example/x", can_tie_media: false });
  const same = report("HPB Fact Check calls viral claim fake: the Hill Town minister did not open the Ridge dam, it said.");
  assert.equal(reportsFactCheckRating(same, "HPB Fact Check", headline), true);
  // The same fact-checker rating a different claim
  assert.equal(reportsFactCheckRating(report("HPB Fact Check calls viral letter about a Valley school fake."), "HPB Fact Check", headline), false);
  // Another fact-checker, no rating word, social media, or no headline read
  assert.equal(reportsFactCheckRating(same, "Ridge Facts", headline), false);
  assert.equal(reportsFactCheckRating(report("HPB Fact Check looked at the Hill Town minister and the Ridge dam opening."), "HPB Fact Check", headline), false);
  assert.equal(reportsFactCheckRating(report(same.text, "social media"), "HPB Fact Check", headline), false);
  assert.equal(reportsFactCheckRating(same, "HPB Fact Check", null), false);

  const claim = { kind: "fact_check" as const, speaker: "HPB Fact Check", verdict: "Supported", rated_claim: headline };
  assert.equal(videoClaimTieBreach(claim, same), null);
  assert.match(videoClaimTieBreach(claim, report("HPB Fact Check calls viral letter about a Valley school fake.")) ?? "", /or a report that it rated this claim/);
});

test("a card's rating phrase is not what makes a report about the same claim", () => {
  assert.equal(ratedClaimCore("Fake claim about Chief Minister attending an event where a scarecrow was burnt"), "Chief Minister attending an event where a scarecrow was burnt");
  assert.equal(ratedClaimCore("Misleading claim that the Ridge dam burst"), "the Ridge dam burst");
  assert.equal(ratedClaimCore("फर्जी दावा: बांध टूट गया"), "बांध टूट गया");
  assert.equal(ratedClaimCore("Ridge dam burst"), "Ridge dam burst");

  const headline = "Fake claim about Chief Minister attending an event where a scarecrow was burnt";
  const report = (text: string) => ({ source_type: "news", text, url: "https://valleytimes.example/x" });
  // The same fact-checker calling other claims about the Chief Minister fake does not count
  assert.equal(reportsFactCheckRating(report('HPB Fact Check: Deepfake video falsely shows Chief Minister threatening farmers. "This video is fake," HPB Fact Check said; the Chief Minister made no such claim.'), "HPB Fact Check", headline), false);
  assert.equal(reportsFactCheckRating(report("HPB Fact Check debunks fake letter claiming the Chief Minister resigned"), "HPB Fact Check", headline), false);
  // A report of this same rating does
  assert.equal(reportsFactCheckRating(report("HPB Fact Check: claim that the Chief Minister attended an event where a scarecrow effigy was burnt is fake"), "HPB Fact Check", headline), true);
});

test("a claim matches a card's rated claim by its line or by the relevance check, rating phrase left out", () => {
  const headline = "Fake claim that Mayor Quill opened the Riverton Dam during the Harbor Union strike";
  assert.ok(matchesCardClaim({ claim: "Someone else's wording", transcript_line: headline }, headline));
  assert.ok(matchesCardClaim({ claim: "Mayor Quill opened the Riverton Dam." }, headline));
  assert.ok(!matchesCardClaim({ claim: "The Harbor Union reported record cargo volumes this year." }, headline));
  assert.ok(!matchesCardClaim({ claim: "Mayor Quill opened the Riverton Dam." }, null));
});

test("a source states a claim directly only with every name in it, not one part of it", () => {
  const claim = "Mayor Quill opened the Riverton Dam during the Harbor Union strike";
  assert.ok(statesClaimDirectly("Mayor Quill opened the Riverton Dam on Monday while the Harbor Union strike went on.", claim));
  assert.ok(!statesClaimDirectly("The Harbor Union strike took place around several political events on Monday.", claim));
  assert.ok(!statesClaimDirectly("", claim));
});

test("a claim a fact-check card rates is not Supported unless a cited source states it, and never made Contradicted", () => {
  const headline = "Fake claim that Mayor Quill opened the Riverton Dam during the Harbor Union strike";
  const fact = { kind: "fact" as const, verdict: "Supported", claim: "Mayor Quill opened the Riverton Dam during the Harbor Union strike." };
  // Only one part is in the source: Unverified, with the card named as the reason
  assert.equal(cardRatedClaimBreach(fact, [headline], ["Harbor Union strike protests took place around political events."]), CARD_RATED_CLAIM_REASON);
  assert.equal(cardRatedClaimBreach(fact, [headline], []), CARD_RATED_CLAIM_REASON);
  // A source that states the whole claim keeps it Supported
  assert.equal(cardRatedClaimBreach(fact, [headline], ["Mayor Quill opened the Riverton Dam as the Harbor Union strike continued."]), null);
  // Other ratings, other kinds, claims the card does not rate, and images with no card are left alone
  assert.equal(cardRatedClaimBreach({ ...fact, verdict: "Contradicted" }, [headline], []), null);
  assert.equal(cardRatedClaimBreach({ ...fact, verdict: "Unverified" }, [headline], []), null);
  assert.equal(cardRatedClaimBreach({ ...fact, kind: "fact_check" }, [headline], []), null);
  assert.equal(cardRatedClaimBreach({ ...fact, claim: "The Harbor Union reported record cargo volumes this year." }, [headline], []), null);
  assert.equal(cardRatedClaimBreach(fact, [], []), null);
});

test("a page that is not a fact-check and quotes an AI video's caption word for word does not keep a Supported verdict", () => {
  // Sites that spread a viral clip copy its caption: quoting the post says nothing of where the video is from
  const caption = "Chaos at Northgate airport as every flight is grounded tonight, thousands stranded at the gates";
  const spreader = canTieMedia({
    text: `WATCH: ${caption}. Share this before it gets taken down!`,
    isFactChecker: false,
    passesRelevance: true,
    namesAccount: false,
  });
  assert.equal(spreader, false);
  const data = { overall_verdict: { verdict_label: "Supported" }, media_tied_by: 1 };
  assert.deepEqual(mediaTieBreach("Supported", data, true, (n) => (n === 1 ? spreader : false)), { kind: "media_not_tied", named: 1 });
});
