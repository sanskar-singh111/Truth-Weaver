import React from "react";
import { ContactLine, ExternalLink, LegalPage, LegalSection } from "../components/LegalPage";

interface Provider {
  name: string;
  sent: React.ReactNode;
  terms: React.ReactNode;
  links: Array<{ label: string; href: string }>;
}

// What each outside service receives from this app's server, and what that service's own
// terms say about it. Keep in step with server.ts when a provider or what it is sent changes.
const PROVIDERS: Provider[] = [
  {
    name: "Google Gemini API (first model tier)",
    sent: (
      <>
        The text you submit, the text read from a link you submit, the search results and fact-checks found for it,
        and any detector readings. An uploaded image, video or audio file is sent as well; for a linked video, up to
        four frames cut from it, spread across its length; for a linked social post, its first image (scaled down when it is larger than 1536
        pixels). Before the search, Gemini&apos;s smallest model is sent a linked social post&apos;s image, or up to
        four frames cut from its video, to list what is visible in them (a subject line or headline, the names of
        people and organisations and the dates written in them, the kind of place, other readable text and
        objects) for the search step. That model is told not to copy phone numbers, email addresses, street
        addresses, ID or account numbers or number plates, and before the notes are logged, used, saved or shown
        the server removes email addresses and any run of six or more digits (phone numbers, PIN codes, ID numbers),
        so these personal details are left out of the notes. For a linked or uploaded video whose speech is checked (see Groq), that
        model is also sent up to five more frames (as this service is set up), each cut at a moment the speaker makes a claim and labelled with
        that line of the machine transcript, to read the headline, outlet or site name, date and slide text shown
        on screen, under the same filter. The answering model is then sent those claims: their transcript lines,
        times and the text read on screen. When no Groq key can be used, that model is also sent the text of a
        linked social post (with its author&apos;s name and handle, the profile bio and location when the post&apos;s
        page gives them, the month it was posted, and those notes on its media), or of a long claim, to write the
        search query, and a claim in Hindi to be translated into English for the search; and when Groq does not
        pick a video&apos;s claims, the video&apos;s machine transcript and the post&apos;s text, to pick them.
        For an image you upload with no claim and no link, that smallest model is sent the image (scaled down when it
        is larger than 1536 pixels) to list the same notes and to read every line of its text (at most 40, under the
        same instruction not to copy those personal details, and the same filter), each with what it is: a
        post&apos;s author or text, a fact-check card&apos;s publisher, claim or rating, a headline, a caption.
        The answering model is then sent the claims picked from those lines. When Groq does not pick them, the
        lines are sent to Gemini&apos;s smallest model to pick them.
      </>
    ),
    terms: (
      <>
        This service uses the Gemini API&apos;s unpaid tier. Google&apos;s terms for it say that submitted content and
        responses are used to provide, improve and develop Google products and machine-learning technologies, that
        human reviewers may read, annotate and process the input and output (after Google disconnects it from the
        account and API key), and that sensitive, confidential or personal information should not be submitted.
      </>
    ),
    links: [
      { label: "Gemini API Additional Terms of Service", href: "https://ai.google.dev/gemini-api/terms" },
      { label: "Google Privacy Policy", href: "https://policies.google.com/privacy" },
    ],
  },
  {
    name: "Groq (second model tier)",
    sent: (
      <>
        When Gemini does not answer: the same text as above (your claim, the text read from a link, the sources and
        readings, and a video&apos;s claims with their transcript lines and on-screen text). For a social post&apos;s
        linked video, and for a video you upload, of up to five minutes, the video&apos;s audio track is sent to Groq&apos;s speech-to-text model
        (and so is an audio file you upload: an MP3, M4A, AAC or OGG file of up to five minutes, or a WAV, AIFF or FLAC
        file of up to two minutes, re-encoded to 16 kHz mono FLAC when its format needs it; a longer one is not sent)
        (whisper-large-v3-turbo) to make a transcript with times, and that transcript, with the post&apos;s text and
        the month it was posted, to Groq&apos;s gpt-oss-20b to pick up to 15 factual claims from it. For an image you
        upload with no claim, the lines of text read in it (see Google Gemini API) are sent to that model to pick
        its claims. The image itself is sent to Groq only when neither Gemini&apos;s smallest model nor
        OpenRouter&apos;s free models can read it (for example, they are overloaded or time out): then that one image,
        with the same labels and instruction, goes to Groq&apos;s vision model (qwen/qwen3.8-27b) to read its text.
        No other file is sent to Groq. Groq&apos;s gpt-oss models are also sent the text of a linked social
        post (with its author&apos;s name and handle, the profile bio and location when the post&apos;s page gives
        them, the month it was posted, the notes Gemini (or, when Gemini writes none, OpenRouter, or for an image you upload, Groq) wrote on what its image or video frames show, with phone numbers, email addresses and
        street addresses left out, and the claims picked from its video&apos;s transcript), or of a
        long claim, to write the search query, and Groq&apos;s smallest
        model a claim in Hindi to translate it into English for the search.
      </>
    ),
    terms: (
      <>
        Groq says it does not keep inference inputs or outputs by default, but may log them temporarily, for up to
        30 days, to troubleshoot errors or investigate suspected abuse.
      </>
    ),
    links: [
      { label: "Groq: Your data", href: "https://console.groq.com/docs/your-data" },
      { label: "Groq Privacy Policy", href: "https://groq.com/privacy-policy" },
    ],
  },
  {
    name: "OpenRouter (third model tier)",
    sent: (
      <>
        When Gemini and Groq do not answer: the same text as above, a video&apos;s claims with their transcript lines
        and on-screen text included. An uploaded image, or the first image of a
        linked social post, is sent to the models that accept images. When Gemini&apos;s smallest model writes no
        notes on a post&apos;s image, a video&apos;s frames or an image you upload with no claim (see Google Gemini
        API), the same images with the same labels (the post&apos;s image, or up to four frames of the video and the frames cut at its claims with their
        transcript lines) are sent to OpenRouter&apos;s free Gemma 4 models for those notes, under the same
        instruction and the same filter. This service uses OpenRouter&apos;s free (&ldquo;:free&rdquo;) models.
      </>
    ),
    terms: (
      <>
        OpenRouter passes each request to the company hosting the model, under that company&apos;s own terms.
        OpenRouter&apos;s privacy policy says that some model providers may use inputs and outputs for model
        training or improvement, and that OpenRouter does not keep image, audio or video files longer than needed
        to route the request, except for abuse detection, security, billing and legal reasons. Which company hosts a
        free model, and its policy, can change.
      </>
    ),
    links: [
      { label: "OpenRouter Privacy Policy", href: "https://openrouter.ai/privacy" },
      { label: "OpenRouter: provider logging and training", href: "https://openrouter.ai/docs/features/privacy-and-logging" },
    ],
  },
  {
    name: "Tavily (web search)",
    sent: (
      <>
        A search query made from your claim or the text read from your link, written by a model for a social post or
        a long claim (and its English translation for a Hindi claim, Hindi keywords for a claim about India, or the
        same words with &ldquo;fact check&rdquo; added). When a name in a social post could mean two different
        places, people or organisations, a second query for the other meaning. When the first search finds too
        little: a model-written neutral version of the query in English (names and what happened, without the
        claimed outcome or the date) as a news search with a date range around the day of the post, and the same
        in Hindi for a claim about India. When no result comes from a fact-checker, an official source or a news
        outlet, that neutral query (or the claim&apos;s own query) as a news search, with a date range taken from
        the post or the claim, or the last 12 months. For a social post with an image or video, also the
        post&apos;s own first 15 words (links, @handles and hashtags taken out) with &ldquo;fact check&rdquo;
        added, as a search of fact-checkers&apos; sites only. For a video or an audio file whose speech is checked, up to four more
        searches: a query for each topic the claims picked from its machine transcript are grouped under, most
        important first, then, with any search left, the
        headline and outlet of an article shown on screen, as read from a frame. For an image you upload with no
        claim, the same up to four searches for the claims picked from its text; for a screenshot of a post, one of
        them may be the author&apos;s name with the first words of the post, and for a fact-check card, the
        fact-checker&apos;s name with the claim it rates. Email addresses and runs of six or more digits are taken out of these
        queries first. The name and handle of the account that posted something are left out of queries unless the
        claim is about that person.
      </>
    ),
    terms: (
      <>
        Tavily&apos;s privacy policy says it collects query data, may use it to improve its services, and may pass
        queries to third-party search index providers such as Google. It advises not to include personal information
        in a query.
      </>
    ),
    links: [{ label: "Tavily Privacy Policy", href: "https://www.tavily.com/privacy" }],
  },
  {
    name: "SerpAPI (web search, when Tavily is not enough, and reverse image search)",
    sent: (
      <>
        The same search queries as Tavily. For a linked X post whose image the post presents as showing something,
        the public address of that image on X (pbs.twimg.com), for a Google Lens search of where else the same image
        appears. A file you upload is never sent to SerpAPI or Google Lens.
      </>
    ),
    terms: (
      <>
        SerpAPI says it keeps search data for 31 days after a search and then deletes it. This service does not use
        SerpAPI&apos;s ZeroTrace mode, which would prevent that.
      </>
    ),
    links: [{ label: "SerpAPI legal and privacy", href: "https://serpapi.com/legal" }],
  },
  {
    name: "Google Fact Check Tools API",
    sent: (
      <>
        To look up published fact-checks, at most two queries: the model-written neutral version of the search
        query (or, without one, the search query made from your claim or the text read from your link), and a
        short query of the names in it. For a video or an audio file whose speech is checked, also one query for each claim picked
        from its machine transcript (up to 15): the claim&apos;s search query without its numbers. The same for the
        claims picked from the text of an image you upload with no claim.
      </>
    ),
    terms: <>Google&apos;s API terms say Google may use information submitted to its APIs under its privacy policies.</>,
    links: [
      { label: "Google APIs Terms of Service", href: "https://developers.google.com/terms" },
      { label: "Google Privacy Policy", href: "https://policies.google.com/privacy" },
    ],
  },
  {
    name: "Sightengine (AI-generated and deepfake detection)",
    sent: (
      <>
        An uploaded image; an image downloaded from a link you submit; and two frames cut from an uploaded or linked
        video.
      </>
    ),
    terms: (
      <>
        Sightengine says images, videos and audio are deleted after processing by default. This service does not use
        the Sightengine features that keep files (human review, feedback, upload or near-duplicate lists).
      </>
    ),
    links: [
      { label: "Sightengine Privacy Policy", href: "https://sightengine.com/policies/privacy" },
      { label: "Sightengine: data retention after processing", href: "https://sightengine.com/faq/data-retention-after-processing" },
    ],
  },
  {
    name: "Resemble AI (synthetic-voice detection)",
    sent: (
      <>
        Only the web address of linked media, which Resemble AI then downloads. Uploaded files are never sent to
        Resemble AI.
      </>
    ),
    terms: (
      <>
        Resemble AI&apos;s privacy policy says media submitted for detection is deleted after analysis unless it is
        flagged, and that detection results are kept for the duration of the customer&apos;s account.
      </>
    ),
    links: [{ label: "Resemble AI Privacy Policy", href: "https://www.resemble.ai/privacy-policy" }],
  },
];

export default function PrivacyPolicy() {
  return (
    <LegalPage title="Privacy Policy">
      <LegalSection title="In short">
        <ul className="list-disc pl-5 space-y-1.5">
          <li>There are no accounts. The server does not store your results.</li>
          <li>
            To check a claim, the server sends what you submit to the outside services listed below. Some of them may
            keep it, and Google may use it to improve its products and have people read it.
          </li>
          <li>
            Do not submit personal or sensitive information: photos of people, identity documents, private messages,
            health, financial or legal details, or anything you would not want a third party to see.
          </li>
          <li>Your past results are kept in your own browser. The server keeps the result of an uploaded file in memory for up to 24 hours (results, not files; see below).</li>
        </ul>
      </LegalSection>

      <LegalSection title="What you submit and where it goes">
        <p>
          A check starts with what you enter: claim text, a link, an uploaded image, video or audio file (up to 25 MB, or less where the server sets a lower limit),
          or a combination. This server sends it to the services below, from the server&apos;s own address, so they
          see the server rather than your IP address. Each service handles the data under its own terms, summarised
          here as they stood on the date above for the plans this service uses; follow the links for the full text.
        </p>
        <div className="space-y-4">
          {PROVIDERS.map((p) => (
            <div
              key={p.name}
              className="p-4 rounded-xl bg-white dark:bg-[#1E1B18] border border-[#E6E1DA] dark:border-[#2C2824] space-y-2"
            >
              <h4 className="font-semibold text-[#2D2A26] dark:text-[#EDE8E1]">{p.name}</h4>
              <p>
                <span className="font-medium text-[#2D2A26] dark:text-[#EDE8E1]">What is sent: </span>
                {p.sent}
              </p>
              <p>
                <span className="font-medium text-[#2D2A26] dark:text-[#EDE8E1]">What their terms say: </span>
                {p.terms}
              </p>
              <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
                {p.links.map((l) => (
                  <ExternalLink key={l.href} href={l.href}>
                    {l.label}
                  </ExternalLink>
                ))}
              </p>
            </div>
          ))}
        </div>
      </LegalSection>

      <LegalSection title="Pages and posts you link to">
        <p>
          When you submit a link, the server fetches that page itself. For posts it may also ask the platform&apos;s
          public endpoints or helper services for the post&apos;s text and media: for X, one or more of FxTwitter,
          VxTwitter, X&apos;s syndication service and X&apos;s oEmbed service; for YouTube and TikTok, their oEmbed
          services; for Reddit, Reddit&apos;s public JSON. These receive the link, from the server&apos;s address.
        </p>
        <p>
          The server may also fetch the pages of up to two of the sources a search found (fact-checks first, then
          news articles, that are about the claim), to read what they say about it, and, for a video whose speech
          is checked, the page of each article shown on screen that a search finds. Those sites receive only
          the request for their own page, from the server&apos;s address.
        </p>
        <p>
          For each of those pages that names a preview image (its og:image), the server also fetches that image
          from wherever the page says it is hosted, often the publisher&apos;s image server: only JPEG, PNG or WebP,
          up to 2 MB. No page is fetched for its image alone. The host receives only the request for the image, from
          the server&apos;s address. The server shrinks the image and sends it inside the result.
        </p>
      </LegalSection>

      <LegalSection title="What your browser loads from others">
        <ul className="list-disc pl-5 space-y-1.5">
          <li>
            The page&apos;s fonts come from Google Fonts, so Google receives your IP address when the page loads (
            <ExternalLink href="https://policies.google.com/privacy">Google Privacy Policy</ExternalLink>).
          </li>
          <li>
            A source&apos;s preview image, marked &ldquo;Image from&rdquo; its publisher, comes inside the result from
            this server, so your browser loads nothing from the publisher to show it.
          </li>
          <li>
            Other images and previews in a result load from the sites that host them. A result for an X post or a YouTube
            video can show that platform&apos;s own player, which loads from X or YouTube under their terms and may set
            their cookies. When this server&apos;s media relay is on, X videos played directly in the page are relayed
            through this server; when it is off, the page shows the video&apos;s thumbnail, a link to the post and a
            &ldquo;Play from X&rdquo; button.
          </li>
          <li>
            Pressing &ldquo;Play from X&rdquo; loads the video from X&apos;s servers (video.twimg.com), not through this
            server, so X receives your IP address and browser details, as it would if you watched the video on X.
            Nothing is loaded from X until you press it, and the page sends X no referrer.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="What the server keeps">
        <ul className="list-disc pl-5 space-y-1.5">
          <li>
            <span className="font-medium text-[#2D2A26] dark:text-[#EDE8E1]">Results:</span> none. Each result is sent
            back to your browser and not saved on the server.
          </li>
          <li>
            <span className="font-medium text-[#2D2A26] dark:text-[#EDE8E1]">Log lines:</span> the server writes a log
            while it works. It can include links you submit, the start of the text read from them, the search queries
            (with the names a model picked out of the text) and their English translations, which services answered,
            and errors. API keys are removed from the log.
            The app does not write IP addresses to it and does not delete log lines itself. The server runs on Render,
            which keeps log lines for 7 days on the plan this site uses and then removes them.
          </li>
          <li>
            <span className="font-medium text-[#2D2A26] dark:text-[#EDE8E1]">Rate-limit counters:</span> to enforce the
            limits in the terms, the server keeps, in memory only, the times of each IP address&apos;s requests in the
            last minute and its number of requests that day. The daily counts are cleared at 00:00 UTC, and all of them
            when the server restarts. A server-wide count for the day (a date and a number, no IP address) is saved to a small
            file so a restart does not reset it.
          </li>
          <li>
            <span className="font-medium text-[#2D2A26] dark:text-[#EDE8E1]">Search results:</span> each search query
            (which is made from your claim or post) and the results Tavily or SerpAPI returned for it are kept in the
            server&apos;s memory for up to 24 hours, so the same search is not sent again. They are not written to disk
            and are gone when the server restarts.
          </li>
          <li>
            <span className="font-medium text-[#2D2A26] dark:text-[#EDE8E1]">Results of uploads:</span> the result
            of a check of an uploaded file is kept in the server&apos;s memory for up to 24 hours, under a fingerprint
            (SHA-256) of the file&apos;s bytes with the text and link sent with it, so the same file sent again with the
            same text gets that result without being checked again. This cache holds results, not files: the
            verdict, the sources, the text read in an image or the transcript of a video or audio file, and the small
            frame thumbnails a result shows. The copy of an uploaded image or audio file a result carries is taken out
            before it is kept. At most 200 results (50 MB) are kept, oldest dropped first; nothing is written to disk,
            and all of it is gone when the server restarts.
          </li>
          <li>
            <span className="font-medium text-[#2D2A26] dark:text-[#EDE8E1]">Uploaded files:</span> held in memory
            while the request runs. Videos, and images that need converting, are written to a private temporary folder
            that is deleted when the request ends; anything left behind by a crash is deleted when the server next
            starts, once it is more than an hour old. Frames cut from linked videos, and a linked post&apos;s image while
            it is scaled down, are handled the same way, and so is a linked video downloaded for its speech check, with
            the audio cut out of it, and the audio cut out of an uploaded video: all are deleted when the request ends, also when it fails.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="What stays in your browser">
        <p>
          Every result you run is saved in your browser&apos;s local storage (under the key truth_weaver_history_v2),
          including the text you submitted and, for an uploaded image of up to 15 MB, a copy of the image inside the
          result; for an uploaded video, a small thumbnail of one of its frames (the video itself is not kept); and
          for a video whose speech is checked, uploaded or linked, small thumbnails of the frames cut at its claims.
          Your light or dark theme choice is saved there too. This data is not sent to the server. You can delete it
          with Clear History in the Archive tab of the sidebar, or by clearing this site&apos;s data in your browser.
          The app sets no cookies of its own and uses no analytics.
        </p>
      </LegalSection>

      <LegalSection title="Changes and contact">
        <p>This policy changes when the app does; the date at the top shows the last change.</p>
        <ContactLine />
      </LegalSection>
    </LegalPage>
  );
}
