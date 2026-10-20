// Instagram links are never fetched: Instagram does not let apps read its videos, and this app
// does not scrape it. The client says so before anything is sent, the server refuses such a
// link, and safeFetch refuses its hosts (see server/safeFetch.ts).

export const INSTAGRAM_NOTICE = "Instagram doesn't let apps read its videos. Save or screen-record the reel and upload it here.";

// Short steps for a phone, shown with the notice
export const INSTAGRAM_PHONE_STEPS = [
  "In Instagram, open the reel and tap ⋯ or the share arrow. If you see Download, tap it to save the video.",
  "No Download? Screen-record it: on iPhone, Control Center → Screen Recording; on Android, Quick Settings → Screen recorder. Play the reel with sound, then stop.",
  "Back here, tap the paperclip and choose the video from your gallery.",
];

/** Whether a host name is Instagram's: instagram.com, instagr.am, or any of their subdomains */
export function isInstagramHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  return ["instagram.com", "instagr.am"].some((domain) => host === domain || host.endsWith(`.${domain}`));
}

/** Whether a URL is an Instagram link; false for text that is not a URL */
export function isInstagramUrl(raw: string | null | undefined): boolean {
  if (!raw) return false;
  try {
    return isInstagramHost(new URL(raw.trim()).hostname);
  } catch {
    return false;
  }
}

/** The first Instagram link in a text, or null */
export function firstInstagramUrl(text: string | null | undefined): string | null {
  for (const match of (text ?? "").matchAll(/https?:\/\/[^\s"'<>]+/gi)) {
    if (isInstagramUrl(match[0])) return match[0];
  }
  return null;
}

/** The text with every Instagram link taken out */
export function withoutInstagramUrls(text: string): string {
  return text
    .replace(/https?:\/\/[^\s"'<>]+/gi, (url) => (isInstagramUrl(url) ? " " : url))
    .replace(/\s+/g, " ")
    .trim();
}
