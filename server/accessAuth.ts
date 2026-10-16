// Optional password for a test deployment (HTTP Basic Auth). When ACCESS_USER and
// ACCESS_PASSWORD are both set, every page, file and API route asks for them, except the
// health check (/api/health), which the host polls without credentials. When neither is set,
// nothing is asked. Setting only one of the two is refused at start, so a typo in one name
// cannot leave a deployment open that was meant to be closed.

import crypto from "crypto";
import type { Request, Response, NextFunction } from "express";

export interface AccessConfig {
  user: string;
  password: string;
}

// The one path served without the password
export const ACCESS_EXEMPT_PATH = "/api/health";

/** The configured user and password, or null when the access password is off. Throws on half a configuration. */
export function accessConfigFromEnv(env: NodeJS.ProcessEnv = process.env): AccessConfig | null {
  const user = (env.ACCESS_USER ?? "").trim();
  const password = (env.ACCESS_PASSWORD ?? "").trim();
  if (!user && !password) return null;
  if (!user || !password) {
    throw new Error(
      `${user ? "ACCESS_PASSWORD" : "ACCESS_USER"} is not set. Set both ACCESS_USER and ACCESS_PASSWORD to turn on the access password, or neither to leave it off.`
    );
  }
  // Basic Auth sends "user:password", so the user name cannot contain the separator
  if (user.includes(":")) throw new Error("ACCESS_USER cannot contain a colon.");
  return { user, password };
}

// Both sides are hashed to the same length first, so the comparison takes the same time
// whatever the input and does not reveal how much of it matched
function sameText(given: string, expected: string): boolean {
  const a = crypto.createHash("sha256").update(given, "utf8").digest();
  const b = crypto.createHash("sha256").update(expected, "utf8").digest();
  return crypto.timingSafeEqual(a, b);
}

/** The user and password in an "Authorization: Basic ..." header, or null when there are none. */
export function parseBasicAuth(header: string | undefined): { user: string; password: string } | null {
  const match = /^Basic[ \t]+([A-Za-z0-9+/]+={0,2})[ \t]*$/i.exec(header ?? "");
  if (!match) return null;
  const decoded = Buffer.from(match[1], "base64").toString("utf8");
  const colon = decoded.indexOf(":");
  if (colon < 0) return null;
  return { user: decoded.slice(0, colon), password: decoded.slice(colon + 1) };
}

export function createAccessGuard(config: AccessConfig) {
  return function accessGuard(req: Request, res: Response, next: NextFunction) {
    if (req.path === ACCESS_EXEMPT_PATH) return next();
    const given = parseBasicAuth(req.get("authorization"));
    // Both parts are always compared, so a wrong user name takes as long as a wrong password
    const userOk = sameText(given?.user ?? "", config.user);
    const passwordOk = sameText(given?.password ?? "", config.password);
    if (given && userOk && passwordOk) return next();
    res.setHeader("WWW-Authenticate", 'Basic realm="Truth Weaver test", charset="UTF-8"');
    res.setHeader("Cache-Control", "no-store");
    res.status(401).type("text/plain").send("This test deployment needs a user name and password.");
  };
}
