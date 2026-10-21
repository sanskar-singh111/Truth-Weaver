// Who posted a post, as a result says. Results saved by older servers can hold values filled in
// when the platform gave no author ("X User" and "@x", "YouTube Creator", "TikTok Creator", and a
// YouTube "@handle" made from the channel's name). Those were never read from the post, so they
// are dropped here and the report says the author is not shown, rather than presenting them.

const PLACEHOLDER_NAMES = new Set(["x user", "youtube creator", "tiktok creator"]);
const PLACEHOLDER_HANDLES = new Set(["@x"]);

// Shown where neither the name nor the handle was read
export const AUTHOR_NOT_SHOWN = "Author not shown in the link";

export function postAuthor(social?: { platform?: string | null; author?: string | null; handle?: string | null } | null): {
  name: string | null;
  handle: string | null;
} {
  const name = social?.author?.trim() || null;
  const handle = social?.handle?.trim() || null;
  const realName = name && !PLACEHOLDER_NAMES.has(name.toLowerCase()) ? name : null;
  // A YouTube handle made from the channel's name: "@" and the name, spaces and all
  const madeFromName = Boolean(handle && name && social?.platform === "YouTube" && handle === `@${name}`);
  const realHandle = handle && !PLACEHOLDER_HANDLES.has(handle.toLowerCase()) && !madeFromName ? handle : null;
  return { name: realName, handle: realHandle };
}
