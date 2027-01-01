import type { AnalyticsRange } from "../analytics-sql";
import { bucketStarts } from "./bucket-starts";
import { parseTime } from "./parse-time";
import type { MetricRow } from "./rows";

export type AnalyticsBucket = { start: number; requests: number; errors: number; avgMs: number };
/** A range and the time it ends. */
export type Period = { range: AnalyticsRange; now: number };

const EMPTY = { requests: 0, errors: 0, duration: 0 };

/** Sums rows into every bucket of the range (zero when there was no traffic). */
export function fillBuckets({ range, now }: Period, rows: MetricRow[]): AnalyticsBucket[] {
  const sums = new Map<number, typeof EMPTY>();
  for (const row of rows) {
    const at = parseTime(row.t);
    const sum = sums.get(at) ?? EMPTY;
    sums.set(at, {
      requests: sum.requests + Number(row.requests),
      errors: sum.errors + Number(row.errors),
      duration: sum.duration + Number(row.duration_sum),
    });
  }
  return bucketStarts(range, now).map((start) => {
    const { requests, errors, duration } = sums.get(start) ?? EMPTY;
    return { start, requests, errors, avgMs: requests ? Math.round(duration / requests) : 0 };
  });
}
