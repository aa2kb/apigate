import { asc, desc, eq } from "drizzle-orm";

import type { Db } from "../../db/client";
import { connectionTokens, connections, integrations } from "../../db/schema";
import type { ConnectionEndpoint, ConnectionRecord } from "./connections/connection-record";
import { adoptLegacyTokens } from "./tokens";

/** The endpoints of a team that use each connection. */
async function usedBy(db: Db, teamId: string): Promise<Map<string, ConnectionEndpoint[]>> {
  const rows = await db
    .select({
      id: integrations.id,
      name: integrations.name,
      connectionId: integrations.connectionId,
    })
    .from(integrations)
    .where(eq(integrations.teamId, teamId))
    .orderBy(asc(integrations.name));
  const endpoints = new Map<string, ConnectionEndpoint[]>();
  for (const { id, name, connectionId } of rows) {
    if (connectionId) {
      endpoints.set(connectionId, [...(endpoints.get(connectionId) ?? []), { id, name }]);
    }
  }
  return endpoints;
}

/** The connections of a team, newest first. */
export async function listConnections(db: Db, teamId: string): Promise<ConnectionRecord[]> {
  await adoptLegacyTokens(db);
  const [rows, used] = await Promise.all([
    db
      .select({ connection: connections, token: connectionTokens })
      .from(connections)
      .leftJoin(connectionTokens, eq(connectionTokens.connectionId, connections.id))
      .where(eq(connections.teamId, teamId))
      .orderBy(desc(connections.createdAt)),
    usedBy(db, teamId),
  ]);
  return rows.map((row) => ({ ...row, endpoints: used.get(row.connection.id) ?? [] }));
}
