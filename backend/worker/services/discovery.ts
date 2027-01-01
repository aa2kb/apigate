import type { Db } from "../../db/client";
import type { Decisions } from "../../db/schema";
import { notFound } from "../lib/errors";
import type { AnalyticsEnv } from "./analytics";
import type { Snapshot } from "./discovery/load-decisions";
import { measureEndpoints } from "./discovery/measure-endpoints";
import type { MeasuredEndpoints } from "./discovery/measure-endpoints";
import { readEndpoints } from "./discovery/read-endpoints";
import type { DiscoveryScope } from "./discovery/read-endpoints";
import { getGateway } from "./gateways";
import { listPathGroups } from "./path-groups";
import { toRule } from "./path-groups/to-rule";

export type DiscoveryReport = Pick<Decisions, "enabled" | "review"> & MeasuredEndpoints;

/** The APIs found in a team's traffic, by endpoint and group. */
export async function observeApis(
  { db, env }: { db: Db; env: AnalyticsEnv },
  snapshot: Snapshot,
  scope: DiscoveryScope = {},
): Promise<DiscoveryReport> {
  const { teamId, state } = snapshot;
  const [endpoints, pathGroups] = await Promise.all([
    readEndpoints(db, teamId, scope),
    listPathGroups(db, teamId),
    scope.gatewayId ? getGateway(db, teamId, scope.gatewayId) : undefined,
  ]);
  if (scope.integrationId && endpoints.length === 0) throw notFound("Endpoint");
  const rules = pathGroups.map((row) => toRule(row));
  const measured = await measureEndpoints(env, snapshot, { scope, endpoints, rules });
  return { enabled: state.enabled, review: state.review, ...measured };
}
