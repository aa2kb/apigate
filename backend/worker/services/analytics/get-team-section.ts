import { defaultGatewayId } from "../../lib/ids";
import type { AnalyticsEnv } from "../analytics";
import type { AnalyticsRange, Scope } from "../analytics-sql";
import { seriesSql } from "../analytics-sql/series-sql";
import { fillBuckets } from "./fill-buckets";
import type { TeamTraffic } from "./get-team-traffic";
import { getTraffic } from "./get-traffic";
import { queryRows } from "./query-rows";
import { GatewayRowSchema, IntegrationRowSchema } from "./rows";
import { toGatewaySeries } from "./to-gateway-series";
import { toTeamAnalytics } from "./to-team-analytics";

type Section = "totals" | "buckets" | "integrations" | "gateways";
type TeamSection = Pick<TeamTraffic, "range" | "available"> &
  Partial<Pick<TeamTraffic, "totals" | "buckets" | "integrations" | "gateways">>;

async function getGateways(
  env: AnalyticsEnv,
  scope: Scope,
  range: AnalyticsRange,
): Promise<TeamSection> {
  const sql = seriesSql(scope, range, { by: "gateway" });
  const period = { range, now: Date.now() };
  const { available, rows } = await queryRows(env, sql, { row: GatewayRowSchema });
  const gateways = toGatewaySeries(period, rows, defaultGatewayId(scope.teamId));
  return { range, available, gateways, buckets: fillBuckets(period, rows) };
}

async function getIntegrations(
  env: AnalyticsEnv,
  scope: Scope,
  range: AnalyticsRange,
): Promise<TeamSection> {
  const sql = seriesSql(scope, range, { by: "integration" });
  const result = await queryRows(env, sql, { row: IntegrationRowSchema });
  const { available, integrations } = toTeamAnalytics({ range, now: Date.now() }, result);
  return { range, available, integrations };
}

/** One part of a team's traffic, so a screen can load each part on its own. */
export async function getTeamSection(
  env: AnalyticsEnv,
  scope: Scope,
  { range, section }: { range: AnalyticsRange; section: Section },
): Promise<TeamSection> {
  if (section === "gateways") return getGateways(env, scope, range);
  if (section === "integrations") return getIntegrations(env, scope, range);
  const { available, totals, buckets } = await getTraffic(env, scope, { range });
  return section === "totals" ? { range, available, totals } : { range, available, buckets };
}
