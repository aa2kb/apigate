import { and, asc, eq } from "drizzle-orm";

import type { Db } from "../../../db/client";
import { connectionTokens, connections, integrations } from "../../../db/schema";
import { notFound } from "../../lib/errors";
import { adoptLegacyTokens } from "../tokens";
import type { ConnectionRecord } from "./connection-record";

/** Loads a connection of a team with its token row and the endpoints that use it, or throws 404. */
export async function getConnection(
  db: Db,
  teamId: string,
  connectionId: string,
): Promise<ConnectionRecord> {
  await adoptLegacyTokens(db, connectionId);
  const [row] = await db
    .select({ connection: connections, token: connectionTokens })
    .from(connections)
    .leftJoin(connectionTokens, eq(connectionTokens.connectionId, connections.id))
    .where(and(eq(connections.id, connectionId), eq(connections.teamId, teamId)));
  if (!row) throw notFound("Connection");
  const endpoints = await db
    .select({ id: integrations.id, name: integrations.name })
    .from(integrations)
    .where(eq(integrations.connectionId, connectionId))
    .orderBy(asc(integrations.name));
  return { ...row, endpoints };
}
