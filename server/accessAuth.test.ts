// Tests for the optional access password. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import http from "http";
import { AddressInfo } from "net";
import express from "express";
import { accessConfigFromEnv, createAccessGuard, parseBasicAuth } from "./accessAuth";

const basic = (user: string, password: string) => `Basic ${Buffer.from(`${user}:${password}`, "utf8").toString("base64")}`;

test("is off when neither variable is set, and refuses half a configuration", () => {
  assert.equal(accessConfigFromEnv({}), null);
  assert.equal(accessConfigFromEnv({ ACCESS_USER: " ", ACCESS_PASSWORD: "" }), null);
  assert.throws(() => accessConfigFromEnv({ ACCESS_USER: "tester" }), /ACCESS_PASSWORD is not set/);
  assert.throws(() => accessConfigFromEnv({ ACCESS_PASSWORD: "secret" }), /ACCESS_USER is not set/);
  assert.throws(() => accessConfigFromEnv({ ACCESS_USER: "a:b", ACCESS_PASSWORD: "secret" }), /colon/);
  assert.deepEqual(accessConfigFromEnv({ ACCESS_USER: " tester ", ACCESS_PASSWORD: " pass word \n" }), { user: "tester", password: "pass word" });
});

test("reads the user and password from a Basic header, keeping colons in the password", () => {
  assert.deepEqual(parseBasicAuth(basic("tester", "a:b:c")), { user: "tester", password: "a:b:c" });
  assert.deepEqual(parseBasicAuth(`basic  ${Buffer.from("u:p").toString("base64")}`), { user: "u", password: "p" });
  assert.deepEqual(parseBasicAuth(basic("ünï", "pässwörd")), { user: "ünï", password: "pässwörd" });
  assert.equal(parseBasicAuth(undefined), null);
  assert.equal(parseBasicAuth("Bearer abc"), null);
  assert.equal(parseBasicAuth(`Basic ${Buffer.from("no-colon").toString("base64")}`), null);
  assert.equal(parseBasicAuth("Basic not base64!"), null);
});

async function withApp(fn: (base: string) => Promise<void>) {
  const app = express();
  app.use(createAccessGuard({ user: "tester", password: "correct horse" }));
  app.get(["/health", "/api/health"], (_req, res) => res.json({ status: "online" }));
  app.post("/api/verify", (_req, res) => res.json({ ok: true }));
  app.get("*", (_req, res) => res.type("html").send("<p>app</p>"));
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    await fn(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test("asks every page and API route for the password, except /api/health", async () => {
  await withApp(async (base) => {
    const health = await fetch(`${base}/api/health`);
    assert.equal(health.status, 200);
    assert.equal((await fetch(`${base}/api/health?check=1`)).status, 200);

    for (const [method, path] of [["GET", "/"], ["GET", "/privacy"], ["GET", "/assets/index.js"], ["GET", "/health"], ["POST", "/api/verify"], ["GET", "/api/health/"], ["GET", "/API/health"]]) {
      const resp = await fetch(`${base}${path}`, { method });
      assert.equal(resp.status, 401, `${method} ${path}`);
      assert.match(resp.headers.get("www-authenticate") ?? "", /^Basic realm=/);
    }
  });
});

test("lets the right user and password through and refuses a wrong one", async () => {
  await withApp(async (base) => {
    const ok = await fetch(`${base}/api/verify`, { method: "POST", headers: { Authorization: basic("tester", "correct horse") } });
    assert.equal(ok.status, 200);
    assert.deepEqual(await ok.json(), { ok: true });
    assert.equal((await fetch(`${base}/`, { headers: { Authorization: basic("tester", "correct horse") } })).status, 200);

    for (const auth of [basic("tester", "wrong"), basic("tester", "correct horse "), basic("Tester", "correct horse"), basic("", "correct horse"), basic("tester", ""), "Basic", "Bearer x"]) {
      assert.equal((await fetch(`${base}/`, { headers: { Authorization: auth } })).status, 401, auth);
    }
  });
});
