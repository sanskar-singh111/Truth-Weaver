import React from "react";
import { ExternalLink } from "lucide-react";
import { SocialContext } from "../types/verification";
import { postedText } from "../lib/claimSummary";
import { AUTHOR_NOT_SHOWN, postAuthor } from "../lib/postAuthor";

// When the post or page was published, and where that date was read
function postedLine(social: SocialContext, platform: string): string {
  if (!social.posted_at) return "Date posted not given";
  const when = postedText(social.posted_at);
  if (social.posted_at_from === "page") return `Published ${when}, as the page's metadata states`;
  if (social.posted_at_from === "url") return `Published ${when}, from the date in the page's address`;
  return `Posted ${when}, as ${platform} reports it`;
}

/**
 * The post the result is about: where it was posted, by whom, when, and a link to it. Only what
 * the post's platform reported is shown; what it did not report is said to be missing (an author
 * filled in by an older server is dropped, see postAuthor).
 */
export const PostCard: React.FC<{ social: SocialContext }> = ({ social }) => {
  if (!social.post_url) return null;
  const platform = social.platform || "the web";
  const author = postAuthor(social);
  return (
    <section
      id="original-post"
      aria-label="Original post"
      className="rounded-xl border border-[#E6E1DA] dark:border-[#2C2824] bg-white dark:bg-[#1E1B18] shadow-xs p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
    >
      <div className="min-w-0 space-y-1">
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#7D756D] dark:text-[#9E9589]">Original post on {platform}</h3>
        <p className="text-sm text-[#2D2A26] dark:text-[#EDE8E1] break-words">
          {author.name && <span className="font-semibold mr-2">{author.name}</span>}
          {author.handle && <span className="font-mono text-xs text-[#5C554E] dark:text-[#D6CEC3]">{author.handle}</span>}
          {!author.name && !author.handle && <span className="text-[#5C554E] dark:text-[#D6CEC3]">{AUTHOR_NOT_SHOWN}</span>}
        </p>
        <p className="text-[11px] text-[#7D756D] dark:text-neutral-400">
          {postedLine(social, platform)}
        </p>
      </div>
      <a
        href={social.post_url}
        target="_blank"
        rel="noopener noreferrer"
        className="self-start sm:self-auto shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#D9D2C8] dark:border-[#3A3530] text-xs font-medium text-[#2D2A26] dark:text-[#EDE8E1] hover:border-[#3E664C] dark:hover:border-emerald-500 focus:outline-2 focus:outline-offset-1 focus:outline-[#3E664C] dark:focus:outline-emerald-400"
      >
        Open post
        <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
      </a>
    </section>
  );
};
