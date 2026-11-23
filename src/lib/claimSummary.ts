// A post's date as the report writes it.

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** A post's date as the server sends it ("2026-10-16 03:59 UTC") written out; any other text as it is */
export function postedText(postedAt: string): string {
  const m = postedAt.match(/^(\d{4})-(\d{2})-(\d{2})(?: (\d{2}:\d{2}) UTC)?$/);
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) return postedAt;
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}${m[4] ? `, ${m[4]} UTC` : ""}`;
}
