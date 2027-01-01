import type { GroupRule } from "../lib/path-groups";
import type { AnalyticsEnv } from "./analytics";
import {
  SeriesRowSchema,
  SERIES_ROW_LIMIT,
  STAT_ROW_LIMIT,
  StatRowSchema,
} from "./analytics-apis/rows";
import { toApiStats } from "./analytics-apis/to-api-stats";
import type { RouteStat } from "./analytics-apis/to-route-stat";
import type { AnalyticsRange, Scope } from "./analytics-sql";
import { apiStatsSql } from "./analytics-sql/api-stats-sql";
import { seriesSql } from "./analytics-sql/series-sql";
import { queryRows } from "./analytics/query-rows";

export type ApiStats = {
  range: AnalyticsRange;
  available: boolean;
  truncated: boolean;
  starts: number[];
  apis: RouteStat[];
};

/** The busiest routes of a team with their totals and a request series each. */
export async function getApiStats(
  env: AnalyticsEnv,
  scope: Scope,
  { range, rules }: { range: AnalyticsRange; rules: GroupRule[] },
): Promise<ApiStats> {
  const now = Date.now();
  const [stats, series] = await Promise.all([
    queryRows(env, apiStatsSql(scope, range, STAT_ROW_LIMIT), { row: StatRowSchema }),
    queryRows(env, seriesSql(scope, range, { by: "api", limit: SERIES_ROW_LIMIT }), {
      row: SeriesRowSchema,
    }),
  ]);
  const truncated = stats.rows.length >= STAT_ROW_LIMIT || series.rows.length >= SERIES_ROW_LIMIT;
  const rows = { stats: stats.rows, series: series.rows };
  const { starts, apis } = toApiStats({ range, now }, rows, rules);
  return { range, available: stats.available, truncated, starts, apis };
}
