import type { AnalyticsRange } from "../analytics-sql";
import { fillBuckets } from "./fill-buckets";
import type { AnalyticsBucket, Period } from "./fill-buckets";
import type { QueryResult } from "./query-rows";
import type { MetricRow } from "./rows";
import { successRate } from "./success-rate";

export type AnalyticsTotals = {
  requests: number;
  errors: number;
  avgMs: number;
  successRate: number;
};
export type IntegrationAnalytics = {
  range: AnalyticsRange;
  available: boolean;
  buckets: AnalyticsBucket[];
  totals: AnalyticsTotals;
};

function sumBuckets(buckets: AnalyticsBucket[]): AnalyticsTotals {
  const requests = buckets.reduce((sum, bucket) => sum + bucket.requests, 0);
  const errors = buckets.reduce((sum, bucket) => sum + bucket.errors, 0);
  const duration = buckets.reduce((sum, bucket) => sum + bucket.avgMs * bucket.requests, 0);
  return {
    requests,
    errors,
    avgMs: requests ? Math.round(duration / requests) : 0,
    successRate: successRate({ requests, errors }),
  };
}

/** Traffic for a team or one integration. */
export function toAnalytics(
  period: Period,
  { available, rows }: QueryResult<MetricRow>,
): IntegrationAnalytics {
  const buckets = fillBuckets(period, rows);
  return { range: period.range, available, buckets, totals: sumBuckets(buckets) };
}
