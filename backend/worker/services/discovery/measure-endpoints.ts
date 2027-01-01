import type { GroupRule } from "../../lib/path-groups";
import { DAY } from "../../lib/time";
import type { AnalyticsEnv } from "../analytics";
import { queryRows } from "../analytics/query-rows";
import { buildTree } from "./build-tree";
import { discoverySql, DiscoveryRowSchema, ROW_LIMIT } from "./discovery-sql";
import type { Snapshot } from "./load-decisions";
import type { DiscoveryScope } from "./read-endpoints";
import type { Endpoint, Tree } from "./tree";

export type MeasuredEndpoints = { available: boolean; truncated: boolean; endpoints: Tree };

/** The routes, groups and metrics of some endpoints over the last 24 hours. */
export async function measureEndpoints(
  env: AnalyticsEnv,
  { teamId, state }: Snapshot,
  { scope, endpoints, rules }: { scope: DiscoveryScope; endpoints: Endpoint[]; rules: GroupRule[] },
): Promise<MeasuredEndpoints> {
  const { integrationId, gatewayId } = scope;
  const hasNewRule = rules.some((rule) => rule.appliesFrom > Date.now() - DAY);
  const sql = discoverySql({ teamId, integrationId }, hasNewRule ? "hourly" : "latest");
  const { available, rows } = await queryRows(env, sql, { row: DiscoveryRowSchema });
  const shown = rows.slice(0, ROW_LIMIT);
  const tree = await buildTree({ teamId, gatewayId, rules, state }, endpoints, shown);
  return { available, truncated: rows.length > ROW_LIMIT, endpoints: tree };
}
