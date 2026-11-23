import React from "react";
import { ContactLine, LegalPage, LegalSection } from "../components/LegalPage";

export default function Terms() {
  return (
    <LegalPage title="Terms of Use">
      <LegalSection title="What this service is">
        <p>
          Truth Weaver checks a claim, a link or an uploaded file automatically. It searches for sources, asks a
          language model to rate the claim against them, and can run automated detectors on images, video and audio.
          No person reviews a result. By using the service you accept these terms.
        </p>
      </LegalSection>

      <LegalSection title="No guarantee that results are correct">
        <p>
          Results can be wrong, incomplete or out of date. The search can miss relevant reporting, the model can
          misread a source or overstate what it says, its percentages are its own estimates, and the detectors make
          mistakes in both directions. The service is provided as it is, without any promise that a result is
          accurate or that the service will be available. Read the listed sources before relying on a result.
        </p>
      </LegalSection>

      <LegalSection title="Not proof, not advice">
        <p>
          A result is not proof that something is true or false. Results are not legal, medical, financial or any other professional advice, and are not a finding of fact by
          a person or an organisation. Do not use them as the only basis for a decision about anyone.
        </p>
      </LegalSection>

      <LegalSection title="Acceptable use">
        <p>You may not use the service to:</p>
        <ul className="list-disc pl-5 space-y-1.5">
          <li>submit illegal content, or break any law;</li>
          <li>
            submit personal or sensitive information about other people, such as photos of private individuals,
            identity documents or private messages;
          </li>
          <li>
            send automated or mass requests (scripts, bots, scraping, or many requests in a row), or try to get around
            the rate limits, for example by spreading requests across addresses;
          </li>
          <li>
            probe, overload or attack the service, or use its media relay for anything other than playing media in a
            result.
          </li>
        </ul>
        <p>Requests that break these rules may be refused, and access may be blocked.</p>
      </LegalSection>

      <LegalSection title="Rate limits">
        <p>
          Each check uses paid or limited search, model and detector quotas, so checks are rate-limited per IP address
          and per day, and the whole service has a daily limit too. Days run from 00:00 UTC. When a limit is reached,
          the service says when you can try again. The limits may change.
        </p>
      </LegalSection>

      <LegalSection title="Your right to what you submit">
        <p>
          Only submit text, links and files that you have the right to share. For anything you upload, you must own
          it or have permission from whoever does to send it to this service and to the outside services it uses. You
          are responsible for what you submit.
        </p>
        <p>
          What you submit is sent to the outside services listed in the{" "}
          <a href="/privacy" className="text-[#3E664C] dark:text-emerald-400 hover:underline">
            privacy policy
          </a>
          , which handle it under their own policies.
        </p>
      </LegalSection>

      <LegalSection title="Changes to the service">
        <p>
          The service may change, be limited or stop at any time, without notice. Results saved in your browser may
          stop displaying fully; for example, video links in a result expire after two hours. These terms may also
          change; the date at the top shows the last change.
        </p>
      </LegalSection>

      <LegalSection title="Contact">
        <ContactLine />
      </LegalSection>
    </LegalPage>
  );
}
