import { eq } from "drizzle-orm";

import type { Db } from "../../../db/client";
import { connections } from "../../../db/schema";
import { now } from "../../lib/time";
import type { AccountInfo } from "../../providers/types";

/** Marks a successful connection and stores the account the token belongs to. */
export async function markConnected(
  db: Db,
  connectionId: string,
  account: AccountInfo,
): Promise<void> {
  const connectedAt = now();
  await db
    .update(connections)
    .set({
      status: "connected",
      connectedAt,
      updatedAt: connectedAt,
      accountUserId: account.userId ?? null,
      accountName: account.name ?? null,
      accountEmail: account.email ?? null,
    })
    .where(eq(connections.id, connectionId));
}
