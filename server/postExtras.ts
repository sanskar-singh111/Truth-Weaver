// What else a social post carries besides its own text, read from the answers the platform
// readers already get: an X post's quoted post, the post it replies to, its images' alt text and
// the links in its text (FxTwitter), a Reddit post's link, gallery and date, and a TikTok
// video's date from its ID. All of it is content being checked (see server/checkedContent.ts), never a source.
//
// FxTwitter's field names, confirmed on a live call to api.fxtwitter.com/status/<id> and its
// published OpenAPI description: "quote" (a status of the same shape, absent when the post quotes
// nothing), "replying_to" (the handle; on its v2 API an object with "screen_name", "status" and
// "url") and "replying_to_status" (the parent's ID, null when the post is not a reply),
// "media.photos[].altText", and "raw_text.facets[]" with "type": "url" and the full address in
// "replacement".

// The most images of one post sent to the visual notes and the answering model
export const POST_IMAGES_MAX = 3;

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

/** Up to POST_IMAGES_MAX photo addresses of an FxTwitter status, in order */
export function xPhotoUrls(tweet: any): string[] {
  const photos = Array.isArray(tweet?.media?.photos) ? tweet.media.photos : [];
  return photos.map((p: any) => str(p?.url)).filter((u: string | null): u is string => u !== null).slice(0, POST_IMAGES_MAX);
}

// Hosts of a platform's own pages, by the platform's name as the readers give it
const PLATFORM_HOSTS: Record<string, string[]> = {
  "X (Twitter)": ["x.com", "twitter.com", "t.co", "fxtwitter.com", "vxtwitter.com", "fixupx.com", "pic.twitter.com", "pic.x.com"],
  Reddit: ["reddit.com", "redd.it", "redditmedia.com"],
};

function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

const onHosts = (host: string, hosts: string[]) => hosts.some((h) => host === h || host.endsWith(`.${h}`));

// Sites whose one-segment addresses ("instagram.com/name") are accounts, and the paths that are
// accounts anywhere ("/@name", "/user/name", "/in/name", "/channel/...")
const PROFILE_SITES = ["instagram.com", "facebook.com", "threads.net", "threads.com", "t.me", "linkedin.com", "youtube.com", "tiktok.com", "bsky.app", "x.com", "twitter.com"];
const PROFILE_PATH = /^\/(@[^/]+|user\/[^/]+|u\/[^/]+|in\/[^/]+|channel\/[^/]+|c\/[^/]+|profile\/[^/]+)\/?$/i;

/** Whether a link is an account's profile page rather than a post or an article */
export function isProfileLink(link: string): boolean {
  try {
    const u = new URL(link);
    const host = u.hostname.toLowerCase().replace(/^(www|m)\./, "");
    if (PROFILE_PATH.test(u.pathname)) return true;
    return onHosts(host, PROFILE_SITES) && /^\/[^/]+\/?$/.test(u.pathname) && !/^\/(watch|shorts|p|reel|status|video)\b/i.test(u.pathname);
  } catch {
    return false;
  }
}

/**
 * Whether a link in a post may be opened as the page it links to: an http(s) address that is not
 * the post itself, a profile (see isProfileLink), or one of the same platform's own pages (an X link to x.com, a
 * Reddit link to reddit.com). `postUrl` is the post's own address.
 */
export function isOpenableLink(link: string, platform: string, postUrl: string): boolean {
  if (!/^https?:\/\//i.test(link)) return false;
  const host = hostOf(link);
  if (!host) return false;
  if (onHosts(host, PLATFORM_HOSTS[platform] ?? []) || isProfileLink(link)) return false;
  // A link to the post itself
  const strip = (u: string) => u.toLowerCase().replace(/^https?:\/\/(www\.)?/, "").replace(/[?#].*$/, "").replace(/\/+$/, "");
  return strip(link) !== strip(postUrl);
}

/** The first link in an FxTwitter status that may be opened (see isOpenableLink), or null */
export function xFirstLink(tweet: any, postUrl: string): string | null {
  const facets = Array.isArray(tweet?.raw_text?.facets) ? tweet.raw_text.facets : [];
  const fromFacets = facets
    .filter((f: any) => f?.type === "url")
    .map((f: any) => str(f.replacement) ?? str(f.original))
    .filter((u: string | null): u is string => u !== null);
  const fromText = [...String(tweet?.text ?? "").matchAll(/https?:\/\/[^\s"'<>]+/gi)].map((m) => m[0].replace(/[).,;!?]+$/, ""));
  return [...fromFacets, ...fromText].find((link) => isOpenableLink(link, "X (Twitter)", postUrl)) ?? null;
}

// ------------------------------------------------------------------------------
// Reddit
// ------------------------------------------------------------------------------

// A Reddit post's address is its media when it is an image or video file, or on Reddit's own
// image and video hosts; anything else is a page it links to
const MEDIA_FILE = /\.(jpe?g|png|webp|gif|gifv|mp4|webm|mov)(\?.*)?$/i;
const MEDIA_HOSTS = ["i.redd.it", "v.redd.it", "i.imgur.com", "preview.redd.it"];

/** Whether a Reddit post's "url" is its own media (and so may go to the media checks) */
export function isRedditMediaUrl(url: unknown): boolean {
  const value = str(url);
  if (!value || !/^https?:\/\//i.test(value)) return false;
  const host = hostOf(value);
  return Boolean(host && (onHosts(host, MEDIA_HOSTS) || MEDIA_FILE.test(value)));
}

/** The page a Reddit link post links to, or null for a text, media or Reddit-internal post */
export function redditLinkedPage(post: any, postUrl: string): string | null {
  const url = str(post?.url_overridden_by_dest) ?? str(post?.url);
  if (!url || isRedditMediaUrl(url) || post?.is_self === true || post?.is_gallery === true) return null;
  return isOpenableLink(url, "Reddit", postUrl) ? url : null;
}

const unescapeAmp = (url: string) => url.replace(/&amp;/g, "&");

/**
 * Up to POST_IMAGES_MAX images of a Reddit post from the JSON already fetched: a gallery's items
 * in its order (from media_metadata), else the post's own image link.
 */
export function redditImageUrls(post: any): string[] {
  const items = Array.isArray(post?.gallery_data?.items) ? post.gallery_data.items : [];
  const meta = post?.media_metadata && typeof post.media_metadata === "object" ? post.media_metadata : {};
  const fromGallery = items
    .map((item: any) => meta[item?.media_id])
    .filter((m: any) => m && m.status !== "failed" && (m.e === "Image" || !m.e))
    .map((m: any) => str(m?.s?.u) ?? str(m?.s?.gif))
    .filter((u: string | null): u is string => u !== null)
    .map(unescapeAmp);
  if (fromGallery.length > 0) return fromGallery.slice(0, POST_IMAGES_MAX);
  const own = str(post?.url);
  return own && /^https:\/\/i\.redd\.it\/[^?#]+\.(jpe?g|png|webp)$/i.test(own) ? [own] : [];
}

/** When a Reddit post was made, from its "created_utc" (seconds), or null */
export function redditPostDate(post: any): Date | null {
  const seconds = Number(post?.created_utc);
  if (!Number.isFinite(seconds) || seconds <= 0) return null;
  const date = new Date(seconds * 1000);
  return date.getTime() <= Date.now() + 24 * 60 * 60_000 ? date : null;
}

// A Reddit post's body is cut to this many characters: the backup tiers see less of it (see
// CHECKED_CONTENT_LIMITS_BACKUP)
export const REDDIT_BODY_MAX_CHARS = 1_500;

// ------------------------------------------------------------------------------
// TikTok
// ------------------------------------------------------------------------------

/**
 * When a TikTok video was posted, from its ID: the top 32 bits of the 64-bit ID are the Unix
 * time in seconds. null for an ID that gives no plausible date (before 2016 or in the future).
 */
export function tiktokDateFromId(id: string | null | undefined): Date | null {
  if (!id || !/^\d{15,20}$/.test(id)) return null;
  try {
    const seconds = Number(BigInt(id) >> 32n);
    const date = new Date(seconds * 1000);
    const earliest = Date.UTC(2016, 0, 1);
    return date.getTime() >= earliest && date.getTime() <= Date.now() + 24 * 60 * 60_000 ? date : null;
  } catch {
    return null;
  }
}

/**
 * When Reddit refuses a post's .json (it answered HTTP 403 from some addresses, whatever the
 * User-Agent), its oEmbed endpoint may still give the post's title and author. The post is then
 * read from its title alone, and the report says so (see REDDIT_TITLE_ONLY_NOTE).
 */
export const REDDIT_OEMBED_USER_AGENT = "web:truth-weaver:v1.0";
export const REDDIT_TITLE_ONLY_NOTE =
  "Reddit refused to give this post's details, so only its title and author were read (through Reddit's oEmbed): its body, images, link and date were not.";

/** Reddit's oEmbed address for a post */
export function redditOembedUrl(postUrl: string): string {
  return `https://www.reddit.com/oembed?url=${encodeURIComponent(postUrl)}`;
}

/** The title and author an oEmbed answer gives; null without a title */
export function redditOembedPost(json: any): { title: string; author: string | null } | null {
  const title = str(json?.title);
  return title ? { title, author: str(json?.author_name) } : null;
}

/** The subreddit a post's address names ("r/news"); null when it names none */
export function subredditOf(postUrl: string): string | null {
  const match = postUrl.match(/reddit\.com\/r\/([A-Za-z0-9_]+)\//i);
  return match ? `r/${match[1]}` : null;
}
