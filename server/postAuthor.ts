// Who posted a linked post, as the platform's own API reported it. Nothing is filled in: a name
// or handle the API did not give stays undefined, and the report says the author is not shown.
// The user name in a link is not used either: X opens a status link whatever user name it
// carries, so it is no proof of who posted.

const text = (value: unknown): string | undefined => (typeof value === "string" && value.trim() ? value.trim() : undefined);

/** An X post's author from its API's name and screen name (without the @) */
export function xAuthor(name: unknown, screenName: unknown): { authorName?: string; authorHandle?: string } {
  const handle = text(screenName)?.replace(/^@/, "");
  return { authorName: text(name), authorHandle: handle && handle.toLowerCase() !== "i" ? `@${handle}` : undefined };
}

/**
 * The @handle in a profile address an oEmbed answer gives as author_url: X's or Twitter's
 * "https://twitter.com/<name>", or YouTube's "https://www.youtube.com/@<handle>". undefined for
 * any other address (a YouTube /channel/ or /user/ address has no handle).
 */
export function handleFromProfileUrl(url: unknown, site: "x" | "youtube"): string | undefined {
  const value = text(url);
  if (!value) return undefined;
  const match =
    site === "x"
      ? value.match(/^https?:\/\/(?:www\.|mobile\.)?(?:twitter|x)\.com\/([A-Za-z0-9_]{1,15})\/?$/i)
      : value.match(/^https?:\/\/(?:www\.|m\.)?youtube\.com\/@([\w.\-]{3,30})\/?$/i);
  if (!match || match[1].toLowerCase() === "i") return undefined;
  return `@${match[1]}`;
}

/**
 * What a video post's oEmbed answer says, as the post's text: its title, and the channel or
 * account that published it when given. null without a title, so the post is read some other way.
 */
export function oembedPostText(title: unknown, author: unknown, by: "published by channel" | "by"): string | null {
  const t = text(title);
  if (!t) return null;
  const a = text(author);
  return `"${t}"${a ? ` ${by} ${a}` : ""}`;
}
