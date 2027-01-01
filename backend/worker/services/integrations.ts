import { desc, eq } from "drizzle-orm";

import type { Db } from "../../db/client";
import { integrations } from "../../db/schema";
import { connectionsByIds } from "./connections/connections-by-ids";
import type { IntegrationRecord } from "./integrations/integration-record";

/**
 * Endpoints of a team with their connections. An endpoint is a gateway URL (in_…) that forwards to an upstream URL,
 * with or without a connection. The table is still called integrations.
 */
export async function listIntegrations(db: Db, teamId: string): Promise<IntegrationRecord[]> {
  const rows = await db
    .select()
    .from(integrations)
    .where(eq(integrations.teamId, teamId))
    .orderBy(desc(integrations.createdAt));
  const byId = await connectionsByIds(
    db,
    rows.flatMap(({ connectionId }) => (connectionId ? [connectionId] : [])),
  );
  return rows.map((integration) => ({
    integration,
    connection: integration.connectionId ? (byId.get(integration.connectionId) ?? null) : null,
  }));
}
