// Keeps API keys out of logs and responses. Every value of a key-like environment variable,
// and anything shaped like a known provider key, is replaced with "[redacted]".

import util from "util";

// Shapes of the keys this app uses (Google, Groq, OpenRouter, Tavily) and bearer tokens
const KEY_SHAPES = [
  /AIza[0-9A-Za-z_-]{30,}/g,
  /gsk_[0-9A-Za-z]{20,}/g,
  /sk-or-[0-9A-Za-z_-]{20,}/g,
  /tvly-[0-9A-Za-z_-]{16,}/g,
  /Bearer\s+[A-Za-z0-9._~+/=-]{16,}/g,
];

const SECRET_ENV_NAME = /(KEY|KEYS|SECRET|TOKEN|PASSWORD|API_USER)$/i;

/** The values of every environment variable whose name says it holds a key or secret. */
export function collectSecrets(env: NodeJS.ProcessEnv = process.env): string[] {
  const values = new Set<string>();
  for (const [name, raw] of Object.entries(env)) {
    if (!raw || !SECRET_ENV_NAME.test(name)) continue;
    for (const part of raw.split(/[\r\n,;]+/)) {
      const value = part.trim().replace(/^["']|["']$/g, "");
      // Short values ("true", "0") would redact ordinary words
      if (value.length >= 8) values.add(value);
    }
  }
  // Longest first, so a key that contains another is replaced whole
  return Array.from(values).sort((a, b) => b.length - a.length);
}

export function redactSecrets(text: string, secrets: string[]): string {
  let out = text;
  for (const secret of secrets) if (out.includes(secret)) out = out.split(secret).join("[redacted]");
  for (const shape of KEY_SHAPES) out = out.replace(shape, "[redacted]");
  return out;
}

/** Passes everything console.log / info / warn / error / debug print through redactSecrets. */
export function installConsoleRedaction(secrets: string[]) {
  for (const method of ["log", "info", "warn", "error", "debug"] as const) {
    const original = console[method].bind(console);
    console[method] = (...args: unknown[]) => original(redactSecrets(util.format(...args), secrets));
  }
}

/** A copy of a JSON-serialisable value with secrets redacted from every string in it. */
export function redactJson<T>(value: T, secrets: string[]): T {
  if (value === undefined) return value;
  const text = JSON.stringify(value);
  const clean = redactSecrets(text, secrets);
  return clean === text ? value : JSON.parse(clean);
}
