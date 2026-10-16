import React, { useEffect } from "react";
import { Header } from "./Header";
import { SiteFooter } from "./SiteFooter";
import { useDarkMode } from "../lib/theme";
import { CONTACT_EMAIL, LEGAL_LAST_UPDATED } from "../lib/legal";

// Layout of the privacy policy and the terms: the app's header and footer around plain text
export const LegalPage: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => {
  const [darkMode, toggleDarkMode] = useDarkMode();

  useEffect(() => {
    document.title = `${title} | Truth Weaver`;
  }, [title]);

  return (
    <div className="min-h-screen flex flex-col bg-[#FDFBF7] dark:bg-[#121110] text-[#2D2A26] dark:text-[#EDE8E1] transition-colors font-sans antialiased">
      <Header darkMode={darkMode} onToggleDarkMode={toggleDarkMode} />
      <main className="flex-1 w-full max-w-3xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
        <a href="/" className="text-xs text-[#3E664C] dark:text-emerald-400 hover:underline">
          Back to the workbench
        </a>
        <h2 className="mt-4 text-xl sm:text-2xl font-medium tracking-tight">{title}</h2>
        <p className="mt-1 text-xs text-[#7D756D] dark:text-[#9E9589]">Last updated {LEGAL_LAST_UPDATED}</p>
        <div className="mt-8 space-y-8 text-sm leading-relaxed text-[#4A443F] dark:text-[#D6CEC3]">{children}</div>
      </main>
      <SiteFooter />
    </div>
  );
};

export const LegalSection: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <section className="space-y-3">
    <h3 className="text-xs font-semibold uppercase tracking-wider text-[#7D756D] dark:text-[#9E9589]">{title}</h3>
    {children}
  </section>
);

export const ExternalLink: React.FC<{ href: string; children: React.ReactNode }> = ({ href, children }) => (
  <a href={href} target="_blank" rel="noopener noreferrer" className="text-[#3E664C] dark:text-emerald-400 hover:underline break-words">
    {children}
  </a>
);

// The contact line, or a plain statement that no address has been published yet
export const ContactLine: React.FC = () =>
  CONTACT_EMAIL ? (
    <p>
      Questions or requests: <a href={`mailto:${CONTACT_EMAIL}`} className="text-[#3E664C] dark:text-emerald-400 hover:underline">{CONTACT_EMAIL}</a>.
    </p>
  ) : (
    <p>No contact address has been published yet.</p>
  );
