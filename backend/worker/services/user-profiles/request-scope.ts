import { and, eq, sql } from "drizzle-orm";

import { gateways, integrations, userRequests } from "../../../db/schema";

/** The gateway and endpoint of a user's request, with their names. */
export const requestScope = {
  gatewayId: userRequests.gatewayId,
  gateway: sql<string>`coalesce(${gateways.name},'Deleted gateway')`,
  endpointId: userRequests.endpointId,
  endpoint: integrations.name,
};

/** Joins a user's request to its gateway, within the same team. */
export const gatewayJoin = and(
  eq(gateways.id, userRequests.gatewayId),
  eq(gateways.teamId, userRequests.teamId),
);

/** Joins a user's request to its endpoint, within the same team. */
export const endpointJoin = and(
  eq(integrations.id, userRequests.endpointId),
  eq(integrations.teamId, userRequests.teamId),
);
