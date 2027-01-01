import { defaultGatewayId } from "../../lib/ids";
import type { AnalyticsEnv } from "../analytics";
import type { AnalyticsRange, Scope } from "../analytics-sql";
import { seriesSql } from "../analytics-sql/series-sql";
import { queryRows } from "./query-rows";
import { IntegrationRowSchema } from "./rows";
import { toGatewaySeries } from "./to-gateway-series";
import type { GatewaySeries } from "./to-gateway-series";
import { toTeamAnalytics } from "./to-team-analytics";
import type { TeamAnalytics } from "./to-team-analytics";

export type TeamTraffic = TeamAnalytics & { gateways: GatewaySeries[] };

/** Traffic of a team or one of its gateways, with a request series per integration and gateway. */
export async function getTeamTraffic(
  env: AnalyticsEnv,
  scope: Scope,
  {
    range,
    now = Date.now(),
    fetcher,
  }: { range: AnalyticsRange; now?: number; fetcher?: typeof fetch },
): Promise<TeamTraffic> {
  const sql = seriesSql(scope, range, { by: "serving" });
  const result = await queryRows(env, sql, { row: IntegrationRowSchema, fetcher });
  const period = { range, now };
  return {
    ...toTeamAnalytics(period, result),
    gateways: toGatewaySeries(period, result.rows, defaultGatewayId(scope.teamId)),
  };
}
