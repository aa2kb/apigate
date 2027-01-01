import type { RawRow } from "../../lib/path-groups/preview-rule";
import type { AnalyticsEnv } from "../analytics";
import { STAT_ROW_LIMIT, StatRowSchema } from "../analytics-apis/rows";
import type { AnalyticsRange } from "../analytics-sql";
import { apiStatsSql } from "../analytics-sql/api-stats-sql";
import { queryRows } from "../analytics/query-rows";

type RecentPaths = { available: boolean; truncated: boolean; paths: RawRow[] };

/** Raw paths a team called in a range, busiest first. */
export async function getRecentPaths(
  env: AnalyticsEnv,
  teamId: string,
  range: AnalyticsRange,
): Promise<RecentPaths> {
  const sql = apiStatsSql({ teamId }, range, STAT_ROW_LIMIT);
  const { available, rows } = await queryRows(env, sql, { row: StatRowSchema });
  return {
    available,
    truncated: rows.length >= STAT_ROW_LIMIT,
    paths: rows.map(({ method, path, requests }) => ({
      method,
      path: path || "/",
      requests: Number(requests),
    })),
  };
}
