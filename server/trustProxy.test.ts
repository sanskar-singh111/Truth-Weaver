// Tests for the client address behind a hosting proxy (TRUST_PROXY), using the rate limiter as
// the app does. The chains follow what Render delivers: "<client>, <Cloudflare edge>, <Render
// 10.x>", with the app's socket on a loopback address. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import http from "http";
import { AddressInfo } from "net";
import express from "express";
import { forwardedForEntries, parseTrustProxy } from "./trustProxy";
import { createRateLimiter } from "./rateLimit";

test("reads TRUST_PROXY values", () => {
  assert.equal(parseTrustProxy(undefined), false);
  assert.equal(parseTrustProxy(""), false);
  assert.equal(parseTrustProxy("0"), false);
  assert.equal(parseTrustProxy("off"), false);
  assert.equal(parseTrustProxy(" 3 "), 3);
  assert.equal(parseTrustProxy("true"), true);
  assert.equal(parseTrustProxy("loopback, 10.0.0.0/8"), "loopback, 10.0.0.0/8");
});

test("counts X-Forwarded-For entries", () => {
  assert.equal(forwardedForEntries(undefined), 0);
  assert.equal(forwardedForEntries(""), 0);
  assert.equal(forwardedForEntries("81.2.69.160, 172.71.1.1, 10.226.90.65"), 3);
  assert.equal(forwardedForEntries("1.1.1.1,, 2.2.2.2 "), 2);
  assert.equal(forwardedForEntries(["1.1.1.1, 2.2.2.2", "3.3.3.3"]), 3);
});

// An app with the rate limiter (3 a minute per IP) on POST /verify, behind `trust proxy`
async function withLimitedApp(trustProxy: string, fn: (send: (xff: string) => Promise<number>) => Promise<void>) {
  const app = express();
  app.set("trust proxy", parseTrustProxy(trustProxy));
  const limiter = createRateLimiter({ perMinute: 3, perDay: 100, globalPerDay: 1000, disabled: false, stateFile: null });
  app.post("/verify", limiter.middleware, (_req, res) => res.json({ ok: true }));
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    await fn(async (xff) => (await fetch(`${base}/verify`, { method: "POST", headers: { "X-Forwarded-For": xff } })).status);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

const CLIENT_A = "81.2.69.160";
const CLIENT_B = "203.0.113.50";
const CF_EDGE = "172.71.195.123";
const RENDER_LB = "10.226.90.65";

test("on Render, TRUST_PROXY=3 limits each client, and a forged X-Forwarded-For does not get around it", async () => {
  await withLimitedApp("3", async (send) => {
    for (let i = 0; i < 3; i++) assert.equal(await send(`${CLIENT_A}, ${CF_EDGE}, ${RENDER_LB}`), 200);
    // Client A is now at its limit. Addresses it writes itself end up left of its own and are ignored.
    assert.equal(await send(`198.51.100.7, ${CLIENT_A}, ${CF_EDGE}, ${RENDER_LB}`), 429);
    assert.equal(await send(`1.1.1.1, 2.2.2.2, 3.3.3.3, ${CLIENT_A}, ${CF_EDGE}, ${RENDER_LB}`), 429);
    // Another client through the same Cloudflare edge and load balancer has its own allowance
    assert.equal(await send(`${CLIENT_B}, ${CF_EDGE}, ${RENDER_LB}`), 200);
  });
});

test("TRUST_PROXY=true would take the leftmost entry, which the client writes", async () => {
  await withLimitedApp("true", async (send) => {
    for (let i = 0; i < 3; i++) assert.equal(await send(`${CLIENT_A}, ${CF_EDGE}, ${RENDER_LB}`), 200);
    assert.equal(await send(`198.51.100.7, ${CLIENT_A}, ${CF_EDGE}, ${RENDER_LB}`), 200);
  });
});

test("too low a count makes every client share a proxy's address", async () => {
  await withLimitedApp("1", async (send) => {
    for (let i = 0; i < 3; i++) assert.equal(await send(`${CLIENT_A}, ${CF_EDGE}, ${RENDER_LB}`), 200);
    assert.equal(await send(`${CLIENT_B}, ${CF_EDGE}, ${RENDER_LB}`), 429);
  });
});

test("a count higher than the chain lets a client pick its address (a second route with fewer hops)", async () => {
  // TRUST_PROXY=4 fits a chain with one more proxy in front. A request that reaches the app by
  // a route with only three hops (for example the onrender.com address while a custom domain
  // goes through another proxy) then has its leftmost, client-written entry taken.
  await withLimitedApp("4", async (send) => {
    for (let i = 0; i < 3; i++) assert.equal(await send(`${CLIENT_A}, 104.16.0.9, ${CF_EDGE}, ${RENDER_LB}`), 200);
    assert.equal(await send(`198.51.100.7, ${CLIENT_A}, 104.16.0.9, ${CF_EDGE}, ${RENDER_LB}`), 429);
    assert.equal(await send(`198.51.100.8, ${CLIENT_A}, ${CF_EDGE}, ${RENDER_LB}`), 200);
  });
});
