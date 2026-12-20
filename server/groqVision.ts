// Groq's vision model, the last fallback for reading an uploaded image's text when Gemini and
// OpenRouter's free vision models wrote no notes. Its limits, from Groq's vision docs
// (https://console.groq.com/docs/vision): qwen/qwen3.8-27b takes at most 3 images a request,
// each image counts as 2,048 input tokens, and a request with an image URL may be at most
// 20 MB (no separate limit is given for a base64 image, so the same one is kept). Only one
// image is ever sent, and only when the request fits Groq's per-minute token limit.

export const GROQ_VISION_MODEL = "qwen/qwen3.8-27b";
export const GROQ_VISION_IMAGE_TOKENS = 2_048;
export const GROQ_VISION_MAX_IMAGES = 3;
export const GROQ_VISION_MAX_REQUEST_BYTES = 20 * 1024 * 1024;
// The answer must have at least this much room, or Groq is not asked
export const GROQ_VISION_MIN_OUTPUT_TOKENS = 1_200;

/**
 * Why Groq's vision model is not asked to read these images, or null when it may be: only an
 * image whose text is read (an uploaded image, or a post's image with news-like text; one image), within the request size, and with room left
 * for the answer under the per-minute token limit (see groqVisionOutputRoom).
 */
export function groqVisionSkipReason(input: { media: string; images: number; requestBytes: number; outputRoom: number }): string | null {
  if (input.media !== "uploaded_image" && input.media !== "post_image_text") return "Groq reads an image's text only (an uploaded image, or a post's image whose text is checked)";
  if (input.images !== 1) return `Groq is sent one image, and there are ${input.images}`;
  if (input.requestBytes > GROQ_VISION_MAX_REQUEST_BYTES) return `the image is over Groq's ${GROQ_VISION_MAX_REQUEST_BYTES / 1024 / 1024} MB request limit`;
  if (input.outputRoom < GROQ_VISION_MIN_OUTPUT_TOKENS) return `Groq's per-minute token limit leaves ${Math.max(0, input.outputRoom)} tokens for the answer after the image and the instruction`;
  return null;
}

/**
 * The output room a vision request may ask for: what the per-minute token limit leaves after the
 * image (GROQ_VISION_IMAGE_TOKENS each), the prompt's estimated tokens and a margin, at most
 * `maxTokens`.
 */
export function groqVisionOutputRoom(input: { promptTokens: number; images: number; tpmLimit: number; margin: number; maxTokens: number }): number {
  return Math.min(input.maxTokens, input.tpmLimit - input.images * GROQ_VISION_IMAGE_TOKENS - input.promptTokens - input.margin);
}
