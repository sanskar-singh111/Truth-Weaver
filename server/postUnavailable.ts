// Why an X post could not be read, from what the post reader answered. FxTwitter answers HTTP
// 404 for a post that was deleted or whose account was made private or suspended; anything else
// (a timeout, a server error) says only that no reader returned it.

export const X_POST_GONE_REASON =
  "FxTwitter, the service that reads X posts here, answered that this post does not exist (HTTP 404). It may have been deleted, or its account made private or suspended.";
export const X_POST_NOT_RETURNED_REASON = "None of the services that read X posts here returned this post's text.";

/** The reason for the report, from FxTwitter's answer to each endpoint tried (null: no answer) */
export function xPostUnavailableReason(fxStatuses: Array<number | null>): string {
  return fxStatuses.length > 0 && fxStatuses.every((status) => status === 404) ? X_POST_GONE_REASON : X_POST_NOT_RETURNED_REASON;
}
