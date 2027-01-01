import { RANGES } from "../analytics-sql";
import type { AnalyticsRange } from "../analytics-sql";

/** Bucket start times (ms) covering the range up to `now`, oldest first. */
export function bucketStarts(range: AnalyticsRange, now: number): number[] {
  const { seconds, bucketSeconds } = RANGES[range];
  const step = bucketSeconds * 1000;
  const last = Math.floor(now / step) * step;
  const count = Math.round(seconds / bucketSeconds);
  return Array.from({ length: count }, (_, index) => last - (count - 1 - index) * step);
}
