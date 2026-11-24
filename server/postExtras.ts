// What else a social post carries besides its own text, read from the answers the platform
// readers already get: an X post's quoted post, the post it replies to and its images' alt text
// (FxTwitter). All of it is content being checked (see server/checkedContent.ts), never a source.
//
// FxTwitter's field names, confirmed on a live call to api.fxtwitter.com/status/<id> and its
// published OpenAPI description: "quote" (a status of the same shape, absent when the post quotes
// nothing), "replying_to" (the handle; on its v2 API an object with "screen_name", "status" and
// "url") and "replying_to_status" (the parent's ID, null when the post is not a reply) and
// "media.photos[].altText".

export interface XQuotedPost {
  text: string;
  author: string | null;
  url: string | null;
  // Its first photo, for the visual notes when the quoting post has no media of its own
  imageUrl: string | null;
}

const str = (value: unknown): string | null => (typeof value === "string" && value.trim() ? value.trim() : null);

const handleOf = (author: any): string | null => {
  const handle = str(author?.screen_name);
  return handle ? `@${handle.replace(/^@/, "")}` : str(author?.name);
};

/** The post an FxTwitter status quotes, or null when it quotes none (or the quote has no text) */
export function xQuotedPost(tweet: any): XQuotedPost | null {
  const quote = tweet?.quote;
  const text = str(quote?.text);
  if (!quote || typeof quote !== "object" || !text) return null;
  return { text, author: handleOf(quote.author), url: str(quote.url), imageUrl: str(quote.media?.photos?.[0]?.url) };
}

/** The ID of the post an FxTwitter status replies to (v1 or v2 shape), or null when it is no reply */
export function xReplyParentId(tweet: any): string | null {
  const id = str(tweet?.replying_to_status) ?? str(tweet?.replying_to?.status);
  return id && /^\d{1,25}$/.test(id) ? id : null;
}

/** The parent of a reply as read from FxTwitter's answer for it, or null without text */
export function xReplyParent(parent: any): { text: string; author: string | null; url: string | null } | null {
  const text = str(parent?.text);
  return text ? { text, author: handleOf(parent.author), url: str(parent.url) } : null;
}

/** The alt text of an FxTwitter status's photos, in order, without repeats or empty ones */
export function xAltTexts(tweet: any): string[] {
  const photos = Array.isArray(tweet?.media?.photos) ? tweet.media.photos : [];
  const texts = photos.map((p: any) => str(p?.altText) ?? str(p?.alt_text)).filter((t: string | null): t is string => t !== null);
  return [...new Set<string>(texts)];
}
