import type { AnalyticsEnv } from "../analytics";
import type { AnalyticsRange, Scope } from "../analytics-sql";
import { seriesSql } from "../analytics-sql/series-sql";
import { queryRows } from "./query-rows";
import { MetricRowSchema } from "./rows";
import { toAnalytics } from "./to-analytics";
import type { IntegrationAnalytics } from "./to-analytics";

/** Traffic of a team, a gateway or one integration. */
export async function getTraffic(
  env: AnalyticsEnv,
  scope: Scope,
  { range, now = Date.now() }: { range: AnalyticsRange; now?: number },
): Promise<IntegrationAnalytics> {
  const result = await queryRows(env, seriesSql(scope, range), { row: MetricRowSchema });
  return toAnalytics({ range, now }, result);
}
