import type { Db } from "../../../db/client";
import { notFound } from "../../lib/errors";
import type { AnalyticsEnv } from "../analytics";
import { getGateway } from "../gateways";
import { listPathGroups } from "../path-groups";
import { toRule } from "../path-groups/to-rule";
import { loadDecisions } from "./load-decisions";
import { measureEndpoints } from "./measure-endpoints";
import type { MeasuredEndpoints } from "./measure-endpoints";
import { readEndpoints } from "./read-endpoints";
import type { DiscoveryScope, Page } from "./read-endpoints";

type GroupPage = MeasuredEndpoints & { nextCursor: string | null };

/** One page of endpoints with their groups. `nextCursor` is the last endpoint when there are more. */
export async function listGroupPage(
  { db, env }: { db: Db; env: AnalyticsEnv },
  teamId: string,
  query: DiscoveryScope & Page,
): Promise<GroupPage> {
  const { integrationId, gatewayId, cursor, limit } = query;
  const [snapshot, found, pathGroups] = await Promise.all([
    loadDecisions(db, teamId),
    readEndpoints(db, teamId, query),
    listPathGroups(db, teamId),
    gatewayId ? getGateway(db, teamId, gatewayId) : undefined,
  ]);
  if (integrationId && found.length === 0) throw notFound("Endpoint");
  const isPassed = integrationId !== undefined && cursor !== undefined && integrationId <= cursor;
  const endpoints = isPassed ? [] : found;
  const nextCursor = endpoints.length > limit ? (endpoints[limit - 1]?.id ?? null) : null;
  const measured = await measureEndpoints(env, snapshot, {
    scope: query,
    endpoints: endpoints.slice(0, limit),
    rules: pathGroups.map((row) => toRule(row)),
  });
  return { ...measured, nextCursor };
}
