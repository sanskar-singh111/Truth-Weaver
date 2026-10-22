// Tests for the EXIF date against the claim's dates. Run with: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { exifDateCheck, statedDates } from "./dateGap";

test("the dates a claim states, as day or month ranges", () => {
  const ranges = (text: string) => statedDates(text).map((d) => [d.text, d.from, d.to]);
  assert.deepEqual(ranges("Floods hit the valley on 17 October 2026."), [["17 October 2026", "2026-10-17", "2026-10-17"]]);
  assert.deepEqual(ranges("on October 17, 2026"), [["October 17, 2026", "2026-10-17", "2026-10-17"]]);
  assert.deepEqual(ranges("on 3rd of March, 2024"), [["3rd of March, 2024", "2024-03-03", "2024-03-03"]]);
  assert.deepEqual(ranges("dated 17/10/2026 and 2026-01-05"), [
    ["2026-01-05", "2026-01-05", "2026-01-05"],
    ["17/10/2026", "2026-10-17", "2026-10-17"],
  ]);
  // Day first, as written in India, unless the second number cannot be a month
  assert.deepEqual(ranges("05/04/2026"), [["05/04/2026", "2026-04-05", "2026-04-05"]]);
  assert.deepEqual(ranges("04/25/2026"), [["04/25/2026", "2026-04-25", "2026-04-25"]]);
  assert.deepEqual(ranges("in October 2026"), [["October 2026", "2026-10-01", "2026-10-31"]]);
  assert.deepEqual(ranges("31/02/2026, no date here, 1998"), []);
});

test("an EXIF date more than a week from the claim's date is flagged", () => {
  const far = exifDateCheck("2024-06-02 10:00:00 (no time zone recorded)", ["The dam burst on 17 October 2026."]);
  assert.equal(far?.flagged, true);
  assert.equal(far?.days_apart, 867);
  assert.equal(far?.stated, "17 October 2026");
  assert.match(far?.note ?? "", /not proof/);

  const near = exifDateCheck("2026-10-20 10:00:00 +05:30", ["The dam burst on 17 October 2026."]);
  assert.equal(near?.flagged, false);
  assert.equal(near?.days_apart, 3);

  // A month covers its days; 8 days past its end is flagged
  assert.equal(exifDateCheck("2026-10-31 09:00:00", ["in October 2026"])?.days_apart, 0);
  assert.equal(exifDateCheck("2026-11-08 09:00:00", ["in October 2026"])?.flagged, true);

  // The furthest stated date is the one reported
  assert.equal(exifDateCheck("2026-10-17 09:00:00", ["17 October 2026", "1 January 2026"])?.stated, "1 January 2026");

  assert.equal(exifDateCheck(null, ["17 October 2026"]), null);
  assert.equal(exifDateCheck("2026-10-17 09:00:00", ["no date"]), null);
});
