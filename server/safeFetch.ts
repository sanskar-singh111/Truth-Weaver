// Fetches a URL that came from a user (a pasted link, or a media URL read from a post) without
// letting it reach this server's own network: loopback, private ranges, link-local (including
// the 169.254.169.254 cloud metadata address), carrier-grade NAT, multicast and unspecified
// addresses are refused, for IPv4 and IPv6. Only http and https on their default ports are
// allowed, and redirects are followed here, one hop at a time, each checked the same way.
//
// The address check runs inside the socket's DNS lookup, so the address that is checked is the
// address that is connected to: a DNS answer cannot change between the check and the request.
//
// Calls to fixed API hosts (Gemini, Groq, Tavily and so on) do not need this and use fetch.

import dns from "dns";
import http from "http";
import https from "https";
import net from "net";
import zlib from "zlib";
import { Readable, Transform, pipeline } from "stream";
import { isInstagramHost } from "../src/lib/instagram";

export class BlockedUrlError extends Error {
  code = "BLOCKED_URL";
  constructor(message: string) {
    super(message);
    this.name = "BlockedUrlError";
  }
}

export class ResponseTooLargeError extends Error {
  code = "RESPONSE_TOO_LARGE";
  constructor(maxBytes: number) {
    super(`The response is larger than ${maxBytes} bytes`);
    this.name = "ResponseTooLargeError";
  }
}

// ---------------------------------------------------------------------------
// Address classification
// ---------------------------------------------------------------------------

// [first address, prefix length] of each refused IPv4 range
const BLOCKED_V4: Array<[string, number]> = [
  ["0.0.0.0", 8], // "this network", including the unspecified address
  ["10.0.0.0", 8], // private
  ["100.64.0.0", 10], // carrier-grade NAT
  ["127.0.0.0", 8], // loopback
  ["169.254.0.0", 16], // link-local, including 169.254.169.254
  ["172.16.0.0", 12], // private
  ["192.0.0.0", 24], // IETF protocol assignments
  ["192.0.2.0", 24], // documentation
  ["192.168.0.0", 16], // private
  ["198.18.0.0", 15], // benchmarking
  ["198.51.100.0", 24], // documentation
  ["203.0.113.0", 24], // documentation
  ["224.0.0.0", 4], // multicast
  ["240.0.0.0", 4], // reserved, including 255.255.255.255
];

function v4ToInt(address: string): number {
  return address.split(".").reduce((n, part) => n * 256 + Number(part), 0);
}

const BLOCKED_V4_RANGES = BLOCKED_V4.map(([base, bits]) => {
  const size = 2 ** (32 - bits);
  const start = v4ToInt(base);
  return { start, end: start + size - 1 };
});

function isBlockedV4(address: string): boolean {
  const n = v4ToInt(address);
  return BLOCKED_V4_RANGES.some((r) => n >= r.start && n <= r.end);
}

// The 16 bytes of an IPv6 address; null when the text is not one
function parseV6(input: string): number[] | null {
  let text = input.split("%")[0];
  if (net.isIPv6(text) === false) return null;
  // A dotted IPv4 tail ("::ffff:127.0.0.1") becomes two hex groups
  const dotted = text.match(/^(.*:)(\d+\.\d+\.\d+\.\d+)$/);
  if (dotted) {
    const n = v4ToInt(dotted[2]);
    text = `${dotted[1]}${((n >>> 16) & 0xffff).toString(16)}:${(n & 0xffff).toString(16)}`;
  }
  const [head, tail] = text.includes("::") ? text.split("::") : [text, null];
  const headGroups = head ? head.split(":") : [];
  const tailGroups = tail ? tail.split(":") : [];
  const missing = 8 - headGroups.length - tailGroups.length;
  if (tail === null ? headGroups.length !== 8 : missing < 0) return null;
  const groups = [...headGroups, ...Array(tail === null ? 0 : missing).fill("0"), ...tailGroups];
  const bytes: number[] = [];
  for (const g of groups) {
    const v = parseInt(g, 16);
    bytes.push((v >> 8) & 0xff, v & 0xff);
  }
  return bytes;
}

function isBlockedV6(address: string): boolean {
  const b = parseV6(address);
  if (!b) return true;
  const allZero = (from: number, to: number) => b.slice(from, to).every((x) => x === 0);
  const embeddedV4 = (at: number) => `${b[at]}.${b[at + 1]}.${b[at + 2]}.${b[at + 3]}`;

  // ::ffff:a.b.c.d (IPv4-mapped) and ::a.b.c.d (IPv4-compatible, deprecated): judged by the IPv4 address
  if (allZero(0, 10) && b[10] === 0xff && b[11] === 0xff) return isBlockedV4(embeddedV4(12));
  if (allZero(0, 12)) return true; // ::, ::1 and the deprecated IPv4-compatible block
  // ::ffff:0:a.b.c.d (IPv4-translated)
  if (allZero(0, 8) && b[8] === 0xff && b[9] === 0xff && b[10] === 0 && b[11] === 0) return isBlockedV4(embeddedV4(12));
  // 64:ff9b::/96 (NAT64): judged by the IPv4 address it carries. The rest of 64:ff9b::/32, with
  // 64:ff9b:1::/48 for a network's own NAT64 (RFC 8215), is not public and can carry the IPv4
  // address in other places; refused outright
  if (b[0] === 0x00 && b[1] === 0x64 && b[2] === 0xff && b[3] === 0x9b) return !allZero(4, 12) || isBlockedV4(embeddedV4(12));
  // 2002::/16 (6to4): the IPv4 address is in bytes 2 to 5
  if (b[0] === 0x20 && b[1] === 0x02) return isBlockedV4(embeddedV4(2));
  // 2001::/32 (Teredo) hides its IPv4 address; refused outright
  if (b[0] === 0x20 && b[1] === 0x01 && b[2] === 0x00 && b[3] === 0x00) return true;
  // 2001:db8::/32 documentation
  if (b[0] === 0x20 && b[1] === 0x01 && b[2] === 0x0d && b[3] === 0xb8) return true;
  // 100::/64 discard
  if (b[0] === 0x01 && b[1] === 0x00 && allZero(2, 8)) return true;
  if ((b[0] & 0xfe) === 0xfc) return true; // fc00::/7 unique local (private)
  if (b[0] === 0xfe && (b[1] & 0xc0) === 0x80) return true; // fe80::/10 link-local
  if (b[0] === 0xfe && (b[1] & 0xc0) === 0xc0) return true; // fec0::/10 site-local (deprecated)
  if (b[0] === 0xff) return true; // ff00::/8 multicast
  return false;
}

/** True when an IP address may not be fetched from. Text that is not an IP address is blocked. */
export function isBlockedAddress(address: string): boolean {
  const family = net.isIP(address.split("%")[0]);
  if (family === 4) return isBlockedV4(address);
  if (family === 6) return isBlockedV6(address);
  return true;
}

// ---------------------------------------------------------------------------
// URL checks
// ---------------------------------------------------------------------------

const DEFAULT_PORTS: Record<string, string> = { "http:": "80", "https:": "443" };

export interface SafeFetchPolicy {
  // Refuses an address the socket would connect to. Default: isBlockedAddress
  isBlockedAddress?: (address: string) => boolean;
  // Allows a non-default port. Default: none (tests open servers on random ports)
  allowPort?: (port: string) => boolean;
  // Resolves a host name to every address it has. Default: dns.lookup with all: true
  resolve?: (hostname: string) => Promise<Array<{ address: string; family: number }>>;
}

function hostOf(url: URL): string {
  return url.hostname.replace(/^\[(.*)\]$/, "$1");
}

/**
 * Throws BlockedUrlError when a URL may not be fetched before any connection is made: a scheme
 * other than http or https, a port other than the scheme's default, credentials in the URL, an
 * Instagram host, or a host that is an IP address in a refused range. Host names are checked when they resolve.
 */
export function checkUrl(raw: string | URL, policy: SafeFetchPolicy = {}): URL {
  let url: URL;
  try {
    url = new URL(String(raw));
  } catch {
    throw new BlockedUrlError("Not a valid URL");
  }
  if (!(url.protocol in DEFAULT_PORTS)) throw new BlockedUrlError(`Only http and https URLs are fetched (got ${url.protocol})`);
  if (url.port && url.port !== DEFAULT_PORTS[url.protocol] && !policy.allowPort?.(url.port)) {
    throw new BlockedUrlError(`Only the default port is allowed (got port ${url.port})`);
  }
  if (url.username || url.password) throw new BlockedUrlError("URLs with credentials are not fetched");
  const host = hostOf(url);
  if (!host) throw new BlockedUrlError("The URL has no host");
  // Instagram does not let apps read its pages or videos, so nothing is fetched from it
  if (isInstagramHost(host)) throw new BlockedUrlError(`Instagram is never fetched (${host})`);
  if (net.isIP(host) && (policy.isBlockedAddress ?? isBlockedAddress)(host)) {
    throw new BlockedUrlError(`Refused to fetch a private, local or reserved address (${host})`);
  }
  return url;
}

const defaultResolve = (hostname: string) => dns.promises.lookup(hostname, { all: true, verbatim: true });

// A socket lookup that resolves the host and refuses it when any of its addresses is blocked
function guardedLookup(policy: SafeFetchPolicy): net.LookupFunction {
  const blocked = policy.isBlockedAddress ?? isBlockedAddress;
  const resolve = policy.resolve ?? defaultResolve;
  return ((hostname: string, options: any, callback: (...args: any[]) => void) => {
    const cb = typeof options === "function" ? options : callback;
    const opts = typeof options === "object" && options ? options : {};
    resolve(hostname)
      .then((all) => {
        const wanted = opts.family === 4 || opts.family === 6 ? all.filter((a) => a.family === opts.family) : all;
        if (wanted.length === 0) throw Object.assign(new Error(`No address found for ${hostname}`), { code: "ENOTFOUND" });
        const bad = wanted.find((a) => blocked(a.address));
        if (bad) throw new BlockedUrlError(`Refused to fetch ${hostname}: it resolves to a private, local or reserved address (${bad.address})`);
        if (opts.all) cb(null, wanted);
        else cb(null, wanted[0].address, wanted[0].family);
      })
      .catch((err) => cb(err));
  }) as net.LookupFunction;
}

// ---------------------------------------------------------------------------
// The fetch
// ---------------------------------------------------------------------------

export interface SafeFetchOptions {
  method?: "GET" | "HEAD";
  headers?: Record<string, string>;
  signal?: AbortSignal;
  // Most redirects followed before giving up (each hop is checked). Default 10.
  maxRedirects?: number;
  // The body errors with ResponseTooLargeError past this many bytes (after decompression)
  maxBytes?: number;
  // Only hosts this returns true for are fetched, on the first request and after every redirect
  allowHost?: (hostname: string) => boolean;
}

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const NULL_BODY_STATUSES = new Set([101, 204, 205, 304]);

// The headers Node's own fetch adds when a caller leaves them out, so a page answers the same way
const FETCH_DEFAULT_HEADERS: Record<string, string> = {
  accept: "*/*",
  "accept-language": "*",
  "sec-fetch-mode": "cors",
  "user-agent": "node",
  "accept-encoding": "gzip, deflate",
};

function withDefaultHeaders(headers: Record<string, string> = {}): Record<string, string> {
  const given = new Set(Object.keys(headers).map((k) => k.toLowerCase()));
  const merged = { ...headers };
  for (const [name, value] of Object.entries(FETCH_DEFAULT_HEADERS)) if (!given.has(name)) merged[name] = value;
  return merged;
}

const httpAgent = new http.Agent({ keepAlive: false });
const httpsAgent = new https.Agent({ keepAlive: false });

function requestOnce(
  url: URL,
  method: string,
  headers: Record<string, string>,
  signal: AbortSignal | undefined,
  policy: SafeFetchPolicy
): Promise<http.IncomingMessage> {
  return new Promise((resolve, reject) => {
    const isHttps = url.protocol === "https:";
    const req = (isHttps ? https : http).request(
      {
        protocol: url.protocol,
        hostname: hostOf(url),
        port: url.port || DEFAULT_PORTS[url.protocol],
        path: `${url.pathname}${url.search}`,
        method,
        headers,
        agent: isHttps ? httpsAgent : httpAgent,
        lookup: guardedLookup(policy),
      },
      (res) => {
        signal?.removeEventListener("abort", onAbort);
        resolve(res);
      }
    );
    // Aborting before the response ends the request with the signal's reason (a TimeoutError
    // for AbortSignal.timeout); after it, safeFetch ends the body the same way
    const onAbort = () => req.destroy(signal!.reason);
    signal?.addEventListener("abort", onAbort, { once: true });
    req.on("error", (err) => {
      signal?.removeEventListener("abort", onAbort);
      reject(err);
    });
    req.end();
  });
}

function toWebHeaders(raw: http.IncomingHttpHeaders, drop: string[] = []): Headers {
  const headers = new Headers();
  for (const [name, value] of Object.entries(raw)) {
    if (value === undefined || drop.includes(name)) continue;
    for (const v of Array.isArray(value) ? value : [value]) headers.append(name, v);
  }
  return headers;
}

function byteLimit(maxBytes: number): Transform {
  let total = 0;
  return new Transform({
    transform(chunk, _enc, done) {
      total += chunk.length;
      if (total > maxBytes) done(new ResponseTooLargeError(maxBytes));
      else done(null, chunk);
    },
  });
}

/**
 * Fetches a user-supplied URL under the rules at the top of this file and returns a standard
 * Response (its `url` is the address after redirects). A refused URL or redirect rejects with
 * BlockedUrlError; a timeout or abort rejects with the signal's reason, as fetch does.
 */
export async function safeFetch(rawUrl: string, options: SafeFetchOptions = {}, policy: SafeFetchPolicy = {}): Promise<Response> {
  const method = options.method ?? "GET";
  const signal = options.signal;
  const maxRedirects = options.maxRedirects ?? 10;
  const callerSetEncoding = Object.keys(options.headers ?? {}).some((k) => k.toLowerCase() === "accept-encoding");
  const headers = withDefaultHeaders(options.headers);

  let url = checkUrl(rawUrl, policy);
  for (let hop = 0; ; hop++) {
    if (options.allowHost && !options.allowHost(hostOf(url).toLowerCase())) {
      throw new BlockedUrlError(`Host not allowed: ${hostOf(url)}`);
    }
    if (signal?.aborted) throw signal.reason;
    const res = await requestOnce(url, method, headers, signal, policy);
    const status = res.statusCode ?? 0;

    if (REDIRECT_STATUSES.has(status) && res.headers.location) {
      res.resume();
      if (hop >= maxRedirects) throw new BlockedUrlError(`More than ${maxRedirects} redirects`);
      url = checkUrl(new URL(res.headers.location, url), policy);
      continue;
    }

    // Decompress what this function asked to be compressed, as fetch does
    const encoding = String(res.headers["content-encoding"] || "").toLowerCase().trim();
    const decoder =
      callerSetEncoding || method === "HEAD"
        ? null
        : encoding === "gzip" || encoding === "x-gzip"
        ? zlib.createGunzip()
        : encoding === "deflate"
        ? zlib.createInflate()
        : encoding === "br"
        ? zlib.createBrotliDecompress()
        : null;

    // pipeline() ends the body with any stage's error, and closes the socket when the body is cancelled
    const stages: Transform[] = [];
    if (decoder) stages.push(decoder);
    if (options.maxBytes) stages.push(byteLimit(options.maxBytes));
    const stream: Readable = stages.length > 0 ? (pipeline([res, ...stages], () => {}) as unknown as Readable) : res;
    if (signal) {
      // A timeout that fires after the body was read must do nothing (it used to crash the server)
      const onAbort = () => {
        if (!stream.destroyed && !stream.readableEnded) stream.destroy(signal.reason);
      };
      signal.addEventListener("abort", onAbort, { once: true });
      const detach = () => signal.removeEventListener("abort", onAbort);
      stream.once("end", detach);
      stream.once("close", detach);
    }
    // The body's reader sees any error; this listener only keeps an unread error from being fatal
    stream.on("error", () => {});

    const hasBody = method !== "HEAD" && !NULL_BODY_STATUSES.has(status);
    if (!hasBody) res.resume();
    const response = new Response(hasBody ? (Readable.toWeb(stream) as ReadableStream) : null, {
      status: status < 200 || status > 599 ? 502 : status,
      statusText: res.statusMessage,
      headers: toWebHeaders(res.headers, decoder ? ["content-encoding", "content-length"] : []),
    });
    Object.defineProperty(response, "url", { value: url.toString() });
    return response;
  }
}
