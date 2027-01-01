import { expect, it } from "vitest";

import { toAnalytics } from "./to-analytics";

const PERIOD = { range: "24h", now: Date.parse("2026-12-05T10:30:00Z") } as const;

it("fills empty buckets and adds totals", () => {
  const rows = [{ t: "2026-12-05 09:00:00", requests: "10", errors: "1", duration_sum: 1500 }];
  const { buckets, totals } = toAnalytics(PERIOD, { available: true, rows });
  expect(buckets.filter((bucket) => bucket.requests > 0)).toEqual([
    { start: Date.parse("2026-12-05T09:00:00Z"), requests: 10, errors: 1, avgMs: 150 },
  ]);
  expect(totals).toEqual({ requests: 10, errors: 1, avgMs: 150, successRate: 90 });
});

it("counts no traffic as fully successful", () => {
  const { totals } = toAnalytics(PERIOD, { available: true, rows: [] });
  expect(totals).toEqual({ requests: 0, errors: 0, avgMs: 0, successRate: 100 });
});
