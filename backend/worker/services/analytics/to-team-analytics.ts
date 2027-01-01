import type { Period } from "./fill-buckets";
import { groupBy } from "./group-by";
import type { QueryResult } from "./query-rows";
import type { IntegrationRow } from "./rows";
import { toAnalytics } from "./to-analytics";
import type { IntegrationAnalytics } from "./to-analytics";
import { toRequestSeries } from "./to-request-series";
import type { RequestSeries } from "./to-request-series";

export type TeamAnalytics = IntegrationAnalytics & {
  integrations: (RequestSeries & { integrationId: string })[];
};

/** Team traffic plus a request series per integration (for sparklines), busiest first. */
export function toTeamAnalytics(
  period: Period,
  result: QueryResult<IntegrationRow>,
): TeamAnalytics {
  const groups = groupBy(result.rows, (row) => row.integration_id);
  const integrations = [...groups].map(([integrationId, rows]) => ({
    integrationId,
    ...toRequestSeries(period, rows),
  }));
  return {
    ...toAnalytics(period, result),
    integrations: integrations.toSorted((one, other) => other.total - one.total),
  };
}
