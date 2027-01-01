import { desc, eq } from "drizzle-orm";

import type { Db } from "../../../db/client";
import { connectionStates as oauthStates } from "../../../db/schema";
import { now } from "../../lib/time";

type ConnectionStatus = "none" | "waiting" | "connected" | "failed" | "expired";

/** Where the newest sign-in of a connection stands. */
export async function connectionStatus(
  db: Db,
  connectionId: string,
): Promise<{ status: ConnectionStatus; error: string | null; expiresAt: number | null }> {
  const [row] = await db
    .select()
    .from(oauthStates)
    .where(eq(oauthStates.connectionId, connectionId))
    .orderBy(desc(oauthStates.expiresAt))
    .limit(1);
  if (!row) return { status: "none", error: null, expiresAt: null };
  if (row.result === "connected" || row.result === "failed") {
    return { status: row.result, error: row.error, expiresAt: row.expiresAt };
  }
  if (row.usedAt !== null) return { status: "waiting", error: null, expiresAt: row.expiresAt };
  return {
    status: row.expiresAt > now() ? "waiting" : "expired",
    error: null,
    expiresAt: row.expiresAt,
  };
}
