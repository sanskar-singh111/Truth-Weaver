import React, { useState } from "react";
import { Mic, ExternalLink, AlertOctagon, X, Play } from "lucide-react";
import { SourceCitation, VideoClaim, VideoSpeech } from "../types/verification";
import { CitedText } from "./CitedText";
import { falseClaimsByLine, highlightLine } from "../lib/transcriptHighlight";
import { clock } from "../lib/claimTimeline";
import { videoClaimCardId } from "./ClaimTimeline";
import { useVideoSeek } from "./VideoSeek";
import { claimMediaNoun, imageLineRole } from "../lib/mediaFacts";


const SAYS_LABEL: Record<string, string> = {
  yes: "Yes",
  partly: "Partly",
  no: "No",
  unclear: "Unclear",
};

function VerdictBadge({ verdict }: { verdict: VideoClaim["verdict"] }) {
  const style =
    verdict === "Supported"
      ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border-emerald-300 dark:border-emerald-800"
      : verdict === "Contradicted"
      ? "bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-400 border-rose-300 dark:border-rose-800"
      : verdict === null
      ? "bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-400 border-neutral-300 dark:border-neutral-700"
      : "bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 border-amber-300 dark:border-amber-800";
  return (
    <span className={`text-[10px] font-semibold px-2 py-0.5 rounded border self-start sm:self-auto font-mono uppercase shrink-0 ${style}`}>
      {verdict ? `Verdict: ${verdict}` : "Not rated"}
    </span>
  );
}

const label = "text-[#7D756D] dark:text-neutral-400";

// What each kind of claim needs beyond its sources (see videoClaimKind in server/evidenceRule.ts)
function kindLabel(claim: VideoClaim, from: VideoSpeech["from"]): string {
  const noun = claimMediaNoun(from);
  const speaker = claim.speaker || (claim.kind === "fact_check" ? "a fact-checker" : "a named person");
  switch (claim.kind ?? "fact") {
    case "footage":
      return from === "image" || from === "audio" ? `says what the ${noun} shows: needs a source tying this ${noun} to it` : "says what the footage shows: needs a source tying this video to it";
    case "attribution":
      return from === "image" ? `says ${speaker} posted it: needs a source tying the words to them` : `says ${speaker} said it: needs a source tying the words to them`;
    case "fact_check":
      return `says ${speaker} rated it: needs ${speaker}'s own page showing the rating`;
    default:
      return "states a fact";
  }
}

function ScreenText({ claim }: { claim: VideoClaim }) {
  const screen = claim.screen;
  const fields = screen
    ? ([
        ["Headline", screen.headline],
        ["Outlet or site", screen.outlet],
        ["Date", screen.date],
        ["Slide text", screen.slide_text],
      ].filter(([, value]) => Boolean(value)) as Array<[string, string]>)
    : [];
  return (
    <div className="space-y-1">
      <span className={`${label} font-medium block`}>
        On screen{claim.frame_seconds !== null ? ` at ${clock(claim.frame_seconds)}` : ""}
      </span>
      {fields.length > 0 ? (
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[#2D2A26] dark:text-[#EDE8E1]">
          {fields.map(([name, value]) => (
            <React.Fragment key={name}>
              <dt className={label}>{name}</dt>
              <dd className="break-words min-w-0">&ldquo;{value}&rdquo;</dd>
            </React.Fragment>
          ))}
        </dl>
      ) : (
        <p className={label}>{claim.screen_note || "Not read."}</p>
      )}
    </div>
  );
}

function ShownArticle({ claim }: { claim: VideoClaim }) {
  const shown = claim.shown_article;
  if (!shown) return null;
  return (
    <div className="space-y-1">
      <span className={`${label} font-medium block`}>Article shown in the video</span>
      <p className="text-[#2D2A26] dark:text-[#EDE8E1] break-words">
        Headline on screen: &ldquo;{shown.headline}&rdquo;
        {shown.outlet ? <> ({shown.outlet})</> : null}
      </p>
      {shown.status === "found" && shown.url ? (
        <div className="space-y-1">
          <p className="break-words">
            Found by search:{" "}
            <a href={shown.url} target="_blank" rel="noopener noreferrer" className="text-[#3E664C] dark:text-emerald-400 hover:underline font-medium">
              {shown.title || shown.url}
              <ExternalLink className="w-3 h-3 inline ml-1 align-[-1px]" />
            </a>
            {shown.publisher ? <span className={label}> ({shown.publisher})</span> : null}
            {shown.source_number !== null ? <span className="font-mono text-[10px] ml-1.5">[{shown.source_number}]</span> : null}
          </p>
          <p className={label}>
            Published: {shown.published_date ?? "not stated by the search result or the page"}
            {shown.date_from ? ` (from the ${shown.date_from === "page" ? "page" : "search result"})` : ""}
            {shown.days_before_post !== null ? `, ${shown.days_before_post} day${Math.abs(shown.days_before_post) === 1 ? "" : "s"} before the post` : ""}
            {shown.page_read ? "" : ". The page itself could not be read"}.
          </p>
          {shown.judgment_note && <p className={label}>{shown.judgment_note}</p>}
          <p className={label}>
            Says what the speaker claims: <span className="text-[#2D2A26] dark:text-[#EDE8E1]">{shown.says_claim ? SAYS_LABEL[shown.says_claim] : "Not judged"}</span>
            {" · "}
            Older than the video presents it:{" "}
            <span className="text-[#2D2A26] dark:text-[#EDE8E1]">{shown.older_than_presented ? SAYS_LABEL[shown.older_than_presented] : "Not judged"}</span>
          </p>
        </div>
      ) : (
        <p className={label}>{shown.status === "not_found" ? shown.reason || "The article shown in the video was not found." : shown.reason || "Not searched for."}</p>
      )}
    </div>
  );
}

const ClaimCard: React.FC<{ claim: VideoClaim; citations: SourceCitation[]; speech: VideoSpeech }> = ({ claim, citations, speech }) => {
  const from = speech.from;
  const inImage = from === "image";
  const lineRole = inImage ? imageLineRole(speech.transcript?.segments[claim.segment]?.role) : null;
  // Offered only while the report's player can seek (see VideoSeek)
  const { canSeek, seek } = useVideoSeek();
  return (
    <div
      id={videoClaimCardId(claim.id)}
      // Focused when the claim timeline opens it
      tabIndex={-1}
      className="scroll-mt-4 p-4 rounded-xl bg-[#FDFBF7] dark:bg-[#121110] border border-[#E6E1DA] dark:border-[#2C2824] space-y-3 text-xs focus:outline-2 focus:outline-offset-2 focus:outline-[#3E664C] dark:focus:outline-emerald-400"
    >
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
        <div className="flex items-start gap-3 min-w-0">
          {claim.frame_thumbnail && claim.frame_seconds !== null && (
            <figure className="shrink-0 w-16 sm:w-20 space-y-0.5">
              <img
                src={claim.frame_thumbnail}
                alt={`Frame of the video at ${clock(claim.frame_seconds)}, where ${claim.id} is said`}
                className="w-full max-h-36 object-contain rounded-sm bg-black border border-[#E6E1DA] dark:border-[#2C2824]"
              />
              <figcaption className="font-mono text-[9px] leading-tight text-[#7D756D] dark:text-neutral-400">This video at {clock(claim.frame_seconds)}</figcaption>
            </figure>
          )}
          <div className="space-y-1 min-w-0">
            <span className="font-mono text-[10px] text-[#7D756D] dark:text-neutral-400">
              {claim.id} · {inImage ? `in the ${lineRole}` : `said at ${clock(claim.start)}`} · {kindLabel(claim, from)}
            </span>
            <p className="font-semibold text-[#2D2A26] dark:text-[#EDE8E1] break-words">{claim.claim}</p>
            {canSeek && !inImage && (
              <button
                type="button"
                onClick={() => seek(claim.start)}
                className="no-print mt-1 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[#D9D2C8] dark:border-[#3A3530] bg-white dark:bg-[#1E1B18] text-[11px] font-medium text-[#2D2A26] dark:text-[#EDE8E1] hover:border-[#3E664C] dark:hover:border-emerald-500 cursor-pointer focus:outline-2 focus:outline-offset-1 focus:outline-[#3E664C] dark:focus:outline-emerald-400"
              >
                <Play className="w-3 h-3" aria-hidden="true" />
                Play this moment ({clock(claim.start)})
              </button>
            )}
          </div>
        </div>
        <VerdictBadge verdict={claim.verdict} />
      </div>
      {claim.names && claim.names.length > 0 && (
        <p className={`${label} break-words`}>
          Names:{" "}
          {claim.names
            .map(
              (n) =>
                inImage
                  ? `${n.name} (${n.from === "line" ? "in this line" : n.from === "before" ? "in the lines just before" : n.from === "context" ? "from context: elsewhere in the image" : "written nowhere"})`
                  : `${n.name} (${n.from === "line" ? "said in this line" : n.from === "before" ? "said just before" : n.from === "context" ? `from context: elsewhere in the ${claimMediaNoun(from)}, on screen or in the post` : "said nowhere"})`
            )
            .join(", ")}
        </p>
      )}
      {(claim.uncertain ?? []).map((note, i) => (
        <p key={i} className="text-amber-700 dark:text-amber-400 break-words">
          {note}
        </p>
      ))}
      {claim.number_check && claim.number_check.status !== "ok" && (
        <p className="text-amber-700 dark:text-amber-400 break-words">
          The picked claim said {claim.number_check.picked.join(", ")}, which is not what the {inImage ? "text says" : "speaker said"}
          {claim.number_check.said.length > 0 ? ` (${claim.number_check.said.join(", ")})` : ""}, so{" "}
          {claim.number_check.status === "fixed"
            ? inImage
              ? "it now uses the written number."
              : "it now uses the spoken number."
            : inImage
            ? "the claim is the line itself."
            : "the claim is the transcript line itself."}
        </p>
      )}
      <div className="space-y-1">
        <span className={`${label} font-medium block`}>{inImage ? `Text line (the ${lineRole}, as read by a model)` : "Transcript line"}</span>
        <p className="italic text-[#5C554E] dark:text-[#D6CEC3] break-words">&ldquo;{claim.transcript_line}&rdquo;</p>
      </div>
      {(from ?? "video") === "video" && <ScreenText claim={claim} />}
      <ShownArticle claim={claim} />
      <div className="space-y-1">
        <span className={`${label} font-medium block`}>
          Search{claim.topic ? <> for its topic, &ldquo;{claim.topic}&rdquo;</> : " for this claim"}
        </span>
        <p className={`${label} break-words`}>
          {claim.search?.status === "ran" ? (
            <>
              {claim.search.for === "article" ? "For the article shown at " : claim.search.lead && claim.search.lead !== claim.id ? `Shared with ${claim.search.lead}, ` : ""}
              {claim.search.for === "article" ? `${claim.search.lead}: ` : ""}
              &ldquo;{claim.search.query}&rdquo;: {claim.search.results} result{claim.search.results === 1 ? "" : "s"},{" "}
              {claim.search.added} added to the sources
              {claim.source_numbers.length > 0 ? <span className="font-mono"> ({claim.source_numbers.map((n) => `[${n}]`).join(", ")})</span> : null}.
            </>
          ) : (
            claim.search?.reason || "No search of its own."
          )}
        </p>
        {claim.fact_check && (
          <p className={`${label} break-words`}>
            Its own fact-check lookup (Google Fact Check API):{" "}
            {claim.fact_check.status === "error" ? "failed" : claim.fact_check.status === "not_configured" ? "not configured on this server" : `${claim.fact_check.hits} found`}.
          </p>
        )}
        {claim.relevant_sources && claim.relevant_sources.length > 0 && (
          <p className={`${label} break-words`}>
            Sources that speak to it: <span className="font-mono">{claim.relevant_sources.map((n) => `[${n}]`).join(", ")}</span>
          </p>
        )}
      </div>
      {(claim.reasoning || claim.verdict_note) && (
        <div className="pt-2 border-t border-[#E6E1DA]/60 dark:border-[#2C2824] space-y-1 leading-relaxed">
          {claim.reasoning && (
            <p className="text-[#5C554E] dark:text-[#D6CEC3]">
              <CitedText text={claim.reasoning} citations={citations} />
            </p>
          )}
          {claim.verdict_note && <p className="text-amber-700 dark:text-amber-400">{claim.verdict_note}</p>}
        </div>
      )}
    </div>
  );
};

/**
 * The transcript's lines, with the exact words of each claim rated Contradicted or Misleading
 * highlighted in red, underlined and labelled with its verdict. Each highlight is a button:
 * tapping or focusing it shows the claim's verdict, reasoning and sources under its line.
 */
const TranscriptLines: React.FC<{ speech: VideoSpeech; citations: SourceCitation[] }> = ({ speech, citations }) => {
  const segments = speech.transcript?.segments ?? [];
  const byLine = falseClaimsByLine<VideoClaim>(speech.claims);
  const [activeId, setActiveId] = useState<string | null>(null);
  // A line of speech plays from its time when the report's player can seek (not a line read in an image)
  const { canSeek, seek } = useVideoSeek();
  const seekable = canSeek && speech.from !== "image";
  return (
    <ol className="space-y-1">
      {segments.map((seg, i) => {
        const claim = byLine.get(i);
        const open = Boolean(claim && activeId === claim.id);
        const panelId = claim ? `transcript-claim-${claim.id}` : undefined;
        const sources = claim ? citations.filter((c) => (claim.relevant_sources ?? []).includes(c.number)) : [];
        return (
          <li key={i} className={`grid ${speech.from === "image" ? "grid-cols-[6.5rem_1fr]" : "grid-cols-[3rem_1fr]"} gap-2`}>
            {seekable ? (
              <button
                type="button"
                onClick={() => seek(seg.start)}
                aria-label={`Play from ${clock(seg.start)}`}
                className="self-start font-mono text-[10px] font-semibold text-left text-[#3E664C] dark:text-emerald-400 hover:underline pt-0.5 cursor-pointer focus:outline-2 focus:outline-offset-1 focus:outline-[#3E664C] dark:focus:outline-emerald-400"
              >
                {clock(seg.start)}
              </button>
            ) : (
              <span className="font-mono text-[10px] text-[#7D756D] dark:text-neutral-400 pt-0.5 break-words">{speech.from === "image" ? imageLineRole(seg.role) : clock(seg.start)}</span>
            )}
            <div className="min-w-0">
              <span
                // Pressing the line plays from it too, except on a highlighted claim, which opens its verdict
                onClick={seekable ? (e) => !(e.target as Element).closest("mark") && seek(seg.start) : undefined}
                title={seekable ? `Play from ${clock(seg.start)}` : undefined}
                className={`text-[#2D2A26] dark:text-[#EDE8E1] break-words ${seekable ? "cursor-pointer hover:bg-[#F4F1EC] dark:hover:bg-[#282420] rounded-xs" : ""}`}
              >
                {claim
                  ? highlightLine(seg.text, claim).map((piece, j) =>
                      piece.claimId ? (
                        // A mark, not a button, so the highlight wraps with the line it is in
                        <mark
                          key={j}
                          role="button"
                          tabIndex={0}
                          aria-expanded={open}
                          aria-controls={panelId}
                          aria-label={`"${piece.text}": rated ${claim.verdict}. Show why.`}
                          // Focus and a tap both open it (a tap focuses first); Close or Escape shuts it
                          onClick={() => setActiveId(claim.id)}
                          onFocus={() => setActiveId(claim.id)}
                          onKeyDown={(e) => {
                            if (e.key === "Escape") setActiveId(null);
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              setActiveId(claim.id);
                            }
                          }}
                          className="bg-rose-500/25 hover:bg-rose-500/35 dark:bg-rose-500/35 dark:hover:bg-rose-500/45 text-rose-950 dark:text-rose-100 underline decoration-rose-600 dark:decoration-rose-400 decoration-2 underline-offset-2 px-1 py-0.5 rounded-xs font-semibold cursor-pointer box-decoration-clone focus:outline-2 focus:outline-offset-1 focus:outline-rose-600 dark:focus:outline-rose-400"
                        >
                          {piece.text}
                          <span className="ml-1 inline-flex items-center gap-0.5 align-[1px] px-1 rounded-xs whitespace-nowrap bg-rose-600 dark:bg-rose-500 text-white text-[9px] font-mono uppercase tracking-wide no-underline">
                            <AlertOctagon className="w-2.5 h-2.5" aria-hidden="true" />
                            {claim.verdict}
                          </span>
                        </mark>
                      ) : (
                        <React.Fragment key={j}>{piece.text}</React.Fragment>
                      )
                    )
                  : seg.text}
              </span>
              {claim && open && (
                <div
                  id={panelId}
                  role="region"
                  aria-label={`Why claim ${claim.id} was rated ${claim.verdict}`}
                  className="mt-1.5 mb-1 p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800/80 space-y-1.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-rose-700 dark:text-rose-300 font-bold text-[11px]">
                      {claim.id}: rated {claim.verdict}
                    </p>
                    <button
                      type="button"
                      onClick={() => setActiveId(null)}
                      className="text-rose-600 dark:text-rose-400 hover:text-rose-800 dark:hover:text-rose-200 cursor-pointer px-1"
                      aria-label="Close"
                      title="Close"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <p className="text-rose-900 dark:text-rose-100 break-words">{claim.claim}</p>
                  {claim.reasoning && (
                    <p className="text-rose-800 dark:text-rose-200 leading-relaxed break-words">
                      <CitedText text={claim.reasoning} citations={citations} />
                    </p>
                  )}
                  <p className="text-rose-800 dark:text-rose-200 break-words">
                    Source{sources.length === 1 ? "" : "s"}:{" "}
                    {sources.length > 0
                      ? sources.map((src, k) => (
                          <React.Fragment key={src.number}>
                            {k > 0 ? ", " : ""}
                            <a href={src.url} target="_blank" rel="noopener noreferrer" className="underline font-medium hover:text-rose-950 dark:hover:text-white">
                              [{src.number}] {src.publisher || src.title || src.url}
                              <ExternalLink className="w-3 h-3 inline ml-0.5 align-[-1px]" aria-hidden="true" />
                            </a>
                          </React.Fragment>
                        ))
                      : "none listed"}
                  </p>
                </div>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
};

/**
 * "Claims made in the video": the claims picked from a linked video's machine transcript, each
 * with its transcript line and time, what was on screen, the article shown (found or not) and
 * its verdict, then the transcript itself, collapsed. The same for an audio file's speech, and
 * for the text read in an uploaded image, line by line with what each line is.
 */
export const VideoClaimsSection: React.FC<{
  speech: VideoSpeech;
  citations: SourceCitation[];
  speakerAttribution?: { speaker: string; tied_by: number | null; tied: boolean; note: string } | null;
  // The uploaded file's player, shown just above the transcript
  player?: React.ReactNode;
}> = ({ speech, citations, speakerAttribution, player }) => {
  const transcript = speech.transcript;
  const limits = speech.groq_limits;
  // Checked: rated, with at least one numbered source that speaks to the claim
  const checked = speech.claims.filter((c) => c.verdict && (c.relevant_sources?.length ?? 0) > 0).length;
  const highlighted = falseClaimsByLine<VideoClaim>(speech.claims).size;
  const noun = claimMediaNoun(speech.from);
  const inImage = speech.from === "image";
  // Claims read in an opinion post's image: the post keeps its Opinion rating
  const opinionImage = speech.opinion_post_image;
  const about = inImage
    ? transcript
      ? (opinionImage
          ? `The post's own text is an opinion and keeps that rating, but its image shows news-like text (${opinionImage.signs.join("; ")}), so its claims were checked on their own. `
          : "") +
        `The image's text was read, line by line, by a model (${transcript.model}) in ${transcript.seconds}s, and ` +
        (speech.claim_picker
          ? `${speech.claims.length === 0 ? "no check-worthy factual claim was found in it" : `its check-worthy claims were picked by ${speech.claim_picker}`}. `
          : "no model picked claims from it. ") +
        "Who posted a post shown in the image, and a fact-check card's rating, are checked as claims of their own. The image itself is never evidence: only sources found by search are."
      : "No text was read in the image."
    : transcript
    ? `The ${noun}'s speech was transcribed by a machine (Groq, ${transcript.model}) in ${transcript.seconds}s, and ` +
      (speech.claim_picker
        ? `${speech.claims.length === 0 ? "no check-worthy factual claim was found in it" : `its check-worthy claims were picked by ${speech.claim_picker}`}. `
        : "no claims were picked from it. ") +
      (speech.from === "audio"
        ? "The audio file itself is never evidence: only sources found by search are."
        : "The text on screen at each claim was read from one frame by a model. A screenshot in the video is never evidence by itself: only sources found by search are.")
    : `The ${noun}'s speech was not transcribed.`;
  return (
    <div className="print-flow p-6 rounded-xl bg-white dark:bg-[#1E1B18] border border-[#E6E1DA] dark:border-[#2C2824] shadow-xs space-y-4">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-[#7D756D] dark:text-[#9E9589] flex items-center gap-2">
        <Mic className="w-4 h-4 text-violet-500" />
        Claims made in the {noun}
      </h3>

      {speech.claims.length > 0 && (
        <p className="text-sm font-semibold text-[#2D2A26] dark:text-[#EDE8E1]">
          {speech.claims.length} claim{speech.claims.length === 1 ? "" : "s"} found, {checked} checked
          <span className={`block text-[11px] font-normal leading-relaxed ${label}`}>
            Checked means rated with at least one source that speaks to the claim.{" "}
            {opinionImage
              ? "These claims are rated on their own: they do not change the post's Opinion rating."
              : `When the overall verdict rests on the ${noun}, it comes from the 3 most important claims; any other claim rated Contradicted or Misleading stops it from being Supported.`}
          </span>
        </p>
      )}

      <p className={`text-[11px] leading-relaxed ${label}`}>
        {about}
        {speech.reason ? ` ${speech.reason}` : ""}
      </p>

      {speakerAttribution && (
        <p className={`text-xs leading-relaxed ${speakerAttribution.tied ? "text-[#2D2A26] dark:text-[#EDE8E1]" : "text-amber-700 dark:text-amber-400"}`}>
          Who is speaking: the post or the video says it is {speakerAttribution.speaker}. {speakerAttribution.note}
        </p>
      )}

      {speech.claims.length > 0 && (
        <div className="space-y-3">
          {speech.claims.map((claim) => (
            <ClaimCard key={claim.id} claim={claim} citations={citations} speech={speech} />
          ))}
        </div>
      )}

      {player && transcript && transcript.segments.length > 0 && <div className="pt-1">{player}</div>}

      {transcript && transcript.segments.length > 0 && (
        <details className="group text-xs rounded-xl border border-[#E6E1DA] dark:border-[#2C2824] bg-[#FDFBF7] dark:bg-[#121110]">
          <summary className="cursor-pointer select-none px-4 py-3 font-medium text-[#2D2A26] dark:text-[#EDE8E1]">
            {inImage ? "Text read in the image" : "Machine transcript"} ({transcript.segments.length} line{transcript.segments.length === 1 ? "" : "s"}
            {transcript.language ? `, ${transcript.language}` : ""}
            {transcript.script ? `, ${transcript.script} script` : ""}): may contain errors
            {highlighted > 0 && (
              <span className="block sm:inline sm:ml-2 mt-1 sm:mt-0 font-semibold text-rose-700 dark:text-rose-400">
                <AlertOctagon className="w-3.5 h-3.5 inline mr-1 align-[-2px]" aria-hidden="true" />
                {highlighted} false statement{highlighted === 1 ? "" : "s"} highlighted
              </span>
            )}
          </summary>
          <div className="px-4 pb-4 space-y-1.5">
            <p className={`text-[11px] ${label}`}>
              {inImage ? `Read by ${transcript.model}. Words, names and numbers can be misread.` : `Made by ${transcript.model} on Groq. Words, names and numbers can be misheard.`}
              {transcript.detected_language ? ` Language detected: ${transcript.detected_language}.` : ""}
              {transcript.asked_language
                ? transcript.language && transcript.language !== transcript.detected_language
                  ? ` Transcribed again with the language set to Hindi, and that transcript is shown.`
                  : ` Transcribed again with the language set to Hindi, but that did not give a Devanagari transcript, so the first one is shown.`
                : ""}
              {transcript.dropped_segments > 0
                ? ` ${transcript.dropped_segments} line${transcript.dropped_segments === 1 ? " was" : "s were"} left out because the model marked ${transcript.dropped_segments === 1 ? "it" : "them"} as unlikely speech.`
                : ""}
            </p>
            {highlighted > 0 && (
              <p className={`text-[11px] ${label}`}>
                Red, underlined and labelled: the words of a claim rated Contradicted or Misleading. Tap or focus one to see its verdict and source.
              </p>
            )}
            <TranscriptLines speech={speech} citations={citations} />
          </div>
        </details>
      )}

      {limits && (
        <p className={`text-[11px] leading-relaxed break-words ${label}`}>
          Groq&apos;s rate limits, as its x-ratelimit headers reported them for this transcription:{" "}
          <span className="font-mono">
            {Object.keys(limits.headers)
              .sort()
              .map((name) => `${name} ${limits.headers[name]}`)
              .join(", ")}
            {limits.retry_after ? `, retry-after ${limits.retry_after}` : ""}
          </span>
          .
        </p>
      )}
    </div>
  );
};
