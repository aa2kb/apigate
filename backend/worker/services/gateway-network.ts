import { and, eq, isNull } from "drizzle-orm";

import { transaction } from "../../db/client";
import type { Db } from "../../db/client";
import { connections, integrations, gatewayKeys } from "../../db/schema";
import { listGateways } from "./gateways";
import type { GatewayListing } from "./gateways";

type NetworkView = {
  gateways: GatewayListing[];
  endpoints: Pick<typeof integrations.$inferSelect, "id" | "name" | "routePath" | "connectionId">[];
  keys: Pick<typeof gatewayKeys.$inferSelect, "id" | "name" | "integrationId" | "expiresAt">[];
  auth: Pick<typeof connections.$inferSelect, "id" | "name">[];
};

/** Only names and relationship fields. Never select key material or provider configuration. */
export async function network(
  db: Db,
  teamId: string,
  options: { base: string; id?: string | undefined },
): Promise<NetworkView> {
  const rows = await listGateways(db, teamId, { base: options.base, id: options.id });
  const [endpoints, keys, auth] = await transaction(
    db,
    (tx) => [
      tx
        .select({
          id: integrations.id,
          name: integrations.name,
          routePath: integrations.routePath,
          connectionId: integrations.connectionId,
        })
        .from(integrations)
        .where(eq(integrations.teamId, teamId)),
      tx
        .select({
          id: gatewayKeys.id,
          name: gatewayKeys.name,
          integrationId: gatewayKeys.integrationId,
          expiresAt: gatewayKeys.expiresAt,
        })
        .from(gatewayKeys)
        .where(and(eq(gatewayKeys.teamId, teamId), isNull(gatewayKeys.revokedAt))),
      tx
        .select({ id: connections.id, name: connections.name })
        .from(connections)
        .where(eq(connections.teamId, teamId)),
    ],
    "snapshot",
  );
  const visible = endpoints.filter((e) => rows.some((g) => g.endpointIds.includes(e.id)));
  return {
    gateways: rows,
    endpoints: visible,
    keys: keys.filter((k) => rows.some((g) => g.keyIds.includes(k.id))),
    auth: auth.filter((a) => visible.some((e) => e.connectionId === a.id)),
  };
}
