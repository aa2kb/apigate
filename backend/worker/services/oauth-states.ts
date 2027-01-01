import { and, desc, eq, isNull, lt } from "drizzle-orm";

import type { Db } from "../../db/client";
import { connectionStates as oauthStates } from "../../db/schema";
import { randomSecret } from "../lib/ids";
import { MINUTE, now } from "../lib/time";

/** A sign-in link stays valid 30 minutes, long enough to open it on another device. */
export const STATE_TTL = 30 * MINUTE;

export type ConnectionStatus = "none" | "waiting" | "connected" | "failed" | "expired";

/** Starts a sign-in. The newest link wins: older unused links for this connection stop working. */
export async function createState(
  db: Db,
  connectionId: string,
  userId: string,
): Promise<{ state: string; expiresAt: number }> {
  const id = randomSecret(24);
  const expiresAt = now() + STATE_TTL;
  await db.delete(oauthStates).where(lt(oauthStates.expiresAt, now()));
  await db
    .delete(oauthStates)
    .where(and(eq(oauthStates.connectionId, connectionId), isNull(oauthStates.usedAt)));
  await db.insert(oauthStates).values({ id, connectionId, userId, expiresAt });
  return { state: id, expiresAt };
}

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

/** Records how a consumed sign-in ended, for the page that is waiting for it. The first outcome stays. */
export async function finishState(
  db: Db,
  state: string,
  outcome: { result: "connected" } | { result: "failed"; error: string },
): Promise<void> {
  await db
    .update(oauthStates)
    .set({ result: outcome.result, error: "error" in outcome ? outcome.error : null })
    .where(and(eq(oauthStates.id, state), isNull(oauthStates.result)));
}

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
  if (row.usedAt) return { status: "waiting", error: null, expiresAt: row.expiresAt };
  return {
    status: row.expiresAt > now() ? "waiting" : "expired",
    error: null,
    expiresAt: row.expiresAt,
  };
}
