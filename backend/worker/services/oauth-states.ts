import { and, eq, isNull, lt } from "drizzle-orm";

import type { Db } from "../../db/client";
import { connectionStates as oauthStates } from "../../db/schema";
import { randomSecret } from "../lib/ids";
import { MINUTE, now } from "../lib/time";

/** A sign-in link stays valid 30 minutes, long enough to open it on another device. */
const STATE_TTL = 30 * MINUTE;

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
