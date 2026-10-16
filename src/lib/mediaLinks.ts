// The server's media proxy (/api/stream-proxy) serves only links it signed, and each expires
// after a few hours. A result reopened from the history may hold an expired link, or an
// unsigned one saved by an older build; neither will play.
export function isExpiredProxyLink(url?: string | null): boolean {
  if (!url || !url.includes("/stream-proxy")) return false;
  try {
    const params = new URL(url, window.location.origin).searchParams;
    const exp = Number(params.get("exp"));
    if (!params.get("sig") || !Number.isFinite(exp) || exp <= 0) return true;
    return exp * 1000 <= Date.now();
  } catch {
    return true;
  }
}
