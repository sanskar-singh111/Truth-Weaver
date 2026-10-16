// Signed links for the media proxy (/api/stream-proxy). The proxy serves only links this
// server produced: each carries an expiry time and an HMAC of the media URL and that expiry,
// so a link cannot be made up, pointed at another file, or used after it expires.

import crypto from "crypto";

export const MEDIA_LINK_TTL_MS = 2 * 60 * 60_000;

export type MediaLinkCheck = "ok" | "missing" | "invalid" | "expired";

export function createMediaLinkSigner(secret: string, ttlMs: number = MEDIA_LINK_TTL_MS, now: () => number = Date.now) {
  const mac = (url: string, exp: string) => crypto.createHmac("sha256", secret).update(`${url}\n${exp}`).digest("base64url");

  // The proxy path for `url`, valid for ttlMs from now
  function sign(url: string): string {
    const exp = String(Math.floor((now() + ttlMs) / 1000));
    return `/api/stream-proxy?url=${encodeURIComponent(url)}&exp=${exp}&sig=${mac(url, exp)}`;
  }

  function verify(url: unknown, exp: unknown, sig: unknown): MediaLinkCheck {
    if (typeof url !== "string" || typeof exp !== "string" || typeof sig !== "string" || !url || !exp || !sig) return "missing";
    if (!/^\d{1,12}$/.test(exp)) return "invalid";
    const expected = Buffer.from(mac(url, exp));
    const given = Buffer.from(sig);
    if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return "invalid";
    if (Number(exp) * 1000 <= now()) return "expired";
    return "ok";
  }

  return { sign, verify };
}

/** The secret from MEDIA_PROXY_SECRET, or a random one (then links stop working after a restart). */
export function mediaProxySecret(env: NodeJS.ProcessEnv = process.env): { secret: string; generated: boolean } {
  const configured = (env.MEDIA_PROXY_SECRET ?? "").trim();
  if (configured) return { secret: configured, generated: false };
  return { secret: crypto.randomBytes(32).toString("hex"), generated: true };
}
