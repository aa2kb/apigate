import { and, eq, isNull } from "drizzle-orm";

import type { Db } from "../../../db/client";
import { connectionStates as oauthStates } from "../../../db/schema";
import { now } from "../../lib/time";

/** Marks the state used and returns who started the sign-in; null if unknown, expired, used or for another connection. */
export async function consumeState(
  db: Db,
  state: string,
  connectionId: string,
): Promise<{ userId: string } | null> {
  const rows = await db
    .update(oauthStates)
    .set({ usedAt: now() })
    .where(
      and(
        eq(oauthStates.id, state),
        eq(oauthStates.connectionId, connectionId),
        isNull(oauthStates.usedAt),
      ),
    )
    .returning();
  const [used] = rows;
  return used && used.expiresAt > now() ? { userId: used.userId } : null;
}
