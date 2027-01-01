import { DATASET, whereSql } from "../analytics-sql";
import type { AnalyticsRange, Scope } from "../analytics-sql";
import { METRIC_COLUMNS, ROUTE_COLUMNS } from "./metric-columns";

const DEFAULT_LIMIT = 200;

/** One row per API (method + path, no query string) with totals, p95 latency and last call. */
export function apiStatsSql(scope: Scope, range: AnalyticsRange, limit = DEFAULT_LIMIT): string {
  const select = [
    ...ROUTE_COLUMNS,
    ...METRIC_COLUMNS,
    "quantileExactWeighted(0.95)(double1, _sample_interval) AS p95",
    "max(timestamp) AS last_seen",
  ];
  return `SELECT ${select.join(", ")} FROM ${DATASET} ${whereSql(scope, range)} GROUP BY method, path ORDER BY requests DESC LIMIT ${Math.trunc(limit)} FORMAT JSON`;
}
