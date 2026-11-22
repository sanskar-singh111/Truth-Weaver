import React from "react";
import { EyeOff, ExternalLink } from "lucide-react";
import { VerificationResult } from "../types/verification";

/**
 * Shown in place of the report when the linked post could not be read (deleted, made private,
 * or no reader answered) and nothing else was sent: there was nothing to check, so there is no
 * verdict, only the reason the post could not be read.
 */
export const PostUnavailable: React.FC<{ result: VerificationResult }> = ({ result }) => {
  const info = result.post_unavailable;
  const url = info?.url || result.data.social_context?.post_url || null;
  const platform = info?.platform || result.data.social_context?.platform || "its platform";
  return (
    <section
      id="post-unavailable"
      role="status"
      className="w-full max-w-3xl mx-auto rounded-2xl border border-[#E6E1DA] dark:border-[#2C2824] bg-white dark:bg-[#1E1B18] p-6 sm:p-7 shadow-xs space-y-4"
    >
      <div className="flex items-start gap-4">
        <div className="w-11 h-11 rounded-xl bg-[#F4F1EC] dark:bg-neutral-800 border border-[#E6E1DA] dark:border-[#2C2824] flex items-center justify-center shrink-0">
          <EyeOff className="w-5 h-5 text-[#5C554E] dark:text-[#D6CEC3]" aria-hidden="true" />
        </div>
        <div className="space-y-2 min-w-0">
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-[#2D2A26] dark:text-[#EDE8E1]">This post couldn't be read</h2>
          <p className="text-sm text-[#5C554E] dark:text-[#D6CEC3] leading-relaxed">
            {info?.reason || `The post's text could not be read from ${platform}.`}
          </p>
          <p className="text-sm text-[#5C554E] dark:text-[#D6CEC3] leading-relaxed">
            Nothing was checked, so there is no verdict. If you have the post's text or a copy of its image or video, paste the text or upload the file instead.
          </p>
        </div>
      </div>
      {url && (
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#D9D2C8] dark:border-[#3A3530] text-xs font-medium text-[#2D2A26] dark:text-[#EDE8E1] hover:border-[#3E664C] dark:hover:border-emerald-500 focus:outline-2 focus:outline-offset-1 focus:outline-[#3E664C] dark:focus:outline-emerald-400 break-all"
        >
          Open the link on {platform}
          <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        </a>
      )}
    </section>
  );
};
