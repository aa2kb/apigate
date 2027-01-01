import { DATASET, whereSql } from "../analytics-sql";
import type { AnalyticsRange, LogFilter, Scope } from "../analytics-sql";

const COLUMNS = [
  "timestamp",
  "blob2 AS integration_id",
  "blob3 AS method",
  "blob6 AS path",
  "double2 AS status",
  "double1 AS duration_ms",
  "blob5 AS key_id",
  "blob7 AS request_id",
  "blob8 AS code",
  "_sample_interval AS calls",
];

/** Newest calls first. */
export function logsSql(
  scope: Scope,
  range: AnalyticsRange,
  { filter, limit }: { filter: LogFilter; limit: number },
): string {
  return `SELECT ${COLUMNS.join(", ")} FROM ${DATASET} ${whereSql(scope, range, filter)} ORDER BY timestamp DESC LIMIT ${Math.trunc(limit)} FORMAT JSON`;
}
