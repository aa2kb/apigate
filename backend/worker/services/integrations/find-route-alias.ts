import { and, eq, isNotNull } from "drizzle-orm";

import type { Db } from "../../../db/client";
import { gatewayEndpoints, integrations } from "../../../db/schema";
import { defaultGatewayId } from "../../lib/ids";
import { acceptsMethod } from "./accepts-method";

/** A call to a team's host: the default gateway answers when none is given. */
type RouteRequest = { teamId: string; method: string; path: string; gatewayId?: string };
type RouteAlias = { integrationId: string; prefix: string };

/** The endpoint whose route path starts the request path (the longest wins) and accepts the method, with the path prefix to strip. */
export async function findRouteAlias(
  db: Db,
  { teamId, method, path, gatewayId = defaultGatewayId(teamId) }: RouteRequest,
): Promise<RouteAlias | null> {
  const rows = await db
    .select({
      id: integrations.id,
      routePath: integrations.routePath,
      routeMethod: integrations.routeMethod,
    })
    .from(integrations)
    .innerJoin(gatewayEndpoints, eq(gatewayEndpoints.endpointId, integrations.id))
    .where(
      and(
        eq(gatewayEndpoints.gatewayId, gatewayId),
        eq(integrations.teamId, teamId),
        isNotNull(integrations.routePath),
      ),
    );
  const hits = rows.flatMap(({ id, routePath, routeMethod }) => {
    if (!routePath || !acceptsMethod(routeMethod, method)) return [];
    const isMatch = path === routePath || path.startsWith(`${routePath}/`);
    return isMatch ? [{ integrationId: id, prefix: routePath }] : [];
  });
  return hits.toSorted((left, right) => right.prefix.length - left.prefix.length)[0] ?? null;
}
