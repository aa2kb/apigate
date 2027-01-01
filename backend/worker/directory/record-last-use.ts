import { and, eq, isNull, lt, or } from "drizzle-orm";

import type { Db } from "../../db/client";
import { connections, gatewayKeys, integrations } from "../../db/schema";
import type { OpenedActivity } from "./open-event";

/** Moves the last-used time of the key, the endpoint and the connection forward, never back. */
export async function recordLastUse(db: Db, activity: OpenedActivity): Promise<void> {
  const { teamId, keyId, endpointId, connectionId, at } = activity;
  const touch = async (
    table: typeof gatewayKeys | typeof integrations | typeof connections,
    row: string,
  ): Promise<void> => {
    await db
      .update(table)
      .set({ lastUsedAt: at })
      .where(
        and(
          eq(table.teamId, teamId),
          eq(table.id, row),
          or(isNull(table.lastUsedAt), lt(table.lastUsedAt, at)),
        ),
      );
  };
  await touch(gatewayKeys, keyId);
  await touch(integrations, endpointId);
  if (connectionId) await touch(connections, connectionId);
}
