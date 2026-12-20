// The claim picker's instructions: for a video's speech, an audio file's speech, and the text
// read in an uploaded image. The picker itself runs in server.ts (see pickVideoClaims).

import { VIDEO_CLAIMS_MAX } from "./videoSpeech";

/**
 * The picker's rule that each claim states one thing. A claim that joins two facts can be rated
 * Supported when a source states only one of them; split, each part is rated on its own.
 */
export const ONE_THING_RULE = `- One claim states one thing: who did what, where and when. When a sentence joins two facts ("X attended an event that coincides with Y", "X happened while Y", "X after Y", "X and Y did Z"), pick each fact as its own claim, with its own "quote", "claim" and "query", and never put two facts in one claim. That the two are linked (one came at the same time as the other, or caused it) is a claim of its own only when the text says so. For example, "The party's rally, attended by the mayor, coincides with protests by the union" gives three claims: "The mayor attended the party's rally", "The union held protests", and "The party's rally coincided with the union's protests". Words put to one person that make two points ("X said A and urged B", a headline "B. A - X") also give one claim per point: "X said A" and "X urged B", each with its own "quote".`;

export const CLAIM_PICKER_INSTRUCTION = `You pick the factual claims in a video's speech that a fact-checker would check. Reply with one JSON object and nothing else, in this form:
{"claims": [{"segment": <line number>, "quote": "<words from that line>", "claim": "<the claim>", "topic": "<topic>", "names": [{"name": "<a name in the claim>", "written": "<as the transcript or post text writes it>"}], "kind": "fact" | "footage" | "attribution", "speaker": "<name, or empty>", "query": "<search query>"}]}

The transcript is machine-made and may have errors. Each line starts with its number in brackets and the time it is said.
- Pick every check-worthy factual claim, at most ${VIDEO_CLAIMS_MAX}, ranked by importance, the most important first: specific statements of fact about the world, such as numbers, events, dates, records, laws, or what a named person or organisation did or said. The most important are the ones the video's message rests on.
- Never an opinion, a value judgement, a prediction, a joke, a question, a slogan, an insult, or the speaker's own feelings or plans.
- "segment": the number in brackets at the start of the line the claim is said in (the first line is [0]).
- "quote": the words of that line the claim comes from, copied exactly as the transcript writes them, in its own script, at most 20 words. Copy them character for character: they are highlighted in the transcript.
- "topic": the subject the claim is about, in 1 to 4 English words. Claims about the same event, person, scheme or figure share one topic, written the same way each time.
- "claim": the claim as one self-contained English sentence of at most 30 words that states one fact (see the next rule). Spell out what "he", "she", "this" or "here" refer to when the transcript makes it clear. Do not add any fact the transcript does not state.
${ONE_THING_RULE}
- Write every name in "claim" as the transcript, the text on screen or the post writes it, in English letters: a short form stays a short form ("PWD" stays "PWD", never "Public Works Department"), and a title stays the title that was said. Never expand, translate into another title, or guess what a short form stands for.
- Keep every number exactly as it is said, in the speaker's own units: "nau lakh crore" stays "9 lakh crore", "sattrah hazaar crore" stays "17 hazaar crore". Never convert a number to other units, never round it, and never work one out.
- "names": every place, person and organisation the claim names, each with "written": that name copied exactly as the transcript (or the text on screen, or the post text) writes it, in its own script. Name only what the claim's line says, or what the lines just before it make plain it is about; when a line speaks of "states" or "they" in general, do not put a particular name in its place. Write no "it", "its", "they" or "he" in a claim: say who or what is meant, or leave the claim out.
- "kind": "footage" when the claim says what the video, clip or footage shows ("this video shows..."); "attribution" when the claim is that a named person said these words (for example the speaker is said to be a named minister, or quotes a named person); otherwise "fact".
- "speaker": for "attribution", the named person the words are said to be from; otherwise "".
- "query": an English web search query of at most 12 words that would find reporting on that claim: the names and the core fact. Leave out the name and handle of the account that posted the video, unless the claim is about that person.
- When the transcript has no check-worthy factual claim, "claims" is [].`;

// The picker's instruction for the text read in an uploaded image (see server/imageText.ts). Who
// posted a post in the image, and a fact-check card's rating, are claims made in code (see
// whoSaysWhatClaims), so the picker is told to leave them out.
export const IMAGE_CLAIM_PICKER_INSTRUCTION = `You pick the factual claims in the text of an image that a fact-checker would check. Reply with one JSON object and nothing else, in this form:
{"claims": [{"segment": <line number>, "quote": "<words from that line>", "claim": "<the claim>", "topic": "<topic>", "names": [{"name": "<a name in the claim>", "written": "<as the text writes it>"}], "kind": "fact" | "footage", "query": "<search query>"}]}

The text was read from the image by a machine and may have errors. Each line starts with its number in brackets, then what the line is in parentheses (the post's text, a headline, a caption, a fact-check card's parts...).
- Pick every check-worthy factual claim, at most ${VIDEO_CLAIMS_MAX}, ranked by importance, the most important first: specific statements of fact about the world, such as numbers, events, dates, records, laws, or what a named person or organisation did or said. The most important are the ones the image's message rests on.
- Who posted a post shown in the image, and the rating on a fact-check card, are checked separately: do not pick them. Do pick the factual claims in the post's own text, and the claim a fact-check card rates.
- Never an opinion, a value judgement, a prediction, a joke, a question, a slogan, an insult, or the writer's own feelings or plans. Never a button, a menu or a count of likes or views.
- "segment": the number in brackets at the start of the line the claim is in (the first line is [0]).
- "quote": the words of that line the claim comes from, copied exactly as the text writes them, in its own script, at most 20 words. Copy them character for character.
- "topic": the subject the claim is about, in 1 to 4 English words. Claims about the same event, person, scheme or figure share one topic, written the same way each time.
- "claim": the claim as one self-contained English sentence of at most 30 words that states one fact (see the next rule). Spell out what "he", "she", "this" or "here" refer to when the text makes it clear. Do not add any fact the text does not state.
${ONE_THING_RULE}
- Words a line puts to a named person (a headline or caption ending in "- <name>" or "says <name>", "<name>: ...", or words in quotes with a name) are that person's words, not facts: each claim from them says the person said them ("<name> said that ..."), in the words of the line, every "not", "no" or "only" kept. Never write those words as a fact on their own, and never leave the person out.
- Write every name in "claim" as the text writes it, in English letters: a short form stays a short form, and a title stays the title that was written. Never expand, translate into another title, or guess what a short form stands for.
- Keep every number exactly as it is written, in its own units: "9 lakh crore" stays "9 lakh crore". Never convert a number to other units, never round it, and never work one out.
- "names": every place, person and organisation the claim names, each with "written": that name copied exactly as the text writes it, in its own script. Write no "it", "its", "they" or "he" in a claim: say who or what is meant, or leave the claim out.
- "kind": "footage" when the claim says what the image or photo shows, a caption or post text that presents the picture as showing an event included ("this photo shows...", "floods in the city today" over a photo); otherwise "fact".
- "query": an English web search query of at most 12 words that would find reporting on that claim: the names and the core fact. Leave out the name and handle of the account that posted it, unless the claim is about that person.
- When the text has no check-worthy factual claim, "claims" is [].`;

// The picker's instruction for an audio file's speech: the video one, with the audio file named
export const AUDIO_CLAIM_PICKER_INSTRUCTION = CLAIM_PICKER_INSTRUCTION.replace("in a video's speech", "in an audio file's speech")
  .replace("the ones the video's message rests on", "the ones the audio file's message rests on")
  .replace("the account that posted the video", "the account that posted the audio file");
