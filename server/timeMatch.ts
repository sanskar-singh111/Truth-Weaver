// The time-match rule: a post published a while ago is rated against sources about the same
// time. Reports of a later event with the same name (next year's final, a later election) can
// neither support nor contradict it. So for a post whose date is known and at least
// TIME_MATCH_MIN_POST_AGE_DAYS before the run, a decisive verdict needs a source the answer
// relied on, with the stance that verdict rests on, that is about the post's time: dated within
// TIME_MATCH_WINDOW_DAYS of the post, or naming the post's year in its title or text.
// Otherwise the verdict is shown as Unverified.

import { daysBetween, isoDay } from "./shownArticle";
import { dateFromUrlPath } from "./postDate";

export const TIME_MATCH_MIN_POST_AGE_DAYS = 30;
export const TIME_MATCH_WINDOW_DAYS = 30;

export const TIME_MATCH_NOTICE = {
  refutes: "The sources that disagree are about a different time than the post.",
  supports: "The sources that agree are about a different time than the post.",
};
export const TIME_MATCH_NOTICE_HINDI = {
  refutes: "जो स्रोत असहमत हैं, वे पोस्ट से अलग समय के बारे में हैं।",
  supports: "जो स्रोत सहमत हैं, वे पोस्ट से अलग समय के बारे में हैं।",
};

// A numbered source the answer relied on, as the rule reads it
export interface TimeMatchSource {
  number: number;
  // The stance the answer gave it ("supports", "refutes", ...); null when it gave none
  stance: string | null;
  // The source's date as its search result or page gave it; null when unknown
  date: string | null;
  url: string;
  title: string | null;
  // Its text (snippet, page excerpt, what the model was shown)
  text: string;
}

export interface TimeMatchCheck {
  verdict: string;
  // The stance the verdict rests on, which picks its notice
  stance: "supports" | "refutes";
  // The stances a source may have to count: one for Supported and Contradicted, both for
  // Misleading (see timeMatchCheck)
  accepted: Array<"supports" | "refutes">;
  post_day: string;
  post_age_days: number;
  // The first source about the post's time, and why; null when none is
  matched: { number: number; why: string } | null;
  // Each source with that stance, and what made it count or not
  checked: Array<{ number: number; date: string | null; same_time: boolean; why: string }>;
  // Set when the verdict is not kept
  label: "Unverified" | null;
}

const namesYear = (text: string, year: string) => new RegExp(`(?<!\\d)${year}(?!\\d)`).test(text);

/** Whether a source is about the time of a post published on `postDay` (YYYY-MM-DD), and why */
export function sameTimeAs(source: Pick<TimeMatchSource, "date" | "url" | "title" | "text">, postDay: string): { same: boolean; date: string | null; why: string } {
  const date = isoDay(source.date) ?? dateFromUrlPath(source.url);
  const gap = date ? daysBetween(date, postDay) : null;
  if (gap !== null && Math.abs(gap) <= TIME_MATCH_WINDOW_DAYS) return { same: true, date, why: `dated ${date}, ${Math.abs(gap)} day(s) from the post` };
  const year = postDay.slice(0, 4);
  if (namesYear(`${source.title ?? ""} ${source.text}`, year)) return { same: true, date, why: `names ${year}` };
  return { same: false, date, why: date ? `dated ${date}, ${Math.abs(gap ?? 0)} day(s) from the post, and does not name ${year}` : `no date, and does not name ${year}` };
}

/**
 * The time-match check of a verdict, or null when the rule does not apply: the verdict is not
 * Supported, Contradicted or Misleading, the post's date is unknown, or it is less than
 * TIME_MATCH_MIN_POST_AGE_DAYS before `now`. `sources` are those the answer relied on. When the
 * answer gave no stance to any of them, every one counts as having the verdict's stance (as for
 * the same-clip rule): the rule then asks only that one of them is about the post's time.
 * Supported needs a "supports" source and Contradicted a "refutes" one. Misleading takes either:
 * it often rests on sources that confirm the facts and show the framing is wrong.
 */
/**
 * The post's day (YYYY-MM-DD) and its age in days when the rule applies to it: its date is known
 * and at least TIME_MATCH_MIN_POST_AGE_DAYS before `now`. null otherwise.
 */
export function timeMatchPostDay(postDate: string | null | undefined, now: Date): { day: string; age: number } | null {
  const postDay = isoDay(postDate ?? null);
  if (!postDay) return null;
  const age = daysBetween(postDay, now.toISOString().slice(0, 10));
  if (age === null || age < TIME_MATCH_MIN_POST_AGE_DAYS) return null;
  return { day: postDay, age };
}

export function timeMatchCheck(input: { verdict: string; postDate: string | null | undefined; now: Date; sources: TimeMatchSource[] }): TimeMatchCheck | null {
  const stance = input.verdict === "Supported" ? "supports" : input.verdict === "Contradicted" || input.verdict === "Misleading" ? "refutes" : null;
  const post = timeMatchPostDay(input.postDate, input.now);
  if (!stance || !post) return null;
  const { day: postDay, age } = post;
  const anyStance = input.sources.some((s) => s.stance);
  const accepted: Array<"supports" | "refutes"> = input.verdict === "Misleading" ? ["supports", "refutes"] : [stance];
  const withStance = input.sources.filter((s) => (anyStance ? accepted.includes(s.stance as "supports" | "refutes") : true));
  const checked = withStance.map((s) => {
    const t = sameTimeAs(s, postDay);
    return { number: s.number, date: t.date, same_time: t.same, why: t.why };
  });
  const first = checked.find((c) => c.same_time) ?? null;
  return {
    verdict: input.verdict,
    stance,
    accepted,
    post_day: postDay,
    post_age_days: age,
    matched: first ? { number: first.number, why: first.why } : null,
    checked,
    label: first ? null : "Unverified",
  };
}

/** One log line for a check */
export function describeTimeMatch(check: TimeMatchCheck, stanceGiven: boolean): string {
  const list = check.checked.map((c) => `[${c.number}] ${c.same_time ? "same time" : "other time"} (${c.why})`).join("; ") || "none";
  return (
    `Time match (post ${check.post_day}, ${check.post_age_days} days before the run): ${check.verdict} needs a source ` +
    `${stanceGiven ? `with stance ${check.accepted.map((a) => `"${a}"`).join(" or ")}` : "the answer relied on (it gave no stances)"} about the post's time; ${list}. ` +
    (check.matched ? `Kept: [${check.matched.number}] ${check.matched.why}.` : "None is, so it is shown as Unverified.")
  );
}
