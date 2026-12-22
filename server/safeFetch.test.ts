// Tests for the user-URL fetch guard. Run with: npm test
//
// Most tests run against a local HTTP server. That server listens on 127.0.0.1, which the real
// policy refuses, so those tests use a policy that lets 127.0.0.1 and any port through and
// keeps every other rule; host names are resolved by a stub so no DNS answer is needed. Two
// tests use the real network and are skipped when it cannot be reached.

import { test } from "node:test";
import assert from "node:assert/strict";
import http from "http";
import zlib from "zlib";
import dns from "dns";
import { AddressInfo } from "net";
import { safeFetch, checkUrl, isBlockedAddress, BlockedUrlError, ResponseTooLargeError, SafeFetchPolicy } from "./safeFetch";

const isBlocked = (err: unknown) => err instanceof BlockedUrlError;

test("refuses private, loopback, link-local, CGNAT, multicast and unspecified IPv4 addresses", () => {
  for (const ip of [
    "127.0.0.1", "127.255.255.254", "10.0.0.1", "172.16.0.1", "172.31.255.255", "192.168.1.10",
    "169.254.169.254", "169.254.0.1", "100.64.0.1", "100.127.255.255", "0.0.0.0", "0.1.2.3",
    "224.0.0.1", "239.255.255.250", "255.255.255.255", "240.0.0.1",
  ]) {
    assert.equal(isBlockedAddress(ip), true, ip);
  }
});

test("allows public IPv4 addresses, including the neighbours of refused ranges", () => {
  for (const ip of ["8.8.8.8", "1.1.1.1", "93.184.215.14", "172.32.0.1", "172.15.255.255", "100.128.0.1", "100.63.255.255", "169.253.0.1", "11.0.0.1"]) {
    assert.equal(isBlockedAddress(ip), false, ip);
  }
});

test("refuses IPv6 loopback, unspecified, link-local, unique-local, multicast and IPv4-mapped forms", () => {
  for (const ip of [
    "::1", "::", "0:0:0:0:0:0:0:1", "fe80::1", "fe80::1%en0", "febf::1", "fc00::1", "fd12:3456:789a::1", "ff02::1", "fec0::1",
    // IPv4-mapped and -compatible forms of refused IPv4 addresses
    "::ffff:127.0.0.1", "::ffff:7f00:1", "::ffff:169.254.169.254", "::ffff:a9fe:a9fe", "::ffff:10.0.0.1", "0:0:0:0:0:ffff:c0a8:0101",
    "::127.0.0.1", "::ffff:0:127.0.0.1",
    // NAT64 and 6to4 carrying a refused IPv4 address
    "64:ff9b::a9fe:a9fe", "64:ff9b::127.0.0.1", "2002:7f00:1::1", "2002:a9fe:a9fe::",
    // A network's own NAT64 range, wherever it carries the IPv4 address, even next to a public one
    "64:ff9b:1::7f00:1", "64:ff9b:1:7f00:0:100:808:808", "64:ff9b:1::808:808",
    // Teredo and documentation
    "2001:0:4136:e378:8000:63bf:3fff:fdd2", "2001:db8::1",
  ]) {
    assert.equal(isBlockedAddress(ip), true, ip);
  }
});

test("allows public IPv6 addresses, and IPv4-mapped public addresses", () => {
  for (const ip of ["2606:4700:4700::1111", "2001:4860:4860::8888", "::ffff:8.8.8.8", "::ffff:808:808", "64:ff9b::808:808", "2002:808:808::1"]) {
    assert.equal(isBlockedAddress(ip), false, ip);
  }
});

test("refuses other schemes, other ports, credentials and private IP literals before connecting", () => {
  for (const url of [
    "file:///etc/passwd", "ftp://example.com/", "gopher://example.com/", "data:text/plain,hi", "javascript:alert(1)",
    "http://example.com:8080/", "https://example.com:80/", "http://user:pass@example.com/",
    "http://127.0.0.1/", "http://localhost.:80@127.0.0.1/", "http://[::1]/", "http://[::ffff:127.0.0.1]/", "http://[::ffff:a9fe:a9fe]/",
    "http://169.254.169.254/latest/meta-data/", "http://2130706433/", "http://0x7f.0.0.1/", "http://0177.0.0.1/", "http://127.1/",
    "http://0/", "http://[fd00::1]/", "not a url",
  ]) {
    assert.throws(() => checkUrl(url), isBlocked, url);
  }
  assert.equal(checkUrl("https://example.com:443/a?b=1").hostname, "example.com");
  assert.equal(checkUrl("http://example.com:80/").hostname, "example.com");
});

test("refuses a public-looking host name that resolves to a private address, without connecting", async () => {
  let resolved = 0;
  const policy: SafeFetchPolicy = {
    resolve: async () => {
      resolved++;
      return [{ address: "10.1.2.3", family: 4 }];
    },
  };
  await assert.rejects(safeFetch("http://news.example/article", {}, policy), isBlocked);
  assert.equal(resolved, 1);
  // A host with a public and a private address is refused too
  await assert.rejects(
    safeFetch("http://mixed.example/", {}, { resolve: async () => [{ address: "93.184.215.14", family: 4 }, { address: "::1", family: 6 }] }),
    isBlocked
  );
});

test("refuses a real public DNS name that points at 127.0.0.1", async (t) => {
  // localtest.me is a public DNS name whose A record is 127.0.0.1
  const answer = await dns.promises.lookup("localtest.me").catch(() => null);
  if (!answer) return t.skip("DNS not reachable");
  await assert.rejects(safeFetch("http://localtest.me/", { signal: AbortSignal.timeout(5000) }), isBlocked);
});

// ---------------------------------------------------------------------------
// Local server tests
// ---------------------------------------------------------------------------

async function withServer(handler: http.RequestListener, fn: (port: number, hits: string[]) => Promise<void>) {
  const hits: string[] = [];
  const server = http.createServer((req, res) => {
    hits.push(req.url || "");
    handler(req, res);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    await fn((server.address() as AddressInfo).port, hits);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}

// The real rules, except that 127.0.0.1 and any port are let through so the local server can
// stand in for a public site. "*.public.test" resolves to it; "*.internal.test" to 10.0.0.7.
const testPolicy: SafeFetchPolicy = {
  isBlockedAddress: (a) => a !== "127.0.0.1" && isBlockedAddress(a),
  allowPort: () => true,
  resolve: async (host) =>
    host.endsWith(".internal.test") ? [{ address: "10.0.0.7", family: 4 }] : [{ address: "127.0.0.1", family: 4 }],
};

test("follows redirects and returns a normal page, decompressed", async () => {
  const html = "<html><head><title>A normal page</title></head><body>Hello</body></html>";
  await withServer(
    (req, res) => {
      if (req.url === "/start") {
        res.writeHead(301, { Location: "/page" });
        return res.end();
      }
      res.writeHead(200, { "Content-Type": "text/html", "Content-Encoding": "gzip" });
      res.end(zlib.gzipSync(html));
    },
    async (port, hits) => {
      const resp = await safeFetch(`http://site.public.test:${port}/start`, { headers: { "User-Agent": "test" } }, testPolicy);
      assert.equal(resp.status, 200);
      assert.equal(await resp.text(), html);
      assert.equal(resp.url, `http://site.public.test:${port}/page`);
      assert.deepEqual(hits, ["/start", "/page"]);
    }
  );
});

test("refuses a redirect to a private address, and never requests it", async () => {
  await withServer(
    (req, res) => {
      const to: Record<string, string> = {
        "/metadata": "http://169.254.169.254/latest/meta-data/",
        "/mapped": "http://[::ffff:169.254.169.254]/",
        "/internal-name": "http://db.internal.test/",
        "/file": "file:///etc/passwd",
      };
      res.writeHead(302, { Location: to[req.url || ""] || "/" });
      res.end();
    },
    async (port, hits) => {
      for (const path of ["/metadata", "/mapped", "/internal-name", "/file"]) {
        await assert.rejects(safeFetch(`http://site.public.test:${port}${path}`, {}, testPolicy), isBlocked, path);
      }
      // Only the first hop of each reached a server
      assert.deepEqual(hits, ["/metadata", "/mapped", "/internal-name", "/file"]);
    }
  );
});

test("checks the host allowlist on every redirect", async () => {
  await withServer(
    (_req, res) => {
      res.writeHead(302, { Location: "http://elsewhere.public.test/" });
      res.end();
    },
    async (port) => {
      const allowHost = (h: string) => h === "media.public.test";
      await assert.rejects(safeFetch(`http://media.public.test:${port}/`, { allowHost }, testPolicy), isBlocked);
      await assert.rejects(safeFetch(`http://other.public.test:${port}/`, { allowHost }, testPolicy), isBlocked);
    }
  );
});

test("never fetches Instagram, not even its name, directly or after a redirect", async () => {
  const resolved: string[] = [];
  const policy: SafeFetchPolicy = { ...testPolicy, resolve: async (host) => (resolved.push(host), testPolicy.resolve!(host)) };
  for (const url of ["https://www.instagram.com/reel/AbC123/", "https://instagr.am/p/XyZ", "http://m.instagram.com/"]) {
    await assert.rejects(safeFetch(url, {}, policy), isBlocked, url);
  }
  await withServer(
    (_req, res) => {
      res.writeHead(302, { Location: "https://www.instagram.com/reel/AbC123/" });
      res.end();
    },
    async (port, hits) => {
      await assert.rejects(safeFetch(`http://site.public.test:${port}/go`, {}, policy), isBlocked);
      assert.deepEqual(hits, ["/go"]);
    }
  );
  // No Instagram host was even looked up
  assert.deepEqual(resolved.filter((h) => h.includes("instagr")), []);
});

test("caps the body size and honours a timeout", async () => {
  await withServer(
    (req, res) => {
      if (req.url === "/slow") return; // never answers
      res.writeHead(200, { "Content-Type": "video/mp4" });
      res.end(Buffer.alloc(64 * 1024));
    },
    async (port) => {
      const big = await safeFetch(`http://site.public.test:${port}/big`, { maxBytes: 1024 }, testPolicy);
      await assert.rejects(big.arrayBuffer(), (e) => e instanceof ResponseTooLargeError);
      await assert.rejects(
        safeFetch(`http://site.public.test:${port}/slow`, { signal: AbortSignal.timeout(200) }, testPolicy),
        (e: any) => e?.name === "TimeoutError"
      );
    }
  );
});

test("the real policy refuses the local test server itself", async () => {
  await withServer(
    (_req, res) => res.end("secret"),
    async (port, hits) => {
      await assert.rejects(safeFetch(`http://127.0.0.1:${port}/`, {}, { allowPort: () => true }), isBlocked);
      await assert.rejects(safeFetch(`http://localhost:${port}/`, {}, { allowPort: () => true }), isBlocked);
      assert.deepEqual(hits, []);
    }
  );
});

test("fetches a real public page", async (t) => {
  const answer = await dns.promises.lookup("example.com").catch(() => null);
  if (!answer) return t.skip("DNS not reachable");
  const resp = await safeFetch("https://example.com/", { signal: AbortSignal.timeout(10_000) });
  assert.equal(resp.status, 200);
  assert.match(await resp.text(), /Example Domain/);
});

test("a timeout that fires after the body was read does not crash the process", async () => {
  await withServer(
    (_req, res) => {
      res.writeHead(200, { "Content-Type": "text/html", "Content-Encoding": "gzip" });
      res.end(zlib.gzipSync("<html>done</html>"));
    },
    async (port) => {
      const resp = await safeFetch(`http://site.public.test:${port}/`, { signal: AbortSignal.timeout(150), maxBytes: 10_000 }, testPolicy);
      assert.equal(await resp.text(), "<html>done</html>");
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
  );
});
