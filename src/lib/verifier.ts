import { VerificationResult } from "../types/verification";

export interface VerifyPayload {
  claimText: string;
  targetUrl?: string;
  file?: File | null;
  fastMode?: boolean;
}

/**
 * Connects directly to the local FastAPI backend via POST http://localhost:8000/api/verify
 * (with automatic fallback to http://localhost:8000/verify) using FormData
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
  }
  formData.append("fast_mode", String(fastMode));

  // Try relative /api/verify first (for full-stack container/preview), fallback to localhost:8000 (if running local FastAPI)
  let response: Response | null = null;

  // 1. Try built-in server endpoint (/api/verify)
  try {
    response = await fetch("/api/verify", {
      method: "POST",
      body: formData,
    });
  } catch {
    // Relative call failed or not in same origin
  }

  // 2. If relative call failed or 404, fallback to localhost:8000
  if (!response || response.status === 404 || !response.ok) {
    try {
      const localResp = await fetch("http://localhost:8000/api/verify", {
        method: "POST",
        body: formData,
      });
      if (localResp.ok || localResp.status !== 404) {
        response = localResp;
      } else {
        const rootResp = await fetch("http://localhost:8000/verify", {
          method: "POST",
          body: formData,
        });
        response = rootResp;
      }
    } catch {
      // If local 8000 also failed, keep the relative response if it existed
    }
  }

  if (!response || !response.ok) {
    let errorDetail = response
      ? `Backend returned HTTP ${response.status}`
      : "Failed to connect to verification server. Ensure the backend is active.";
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

/**
 * Health check ping for verification backend engine (checks built-in /api/health and localhost:8000/health)
 */
export async function checkFastApiHealth(): Promise<boolean> {
  try {
    // Try built-in server first
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2000);
    const builtIn = await fetch("/api/health", {
      method: "GET",
      signal: controller.signal,
    }).catch(() => null);
    clearTimeout(timer);
    if (builtIn && builtIn.ok) return true;

    // Fallback to local 8000
    const localController = new AbortController();
    const localTimer = setTimeout(() => localController.abort(), 1500);
    const localRes = await fetch("http://localhost:8000/health", {
      method: "GET",
      signal: localController.signal,
    }).catch(() => null);
    clearTimeout(localTimer);
    return !!localRes && localRes.ok;
  } catch {
    return false;
  }
}

export interface EngineHealthInfo {
  status: string;
  server_type?: string;
  gemini_keys_available: number;
  groq_keys_available: number;
  openrouter_keys_available: number;
  tavily_keys_available: number;
  serpapi_keys_available: number;
  timestamp?: number;
}

export async function getEngineHealth(): Promise<EngineHealthInfo | null> {
  try {
    const res = await fetch("/api/health").catch(() => null);
    if (res && res.ok) {
      return await res.json();
    }
    const local = await fetch("http://localhost:8000/health").catch(() => null);
    if (local && local.ok) {
      return await local.json();
    }
  } catch {}
  return null;
}

