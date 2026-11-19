import { VerificationResult } from "../types/verification";

// Saved results live under a versioned key. Results saved by earlier builds (under
// "truth_weaver_history") contain server-invented defaults and are deliberately not loaded.
export const HISTORY_STORAGE_KEY = "truth_weaver_history_v2";

export interface VerifyPayload {
  claimText: string;
  targetUrl?: string;
  file?: File | null;
  fastMode?: boolean;
}

/**
 * Sends the claim to the app's own server via POST /api/verify using FormData
 * without client-side mock delays or heuristics.
 */
export async function verifyCustomClaim({
  claimText,
  targetUrl = "",
  file = null,
  fastMode = false,
}: VerifyPayload): Promise<VerificationResult> {
  const formData = new FormData();

  // Extract URL if detected in claimText or explicitly passed
  let detectedUrl = targetUrl.trim();
  if (!detectedUrl) {
    const match = claimText.match(/https?:\/\/[^\s]+/i);
    if (match) {
      detectedUrl = match[0];
    }
  }

  formData.append("claim_text", claimText.trim());
  if (detectedUrl) {
    formData.append("url", detectedUrl);
  }
  if (file) {
    formData.append("media_file", file);
    // This browser keeps the file, so an image's preview can come back as a small thumbnail
    formData.append("client_has_file", "1");
  }
  formData.append("fast_mode", String(fastMode));

  let response: Response | null = null;

  try {
    response = await fetch("/api/verify", {
      method: "POST",
      body: formData,
    });
  } catch {
    // Server unreachable; reported below
  }

  if (!response || !response.ok) {
    const retryAfter = Number(response?.headers.get("Retry-After"));
    let errorDetail = !response
      ? "Failed to connect to verification server. Ensure the backend is active."
      : response.status === 429
      ? `Too many verifications. Please try again${retryAfter > 0 ? ` in ${retryAfter} second(s)` : " later"}.`
      : `Backend returned HTTP ${response.status}`;
    try {
      const errJson = await response?.json();
      if (errJson && (errJson.detail || errJson.message)) {
        errorDetail =
          typeof errJson.detail === "string"
            ? errJson.detail
            : typeof errJson.message === "string"
            ? errJson.message
            : JSON.stringify(errJson);
      }
    } catch {
      // response wasn't JSON
    }
    throw new Error(errorDetail);
  }

  const result = await response.json();
  return result as VerificationResult;
}

// GET /api/engine: what the server status pill and the Engine tab show
export interface EngineInfo {
  status: string;
  // Whether the server has a key for each provider (it does not say how many)
  providers: {
    gemini: boolean;
    groq: boolean;
    openrouter: boolean;
    tavily: boolean;
    serpapi: boolean;
  };
  factcheck_configured?: boolean;
  // 2 or 3 when the FORCE_TIER testing switch is skipping earlier tiers; otherwise 0
  force_tier?: number;
  sightengine_configured?: boolean;
  resemble_configured?: boolean;
  ffmpeg_available?: boolean;
  ffprobe_available?: boolean;
  // The largest upload the server accepts, in megabytes (its UPLOAD_MAX_MB)
  upload_max_mb?: number;
}

export async function getEngineInfo(): Promise<EngineInfo | null> {
  try {
    const res = await fetch("/api/engine", { signal: AbortSignal.timeout(4000) }).catch(() => null);
    if (res && res.ok) {
      return await res.json();
    }
  } catch {}
  return null;
}

