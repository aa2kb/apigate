import { DATASET, RANGES, whereSql } from "../analytics-sql";
import type { AnalyticsRange, LogFilter, Scope } from "../analytics-sql";
import { METRIC_COLUMNS, ROUTE_COLUMNS } from "./metric-columns";

const GROUPS = {
  none: [],
  gateway: ["blob10 AS gateway_id"],
  serving: ["blob2 AS integration_id", "blob10 AS gateway_id"],
  integration: ["blob2 AS integration_id"],
  api: ROUTE_COLUMNS,
} as const;

type SeriesOptions = {
  by?: keyof typeof GROUPS;
  filter?: LogFilter | undefined;
  /** Most rows to read; all when not given. */
  limit?: number;
};

const aliasOf = (column: string): string | undefined => column.split(" AS ")[1];

/** Requests, errors and duration per time bucket, optionally split by integration or API. */
export function seriesSql(
  scope: Scope,
  range: AnalyticsRange,
  { by = "none", filter = {}, limit }: SeriesOptions = {},
): string {
  const keys: readonly string[] = GROUPS[by];
  const select = [
    `toStartOfInterval(timestamp, INTERVAL ${RANGES[range].interval}) AS t`,
    ...keys,
    ...METRIC_COLUMNS,
  ];
  const groups = ["t", ...keys.map((column) => aliasOf(column))];
  const end = limit === undefined ? "" : ` LIMIT ${Math.trunc(limit)}`;
  return `SELECT ${select.join(", ")} FROM ${DATASET} ${whereSql(scope, range, filter)} GROUP BY ${groups.join(", ")} ORDER BY t${end} FORMAT JSON`;
}
