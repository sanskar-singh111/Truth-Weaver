// Which client address the rate limits see when the app runs behind a hosting proxy.
//
// Each proxy appends the address it received the request from to X-Forwarded-For, so the
// header reads "<what the client sent itself>, <client>, <proxy 1>, ..." and only its right-hand
// end can be trusted. With TRUST_PROXY set to a number N, Express takes the client address N
// hops from the app's end (the socket address counts as the first hop), so whatever a client
// writes into the header itself stays to the left and is never used.
//
// On Render a request passes through Cloudflare and Render's load balancer, and a local proxy
// hands it to the app: X-Forwarded-For arrives as "<client>, <Cloudflare edge>, <Render 10.x>"
// and TRUST_PROXY=3 picks <client>. In general N is the number of entries the header holds on a
// request whose client sent none; GET /api/health reports that count for the request it answers.
// "true" would take the leftmost entry, which the client controls, so it is only for a proxy
// that replaces the header instead of appending to it.

/**
 * TRUST_PROXY: unset, "false" or "0" = off (the default); a number = that many proxy hops;
 * "true" = trust every hop; anything else is passed to Express as is (addresses, subnets or
 * "loopback", comma-separated).
 */
export function parseTrustProxy(raw: string | undefined): boolean | number | string {
  const value = (raw ?? "").trim();
  if (!value || /^(false|off|no)$/i.test(value)) return false;
  if (/^(true|on|yes)$/i.test(value)) return true;
  if (/^\d+$/.test(value)) return Number(value) || false;
  return value;
}

/** How many addresses an X-Forwarded-For header holds (0 when there is none). */
export function forwardedForEntries(header: string | string[] | undefined): number {
  const value = Array.isArray(header) ? header.join(",") : header ?? "";
  return value
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean).length;
}
