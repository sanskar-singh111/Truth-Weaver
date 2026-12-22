import React from "react";
import { ContactLine, ExternalLink, LegalPage, LegalSection } from "../components/LegalPage";

interface Provider {
  name: string;
  role: string;
  sent: React.ReactNode[];
  policy: { label: string; href: string } | null;
}

const GOOGLE_PRIVACY = { label: "Google Privacy Policy", href: "https://policies.google.com/privacy" };

// What each outside service is sent by this app's server. Keep in step with server.ts when a
// provider, or what it is sent, changes. Each entry links to that service's own privacy policy.
const PROVIDERS: Provider[] = [
  {
    name: "Google Gemini API",
    role: "First model: rates the claim and reads pictures",
    sent: [
      <>
        To rate the claim: your claim text, the text read from your link, the sources and fact-checks found for it,
        the detector readings, and any file you upload. For a linked post, up to its first three images (each scaled
        down when it is larger than 1536 pixels).
      </>,
      <>
        To note what a picture shows, for the search (a headline, names, dates, the kind of place and other readable
        text): up to three of a linked post&apos;s images (or, for an X post with none, the first image of the post
        it quotes), up to four frames from its video, or a YouTube or TikTok video&apos;s public thumbnail;
        for a video whose speech is checked, up to five more frames, each cut where a claim is made and labelled with
        that line of the transcript; and an image you upload with no claim, whose lines of text it also reads (at most
        40). The model is told not to copy phone numbers, email addresses, street addresses, ID or account numbers or
        number plates, and the server removes email addresses and runs of six or more digits from what it writes.
      </>,
      <>
        When Groq cannot be used: a linked post&apos;s text (with its author&apos;s name and handle, the profile bio
        and location when the page gives them, the month it was posted, and the notes on its media), or a long claim,
        to write the search query; a claim in Hindi, to translate it for the search; and a video&apos;s transcript, or
        the lines read in an uploaded image, to pick the claims in it.
      </>,
      <>
        When you ask for background points (&ldquo;Know more&rdquo;): the check&apos;s claim and the texts of its
        numbered sources, as the model that rated the claim was given them. No files.
      </>,
      <>
        When you ask a question about a check (&ldquo;Ask about this claim&rdquo;): your question, with the
        check&apos;s claim and the texts of its numbered sources. A question in another language than the sources is
        sent once more before that, with the sources&apos; titles, to be translated. No files.
      </>,
    ],
    policy: GOOGLE_PRIVACY,
  },
  {
    name: "Groq",
    role: "Second model, speech-to-text, and claim picking",
    sent: [
      <>When Gemini does not answer: the same text Gemini would get to rate the claim (no files).</>,
      <>
        The audio track of a linked or uploaded video, and an audio file you upload, to make a transcript: up to five
        minutes (two minutes for a WAV, AIFF or FLAC file). Then that transcript, with the post&apos;s text and the
        month it was posted, to pick up to 15 claims in it.
      </>,
      <>
        For an image you upload with no claim: the lines of text read in it, to pick its claims. The image itself only
        when neither Gemini nor OpenRouter can read it.
      </>,
      <>
        A linked post&apos;s text (with the same author details and notes as above), or a long claim, to write the
        search query, and a claim in Hindi, to translate it.
      </>,
      <>
        When a backup model rates a claim &ldquo;Supported&rdquo;: those claims and the source text that model was
        given, to check the rating against the sources.
      </>,
    ],
    policy: { label: "Groq Privacy Policy", href: "https://groq.com/privacy-policy" },
  },
  {
    name: "OpenRouter",
    role: "Third model (free models)",
    sent: [
      <>
        When Gemini and Groq do not answer: the same text Gemini would get to rate the claim, and an uploaded image or
        a linked post&apos;s first image for the models that accept images.
      </>,
      <>
        When Gemini writes no notes on a picture: the same images, with the same labels and instruction, for those
        notes.
      </>,
    ],
    policy: { label: "OpenRouter Privacy Policy", href: "https://openrouter.ai/privacy" },
  },
  {
    name: "Tavily",
    role: "Web search",
    sent: [
      <>
        Search queries made from your claim, the text read from your link, a post&apos;s text and the notes on its
        media, and the claims picked from a video&apos;s speech or an image&apos;s text. Some searches are limited to
        fact-checkers&apos; sites or to the post&apos;s own outlet&apos;s site.
      </>,
      <>
        When Google Lens finds the post&apos;s picture on a fact-checker&apos;s page, that page&apos;s title, to look
        it up on that fact-checker&apos;s site (at most two).
      </>,
      <>
        Email addresses and runs of six or more digits are taken out of every query. The name of whoever posted
        something is left out unless the claim is about that person.
      </>,
    ],
    policy: { label: "Tavily Privacy Policy", href: "https://www.tavily.com/privacy" },
  },
  {
    name: "SerpAPI",
    role: "Backup web search and Google Lens",
    sent: [
      <>The same search queries as Tavily, when Tavily finds too little or cannot be used.</>,
      <>
        For a Google Lens search of where else a picture appears: the public web address of a linked X post&apos;s
        image, an X video&apos;s poster image, or a YouTube video&apos;s thumbnail. A file you upload is never sent to
        SerpAPI or Google Lens.
      </>,
    ],
    policy: { label: "SerpAPI legal terms and privacy policy", href: "https://serpapi.com/legal" },
  },
  {
    name: "Google Fact Check Tools API",
    role: "Published fact-checks",
    sent: [
      <>
        Up to two queries for your claim (a neutral version of the search query, and the names in it), and one query
        for each claim picked from a video&apos;s speech or an image&apos;s text (up to 15), without its numbers.
      </>,
    ],
    policy: GOOGLE_PRIVACY,
  },
  {
    name: "Sightengine",
    role: "AI-generated image and deepfake detection",
    sent: [
      <>
        An image you upload; an image downloaded from your link, including a YouTube video&apos;s thumbnail; and two
        frames cut from an uploaded or linked video.
      </>,
    ],
    policy: { label: "Sightengine Privacy Policy", href: "https://sightengine.com/policies/privacy" },
  },
];

// Services that receive only a link, or a request for one of their own pages
const LINK_SERVICES: Provider[] = [
  {
    name: "X",
    role: "Posts on X",
    sent: [
      <>
        A linked post&apos;s address, to FxTwitter, VxTwitter, X&apos;s syndication service and X&apos;s oEmbed
        service, for its text and media; when the post is a reply, the address of the post it replies to, to
        FxTwitter, for that post&apos;s text; then up to three of its images, or its video, to read them. We could
        not find a published privacy policy for FxTwitter or VxTwitter.
      </>,
    ],
    policy: { label: "X Privacy Policy", href: "https://x.com/en/privacy" },
  },
  {
    name: "YouTube",
    role: "YouTube videos",
    sent: [
      <>
        A linked video&apos;s address, to YouTube&apos;s oEmbed service for its title; a request for its watch page,
        for the day it was uploaded; and a request for its public thumbnail image.
      </>,
    ],
    policy: GOOGLE_PRIVACY,
  },
  {
    name: "Google (Lens links)",
    role: "Where a Lens match leads",
    sent: [
      <>
        Up to three of the Google redirect links in a Lens answer, to read the address each one leads to. No cookies
        are sent, and the page it leads to is not opened.
      </>,
    ],
    policy: GOOGLE_PRIVACY,
  },
  {
    name: "TikTok",
    role: "TikTok videos",
    sent: [<>A linked video&apos;s address, to TikTok&apos;s oEmbed service for its title; then its public thumbnail, to read it.</>],
    policy: { label: "TikTok Privacy Policy", href: "https://www.tiktok.com/legal/privacy-policy" },
  },
  {
    name: "Reddit",
    role: "Reddit posts",
    sent: [<>A linked post&apos;s address, to Reddit&apos;s public JSON for the post; then up to three of its images, or its video, to read them.</>],
    policy: { label: "Reddit Privacy Policy", href: "https://www.reddit.com/policies/privacy-policy" },
  },
];

const strong = "font-medium text-[#2D2A26] dark:text-[#EDE8E1]";

const ProviderCards: React.FC<{ providers: Provider[] }> = ({ providers }) => (
  <div className="space-y-4">
    {providers.map((p) => (
      <div key={p.name} className="p-4 rounded-xl bg-white dark:bg-[#1E1B18] border border-[#E6E1DA] dark:border-[#2C2824] space-y-2">
        <h4 className="font-semibold text-[#2D2A26] dark:text-[#EDE8E1]">
          {p.name}
          <span className="ml-2 font-normal text-xs text-[#7D756D] dark:text-[#9E9589]">{p.role}</span>
        </h4>
        <p className={strong}>What we send</p>
        <ul className="list-disc pl-5 space-y-1.5">
          {p.sent.map((item, i) => (
            <li key={i}>{item}</li>
          ))}
        </ul>
        {p.policy && (
          <p className="text-xs">
            <ExternalLink href={p.policy.href}>{p.policy.label}</ExternalLink>
          </p>
        )}
      </div>
    ))}
  </div>
);

export default function PrivacyPolicy() {
  return (
    <LegalPage title="Privacy Policy">
      <LegalSection title="In short">
        <ul className="list-disc pl-5 space-y-1.5">
          <li>There are no accounts, no cookies of our own, and no analytics or tracking.</li>
          <li>To check what you submit, the server sends it to the outside services listed below.</li>
          <li>
            Do not submit personal or sensitive information: photos of people, identity documents, private messages,
            health, financial or legal details, or anything you would not want a third party to see.
          </li>
          <li>
            The server keeps no copy of your files. It keeps the result of an uploaded file in memory for up to 24
            hours, a check&apos;s claim and source texts in memory for up to 1 hour where background points are offered,
            and a log that our host keeps for 7 days. It does not store the questions you ask about a check.
          </li>
          <li>Your past results are saved in your own browser, not on the server.</li>
        </ul>
      </LegalSection>

      <LegalSection title="What you submit">
        <p>
          A check starts with what you enter: claim text, a link, an uploaded image, video or audio file (up to 25 MB,
          or less where the server sets a lower limit), or a combination. The server sends it, or what it reads from
          it, to the services below from the server&apos;s own address, so they see the server&apos;s address and not
          yours. Each service handles it under its own privacy policy, linked under its name.
        </p>
      </LegalSection>

      <LegalSection title="Services that receive what you submit">
        <ProviderCards providers={PROVIDERS} />
      </LegalSection>

      <LegalSection title="Services and pages the server fetches from">
        <p>
          When you submit a link, the server fetches that page itself. When the link is to an X post or a Reddit link
          post, it also opens the first link inside the post (not a link to the same platform or to a profile) to read
          that page&apos;s headline and text. It may also fetch the pages of up to two of the
          sources a search found, to read what they say about the claim; for a video whose speech is checked, the page
          of each article shown on screen that a search finds; when you ask a question about a check, the full pages
          of up to three of that check&apos;s sources, to answer from (your question is not sent to those sites); and the preview image a page names (JPEG, PNG or WebP,
          up to 2 MB), which it shrinks and sends inside the result. It downloads a linked video to cut frames and
          audio from it. Each of these sites receives only the request for its own page or file, from the
          server&apos;s address. For posts and videos, these services are also asked:
        </p>
        <ProviderCards providers={LINK_SERVICES} />
      </LegalSection>

      <LegalSection title="What your browser loads from others">
        <ul className="list-disc pl-5 space-y-1.5">
          <li>
            The page&apos;s fonts come from Google Fonts, so Google receives your IP address when the page loads (
            <ExternalLink href={GOOGLE_PRIVACY.href}>{GOOGLE_PRIVACY.label}</ExternalLink>).
          </li>
          <li>
            A source&apos;s preview image, marked &ldquo;Image from&rdquo; its publisher, comes inside the result from
            this server, so your browser loads nothing from the publisher to show it.
          </li>
          <li>
            Each source&apos;s and fact-check&apos;s site icon loads in your browser directly from that site (its
            favicon), so each of those sites receives your IP address and browser details when the result is shown. No
            referrer is sent with these requests.
          </li>
          <li>
            A YouTube video in a result, the post&apos;s own or a source&apos;s, first shows its thumbnail, which your
            browser loads directly from YouTube&apos;s image host (i.ytimg.com). YouTube&apos;s player loads, from
            youtube-nocookie.com, only when you press Play, and may then set YouTube&apos;s cookies.
          </li>
          <li>
            Other images and previews in a result load from the sites that host them. A result for an X post can show
            X&apos;s own player, which loads from X and may set its cookies. When this server&apos;s media relay is on,
            X videos played in the page are relayed through this server; when it is off, the page shows the
            video&apos;s thumbnail, a link to the post and a &ldquo;Play from X&rdquo; button.
          </li>
          <li>
            An audio or video file you upload plays from your browser&apos;s own copy of it; nothing is loaded from
            elsewhere to play it.
          </li>
          <li>
            Pressing &ldquo;Play from X&rdquo; loads the video from X&apos;s servers (video.twimg.com), not through this
            server, so X receives your IP address and browser details. Nothing is loaded from X until you press it, and
            the page sends X no referrer.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="What the server keeps">
        <ul className="list-disc pl-5 space-y-1.5">
          <li>
            <span className={strong}>Log:</span> the server writes a log while it works. It holds the links you submit,
            the addresses of the sources found, the search queries, a linked post&apos;s author, which services
            answered, and errors. Search queries are built from what you submit, so a logged query can include words
            from your claim, from a post&apos;s text, from text read in an image, or from speech in a video or audio
            file. Apart from those queries, the log does not hold the text read from an image, the notes on what a
            picture shows, a post&apos;s text, or the claims picked from a recording or an image: for those it logs
            only counts and lengths. API keys are removed, and IP addresses are not written. Our host keeps the log
            for 7 days and then deletes it.
          </li>
          <li>
            <span className={strong}>Results:</span> each result is sent back to your browser. The server saves none,
            except the result of a check of an uploaded file, which it keeps in memory for up to 24 hours so the same
            file sent again with the same text and link gets that result without being checked again. It is kept under
            a fingerprint (SHA-256) of the file&apos;s bytes with that text and link, and holds the verdict, the
            sources, the text read in an image or the transcript of a recording, and small frame thumbnails, but not the
            file. At most 200 results (50 MB) are kept, oldest dropped first, and all are gone when the server restarts.
          </li>
          <li>
            <span className={strong}>Background points:</span> where the report offers to load background points
            (&ldquo;Know more&rdquo;), the server keeps a check&apos;s claim and the texts of its numbered sources in
            memory for up to 1 hour after the check, so the points can be loaded, and then discards them. Text read from the sources&apos; own pages
            for a question is kept with them for the same hour. They are kept
            under a random id sent with the result, are never written to a file, and are gone when the server restarts.
          </li>
          <li>
            <span className={strong}>Questions about a check:</span> a question you ask under &ldquo;Ask about this
            claim&rdquo; is sent to Google Gemini with that check&apos;s claim and source texts, to be answered from those
            sources. To answer it, the server may fetch the full pages of up to three of the check&apos;s sources and
            send Gemini the parts that match your question. A question in another language than the sources is first translated
            by Gemini, and the report shows the translation. Neither is stored: the server does not keep them in memory or write them to its log. Your questions and
            their answers stay in the page until you leave or reload it. While the server keeps a check, it counts how
            many questions were asked about it (not what they were), to limit them.
          </li>
          <li>
            <span className={strong}>Search results:</span> each search query and the results it returned are kept in
            memory for up to 24 hours, so the same search is not sent again. They are gone when the server restarts.
          </li>
          <li>
            <span className={strong}>Uploaded files:</span> held in memory while the request runs. Videos, audio, and
            images that need converting are written to a private temporary folder that is deleted when the request ends,
            and so are frames and audio cut from linked videos. Anything a crash leaves behind is deleted when the server
            next starts, once it is more than an hour old.
          </li>
          <li>
            <span className={strong}>Video and audio metadata:</span> the metadata tags of an uploaded video or audio
            file (such as when it was made, the program that wrote it, and a device make and model) are read on the
            server with ffprobe and shown in the result. They are not stored apart from the result, not sent to any
            outside service, and not used to reach a verdict. A location tag is shown only as present, never as
            coordinates.
          </li>
          <li>
            <span className={strong}>Rate limits:</span> requests are limited per IP address and per day. To do this the
            server keeps, in memory only, the times of each IP address&apos;s recent requests and its count for the day.
            The counts are cleared at 00:00 UTC and when the server restarts.
          </li>
          <li>
            <span className={strong}>Usage counts:</span> the server saves the number of checks run that day, and the
            number of Tavily and Google Lens searches run that month, to small files: a date or month and a number,
            nothing about you or what you submitted.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="What stays in your browser">
        <p>
          Every result you run is saved in your browser&apos;s local storage (under the key truth_weaver_history_v2),
          including the text you submitted and, for an uploaded image of up to 15 MB, a copy of the image inside the
          result; for an uploaded video, a small thumbnail of one of its frames (the video itself is not kept); and for
          a video whose speech is checked, small thumbnails of the frames cut at its claims. For an uploaded image it
          also keeps an image fingerprint (a 64-bit hash of a small grey copy of the image), made in your browser and
          kept on your device only, so a new upload can be compared with earlier ones. When a check finishes, your
          browser compares it with these saved results to point out a similar earlier check; that comparison also
          happens on your device only. Your light or dark theme choice is saved there too. This data is not sent to the
          server. You can delete it with Clear History in the
          Archive tab of the sidebar, or by clearing this site&apos;s data in your browser.
        </p>
      </LegalSection>

      <LegalSection title="Changes and contact">
        <p>This policy changes when the app does; the date at the top shows the last change.</p>
        <ContactLine />
      </LegalSection>
    </LegalPage>
  );
}
