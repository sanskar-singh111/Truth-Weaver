import React from "react";
import { CONTACT_EMAIL } from "../lib/legal";

// Shown at the bottom of every page
export const SiteFooter: React.FC = () => (
  <footer className="no-print w-full border-t border-[#E6E1DA] dark:border-[#2C2824] mt-auto">
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-[#7D756D] dark:text-[#9E9589]">
      <span>Results are automated and can be wrong. Check the sources before relying on them.</span>
      <nav className="flex items-center gap-4" aria-label="Legal">
        <a href="/privacy" className="hover:text-[#2D2A26] dark:hover:text-[#EDE8E1] hover:underline">
          Privacy
        </a>
        <a href="/terms" className="hover:text-[#2D2A26] dark:hover:text-[#EDE8E1] hover:underline">
          Terms
        </a>
        {CONTACT_EMAIL && (
          <a href={`mailto:${CONTACT_EMAIL}`} className="hover:text-[#2D2A26] dark:hover:text-[#EDE8E1] hover:underline">
            Contact
          </a>
        )}
      </nav>
    </div>
  </footer>
);
