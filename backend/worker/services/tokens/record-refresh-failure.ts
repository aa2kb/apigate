import { eq } from "drizzle-orm";

import type { Db } from "../../../db/client";
import { connections, connectionTokens } from "../../../db/schema";
import { now } from "../../lib/time";
import { getTokenRow } from "./get-token-row";

/** Consecutive refresh failures before a connection needs a reconnect. */
const MAX_REFRESH_FAILURES = 3;
const MAX_MESSAGE = 300;

/** Records a failed refresh; returns true when the connection now needs a reconnect. */
export async function recordRefreshFailure(
  db: Db,
  connectionId: string,
  message: string,
): Promise<boolean> {
  const row = await getTokenRow(db, connectionId);
  const failures = (row?.refreshFailures ?? 0) + 1;
  await db
    .update(connectionTokens)
    .set({ refreshFailures: failures, lastError: message.slice(0, MAX_MESSAGE) })
    .where(eq(connectionTokens.connectionId, connectionId));
  const needsReconnect = failures >= MAX_REFRESH_FAILURES;
  if (needsReconnect) {
    await db
      .update(connections)
      .set({ status: "needs_reconnect", updatedAt: now() })
      .where(eq(connections.id, connectionId));
  }
  return needsReconnect;
}
