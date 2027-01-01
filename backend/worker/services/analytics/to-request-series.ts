import { fillBuckets } from "./fill-buckets";
import type { Period } from "./fill-buckets";
import type { MetricRow } from "./rows";

export type RequestSeries = { requests: number[]; total: number };

/** Requests per bucket and their total, for a sparkline. */
export function toRequestSeries(period: Period, rows: MetricRow[]): RequestSeries {
  const requests = fillBuckets(period, rows).map((bucket) => bucket.requests);
  return { requests, total: requests.reduce((sum, count) => sum + count, 0) };
}
