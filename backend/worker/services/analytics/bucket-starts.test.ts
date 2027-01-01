import { expect, it } from "vitest";

import { bucketStarts } from "./bucket-starts";

const NOW = Date.parse("2026-12-05T10:30:00Z");

it("covers the whole range with buckets", () => {
  const hours = bucketStarts("24h", NOW);
  expect(hours).toHaveLength(24);
  expect(hours.at(-1)).toBe(Date.parse("2026-12-05T10:00:00Z"));
  expect(bucketStarts("1h", NOW)).toHaveLength(30);
  expect(bucketStarts("7d", NOW)).toHaveLength(28);
  expect(bucketStarts("30d", NOW)).toHaveLength(30);
});
